// Pure hand/gaze pointer state machine: adaptive smoothing, square hysteresis,
// pinch grab-and-drop, pinch-tap, dwell with grace window, and drift-safe release.
// Zero DOM/THREE dependencies.
import { handScale } from './hand-gesture.js';

const hasZ = (p) => Number.isFinite(p?.z);

export const DEFAULT_PINCH_ENTER = 0.45;
export const DEFAULT_PINCH_EXIT = 0.62;
export const DROPOUT_HOLD_MS = 450;

/**
 * Normalized thumb-tip (4) to index-tip (8) distance relative to palm scale.
 * Uses 3D distance when all reference landmarks supply finite z coordinates
 * to reduce 2D foreshortening bias, falling back cleanly to 2D otherwise.
 */
export function pinchRatio(landmarks, { aspect = 1, useZ = true } = {}) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) return Infinity;
  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  const thumb = landmarks[4];
  const index = landmarks[8];
  if (!thumb || !index || !Number.isFinite(thumb.x) || !Number.isFinite(thumb.y)
      || !Number.isFinite(index.x) || !Number.isFinite(index.y)) {
    return Infinity;
  }
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const hasRef = wrist && middleMcp && Number.isFinite(wrist.x) && Number.isFinite(wrist.y)
    && Number.isFinite(middleMcp.x) && Number.isFinite(middleMcp.y);
  if (useZ && hasRef && hasZ(wrist) && hasZ(middleMcp) && hasZ(thumb) && hasZ(index)) {
    // MediaPipe normalizes x/z by image width and y by image height; multiply x/z by aspect
    // so portrait camera frames do not skew 3D pinch ratios.
    const scale3D = Math.max(1e-6, Math.hypot(
      (wrist.x - middleMcp.x) * safeAspect,
      wrist.y - middleMcp.y,
      (wrist.z - middleMcp.z) * safeAspect
    ));
    const dist3D = Math.hypot(
      (thumb.x - index.x) * safeAspect,
      thumb.y - index.y,
      (thumb.z - index.z) * safeAspect
    );
    return dist3D / scale3D;
  }
  const scale2D = hasRef
    ? Math.max(1e-6, Math.hypot((wrist.x - middleMcp.x) * safeAspect, wrist.y - middleMcp.y))
    : handScale(landmarks);
  return Math.hypot((thumb.x - index.x) * safeAspect, thumb.y - index.y) / scale2D;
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
  dwellGraceMs = 240,
  cooldownMs = 450,
  releaseSameCooldownMs = 120,
  pinchEnter = DEFAULT_PINCH_ENTER,
  pinchExit = DEFAULT_PINCH_EXIT,
  smoothMin = 0.24,
  smoothMax = 0.68,
  hysteresisMargin = 0.14
} = {}) {
  let smoothX = null;
  let smoothY = null;
  let hoverSquare = null;
  let pinching = false;
  let pendingPinchDown = false;
  let grabbing = false;
  let grabSquare = null;
  let lastStableGrabSquare = null;
  let dwellSquare = null;
  let dwellStart = 0;
  let dwellLostAt = null;
  let cooldownUntil = 0;
  let lastAction = null;
  let lastTarget = null;

  function resetSmoothing() {
    smoothX = null;
    smoothY = null;
  }

  function reset() {
    resetSmoothing();
    hoverSquare = null;
    pinching = false;
    pendingPinchDown = false;
    grabbing = false;
    grabSquare = null;
    lastStableGrabSquare = null;
    dwellSquare = null;
    dwellStart = 0;
    dwellLostAt = null;
    cooldownUntil = 0;
    lastAction = null;
    lastTarget = null;
  }

  function smoothPoint(x, y, { maxAlpha = smoothMax } = {}) {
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
    const upper = Math.max(smoothMin, maxAlpha);
    const alpha = smoothMin + (upper - smoothMin) * t;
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
    lastStableGrabSquare = square;
  }

  function cancelGrab() {
    grabbing = false;
    grabSquare = null;
    lastStableGrabSquare = null;
  }

  /** Re-arms a pinch-down edge that arrived while an animation was busy. */
  function deferPinchDown() {
    if (!pinching || grabbing) return;
    pendingPinchDown = true;
    cooldownUntil = 0;
  }

  function clearDwell() {
    dwellSquare = null;
    dwellStart = 0;
    dwellLostAt = null;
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

    if (!wasPinching && pinching) {
      if (!inCooldown && nextSquare) {
        action = 'pinch-down';
        to = nextSquare;
        pendingPinchDown = false;
        clearDwell();
        cooldownUntil = timestamp + 160;
      } else if (!nextSquare) {
        // Avoid pinch-before-hover deadlock: defer pinch-down until pointer enters a square.
        pendingPinchDown = true;
      }
    } else if (pinching && pendingPinchDown && !grabbing && !inCooldown && nextSquare) {
      action = 'pinch-down';
      to = nextSquare;
      pendingPinchDown = false;
      clearDwell();
      cooldownUntil = timestamp + 160;
    } else if (wasPinching && !pinching) {
      pendingPinchDown = false;
      if (grabbing) {
        from = grabSquare;
        // Prefer the last square held firmly before fingers started opening to avoid drift drops.
        const releaseSquare = nextSquare === grabSquare
          ? nextSquare
          : (lastStableGrabSquare ?? nextSquare);
        to = releaseSquare;
        if (releaseSquare && releaseSquare !== grabSquare) {
          action = 'drop';
          cooldownUntil = timestamp + cooldownMs;
        } else {
          action = 'release-same';
          cooldownUntil = timestamp + releaseSameCooldownMs;
        }
        grabbing = false;
        grabSquare = null;
        lastStableGrabSquare = null;
      }
      clearDwell();
    } else if (pinching && grabbing && nextSquare) {
      // Only update stable grab target when not already opening past pinchEnter so drift
      // during finger release does not trigger accidental drops.
      const opening = Number.isFinite(pinchValue) && pinchValue > pinchEnter;
      if (!opening) lastStableGrabSquare = nextSquare;
    }

    if (!action && allowDwell && !pinching && !grabbing && !inCooldown && nextSquare) {
      dwellLostAt = null;
      if (dwellSquare !== nextSquare) {
        dwellSquare = nextSquare;
        dwellStart = timestamp;
        dwellProgress = 0;
      } else {
        dwellProgress = Math.min(1, Math.max(0, (timestamp - dwellStart) / dwellMs));
        if (dwellProgress >= 1) {
          action = 'dwell';
          to = nextSquare;
          clearDwell();
          cooldownUntil = timestamp + cooldownMs;
        }
      }
    } else if (pinching || grabbing || inCooldown) {
      clearDwell();
    } else if (dwellSquare !== null) {
      // Grace window absorbs transient single-frame pose or surface-hit drops during dwell.
      if (dwellLostAt === null) dwellLostAt = timestamp;
      if (timestamp - dwellLostAt > dwellGraceMs) {
        clearDwell();
      } else if (dwellSquare === nextSquare) {
        dwellProgress = Math.min(1, Math.max(0, (timestamp - dwellStart) / dwellMs));
      }
    }

    if (action) {
      lastAction = action;
      lastTarget = to;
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
    deferPinchDown,
    reset,
    pinchEnter,
    pinchExit,
    get hoverSquare() { return hoverSquare; },
    get pinching() { return pinching; },
    get grabbing() { return grabbing; },
    get grabSquare() { return grabSquare; },
    get pendingPinchDown() { return pendingPinchDown; },
    get lastAction() { return lastAction; },
    get lastTarget() { return lastTarget; }
  };
}
