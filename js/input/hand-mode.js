// Android Chrome hand-gesture mode: captures the on-device XR camera texture,
// detects 21 hand landmarks locally via MediaPipe, renders an optional screen-space
// skeleton + status chip, and drives the 3D foreground HandCursor + drag ghost +
// chess piece selection via separate 'pinch' or 'index' activators. Touch stays active.
import * as THREE from 'three';
import { HAND_CAPTURE_MAX_EDGE, HAND_DETECT_INTERVAL_MS } from '../config.js';
import { createHandDetector } from './hand-detector.js';
import { matchIndexPoint, matchPinch } from './hand-gesture.js';
import { createHandPointer, DROPOUT_HOLD_MS } from './hand-pointer.js';
import { createHandCamera } from '../xr/hand-camera.js';
import { createHandIndicator } from '../ui/hand-indicator.js';
import { L } from '../ui/i18n.js';
import { colRowToSquare } from '../core/squares.js';
import { localToSquare, SQUARE } from '../view/board.js';

const CAMERA_WAIT_MS = 2500;
const CAPTURE_ERROR_LIMIT = 3;
const SURFACE_GRACE_MS = 300;
const GRAB_OFF_BOARD_GRACE_MS = 650;
const PINCH_STABILIZE_MS = 220;
const MISS_FLASH_MS = 280;

function normalizeActivator(mode) {
  return mode === 'index' ? 'index' : 'pinch';
}

export function createHandMode({
  app,
  elements,
  content = null,
  placement = null,
  interaction = null,
  hints = null,
  handCursor = null,
  animator = null,
  game = null,
  isBlocked = () => false,
  initialEnabled = false,
  initialActivator = 'pinch',
  initialDebugChip = false,
  log = () => {},
  delegate = 'CPU',
  detectorFactory = createHandDetector
}) {
  const indicator = createHandIndicator(elements);
  indicator.setDebugVisible(initialDebugChip);
  const handCamera = createHandCamera({ renderer: app.renderer, maxEdge: HAND_CAPTURE_MAX_EDGE });
  const pointer = createHandPointer({ dwellMs: 800, dwellGraceMs: 320, cooldownMs: 450 });
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const localPoint = new THREE.Vector3();

  let enabled = Boolean(initialEnabled);
  let activator = normalizeActivator(initialActivator);
  let sessionActive = false;
  let cameraAccess = false;
  let lastDetect = -Infinity;
  let firstFrameAt = 0;
  let sawCameraFrame = false;
  let captureErrors = 0;
  let waitingReported = false;
  let warmRequested = false;

  let lastHandAt = -Infinity;
  let lastPinchDownAt = -Infinity;
  let lastFrameAspect = 1;
  let holdingDropout = false;
  let lastSurfaceHitAt = -Infinity;
  let lastLocalX = 0;
  let lastLocalZ = 0;
  let lastSquare = null;
  let missUntil = 0;
  let lastGesture = '';
  let lastRatio = Infinity;
  let lastSurfaceHit = false;
  let lastDwellProgress = 0;
  let lastMatchReason = '';
  let grabbedPiece = null;

  function isHardBlocked() {
    return Boolean(
      !enabled
      || !sessionActive
      || !content?.surface
      || !interaction
      || placement?.state.phase !== 'playing'
      || isBlocked()
      || game?.status().over
    );
  }

  function clearGrabVisuals({ cancelSelection = false, playCancelSound = false } = {}) {
    const hadGrab = grabbedPiece !== null;
    grabbedPiece = null;
    interaction?.clearDragGhost?.();
    if (cancelSelection && hadGrab) {
      interaction?.clearSelection?.({ playCancelSound });
    }
  }

  function canDwellOnSquare(square) {
    if (!square || !interaction || animator?.busy) return false;
    const sel = interaction.selectedSquare;
    if (!sel) return Boolean(interaction.canSelectPiece?.(square));
    if (square === sel) return false;
    return Boolean(interaction.isLegalTarget?.(square) || interaction.canSelectPiece?.(square));
  }

  function handlePointerAction(result, timestamp, inSurfaceGrace = true) {
    const { action, from, to } = result;
    if (!action || !interaction) return;
    if (animator?.busy) {
      if (action === 'pinch-down') pointer.deferPinchDown();
      else if (action === 'drop' || action === 'release-same') clearGrabVisuals({ cancelSelection: true, playCancelSound: false });
      return;
    }
    const isMiss = (beforeSel, ok) => (
      (!beforeSel && !ok)
      || (ok && typeof ok === 'object' && ok.ok === false && ok.reason !== 'promotion-required')
    );

    if (activator === 'pinch') {
      if (action === 'pinch-down' && to) {
        lastPinchDownAt = timestamp;
        if (interaction.canSelectPiece?.(to)) {
          const piece = interaction.pieceAt?.(to);
          if (piece) {
            interaction.tapPiece(to);
            if (interaction.selectedSquare === to) {
              grabbedPiece = { id: piece.id, type: piece.type, color: piece.color, square: to };
              pointer.beginGrab(to);
              interaction.setDragGhost?.(grabbedPiece, lastLocalX, lastLocalZ, { neutral: true });
              log(`hand pinch grab ${to} (r=${lastRatio.toFixed(2)})`);
            }
          }
        } else {
          missUntil = timestamp + MISS_FLASH_MS;
          log(`hand pinch miss ${to} (r=${lastRatio.toFixed(2)})`);
        }
      } else if (action === 'drop' && from) {
        const pieceBeingDragged = grabbedPiece;
        if (!inSurfaceGrace || !to) {
          clearGrabVisuals({ cancelSelection: true, playCancelSound: true });
          missUntil = timestamp + MISS_FLASH_MS;
          log(`hand pinch drop off-board cancel ${from}`);
          return;
        }
        const ok = interaction.tapSquare(to);
        if (isMiss(from, ok)) {
          clearGrabVisuals({ cancelSelection: true, playCancelSound: true });
          missUntil = timestamp + MISS_FLASH_MS;
          log(`hand pinch illegal drop cancel ${from}->${to}`);
        } else {
          grabbedPiece = null;
          interaction.clearDragGhost?.();
          log(`hand pinch drop ${from}->${to} (${pieceBeingDragged?.type ?? '?'})`);
        }
      } else if (action === 'release-same' && from) {
        // Opening the pinch before moving to a legal target cancels selection completely.
        clearGrabVisuals({ cancelSelection: true, playCancelSound: true });
        log(`hand pinch release-same cancel ${from}`);
      }
      return;
    }

    // Index activator mode: strictly dwell-driven on legal pieces and destinations.
    if (action === 'dwell' && to) {
      const piece = interaction.pieceAt?.(to);
      const beforeSel = interaction.selectedSquare;
      const ok = piece ? interaction.tapPiece(to) : interaction.tapSquare(to);
      if (isMiss(beforeSel, ok)) {
        missUntil = timestamp + MISS_FLASH_MS;
        log(`hand index dwell miss ${to}`);
      } else {
        log(`hand index dwell ${to}`);
      }
    }
  }

  function clearCursor({ cancelGrabSelection = false } = {}) {
    clearGrabVisuals({ cancelSelection: cancelGrabSelection, playCancelSound: cancelGrabSelection });
    pointer.reset();
    holdingDropout = false;
    lastHandAt = -Infinity;
    lastPinchDownAt = -Infinity;
    lastSurfaceHitAt = -Infinity;
    lastSquare = null;
    lastSurfaceHit = false;
    lastDwellProgress = 0;
    lastMatchReason = '';
    missUntil = 0;
    handCursor?.hide();
    hints?.setHover?.(null);
  }

  const REASON_LABELS = {
    pinch: () => L('نیشگون', 'pinch'),
    open: () => L('باز', 'open'),
    fist: () => L('مشت', 'fist'),
    curled: () => L('خمیده', 'curled'),
    'multi-finger': () => L('چند انگشت', 'multi-finger'),
    invalid: () => L('نامعتبر', 'invalid')
  };

  function formatModeDetail() {
    const reasonText = lastMatchReason && lastMatchReason !== 'ok'
      ? (REASON_LABELS[lastMatchReason]?.() ?? lastMatchReason)
      : '';
    if (activator === 'index') {
      const modeName = L('حالت اشاره', 'Index mode');
      return `${modeName}${reasonText ? ` (${reasonText})` : ''}`;
    }
    const modeName = L('حالت نیشگون', 'Pinch mode');
    return `${modeName}${reasonText ? ` (${reasonText})` : ''}`;
  }

  function processHandForBoard(hand, timestamp) {
    indicator.setPlaying(placement?.state.phase === 'playing');
    if (isHardBlocked()) {
      clearCursor({ cancelGrabSelection: true });
      return;
    }

    lastHandAt = timestamp;
    holdingDropout = false;
    lastGesture = hand.gesture ?? '';

    const isPinchMode = activator === 'pinch';
    let ratio = Infinity;
    let pinchActive = false;
    let indexActive = false;
    let point = null;

    if (isPinchMode) {
      // Dedicated aspect-aware 2D pinch matcher with strict fist guard (proven better than noisy z on A56).
      const pinchMatch = matchPinch(hand.landmarks, {
        aspect: lastFrameAspect,
        useZ: false,
        wasPinching: pointer.pinching,
        enter: pointer.pinchEnter,
        exit: pointer.pinchExit
      });
      ratio = pinchMatch.ratio;
      pinchActive = pinchMatch.active;
      point = pinchMatch.point;
      lastMatchReason = pinchMatch.reason;
    } else {
      // Dedicated 3D/aspect-aware index-finger matcher; never suppressed by thumb-index 2D overlap.
      const indexMatch = matchIndexPoint(hand.landmarks, {
        aspect: lastFrameAspect,
        useZ: true
      });
      indexActive = indexMatch.active;
      point = indexMatch.point;
      lastMatchReason = indexMatch.reason;
    }

    lastRatio = ratio;
    if (!point) return;

    const pinchingNow = pointer.pinching;
    const closingPinch = isPinchMode && (
      (!pinchingNow && ratio < pointer.pinchEnter * 1.28)
      || (timestamp - lastPinchDownAt < PINCH_STABILIZE_MS)
    );
    const smoothed = pointer.smoothPoint(point.x, point.y, {
      maxAlpha: closingPinch ? 0.28 : 0.68
    });
    if (!smoothed) return;

    ndc.set(smoothed.x * 2 - 1, -(smoothed.y * 2 - 1));
    const xrCamera = app.renderer.xr.getCamera?.(app.camera);
    const viewCamera = xrCamera?.cameras?.[0] ?? app.camera;
    raycaster.setFromCamera(ndc, viewCamera);

    const surfaceHit = raycaster.intersectObject(content.surface, false)[0];
    let result;
    let inSurfaceGrace = false;

    if (surfaceHit) {
      content.boardRoot.worldToLocal(localPoint.copy(surfaceHit.point));
      const sq = localToSquare(localPoint.x, localPoint.z);
      const square = sq ? colRowToSquare(sq.col, sq.row) : null;
      const colFloat = localPoint.x / SQUARE + 4;
      const rowFloat = localPoint.z / SQUARE + 4;
      const allowDwell = !isPinchMode && indexActive && canDwellOnSquare(square);

      lastSurfaceHit = true;
      inSurfaceGrace = true;
      lastSurfaceHitAt = timestamp;
      lastLocalX = localPoint.x;
      lastLocalZ = localPoint.z;
      lastSquare = square;

      result = pointer.update({
        square,
        colFloat,
        rowFloat,
        pinchValue: ratio,
        pinchActive,
        allowDwell,
        timestamp
      });
    } else {
      lastSurfaceHit = false;
      const offBoardMs = timestamp - lastSurfaceHitAt;
      inSurfaceGrace = offBoardMs <= SURFACE_GRACE_MS;
      const keepGrabAlive = isPinchMode && pointer.grabbing && offBoardMs <= GRAB_OFF_BOARD_GRACE_MS;
      if (isPinchMode && pointer.grabbing && !keepGrabAlive) {
        pointer.cancelGrab();
        clearGrabVisuals({ cancelSelection: true, playCancelSound: true });
      }
      const effectiveSquare = inSurfaceGrace || keepGrabAlive ? lastSquare : null;
      const allowDwell = !isPinchMode && indexActive && inSurfaceGrace && canDwellOnSquare(effectiveSquare);

      result = pointer.update({
        square: effectiveSquare,
        pinchValue: ratio,
        pinchActive,
        allowDwell,
        timestamp
      });

      if (!inSurfaceGrace && !keepGrabAlive) {
        lastDwellProgress = result.dwellProgress;
        handCursor?.hide();
        hints?.setHover?.(null);
        handlePointerAction(result, timestamp, false);
        return;
      }
    }

    if (isPinchMode && result.grabbing && grabbedPiece) {
      const targetSq = result.square;
      const onOrigin = targetSq === grabbedPiece.square;
      const isLegal = !onOrigin && Boolean(interaction.isLegalTarget?.(targetSq, grabbedPiece.square));
      interaction.setDragGhost?.(grabbedPiece, lastLocalX, lastLocalZ, {
        neutral: onOrigin,
        valid: isLegal
      });
    } else if (!result.grabbing && grabbedPiece) {
      // Wait for handlePointerAction to process drop/release-same before clearing grabbedPiece.
    }

    lastDwellProgress = result.dwellProgress;
    hints?.setHover?.(result.square);
    handCursor?.show({
      localX: lastLocalX,
      localZ: lastLocalZ,
      grabbing: isPinchMode && result.grabbing,
      pinching: isPinchMode && result.pinching,
      dwellProgress: isPinchMode ? 0 : result.dwellProgress,
      showOrb: true,
      miss: timestamp < missUntil
    });
    handlePointerAction(result, timestamp, lastSurfaceHit);
  }

  const detector = detectorFactory({
    delegate,
    onReady({ delegate: activeDelegate, loadMs }) {
      log(`hand detector ready (${activeDelegate}, ${Math.round(loadMs)}ms)`);
      if (!sessionActive || !enabled || !cameraAccess) return;
      indicator.setReady();
    },
    onResult({ hands, timestamp }) {
      if (!sessionActive || !enabled) return;
      if (hands.length > 0) {
        processHandForBoard(hands[0], timestamp);
        indicator.setHand(hands[0], formatModeDetail());
      } else {
        indicator.clearHand();
        if (lastHandAt > -Infinity && timestamp - lastHandAt <= DROPOUT_HOLD_MS) {
          holdingDropout = true;
          return;
        }
        clearCursor({ cancelGrabSelection: true });
      }
    },
    onError(message) {
      log(`hand detector error: ${message}`);
      if (sessionActive && enabled) indicator.setError(message);
    }
  });

  function ensureWarmed() {
    if (warmRequested || !enabled) return;
    warmRequested = true;
    setTimeout(() => {
      detector.load().catch(() => {
        // The visible chip reports a retryable failure after AR starts.
      });
    }, 600);
  }

  function setUnavailable(message) {
    indicator.setUnavailable(message);
    log(`hand mode unavailable: ${message}`);
  }

  function activateInsideSession() {
    indicator.show();
    const session = app.session;
    cameraAccess = Boolean(session?.enabledFeatures?.includes('camera-access'));
    if (!cameraAccess) {
      setUnavailable(L(
        'برای فعال‌سازی دوربین دست، واقعیت افزوده را ببندید و دوباره شروع کنید.',
        'Stop and restart AR to grant camera access for hand tracking.'
      ));
      return;
    }
    if (typeof app.renderer.xr.getCameraTexture !== 'function') {
      setUnavailable(L(
        'این مرورگر تصویر دوربین واقعیت افزوده را در اختیار نمی‌گذارد.',
        'This browser does not expose the XR camera image.'
      ));
      return;
    }
    if (detector.ready) {
      indicator.setReady();
    } else {
      indicator.setStatus('loading', L('کنترل دست', 'Hand control'), L('در حال بارگذاری مدل تشخیص دست روی دستگاه…', 'Loading the on-device hand detector…'));
      detector.load()
        .then(() => {
          if (sessionActive && enabled && detector.ready) indicator.setReady();
        })
        .catch(() => {
          // onError already updated the visible chip.
        });
    }
  }

  function setEnabled(next) {
    const nextEnabled = Boolean(next);
    if (nextEnabled === enabled) return enabled;
    enabled = nextEnabled;
    if (!enabled) {
      clearCursor({ cancelGrabSelection: true });
      indicator.hide();
      indicator.reset();
      return enabled;
    }
    ensureWarmed();
    if (sessionActive) {
      lastDetect = -Infinity;
      captureErrors = 0;
      activateInsideSession();
    }
    return enabled;
  }

  function setActivator(nextMode) {
    const normalized = normalizeActivator(nextMode);
    if (normalized === activator) return activator;
    activator = normalized;
    clearCursor({ cancelGrabSelection: true });
    log(`hand activator -> ${activator}`);
    return activator;
  }

  function setDebugVisible(on) {
    indicator.setDebugVisible(on);
  }

  function getSelectionTelemetry() {
    return {
      mode: `hand:${activator}`,
      activator,
      reason: lastMatchReason,
      square: pointer.hoverSquare,
      gesture: lastGesture,
      ratio: lastRatio,
      pinchEnter: pointer.pinchEnter,
      pinchExit: pointer.pinchExit,
      pinching: pointer.pinching,
      grabbing: pointer.grabbing,
      dwellProgress: lastDwellProgress,
      surfaceHit: lastSurfaceHit,
      holdingDropout,
      lastAction: pointer.lastAction,
      lastTarget: pointer.lastTarget
    };
  }

  if (enabled) ensureWarmed();

  app.onSessionStart(() => {
    sessionActive = true;
    sawCameraFrame = false;
    firstFrameAt = 0;
    waitingReported = false;
    captureErrors = 0;
    lastDetect = -Infinity;
    cameraAccess = Boolean(app.session?.enabledFeatures?.includes('camera-access'));
    if (enabled) activateInsideSession();
  });

  app.onSessionEnd(() => {
    sessionActive = false;
    cameraAccess = false;
    clearCursor({ cancelGrabSelection: true });
    indicator.hide();
    indicator.reset();
  });

  app.onXRFrame((ts, frame, refSpace) => {
    if (!enabled || !sessionActive || !cameraAccess || !detector.ready || document.hidden) return;
    if (!sawCameraFrame) firstFrameAt = firstFrameAt || ts;
    if (ts - lastDetect < HAND_DETECT_INTERVAL_MS) return;

    const pose = frame.getViewerPose(refSpace);
    const xrCamera = pose?.views?.[0]?.camera;
    if (!xrCamera) return;

    const texture = app.renderer.xr.getCameraTexture(xrCamera);
    if (!texture) {
      if (!waitingReported && firstFrameAt && ts - firstFrameAt > CAMERA_WAIT_MS) {
        waitingReported = true;
        indicator.setStatus('loading', L('کنترل دست', 'Hand control'), L('در انتظار تصویر دوربین واقعیت افزوده…', 'Waiting for the AR camera image…'));
        log('hand mode: camera-access is on but the camera image is still unavailable');
      }
      return;
    }

    const frameData = handCamera.capture(texture, xrCamera.width, xrCamera.height);
    if (!frameData) {
      captureErrors++;
      if (captureErrors === CAPTURE_ERROR_LIMIT) {
        indicator.setError(handCamera.lastError || L('خواندن تصویر دوربین ممکن نشد.', 'Could not read the AR camera image.'));
        log(`hand camera error: ${handCamera.lastError || 'unknown'}`);
      }
      return;
    }

    captureErrors = 0;
    sawCameraFrame = true;
    lastFrameAspect = frameData.height > 0 ? frameData.width / frameData.height : 1;
    lastDetect = ts;
    detector.detect(frameData, ts);
  });

  app.onTick((ts) => {
    if (!enabled) return;
    indicator.tick(ts);
    if (holdingDropout && lastHandAt > -Infinity && ts - lastHandAt > DROPOUT_HOLD_MS) {
      clearCursor({ cancelGrabSelection: true });
    }
  });

  app.onVisibilityChange((hidden) => {
    if (hidden) {
      indicator.clearHand();
      clearCursor({ cancelGrabSelection: true });
    }
  });

  return {
    indicator,
    detector,
    handCamera,
    pointer,
    setEnabled,
    setActivator,
    setDebugVisible,
    getSelectionTelemetry,
    get activator() { return activator; },
    get enabled() { return enabled; },
    get active() { return enabled && sessionActive && cameraAccess; }
  };
}
