// Android Chrome M8 hand-gesture mode: captures the on-device XR camera texture,
// detects 21 hand landmarks locally via MediaPipe, renders a softened screen-space
// skeleton + bilingual status chip, and drives the 3D foreground HandCursor +
// chess piece selection/grab-and-drop/dwell via HandPointer. Touch always stays active.
import * as THREE from 'three';
import { HAND_CAPTURE_MAX_EDGE, HAND_DETECT_INTERVAL_MS } from '../config.js';
import { createHandDetector } from './hand-detector.js';
import { isPointingPose } from './hand-gesture.js';
import {
  createHandPointer,
  DROPOUT_HOLD_MS,
  pinchRatio,
  pointerPoint
} from './hand-pointer.js';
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
  log = () => {},
  delegate = 'CPU'
}) {
  const indicator = createHandIndicator(elements);
  const handCamera = createHandCamera({ renderer: app.renderer, maxEdge: HAND_CAPTURE_MAX_EDGE });
  const pointer = createHandPointer({ dwellMs: 800, cooldownMs: 450 });
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const localPoint = new THREE.Vector3();

  let enabled = Boolean(initialEnabled);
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

  function handlePointerAction(result, timestamp) {
    const { action, from, to } = result;
    if (!action || !interaction) return;
    if (animator?.busy) {
      if (action === 'pinch-down') pointer.deferPinchDown();
      return;
    }
    const isMiss = (beforeSel, ok) => (
      (!beforeSel && !ok)
      || (ok && typeof ok === 'object' && ok.ok === false && ok.reason !== 'promotion-required')
    );
    if (action === 'pinch-down' && to) {
      lastPinchDownAt = timestamp;
      if (!interaction.selectedSquare && interaction.canSelectPiece?.(to)) {
        interaction.tapPiece(to);
        pointer.beginGrab(to);
        log(`hand pinch-down grab ${to} (r=${lastRatio.toFixed(2)})`);
      } else {
        const piece = interaction.pieceAt?.(to);
        const beforeSel = interaction.selectedSquare;
        const ok = piece ? interaction.tapPiece(to) : interaction.tapSquare(to);
        if (isMiss(beforeSel, ok)) {
          missUntil = timestamp + MISS_FLASH_MS;
          log(`hand pinch miss ${to} (r=${lastRatio.toFixed(2)})`);
        } else {
          log(`hand pinch-down tap ${to} (r=${lastRatio.toFixed(2)})`);
        }
      }
    } else if (action === 'drop' && from && to) {
      const ok = interaction.tapSquare(to);
      if (isMiss(from, ok)) {
        missUntil = timestamp + MISS_FLASH_MS;
        log(`hand drop miss ${from}->${to}`);
      } else {
        log(`hand drop ${from}->${to}`);
      }
    } else if (action === 'release-same' && from) {
      log(`hand release-same ${from}`);
    } else if (action === 'dwell' && to) {
      const piece = interaction.pieceAt?.(to);
      const beforeSel = interaction.selectedSquare;
      const ok = piece ? interaction.tapPiece(to) : interaction.tapSquare(to);
      if (isMiss(beforeSel, ok)) {
        missUntil = timestamp + MISS_FLASH_MS;
        log(`hand dwell miss ${to}`);
      } else {
        log(`hand dwell ${to}`);
      }
    }
  }

  function clearCursor() {
    pointer.reset();
    holdingDropout = false;
    lastHandAt = -Infinity;
    lastPinchDownAt = -Infinity;
    lastSurfaceHitAt = -Infinity;
    lastSquare = null;
    lastSurfaceHit = false;
    lastDwellProgress = 0;
    missUntil = 0;
    handCursor?.hide();
    hints?.setHover?.(null);
  }

  function processHandForBoard(hand, timestamp) {
    indicator.setPlaying(placement?.state.phase === 'playing');
    if (isHardBlocked()) {
      clearCursor();
      return;
    }

    lastHandAt = timestamp;
    holdingDropout = false;
    lastGesture = hand.gesture ?? '';

    // Use pure 2D aspect-corrected ratio on 256px monocular phone frames: noisy MediaPipe z
    // depth spikes when thumb and index occlude each other during a real pinch. Also accept
    // classifyHand().pinch (already fist-safe) so chip label and pointer always agree.
    const ratio = pinchRatio(hand.landmarks, { aspect: lastFrameAspect, useZ: false });
    lastRatio = ratio;
    const pinchingNow = pointer.pinching;
    const pinchActive = pinchingNow
      ? (Boolean(hand.pinch) || ratio < pointer.pinchExit)
      : (Boolean(hand.pinch) || ratio < pointer.pinchEnter);
    const point = pointerPoint(hand.landmarks, { pinching: pinchingNow });
    if (!point) return;

    // Dampen smoothing while fingers converge into a pinch and right after pinch-down
    // so the tip-to-midpoint shift doesn't snap the cursor off the target square.
    const closingPinch = (!pinchingNow && ratio < pointer.pinchEnter * 1.28)
      || (timestamp - lastPinchDownAt < PINCH_STABILIZE_MS);
    const smoothed = pointer.smoothPoint(point.x, point.y, {
      maxAlpha: closingPinch ? 0.28 : 0.68
    });
    if (!smoothed) return;

    ndc.set(smoothed.x * 2 - 1, -(smoothed.y * 2 - 1));
    const xrCamera = app.renderer.xr.getCamera?.(app.camera);
    const viewCamera = xrCamera?.cameras?.[0] ?? app.camera;
    raycaster.setFromCamera(ndc, viewCamera);

    const surfaceHit = raycaster.intersectObject(content.surface, false)[0];
    const allowDwell = !animator?.busy && isPointingPose(hand);
    let result;

    if (surfaceHit) {
      content.boardRoot.worldToLocal(localPoint.copy(surfaceHit.point));
      const sq = localToSquare(localPoint.x, localPoint.z);
      const square = sq ? colRowToSquare(sq.col, sq.row) : null;
      const colFloat = localPoint.x / SQUARE + 4;
      const rowFloat = localPoint.z / SQUARE + 4;

      lastSurfaceHit = true;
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
      const inSurfaceGrace = offBoardMs <= SURFACE_GRACE_MS;
      const keepGrabAlive = pointer.grabbing && offBoardMs <= GRAB_OFF_BOARD_GRACE_MS;
      if (pointer.grabbing && !keepGrabAlive) {
        // Cancel stale grabs when the hand leaves the board for too long so opening
        // fingers in mid-air cannot drop a piece onto the last square crossed.
        pointer.cancelGrab();
      }
      const effectiveSquare = inSurfaceGrace || keepGrabAlive ? lastSquare : null;

      result = pointer.update({
        square: effectiveSquare,
        pinchValue: ratio,
        pinchActive,
        allowDwell: inSurfaceGrace ? allowDwell : false,
        timestamp
      });

      if (!inSurfaceGrace && !keepGrabAlive) {
        lastDwellProgress = result.dwellProgress;
        handCursor?.hide();
        hints?.setHover?.(null);
        handlePointerAction(result, timestamp);
        return;
      }
    }

    lastDwellProgress = result.dwellProgress;
    hints?.setHover?.(result.square);
    handCursor?.show({
      localX: lastLocalX,
      localZ: lastLocalZ,
      grabbing: result.grabbing,
      pinching: result.pinching,
      dwellProgress: result.dwellProgress,
      showOrb: true,
      miss: timestamp < missUntil
    });
    handlePointerAction(result, timestamp);
  }

  const detector = createHandDetector({
    delegate,
    onReady({ delegate: activeDelegate, loadMs }) {
      log(`hand detector ready (${activeDelegate}, ${Math.round(loadMs)}ms)`);
      if (!sessionActive || !enabled || !cameraAccess) return;
      indicator.setReady();
    },
    onResult({ hands, timestamp }) {
      if (!sessionActive || !enabled) return;
      if (hands.length > 0) {
        indicator.setHand(hands[0]);
        processHandForBoard(hands[0], timestamp);
      } else {
        indicator.clearHand();
        if (lastHandAt > -Infinity && timestamp - lastHandAt <= DROPOUT_HOLD_MS) {
          holdingDropout = true;
          return;
        }
        clearCursor();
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
      indicator.setStatus('loading', L('تشخیص دست', 'Hand control'), L('در حال بارگذاری مدل تشخیص دست روی دستگاه…', 'Loading the on-device hand detector…'));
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
      clearCursor();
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

  function getSelectionTelemetry() {
    return {
      mode: 'hand',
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
    clearCursor();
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
        indicator.setStatus('loading', L('تشخیص دست', 'Hand control'), L('در انتظار تصویر دوربین واقعیت افزوده…', 'Waiting for the AR camera image…'));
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
      clearCursor();
    }
  });

  app.onVisibilityChange((hidden) => {
    if (hidden) {
      indicator.clearHand();
      clearCursor();
    }
  });

  return {
    indicator,
    detector,
    handCamera,
    pointer,
    setEnabled,
    getSelectionTelemetry,
    get enabled() { return enabled; },
    get active() { return enabled && sessionActive && cameraAccess; }
  };
}
