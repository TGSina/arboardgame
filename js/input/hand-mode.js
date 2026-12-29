// Android Chrome M8 hand-gesture mode: captures the on-device XR camera texture,
// detects 21 hand landmarks locally via MediaPipe, renders a softened screen-space
// skeleton + bilingual status chip, and drives the 3D foreground HandCursor +
// chess piece selection/grab-and-drop/dwell via HandPointer. Touch always stays active.
import * as THREE from 'three';
import { HAND_CAPTURE_MAX_EDGE, HAND_DETECT_INTERVAL_MS } from '../config.js';
import { createHandDetector } from './hand-detector.js';
import { createHandPointer, pinchRatio, pointerPoint } from './hand-pointer.js';
import { createHandCamera } from '../xr/hand-camera.js';
import { createHandIndicator } from '../ui/hand-indicator.js';
import { L } from '../ui/i18n.js';
import { colRowToSquare } from '../core/squares.js';
import { localToSquare, SQUARE } from '../view/board.js';

const CAMERA_WAIT_MS = 2500;
const CAPTURE_ERROR_LIMIT = 3;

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

  function canInteractWithBoard() {
    return Boolean(
      enabled
      && sessionActive
      && content?.surface
      && interaction
      && placement?.state.phase === 'playing'
      && !isBlocked()
      && !animator?.busy
      && !game?.status().over
    );
  }

  function handlePointerAction(result) {
    const { action, from, to } = result;
    if (!action || !interaction) return;
    if (action === 'pinch-down' && to) {
      if (!interaction.selectedSquare && interaction.canSelectPiece?.(to)) {
        interaction.tapPiece(to);
        pointer.beginGrab(to);
      } else {
        const piece = interaction.pieceAt?.(to);
        if (piece) interaction.tapPiece(to);
        else interaction.tapSquare(to);
      }
    } else if (action === 'drop' && from && to) {
      interaction.tapSquare(to);
    } else if (action === 'dwell' && to) {
      const piece = interaction.pieceAt?.(to);
      if (piece) interaction.tapPiece(to);
      else interaction.tapSquare(to);
    }
  }

  function clearCursor() {
    pointer.reset();
    handCursor?.hide();
    hints?.setHover?.(null);
  }

  function processHandForBoard(hand, timestamp) {
    indicator.setPlaying(placement?.state.phase === 'playing');
    if (!canInteractWithBoard()) {
      clearCursor();
      return;
    }

    const ratio = pinchRatio(hand.landmarks);
    const point = pointerPoint(hand.landmarks, { pinching: pointer.pinching || ratio < 0.42 });
    if (!point) {
      clearCursor();
      return;
    }

    const smoothed = pointer.smoothPoint(point.x, point.y);
    if (!smoothed) {
      clearCursor();
      return;
    }

    ndc.set(smoothed.x * 2 - 1, -(smoothed.y * 2 - 1));
    const xrCamera = app.renderer.xr.getCamera?.(app.camera);
    const viewCamera = xrCamera?.cameras?.[0] ?? app.camera;
    raycaster.setFromCamera(ndc, viewCamera);

    const surfaceHit = raycaster.intersectObject(content.surface, false)[0];
    if (!surfaceHit) {
      pointer.update({ square: null, pinchValue: ratio, allowDwell: false, timestamp });
      handCursor?.hide();
      hints?.setHover?.(null);
      return;
    }

    content.boardRoot.worldToLocal(localPoint.copy(surfaceHit.point));
    const sq = localToSquare(localPoint.x, localPoint.z);
    const square = sq ? colRowToSquare(sq.col, sq.row) : null;
    const colFloat = localPoint.x / SQUARE + 4;
    const rowFloat = localPoint.z / SQUARE + 4;

    const result = pointer.update({
      square,
      colFloat,
      rowFloat,
      pinchValue: ratio,
      allowDwell: hand.gesture === 'point',
      timestamp
    });

    hints?.setHover?.(result.square);
    handCursor?.show({
      localX: localPoint.x,
      localZ: localPoint.z,
      grabbing: result.grabbing,
      pinching: result.pinching,
      dwellProgress: result.dwellProgress,
      showOrb: true
    });
    handlePointerAction(result);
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
    lastDetect = ts;
    detector.detect(frameData, ts);
  });

  app.onTick((ts) => {
    if (enabled) indicator.tick(ts);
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
    get enabled() { return enabled; },
    get active() { return enabled && sessionActive && cameraAccess; }
  };
}
