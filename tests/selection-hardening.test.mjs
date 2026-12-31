import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { classifyHand, isPointingPose } from '../js/input/hand-gesture.js';
import { createHandPointer, pinchRatio } from '../js/input/hand-pointer.js';
import { HandCursor } from '../js/view/hand-cursor.js';
import { createQuestControllers } from '../js/xr/quest-controllers.js';
import { createQuestHands } from '../js/xr/quest-hands.js';
import { createGazeMode } from '../js/input/gaze-mode.js';
import { createDebugHud } from '../js/debug/debug-hud.js';
import { SURFACE_Y } from '../js/view/board.js';

function makeCurvedOPinch() {
  // Thumb & index curved into an "O" (tips touching away from wrist; curled check may return false).
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.72 }));
  lm[0] = { x: 0.50, y: 0.90 }; // wrist
  lm[5] = { x: 0.44, y: 0.70 }; // index MCP
  lm[9] = { x: 0.50, y: 0.70 }; // middle MCP (scale = 0.20)
  // Index curled slightly past PIP so detectFingers().index can be false, yet far from wrist (> 0.72 * scale)
  lm[6] = { x: 0.42, y: 0.58 };
  lm[7] = { x: 0.40, y: 0.61 };
  lm[8] = { x: 0.41, y: 0.66 };
  // Thumb folded toward index tip
  lm[3] = { x: 0.41, y: 0.70 };
  lm[4] = { x: 0.415, y: 0.665 };
  // Relaxed middle/ring/pinky extended slightly
  lm[10] = { x: 0.50, y: 0.58 }; lm[12] = { x: 0.50, y: 0.42 };
  lm[14] = { x: 0.56, y: 0.60 }; lm[16] = { x: 0.59, y: 0.44 };
  lm[18] = { x: 0.62, y: 0.64 }; lm[20] = { x: 0.67, y: 0.50 };
  return lm;
}

test('curved O-pinch classifies as pinch and isPointingPose allows relaxed thumb', () => {
  const oPinch = classifyHand(makeCurvedOPinch());
  assert.equal(oPinch.gesture, 'pinch');
  assert.equal(oPinch.pinch, true);
  assert.equal(isPointingPose(oPinch), false);

  assert.equal(isPointingPose({ gesture: 'point', pinch: false, fingers: { thumb: false, index: true, middle: false, ring: false, pinky: false } }), true);
  assert.equal(isPointingPose({ gesture: '2-fingers', pinch: false, fingers: { thumb: true, index: true, middle: false, ring: false, pinky: false } }), true);
  assert.equal(isPointingPose({ gesture: 'victory', pinch: false, fingers: { thumb: false, index: true, middle: true, ring: false, pinky: false } }), false);
  assert.equal(isPointingPose({ gesture: 'open-palm', pinch: false, fingers: { thumb: true, index: true, middle: true, ring: true, pinky: true } }), false);

  // Realistic closed fist where thumb folds across curled index tip must NOT classify as pinch.
  const tightFist = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.65 }));
  tightFist[0] = { x: 0.50, y: 0.90 };
  tightFist[5] = { x: 0.44, y: 0.70 };
  tightFist[9] = { x: 0.50, y: 0.70 };
  tightFist[6] = { x: 0.44, y: 0.64 };
  tightFist[7] = { x: 0.45, y: 0.69 };
  tightFist[8] = { x: 0.46, y: 0.73 };
  tightFist[3] = { x: 0.44, y: 0.73 };
  tightFist[4] = { x: 0.47, y: 0.73 };
  tightFist[10] = { x: 0.50, y: 0.63 }; tightFist[12] = { x: 0.50, y: 0.74 };
  tightFist[14] = { x: 0.56, y: 0.65 }; tightFist[16] = { x: 0.55, y: 0.75 };
  tightFist[18] = { x: 0.62, y: 0.68 }; tightFist[20] = { x: 0.60, y: 0.77 };
  assert.equal(classifyHand(tightFist).pinch, false);
  assert.notEqual(classifyHand(tightFist).gesture, 'pinch');
});

test('pinchRatio uses 3D distance when z coordinates exist and supports aspect correction', () => {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.7, z: 0 }));
  lm[0] = { x: 0.5, y: 0.9, z: 0 };
  lm[9] = { x: 0.5, y: 0.5, z: 0 }; // scale = 0.4
  // Same 2D projection, but separated in depth by z = 0.30
  lm[4] = { x: 0.45, y: 0.4, z: 0 };
  lm[8] = { x: 0.45, y: 0.4, z: -0.30 };
  assert.ok(Math.abs(pinchRatio(lm) - 0.75) < 1e-6);
  // On a 1:2 portrait frame (aspect = 0.5), width-normalized z scales down by 0.5 relative to y
  assert.ok(Math.abs(pinchRatio(lm, { aspect: 0.5 }) - 0.375) < 1e-6);

  // Without z (or useZ: false for noisy monocular phone cameras), falls back to 2D distance (0)
  const lm2D = lm.map(({ x, y }) => ({ x, y }));
  assert.equal(pinchRatio(lm2D), 0);
  assert.equal(pinchRatio(lm, { aspect: 0.5, useZ: false }), 0);
});

test('hand pointer fixes pinch-before-hover deadlock, dwell grace, release-same cooldown, and drift drop', () => {
  const p = createHandPointer({ dwellMs: 800, dwellGraceMs: 240, cooldownMs: 450, releaseSameCooldownMs: 120 });

  // Pinch while off-board, then move onto e2 -> should fire pinch-down on e2 (no deadlock)
  let r = p.update({ square: null, pinchValue: 0.25, timestamp: 100 });
  assert.equal(r.action, null);
  assert.equal(p.pendingPinchDown, true);
  r = p.update({ square: 'e2', pinchValue: 0.25, timestamp: 160 });
  assert.equal(r.action, 'pinch-down');
  assert.equal(r.to, 'e2');
  assert.equal(p.pendingPinchDown, false);
  p.beginGrab('e2');

  // Finger-opening drift: analog ratio rises past pinchEnter (0.45) onto f2, then exits on f2 -> stays release-same!
  r = p.update({ square: 'f2', pinchValue: 0.52, timestamp: 260 });
  assert.equal(r.grabbing, true);
  r = p.update({ square: 'f2', pinchValue: 0.70, timestamp: 320 });
  assert.equal(r.action, 'release-same');
  assert.equal(r.from, 'e2');
  assert.equal(r.to, 'e2');

  // release-same uses short 120ms cooldown (can pinch again at 460ms, well before 450ms drop cooldown)
  r = p.update({ square: 'e4', pinchValue: 0.25, timestamp: 460 });
  assert.equal(r.action, 'pinch-down');
  assert.equal(r.to, 'e4');
  p.update({ square: 'e4', pinchValue: 0.75, timestamp: 500 });

  // Dwell grace survives brief pose/surface loss (< 240ms)
  p.reset();
  p.update({ square: 'g1', pinchActive: false, allowDwell: true, timestamp: 1000 });
  p.update({ square: 'g1', pinchActive: false, allowDwell: true, timestamp: 1400 });
  r = p.update({ square: null, pinchActive: false, allowDwell: false, timestamp: 1500 });
  assert.equal(r.action, null);
  r = p.update({ square: 'g1', pinchActive: false, allowDwell: true, timestamp: 1600 });
  assert.ok(r.dwellProgress >= 0.7);
  r = p.update({ square: 'g1', pinchActive: false, allowDwell: true, timestamp: 1850 });
  assert.equal(r.action, 'dwell');
  assert.equal(r.to, 'g1');

  // Beyond dwell grace (> 240ms), progress resets
  p.reset();
  p.update({ square: 'b1', pinchActive: false, allowDwell: true, timestamp: 2000 });
  p.update({ square: 'b1', pinchActive: false, allowDwell: true, timestamp: 2500 });
  p.update({ square: null, pinchActive: false, allowDwell: false, timestamp: 2600 });
  p.update({ square: null, pinchActive: false, allowDwell: false, timestamp: 2900 });
  r = p.update({ square: 'b1', pinchActive: false, allowDwell: true, timestamp: 2950 });
  assert.equal(r.dwellProgress, 0);

  // Dampened smoothPoint maxAlpha limits tip-to-midpoint snap jump
  p.resetSmoothing();
  p.smoothPoint(0.5, 0.5);
  const damped = p.smoothPoint(0.6, 0.5, { maxAlpha: 0.25 });
  assert.ok(damped.x < 0.53);

  // deferPinchDown re-arms a pinch-down edge skipped while animator.busy
  p.reset();
  r = p.update({ square: 'd2', pinchValue: 0.25, timestamp: 3000 });
  assert.equal(r.action, 'pinch-down');
  p.deferPinchDown();
  r = p.update({ square: 'd2', pinchValue: 0.25, timestamp: 3040 });
  assert.equal(r.action, 'pinch-down');
  assert.equal(r.to, 'd2');
});

test('HandCursor shows coral miss color when miss is true', () => {
  const root = new THREE.Group();
  const cursor = new HandCursor({ root });
  cursor.show({ localX: 0, localZ: 0, miss: true });
  assert.equal(cursor.ringMat.color.getHex(), cursor.colors.miss);
  assert.equal(cursor.orbMat.color.getHex(), cursor.colors.miss);
});

test('quest-controllers does not stomp panel or square hover owned by hands/gaze', () => {
  const panelHoverCalls = [];
  const hintHoverCalls = [];
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const ctrl0 = new THREE.Group();
  const ctrl1 = new THREE.Group();
  const qc = createQuestControllers({
    app: { scene, renderer: { xr: { getController: (i) => (i === 0 ? ctrl0 : ctrl1) } }, camera },
    content: { boardRoot: new THREE.Group(), setBoardScale: (s) => s },
    placement: { group: new THREE.Group(), state: { phase: 'playing' }, reset() {}, requestPlace() {} },
    manipulation: { resetTransform() {} },
    interaction: { squareFromController: () => null, clearSelection() {} },
    hints: { setHover: (sq) => hintHoverCalls.push(sq) },
    animator: { busy: false },
    game: { status: () => ({ over: false }) },
    hud: { flashStatus() {} },
    questPanel: {
      modalOpen: false,
      modalType: null,
      updatePose() {},
      hitTest: () => null,
      setHoveredButton: (id) => panelHoverCalls.push(id),
      hide() {}
    },
    onNewGame() {},
    onCancelPromotion() {}
  });

  // Hand/gaze is hovering; controllers are idle -> must NOT emit null stomps!
  qc.update(16);
  qc.update(32);
  qc.update(48);
  assert.deepEqual(panelHoverCalls, []);
  assert.deepEqual(hintHoverCalls, []);
});

test('quest-hands normalizes pinch thresholds, holds through brief joint dropout, and clears its own panel hover', () => {
  const scene = new THREE.Scene();
  const boardRoot = new THREE.Group();
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial()
  );
  surface.position.y = SURFACE_Y;
  boardRoot.add(surface);
  boardRoot.updateMatrixWorld(true);

  const handObj0 = new THREE.Group();
  const handObj1 = new THREE.Group();
  const panelCalls = [];
  let panelHit = { buttonId: 'help:toggle', distance: 0.4 };
  const questPanel = {
    modalOpen: false,
    hitTest: () => panelHit,
    setHoveredButton: (id) => panelCalls.push(id),
    activateButton() {}
  };

  const qh = createQuestHands({
    app: { scene, renderer: { xr: { getHand: (i) => (i === 0 ? handObj0 : handObj1) } } },
    content: { boardRoot, surface },
    placement: { state: { phase: 'playing' } },
    interaction: { selectedSquare: null, canSelectPiece: () => false, pieceAt: () => null, tapPiece() {}, tapSquare() {} },
    hints: { setHover() {} },
    handCursor: new HandCursor({ root: boardRoot }),
    questPanel,
    animator: { busy: false },
    game: { status: () => ({ over: false }) }
  });
  qh.setEnabled(true);

  let joints = {
    wrist: { x: 0, y: 0.3, z: 0.5 },
    'middle-finger-metacarpal': { x: 0, y: 0.3, z: 0.40 }, // large hand: span = 0.10m -> enter = 0.036m
    'thumb-tip': { x: 0, y: 0.25, z: 0.35 },
    'index-finger-tip': { x: 0.033, y: 0.25, z: 0.35 } // 0.033m < 0.036m (would miss unnormalized 0.028m!)
  };
  const handSource = {
    handedness: 'right',
    hand: { get: (name) => (joints[name] ? { name } : null) }
  };
  const frame = {
    getJointPose: (j) => (joints[j.name] ? { transform: { position: joints[j.name] } } : null)
  };
  handObj0.dispatchEvent({ type: 'connected', data: handSource });

  qh.update(100, frame, {});
  assert.equal(panelCalls.at(-1), 'help:toggle');
  const tel = qh.getSelectionTelemetry();
  assert.equal(tel.mode, 'quest-hand');
  assert.ok(tel.pinchEnter > 0.032);

  // Move off panel button -> quest-hands clears its own hover to null
  panelHit = null;
  qh.update(120, frame, {});
  assert.equal(panelCalls.at(-1), null);

  // Brief missing joint frame holds dropout instead of resetting immediately
  joints = { wrist: { x: 0, y: 0.3, z: 0.5 } };
  qh.update(250, frame, {});
  assert.equal(qh.getSelectionTelemetry().holdingDropout, true);
  // After > 450ms missing, dropout hold clears and resets panel pinch + surface telemetry
  qh.update(700, frame, {});
  assert.equal(qh.getSelectionTelemetry().holdingDropout, false);
  assert.equal(qh.getSelectionTelemetry().surfaceHit, false);
  assert.equal(qh.getSelectionTelemetry().dwellProgress, 0);
  assert.equal(qh.hands[0].prevPanelPinch, false);
});

test('gaze-mode clears panel button hover when gaze leaves the button', () => {
  const boardRoot = new THREE.Group();
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial()
  );
  boardRoot.add(surface);
  const calls = [];
  let hit = { buttonId: 'hand:toggle' };
  const gaze = createGazeMode({
    camera: new THREE.PerspectiveCamera(),
    getXRCamera: () => null,
    content: { boardRoot, surface },
    placement: { state: { phase: 'playing' } },
    interaction: { pieceAt: () => null, tapPiece() {}, tapSquare() {} },
    hints: { setHover() {} },
    handCursor: null,
    animator: { busy: false },
    game: { status: () => ({ over: false }) },
    questPanel: {
      root: { visible: true },
      hitTest: () => hit,
      setHoveredButton: (id) => calls.push(id),
      activateButton() {}
    }
  });
  gaze.setEnabled(true);
  gaze.update(10);
  hit = null;
  gaze.update(30);
  assert.deepEqual(calls, ['hand:toggle', null]);

  // reset() also clears panel hover owned by gaze (prevents stuck hover on questHands connect)
  hit = { buttonId: 'help:toggle' };
  gaze.update(50);
  gaze.reset();
  assert.deepEqual(calls, ['hand:toggle', null, 'help:toggle', null]);
});

test('debug-hud renders selection telemetry when available', () => {
  let rendered = '';
  const debugHud = createDebugHud({
    app: {
      camera: new THREE.PerspectiveCamera(),
      hit: { source: null, centerHit: false, ok: false, matrix: new THREE.Matrix4() },
      perf: { fps: 60, frameMs: 16.6, maxMs: 18, cpuMs: 2, calls: 10, triangles: 5000, geometries: 5, textures: 2, shadowUpdates: 1, heapMB: 12 },
      session: { enabledFeatures: ['hit-test'] }
    },
    placement: { group: { visible: true }, state: { phase: 'playing', anchorState: 'ok', anchor: null, anchorPoseOk: false, useAnchor: true } },
    dbg: { stats: { hits: 0, rays: 0, points: 0, planes: 0 } },
    content: { boardRoot: new THREE.Group(), surface: { visible: true } },
    hud: { getLog: () => [], render: (text) => { rendered = text; } },
    getSelectionTelemetry: () => ({
      mode: 'hand', square: 'e2', gesture: 'pinch', ratio: 0.34,
      pinchEnter: 0.45, pinchExit: 0.62, pinching: true, grabbing: true,
      dwellProgress: 0, surfaceHit: true, holdingDropout: false,
      lastAction: 'pinch-down', lastTarget: 'e2'
    })
  });
  debugHud.update();
  assert.match(rendered, /sel\[hand\]: sq=e2 g=pinch r=0\.34\(0\.45\/0\.62\) p=1 gr=1/);
});
