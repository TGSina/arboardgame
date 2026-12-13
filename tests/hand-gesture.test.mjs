import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HAND_CONNECTIONS,
  classifyHand,
  detectFingers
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
    'Open palm · 5 fingers · left hand'
  );
  assert.equal(formatHandDetail({ label: 'Fist', fingersUp: 0, handedness: 'Right' }),
    'Fist · 0 fingers · right hand');
});
