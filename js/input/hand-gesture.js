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

/** Wrist-to-middle-knuckle distance, used to make thresholds size independent. */
export function handScale(landmarks) {
  return Math.max(1e-6, distance(landmarks[0], landmarks[9]));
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
