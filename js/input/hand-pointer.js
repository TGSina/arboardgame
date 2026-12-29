// Pure hand/gaze pointer state machine: adaptive smoothing, square hysteresis,
// pinch grab-and-drop, pinch-tap, and dwell activation. Zero DOM/THREE dependencies.
import { handScale } from './hand-gesture.js';

const dist2D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Normalized thumb-tip (4) to index-tip (8) distance relative to palm scale. */
export function pinchRatio(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) return Infinity;
  const thumb = landmarks[4];
  const index = landmarks[8];
  if (!thumb || !index || !Number.isFinite(thumb.x) || !Number.isFinite(thumb.y)
      || !Number.isFinite(index.x) || !Number.isFinite(index.y)) {
    return Infinity;
  }
  return dist2D(thumb, index) / handScale(landmarks);
}

/**
 * Picks the active pointer point in normalized camera coordinates:
 * pinch midpoint when pinching closely, index fingertip otherwise.
 */
export function pointerPoint(landmarks, { pinching = false } = {}) {
  if (!Array.isArray(landmarks) || landmarks.length < 9) return null;
  const index = landmarks[8];
  const thumb = landmarks[4];
  if (pinching && thumb && Number.isFinite(thumb.x) && Number.isFinite(thumb.y)) {
    return { x: (thumb.x + index.x) * 0.5, y: (thumb.y + index.y) * 0.5 };
  }
  if (!index || !Number.isFinite(index.x) || !Number.isFinite(index.y)) return null;
  return { x: index.x, y: index.y };
}

/** Maps continuous board coordinates (0..8, 0..8) to a square with edge hysteresis. */
export function resolveSquareWithHysteresis(colFloat, rowFloat, previousSquare, margin = 0.14) {
  if (!Number.isFinite(colFloat) || !Number.isFinite(rowFloat)) return null;
  if (colFloat < -margin || colFloat >= 8 + margin || rowFloat < -margin || rowFloat >= 8 + margin) {
    return null;
  }
  if (previousSquare && typeof previousSquare === 'string' && previousSquare.length === 2) {
    const prevCol = previousSquare.charCodeAt(0) - 97;
    const prevRow = 8 - Number(previousSquare[1]);
    if (prevCol >= 0 && prevCol < 8 && prevRow >= 0 && prevRow < 8) {
      if (colFloat >= prevCol - margin && colFloat <= prevCol + 1 + margin
          && rowFloat >= prevRow - margin && rowFloat <= prevRow + 1 + margin) {
        return previousSquare;
      }
    }
  }
  if (colFloat < 0 || colFloat >= 8 || rowFloat < 0 || rowFloat >= 8) return null;
  const col = Math.floor(colFloat);
  const row = Math.floor(rowFloat);
  return `${String.fromCharCode(97 + col)}${8 - row}`;
}

export function createHandPointer({
  dwellMs = 800,
  cooldownMs = 450,
  pinchEnter = 0.42,
  pinchExit = 0.56,
  smoothMin = 0.24,
  smoothMax = 0.68,
  hysteresisMargin = 0.14
} = {}) {
  let smoothX = null;
  let smoothY = null;
  let hoverSquare = null;
  let pinching = false;
  let grabbing = false;
  let grabSquare = null;
  let dwellSquare = null;
  let dwellStart = 0;
  let cooldownUntil = 0;

  function resetSmoothing() {
    smoothX = null;
    smoothY = null;
  }

  function reset() {
    resetSmoothing();
    hoverSquare = null;
    pinching = false;
    grabbing = false;
    grabSquare = null;
    dwellSquare = null;
    dwellStart = 0;
    cooldownUntil = 0;
  }

  function smoothPoint(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (smoothX === null || smoothY === null) {
      smoothX = x;
      smoothY = y;
      return { x: smoothX, y: smoothY };
    }
    const delta = Math.hypot(x - smoothX, y - smoothY);
    // Reset smoothing immediately if the hand jumped significantly (e.g. re-acquired).
    if (delta > 0.35) {
      smoothX = x;
      smoothY = y;
      return { x: smoothX, y: smoothY };
    }
    const t = Math.min(1, Math.max(0, (delta - 0.01) / 0.12));
    const alpha = smoothMin + (smoothMax - smoothMin) * t;
    smoothX += (x - smoothX) * alpha;
    smoothY += (y - smoothY) * alpha;
    return { x: smoothX, y: smoothY };
  }

  /**
   * Starts a visual grab when the caller confirms the pinched square is selectable.
   * Must be called in response to action === 'pinch-down'.
   */
  function beginGrab(square) {
    if (!square) return;
    grabbing = true;
    grabSquare = square;
  }

  function cancelGrab() {
    grabbing = false;
    grabSquare = null;
  }

  /**
   * Advances pointer state by one sample.
   * @param {{
   *   square?: string|null,
   *   colFloat?: number|null,
   *   rowFloat?: number|null,
   *   pinchValue?: number,
   *   pinchActive?: boolean,
   *   allowDwell?: boolean,
   *   timestamp?: number
   * }} sample
   */
  function update({
    square = null,
    colFloat = null,
    rowFloat = null,
    pinchValue = Infinity,
    pinchActive = null,
    allowDwell = false,
    timestamp = 0
  } = {}) {
    const nextSquare = colFloat !== null && rowFloat !== null
      ? resolveSquareWithHysteresis(colFloat, rowFloat, hoverSquare, hysteresisMargin)
      : square;
    hoverSquare = nextSquare;

    const wasPinching = pinching;
    if (pinchActive !== null) {
      pinching = Boolean(pinchActive);
    } else if (Number.isFinite(pinchValue)) {
      pinching = wasPinching ? pinchValue < pinchExit : pinchValue < pinchEnter;
    } else {
      pinching = false;
    }

    let action = null;
    let from = null;
    let to = null;
    let dwellProgress = 0;
    const inCooldown = timestamp < cooldownUntil;

    if (!wasPinching && pinching && !inCooldown && nextSquare) {
      action = 'pinch-down';
      to = nextSquare;
      dwellSquare = null;
      cooldownUntil = timestamp + 160;
    } else if (wasPinching && !pinching) {
      if (grabbing) {
        from = grabSquare;
        to = nextSquare;
        action = nextSquare && nextSquare !== grabSquare ? 'drop' : 'release-same';
        grabbing = false;
        grabSquare = null;
        cooldownUntil = timestamp + cooldownMs;
      }
      dwellSquare = null;
    }

    if (!action && allowDwell && !pinching && !grabbing && !inCooldown && nextSquare) {
      if (dwellSquare !== nextSquare) {
        dwellSquare = nextSquare;
        dwellStart = timestamp;
        dwellProgress = 0;
      } else {
        dwellProgress = Math.min(1, Math.max(0, (timestamp - dwellStart) / dwellMs));
        if (dwellProgress >= 1) {
          action = 'dwell';
          to = nextSquare;
          dwellSquare = null;
          dwellStart = 0;
          dwellProgress = 0;
          cooldownUntil = timestamp + cooldownMs;
        }
      }
    } else if (!allowDwell || pinching || !nextSquare || inCooldown) {
      dwellSquare = null;
    }

    return {
      square: nextSquare,
      pinching,
      grabbing,
      grabSquare,
      dwellProgress,
      action,
      from,
      to
    };
  }

  return {
    smoothPoint,
    resetSmoothing,
    update,
    beginGrab,
    cancelGrab,
    reset,
    get hoverSquare() { return hoverSquare; },
    get pinching() { return pinching; },
    get grabbing() { return grabbing; },
    get grabSquare() { return grabSquare; }
  };
}
