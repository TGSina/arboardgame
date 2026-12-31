import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HAND_CONNECTIONS,
  classifyHand,
  detectFingers,
  matchIndexPoint,
  matchPinch
} from '../js/input/hand-gesture.js';
import { formatHandDetail } from '../js/ui/hand-indicator.js';

// 21 normalized landmarks; x right, y down. Builds a recognisable hand shape
// by starting from an open palm and curling chosen fingers toward the wrist.
function hand({ extended = [true, true, true, true, true], pinch = false } = {}) {
  const points = [
    { x: 0.50, y: 0.90 }, // 0 wrist
    { x: 0.40, y: 0.82 }, { x: 0.35, y: 0.74 }, { x: 0.30, y: 0.66 }, { x: 0.25, y: 0.58 }, // thumb
    { x: 0.44, y: 0.70 }, { x: 0.42, y: 0.58 }, { x: 0.40, y: 0.48 }, { x: 0.38, y: 0.38 }, // index
    { x: 0.50, y: 0.70 }, { x: 0.50, y: 0.58 }, { x: 0.50, y: 0.48 }, { x: 0.50, y: 0.38 }, // middle
    { x: 0.56, y: 0.71 }, { x: 0.58, y: 0.60 }, { x: 0.60, y: 0.50 }, { x: 0.62, y: 0.40 }, // ring
    { x: 0.62, y: 0.74 }, { x: 0.66, y: 0.64 }, { x: 0.69, y: 0.56 }, { x: 0.72, y: 0.48 } // pinky
  ];

  const tips = [4, 8, 12, 16, 20];
  const curled = [
    { x: 0.47, y: 0.74 }, // thumb over the index base
    { x: 0.48, y: 0.78 },
    { x: 0.50, y: 0.78 },
    { x: 0.55, y: 0.79 },
    { x: 0.60, y: 0.80 }
  ];
  for (let i = 0; i < tips.length; i++) {
    if (!extended[i]) points[tips[i]] = curled[i];
  }

  if (pinch) {
    points[4] = { x: 0.45, y: 0.55 };
    points[3] = { x: 0.42, y: 0.62 };
    points[8] = { x: 0.45, y: 0.55 };
    points[7] = { x: 0.43, y: 0.62 };
    points[6] = { x: 0.42, y: 0.64 };
  }
  return points;
}

test('open palm classifies as five extended fingers', () => {
  const landmarks = hand();
  const fingers = detectFingers(landmarks);
  assert.deepEqual(fingers, {
    thumb: true, index: true, middle: true, ring: true, pinky: true
  });
  const result = classifyHand(landmarks);
  assert.equal(result.gesture, 'open-palm');
  assert.equal(result.label, 'Open palm');
  assert.equal(result.fingersUp, 5);
  assert.equal(result.pinch, false);
});

test('fist, point, victory, and pinch are distinguished', () => {
  assert.equal(classifyHand(hand({ extended: [false, false, false, false, false] })).gesture, 'fist');
  assert.equal(classifyHand(hand({ extended: [false, true, false, false, false] })).gesture, 'point');
  assert.equal(classifyHand(hand({ extended: [false, true, true, false, false] })).gesture, 'victory');
  const pinch = classifyHand(hand({ extended: [true, true, false, false, false], pinch: true }));
  assert.equal(pinch.gesture, 'pinch');
  assert.equal(pinch.label, 'Pinch');
});

test('palm center is a stable average of the wrist and knuckles', () => {
  const result = classifyHand(hand());
  assert.ok(result.palm.x > 0.4 && result.palm.x < 0.7);
  assert.ok(result.palm.y > 0.6 && result.palm.y < 0.9);
});

test('invalid or incomplete landmark arrays are rejected', () => {
  assert.equal(classifyHand(null), null);
  assert.equal(classifyHand([]), null);
  assert.equal(classifyHand(hand().slice(0, 20)), null);
  const broken = hand();
  broken[8] = { x: Number.NaN, y: 0.4 };
  assert.equal(classifyHand(broken), null);
});

test('every connection references an existing landmark', () => {
  for (const [from, to] of HAND_CONNECTIONS) {
    assert.ok(from >= 0 && from < 21);
    assert.ok(to >= 0 && to < 21);
  }
});

test('the visible chip detail names the gesture, finger count, and hand', () => {
  assert.equal(
    formatHandDetail({ label: 'Open palm', fingersUp: 5, handedness: 'Left' }),
    'Open palm — 5 fingers — left hand'
  );
  assert.equal(formatHandDetail({ label: 'Fist', fingersUp: 0, handedness: 'Right' }),
    'Fist — 0 fingers — right hand');
});

test('matchIndexPoint detects pointing with thumb near index tip and 3D foreshortening while rejecting fists and victory', () => {
  // Standard pointing pose with relaxed thumb sitting right next to index tip in 2D.
  const pointThumbNear = hand({ extended: [false, true, false, false, false] });
  pointThumbNear[4] = { x: 0.39, y: 0.40 };
  pointThumbNear[3] = { x: 0.40, y: 0.50 };
  const idxRes = matchIndexPoint(pointThumbNear, { aspect: 0.56, useZ: true });
  assert.equal(idxRes.active, true);
  assert.equal(idxRes.reason, 'ok');
  assert.ok(idxRes.confidence > 0.3);

  // Foreshortened 3D pointing straight toward the board: tiny 2D extension, clear 3D straightness in z.
  const foreshortened = hand({ extended: [false, false, false, false, false] }).map((p) => ({ ...p, z: 0 }));
  foreshortened[0] = { x: 0.50, y: 0.72, z: 0.12 };
  foreshortened[9] = { x: 0.50, y: 0.52, z: 0.04 };
  foreshortened[5] = { x: 0.45, y: 0.54, z: 0.04 };
  foreshortened[6] = { x: 0.45, y: 0.51, z: -0.04 };
  foreshortened[7] = { x: 0.45, y: 0.49, z: -0.11 };
  foreshortened[8] = { x: 0.45, y: 0.47, z: -0.18 };
  // Thumb overlaps index in 2D but not in 3D
  foreshortened[4] = { x: 0.45, y: 0.47, z: 0.02 };
  assert.equal(matchIndexPoint(foreshortened, { aspect: 0.56, useZ: true }).active, true);

  // Closed fist and victory pose must NOT match index mode.
  const fist = hand({ extended: [false, false, false, false, false] });
  assert.equal(matchIndexPoint(fist).active, false);
  const victory = hand({ extended: [false, true, true, false, false] });
  assert.equal(matchIndexPoint(victory).active, false);
  assert.equal(matchIndexPoint(victory).reason, 'multi-finger');
});

test('matchPinch distinguishes closed pinch with hysteresis from fist and open hand', () => {
  const pinchHand = hand({ extended: [true, true, false, false, false], pinch: true });
  const enterMatch = matchPinch(pinchHand, { aspect: 1, useZ: false, wasPinching: false });
  assert.equal(enterMatch.active, true);
  assert.equal(enterMatch.reason, 'pinch');

  // Hysteresis keeps pinch alive between enter (0.45) and exit (0.62).
  const loosening = hand({ extended: [true, true, false, false, false] });
  loosening[4] = { x: 0.42, y: 0.55 };
  loosening[8] = { x: 0.52, y: 0.55 }; // ratio = 0.10 / 0.20 = 0.50
  assert.equal(matchPinch(loosening, { aspect: 1, useZ: false, wasPinching: false }).active, false);
  assert.equal(matchPinch(loosening, { aspect: 1, useZ: false, wasPinching: true }).active, true);

  // Closed fist where thumb touches curled index tip MUST be rejected.
  const tightFist = hand({ extended: [false, false, false, false, false] });
  tightFist[5] = { x: 0.44, y: 0.70 };
  tightFist[6] = { x: 0.44, y: 0.64 };
  tightFist[7] = { x: 0.45, y: 0.69 };
  tightFist[8] = { x: 0.46, y: 0.73 };
  tightFist[3] = { x: 0.44, y: 0.73 };
  tightFist[4] = { x: 0.47, y: 0.73 };
  tightFist[10] = { x: 0.50, y: 0.63 }; tightFist[12] = { x: 0.50, y: 0.74 };
  tightFist[14] = { x: 0.56, y: 0.65 }; tightFist[16] = { x: 0.55, y: 0.75 };
  tightFist[18] = { x: 0.62, y: 0.68 }; tightFist[20] = { x: 0.60, y: 0.77 };
  const fistRes = matchPinch(tightFist, { aspect: 1, useZ: false, wasPinching: false });
  assert.equal(fistRes.active, false);
  assert.equal(fistRes.reason, 'fist');

  // Loose fist (middle/ring/pinky curled, index tip tucked behind PIP, thumb ~0.30 scale away) MUST be rejected.
  const looseFist = hand({ extended: [false, false, false, false, false] });
  looseFist[0] = { x: 0.5, y: 0.85 };
  looseFist[3] = { x: 0.45, y: 0.73 };
  looseFist[4] = { x: 0.48, y: 0.69 };
  looseFist[5] = { x: 0.46, y: 0.66 };
  looseFist[6] = { x: 0.46, y: 0.62 };
  looseFist[7] = { x: 0.46, y: 0.66 };
  looseFist[8] = { x: 0.47, y: 0.63 };
  looseFist[9] = { x: 0.50, y: 0.65 };
  looseFist[10] = { x: 0.50, y: 0.62 }; looseFist[12] = { x: 0.50, y: 0.71 };
  looseFist[13] = { x: 0.54, y: 0.66 }; looseFist[14] = { x: 0.54, y: 0.63 }; looseFist[16] = { x: 0.54, y: 0.72 };
  looseFist[17] = { x: 0.57, y: 0.69 }; looseFist[18] = { x: 0.57, y: 0.66 }; looseFist[20] = { x: 0.57, y: 0.73 };
  const looseRes = matchPinch(looseFist, { aspect: 9 / 16, useZ: false, wasPinching: false });
  assert.equal(looseRes.active, false);
  assert.equal(looseRes.reason, 'fist');

  // Curved O-pinch with other fingers curled and tight thumb-index contact past MCP MUST match.
  const oPinch = structuredClone(looseFist);
  oPinch[4] = { x: 0.46, y: 0.60 };
  oPinch[6] = { x: 0.45, y: 0.59 };
  oPinch[8] = { x: 0.47, y: 0.60 };
  const oRes = matchPinch(oPinch, { aspect: 9 / 16, useZ: false, wasPinching: false });
  assert.equal(oRes.active, true);
  assert.equal(oRes.reason, 'pinch');
});
