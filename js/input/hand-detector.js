// Lazy, local-only MediaPipe Hand Landmarker wrapper for the M8.1 hand test.
// The 21 landmarks are classified by hand-gesture.js and never feed game input.
import { classifyHand } from './hand-gesture.js';

const BUNDLE_URL = new URL('../../lib/mediapipe/tasks-vision/vision_bundle.mjs', import.meta.url).href;
const WASM_URL = new URL('../../lib/mediapipe/tasks-vision/wasm', import.meta.url).href;
const MODEL_URL = new URL('../../lib/mediapipe/hand_landmarker.task', import.meta.url).href;

function describeError(error) {
  return error?.message || (typeof error === 'string' ? error : JSON.stringify(error)) || 'unknown error';
}

/**
 * @param {{
 *   delegate?: 'CPU'|'GPU',
 *   onReady?: (info: {delegate: string, loadMs: number}) => void,
 *   onResult?: (result: {hands: Array<object>, inferenceMs: number, timestamp: number}) => void,
 *   onError?: (message: string) => void
 * }} options
 */
export function createHandDetector({ delegate = 'CPU', onReady, onResult, onError } = {}) {
  let handLandmarker = null;
  let canvas = null;
  let context = null;
  let loadPromise = null;
  let lastTimestamp = 0;
  let lastError = '';
  let activeDelegate = delegate;
  let state = 'idle'; // idle | loading | ready | error

  function fail(error) {
    const message = describeError(error);
    if (message !== lastError) onError?.(message);
    lastError = message;
    state = 'error';
  }

  function load() {
    if (loadPromise) return loadPromise;
    state = 'loading';
    const started = performance.now();

    const run = async () => {
      const vision = await import(BUNDLE_URL);
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL);

      const create = (nextDelegate) => vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: nextDelegate },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      try {
        handLandmarker = await create(delegate);
      } catch (error) {
        // Some devices advertise the GPU delegate but fail to initialize it.
        if (delegate === 'GPU') {
          activeDelegate = 'CPU';
          handLandmarker = await create('CPU');
        } else {
          throw error;
        }
      }

      state = 'ready';
      lastError = '';
      onReady?.({ delegate: activeDelegate, loadMs: performance.now() - started });
    };

    loadPromise = run().catch((error) => {
      fail(error);
      // Allow a later AR session to retry after a transient load failure.
      loadPromise = null;
      throw error;
    });
    return loadPromise;
  }

  function ensureCanvas(width, height) {
    if (!canvas) {
      canvas = document.createElement('canvas');
      context = canvas.getContext('2d', { willReadFrequently: true });
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return Boolean(context);
  }

  /** Runs one synchronous detection. Returns the result or null on fallback/error. */
  function detect(frame, timestamp = performance.now()) {
    if (!handLandmarker || !frame?.data) return null;
    if (!ensureCanvas(frame.width, frame.height)) {
      fail(new Error('2D canvas is unavailable'));
      return null;
    }

    const nextTimestamp = Math.max(Math.floor(timestamp), lastTimestamp + 1);
    lastTimestamp = nextTimestamp;
    const started = performance.now();
    try {
      context.putImageData(new ImageData(frame.data, frame.width, frame.height), 0, 0);
      const raw = handLandmarker.detectForVideo(canvas, nextTimestamp);
      const hands = (raw.landmarks ?? []).map((landmarks, index) => {
        const classified = classifyHand(landmarks);
        const handedness = raw.handednesses?.[index]?.[0];
        return {
          landmarks: landmarks.map((point) => ({ x: point.x, y: point.y, z: point.z, visibility: point.visibility })),
          handedness: handedness?.categoryName ?? '',
          handednessScore: handedness?.score ?? 0,
          gesture: classified?.gesture ?? 'hand',
          label: classified?.label ?? 'Hand',
          fingersUp: classified?.fingersUp ?? 0,
          pinch: classified?.pinch ?? false,
          palm: classified?.palm ?? { x: 0.5, y: 0.5 }
        };
      });
      const result = {
        hands,
        inferenceMs: performance.now() - started,
        timestamp: nextTimestamp
      };
      state = 'ready';
      onResult?.(result);
      return result;
    } catch (error) {
      fail(error);
      return null;
    }
  }

  function dispose() {
    handLandmarker?.close?.();
    handLandmarker = null;
    canvas = null;
    context = null;
    loadPromise = null;
    state = 'idle';
  }

  return {
    load,
    detect,
    dispose,
    get state() { return state; },
    get ready() { return state === 'ready'; },
    get delegate() { return activeDelegate; },
    get lastError() { return lastError; }
  };
}
