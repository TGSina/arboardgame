// Pure hand-landmark geometry and gesture naming for the M8.1 hand test.
// No DOM, no THREE, no MediaPipe: safe to unit test in Node.
//
// MediaPipe landmark indices (21 per hand):
//  0 wrist
//  1-4 thumb (CMC, MCP, IP, tip)
//  5-8 index (MCP, PIP, DIP, tip)
//  9-12 middle
//  13-16 ring
//  17-20 pinky
// Coordinates are normalized image coordinates: x right, y down, both 0..1.

export const HAND_CONNECTIONS = Object.freeze([
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
]);

export const FINGER_TIPS = Object.freeze([4, 8, 12, 16, 20]);

const FINGERS = Object.freeze({
  thumb: { tip: 4, ip: 3 },
  index: { tip: 8, pip: 6 },
  middle: { tip: 12, pip: 10 },
  ring: { tip: 16, pip: 14 },
  pinky: { tip: 20, pip: 18 }
});

const GESTURE_LABELS = Object.freeze({
  'open-palm': 'Open palm',
  'open-hand': 'Open hand',
  fist: 'Fist',
  point: 'Pointing',
  victory: 'Victory',
  pinch: 'Pinch',
  'thumb-up': 'Thumb up',
  '1-finger': 'One finger',
  '2-fingers': 'Two fingers',
  '3-fingers': 'Three fingers',
  '4-fingers': 'Four fingers'
});

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const hasZ = (p) => Number.isFinite(p?.z);

function hasValidPoint(p) {
  return Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y));
}

function toMetric(p, { aspect = 1, useZ = false } = {}) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return {
    x: p.x * safeAspect,
    y: p.y,
    z: useZ && hasZ(p) ? p.z * safeAspect : 0
  };
}

function distMetric(a, b, opts) {
  const pa = toMetric(a, opts);
  const pb = toMetric(b, opts);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y, pa.z - pb.z);
}

function jointCosine(a, b, c, opts) {
  const pa = toMetric(a, opts);
  const pb = toMetric(b, opts);
  const pc = toMetric(c, opts);
  const v1x = pb.x - pa.x;
  const v1y = pb.y - pa.y;
  const v1z = pb.z - pa.z;
  const v2x = pc.x - pb.x;
  const v2y = pc.y - pb.y;
  const v2z = pc.z - pb.z;
  const len1 = Math.hypot(v1x, v1y, v1z);
  const len2 = Math.hypot(v2x, v2y, v2z);
  if (len1 < 1e-6 || len2 < 1e-6) return -1;
  return (v1x * v2x + v1y * v2y + v1z * v2z) / (len1 * len2);
}

function canUseZ(landmarks, indices) {
  return indices.every((idx) => hasZ(landmarks[idx]));
}

/** Wrist-to-middle-knuckle distance, used to make thresholds size independent. */
export function handScale(landmarks) {
  return Math.max(1e-6, distance(landmarks[0], landmarks[9]));
}

/**
 * Dedicated 3D/aspect-aware index-finger pointing matcher for index-dwell mode.
 * Evaluates index straightness (joint cosines) and dominance over middle/ring/pinky,
 * so pointing toward the board (foreshortened in 2D) or resting the thumb near the
 * index tip in 2D projection never cancels pointing.
 * @returns {{active:boolean, confidence:number, point:{x:number,y:number}|null, reason:string, useZ:boolean}}
 */
export function matchIndexPoint(landmarks, { aspect = 1, useZ = true } = {}) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) {
    return { active: false, confidence: 0, point: null, reason: 'invalid', useZ: false };
  }
  const required = [0, 5, 6, 7, 8, 9, 10, 12, 13, 14, 16, 17, 18, 20];
  if (!required.every((idx) => hasValidPoint(landmarks[idx]))) {
    return { active: false, confidence: 0, point: null, reason: 'invalid', useZ: false };
  }

  const effectiveUseZ = Boolean(useZ && canUseZ(landmarks, required));
  const opts = { aspect, useZ: effectiveUseZ };
  const wrist = landmarks[0];
  const scale = Math.max(1e-6, distMetric(wrist, landmarks[9], opts));

  const indexMcp = landmarks[5];
  const indexPip = landmarks[6];
  const indexDip = landmarks[7];
  const indexTip = landmarks[8];
  const tipDist = distMetric(indexTip, wrist, opts);
  const pipDist = distMetric(indexPip, wrist, opts);
  const mcpDist = distMetric(indexMcp, wrist, opts);
  const indexReach = distMetric(indexTip, indexMcp, opts) / scale;

  // Joint straightness stays high even when pointing toward the camera/board.
  const pipStraight = jointCosine(indexMcp, indexPip, indexTip, opts);
  const dipStraight = jointCosine(indexPip, indexDip, indexTip, opts);
  const indexStraight = pipStraight >= 0.45 && dipStraight >= 0.35;
  const indexExtended = tipDist > pipDist * 1.06 && tipDist > mcpDist * 1.18 && indexReach > 0.38;

  if (!indexExtended || !indexStraight) {
    return {
      active: false,
      confidence: 0,
      point: { x: indexTip.x, y: indexTip.y },
      reason: indexReach <= 0.38 ? 'fist' : 'curled',
      useZ: effectiveUseZ
    };
  }

  // Middle, ring, and pinky must be curled or clearly shorter than the index finger.
  // Thumb is intentionally ignored so a relaxed or slightly tucked thumb never fights pointing.
  const otherSpecs = [
    { mcp: 9, pip: 10, tip: 12 },
    { mcp: 13, pip: 14, tip: 16 },
    { mcp: 17, pip: 18, tip: 20 }
  ];
  for (const spec of otherSpecs) {
    const oTipDist = distMetric(landmarks[spec.tip], wrist, opts);
    const oPipDist = distMetric(landmarks[spec.pip], wrist, opts);
    const oStraight = jointCosine(landmarks[spec.mcp], landmarks[spec.pip], landmarks[spec.tip], opts);
    const oExtended = oTipDist > oPipDist * 1.16 && oStraight > 0.55;
    if (oExtended && oTipDist >= tipDist * 0.92) {
      return {
        active: false,
        confidence: 0,
        point: { x: indexTip.x, y: indexTip.y },
        reason: 'multi-finger',
        useZ: effectiveUseZ
      };
    }
    if (oTipDist > tipDist * 1.02) {
      return {
        active: false,
        confidence: 0,
        point: { x: indexTip.x, y: indexTip.y },
        reason: 'multi-finger',
        useZ: effectiveUseZ
      };
    }
  }

  const straightScore = Math.min(1, Math.max(0, (pipStraight - 0.35) / 0.65));
  const reachScore = Math.min(1, Math.max(0, (indexReach - 0.38) / 0.62));
  return {
    active: true,
    confidence: Math.min(1, straightScore * 0.55 + reachScore * 0.45),
    point: { x: indexTip.x, y: indexTip.y },
    reason: 'ok',
    useZ: effectiveUseZ
  };
}

/**
 * Dedicated aspect-aware pinch matcher for pinch grab-and-drop mode.
 * Separates thumb-index contact from closed fists so curling all fingers never
 * triggers an accidental pinch grab. Uses 2D aspect correction by default on
 * monocular phone frames (useZ: false) where depth spikes during tip occlusion;
 * callers with true 3D tracking may pass useZ: true.
 * @returns {{active:boolean, ratio:number, notFist:boolean, point:{x:number,y:number}|null, reason:string, useZ:boolean}}
 */
export function matchPinch(landmarks, {
  aspect = 1,
  useZ = false,
  wasPinching = false,
  enter = 0.45,
  exit = 0.62
} = {}) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) {
    return { active: false, ratio: Infinity, notFist: false, point: null, reason: 'invalid', useZ: false };
  }
  const required = [0, 3, 4, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 20];
  if (!required.every((idx) => hasValidPoint(landmarks[idx]))) {
    return { active: false, ratio: Infinity, notFist: false, point: null, reason: 'invalid', useZ: false };
  }

  const effectiveUseZ = Boolean(useZ && canUseZ(landmarks, [0, 4, 8, 9]));
  const opts = { aspect, useZ: effectiveUseZ };
  const wrist = landmarks[0];
  const scale = Math.max(1e-6, distMetric(wrist, landmarks[9], opts));
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const indexPip = landmarks[6];
  const indexTip = landmarks[8];

  const ratio = distMetric(thumbTip, indexTip, opts) / scale;
  const thumbAwayFromWrist = distMetric(thumbTip, wrist, opts) > 0.52 * scale;
  const indexPastMcp = distMetric(indexTip, wrist, opts) > distMetric(indexMcp, wrist, opts) * 1.12;
  const indexExtended = distMetric(indexTip, wrist, opts) > distMetric(indexPip, wrist, opts) * 1.08;
  const othersOpen = (
    distMetric(landmarks[12], wrist, opts) > distMetric(landmarks[10], wrist, opts) * 1.12
    || distMetric(landmarks[16], wrist, opts) > distMetric(landmarks[14], wrist, opts) * 1.12
    || distMetric(landmarks[20], wrist, opts) > distMetric(landmarks[18], wrist, opts) * 1.12
  );
  // In a closed or loose fist, middle/ring/pinky are curled and the index tip folds back
  // behind its PIP. Accept curled-other O-pinches only when thumb and index tips are in
  // tight contact past the knuckle, so a loose fist with thumb near the index stays 'fist'.
  const tightContact = ratio < Math.min(0.28, enter * 0.65);
  const notFist = othersOpen
    || (indexPastMcp && indexExtended)
    || (tightContact && indexPastMcp && thumbAwayFromWrist);
  const active = wasPinching
    ? (ratio < exit && (othersOpen || indexPastMcp || ratio < enter * 0.85))
    : (notFist && ratio < enter);

  const point = active
    ? { x: (thumbTip.x + indexTip.x) * 0.5, y: (thumbTip.y + indexTip.y) * 0.5 }
    : { x: indexTip.x, y: indexTip.y };

  let reason = 'open';
  if (active) reason = 'pinch';
  else if (!notFist && ratio < enter) reason = 'fist';

  return { active, ratio, notFist, point, reason, useZ: effectiveUseZ };
}

/** Returns a boolean per finger, in the order thumb, index, middle, ring, pinky. */
export function detectFingers(landmarks) {
  const wrist = landmarks[0];
  const scale = handScale(landmarks);
  const fingers = {};

  for (const [name, joints] of Object.entries(FINGERS)) {
    if (name === 'thumb') {
      // The thumb folds across the index base in a fist, so compare its tip
      // against the index MCP as well as the wrist.
      const indexMcp = landmarks[5];
      const tip = landmarks[joints.tip];
      const ip = landmarks[joints.ip];
      const awayFromIndex = distance(tip, indexMcp) > distance(ip, indexMcp) * 1.15;
      const awayFromWrist = distance(tip, wrist) > 0.55 * scale;
      fingers[name] = awayFromIndex && awayFromWrist;
      continue;
    }

    const tip = landmarks[joints.tip];
    const pip = landmarks[joints.pip];
    // A straight finger's tip is clearly farther from the wrist than its PIP
    // joint; curling the finger brings the tip back toward the palm.
    fingers[name] = distance(tip, wrist) > distance(pip, wrist) * 1.12;
  }

  return fingers;
}

/** Average of wrist and the four knuckles: a stable point to put a halo/label on. */
export function palmCenter(landmarks) {
  const ids = [0, 5, 9, 13, 17];
  let x = 0;
  let y = 0;
  for (const id of ids) {
    x += landmarks[id].x;
    y += landmarks[id].y;
  }
  return { x: x / ids.length, y: y / ids.length };
}

export function gestureLabel(gesture) {
  return GESTURE_LABELS[gesture] ?? 'Hand';
}

/** Returns true when a classified hand is in a pointing pose (allows relaxed/out thumb). */
export function isPointingPose(hand) {
  if (!hand) return false;
  if (hand.gesture === 'point') return true;
  if (hand.pinch) return false;
  const f = hand.fingers;
  return Boolean(f?.index && !f.middle && !f.ring && !f.pinky);
}

/**
 * Classifies one MediaPipe hand into a small, deliberately simple gesture set.
 * Accepts both classic open-finger pinches and curved "O" pinches while keeping fists distinct.
 * @param {Array<{x:number,y:number,z?:number}>} landmarks 21 normalized landmarks.
 * @returns {{gesture:string,label:string,fingersUp:number,fingers:Object,pinch:boolean,scale:number,palm:{x:number,y:number}}|null}
 */
export function classifyHand(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) return null;
  for (const point of landmarks) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  }

  const fingers = detectFingers(landmarks);
  const scale = handScale(landmarks);
  const pinchDistance = distance(landmarks[4], landmarks[8]) / scale;
  const othersOpen = fingers.middle || fingers.ring || fingers.pinky;
  // Compare index tip against its own knuckle (MCP) rather than a fraction of palm scale
  // so closed fists (where the curled tip still sits ~0.8x scale from the wrist) stay 'fist'.
  const indexPastMcp = distance(landmarks[8], landmarks[0]) > distance(landmarks[5], landmarks[0]) * 1.12;
  const pinch = pinchDistance < 0.42 && (
    (fingers.thumb && fingers.index)
    || (pinchDistance < 0.36 && (othersOpen || indexPastMcp))
  );
  const extended = [fingers.thumb, fingers.index, fingers.middle, fingers.ring, fingers.pinky];
  const fingersUp = extended.filter(Boolean).length;

  let gesture;
  if (pinch) {
    gesture = 'pinch';
  } else if (fingersUp === 0) {
    gesture = 'fist';
  } else if (fingersUp === 5) {
    gesture = 'open-palm';
  } else if (fingers.index && fingers.middle && !fingers.ring && !fingers.pinky && !fingers.thumb) {
    gesture = 'victory';
  } else if (fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky && !fingers.thumb) {
    gesture = 'point';
  } else if (fingers.thumb && !fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) {
    gesture = 'thumb-up';
  } else if (fingersUp === 4) {
    gesture = 'open-hand';
  } else {
    gesture = `${fingersUp}-finger${fingersUp === 1 ? '' : 's'}`;
  }

  return {
    gesture,
    label: gestureLabel(gesture),
    fingersUp,
    fingers,
    pinch,
    scale,
    palm: palmCenter(landmarks)
  };
}
