// M8.1 hand-test orchestration. This module only observes the XR camera and
// paints a visible indicator; it has no reference to the game, board, or pieces.
import { HAND_CAPTURE_MAX_EDGE, HAND_DETECT_INTERVAL_MS } from '../config.js';
import { createHandDetector } from './hand-detector.js';
import { createHandCamera } from '../xr/hand-camera.js';
import { createHandIndicator } from '../ui/hand-indicator.js';

const CAMERA_WAIT_MS = 2500;
const CAPTURE_ERROR_LIMIT = 3;

/**
 * @param {{
 *   app: ReturnType<import('../xr/session.js').createXRSession>,
 *   elements: {canvas: HTMLCanvasElement, chip: HTMLElement, icon: HTMLElement,
 *              title: HTMLElement, detail: HTMLElement},
 *   log?: (message: string) => void,
 *   delegate?: 'CPU'|'GPU'
 * }} options
 */
export function createHandMode({ app, elements, log = () => {}, delegate = 'CPU' }) {
  const indicator = createHandIndicator(elements);
  const handCamera = createHandCamera({ renderer: app.renderer, maxEdge: HAND_CAPTURE_MAX_EDGE });
  let sessionActive = false;
  let cameraAccess = false;
  let lastDetect = -Infinity;
  let firstFrameAt = 0;
  let sawCameraFrame = false;
  let captureErrors = 0;
  let waitingReported = false;

  const detector = createHandDetector({
    delegate,
    onReady({ delegate: activeDelegate, loadMs }) {
      log(`hand detector ready (${activeDelegate}, ${Math.round(loadMs)}ms)`);
      if (!sessionActive) return;
      indicator.setReady();
    },
    onResult({ hands }) {
      if (!sessionActive) return;
      if (hands.length > 0) indicator.setHand(hands[0]);
      else indicator.clearHand();
    },
    onError(message) {
      log(`hand detector error: ${message}`);
      if (sessionActive) indicator.setError(message);
    }
  });

  // The flag is explicit, so warm the local detector while the user is still on
  // the landing screen; entering AR then only has to wait for the camera.
  setTimeout(() => {
    detector.load().catch(() => {
      // The visible chip reports a retryable failure after AR starts.
    });
  }, 800);

  function setUnavailable(message) {
    indicator.setUnavailable(message);
    log(`hand test unavailable: ${message}`);
  }

  app.onSessionStart(() => {
    sessionActive = true;
    sawCameraFrame = false;
    firstFrameAt = 0;
    waitingReported = false;
    captureErrors = 0;
    lastDetect = -Infinity;
    indicator.show();

    const session = app.session;
    cameraAccess = Boolean(session?.enabledFeatures?.includes('camera-access'));
    if (!cameraAccess) {
      setUnavailable('Camera access was not granted in this AR session.');
      return;
    }
    if (typeof app.renderer.xr.getCameraTexture !== 'function') {
      setUnavailable('This browser does not expose the XR camera image.');
      return;
    }

    indicator.setStatus('loading', 'Hand test', 'Loading the on-device hand detector…');
    detector.load()
      .then(() => {
        if (sessionActive && detector.ready) indicator.setReady();
      })
      .catch(() => {
        // onError already updated the visible chip; swallow the rejection here.
      });
  });

  app.onSessionEnd(() => {
    sessionActive = false;
    cameraAccess = false;
    indicator.hide();
    indicator.reset();
  });

  app.onXRFrame((ts, frame, refSpace) => {
    if (!sessionActive || !cameraAccess || !detector.ready || document.hidden) return;
    if (!sawCameraFrame) firstFrameAt = firstFrameAt || ts;
    if (ts - lastDetect < HAND_DETECT_INTERVAL_MS) return;

    const pose = frame.getViewerPose(refSpace);
    const xrCamera = pose?.views?.[0]?.camera;
    if (!xrCamera) return;

    const texture = app.renderer.xr.getCameraTexture(xrCamera);
    if (!texture) {
      if (!waitingReported && firstFrameAt && ts - firstFrameAt > CAMERA_WAIT_MS) {
        waitingReported = true;
        indicator.setStatus('loading', 'Hand test', 'Waiting for the AR camera image…');
        log('hand test: camera-access is on but the camera image is still unavailable');
      }
      return;
    }

    const frameData = handCamera.capture(texture, xrCamera.width, xrCamera.height);
    if (!frameData) {
      captureErrors++;
      if (captureErrors === CAPTURE_ERROR_LIMIT) {
        indicator.setError(handCamera.lastError || 'Could not read the AR camera image.');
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
    indicator.tick(ts);
  });

  app.onVisibilityChange((hidden) => {
    if (hidden) indicator.clearHand();
  });

  return {
    // Exposed for the debug HUD and future M8 steps; gameplay never uses this.
    indicator,
    detector,
    handCamera,
    get active() { return sessionActive && cameraAccess; }
  };
}
