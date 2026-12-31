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
import { createHandIndicator } from '../js/ui/hand-indicator.js';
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

test('hand indicator hides live chip/canvas when debugVisible is false while keeping error/unavailable visible', () => {
  const ctx = {
    setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    stroke() {}, arc() {}, fill() {}
  };
  const canvas = { width: 100, height: 100, hidden: true, getContext: () => ctx, classList: { toggle() {} } };
  const chip = { hidden: true, dataset: {} };
  const icon = { textContent: '' };
  const title = { textContent: '' };
  const detail = { textContent: '' };

  const ind = createHandIndicator({ canvas, chip, icon, title, detail });
  ind.show();
  ind.setReady();
  assert.equal(chip.hidden, true);
  assert.equal(canvas.hidden, true);

  ind.setUnavailable('Camera access required');
  assert.equal(chip.hidden, false);
  assert.equal(canvas.hidden, true);

  ind.setReady();
  assert.equal(chip.hidden, true);
  ind.setDebugVisible(true);
  assert.equal(chip.hidden, false);
  assert.equal(canvas.hidden, false);

  ind.setDebugVisible(true);
  assert.equal(chip.hidden, false);
  assert.equal(canvas.hidden, false);

  let strokes = 0;
  ctx.stroke = () => { strokes++; };
  ind.setHand({ landmarks: Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 })), label: 'Pointing', fingersUp: 1 });
  ind.setDebugVisible(false);
  assert.equal(chip.hidden, true);
  assert.equal(canvas.hidden, true);
  ind.setDebugVisible(true);
  strokes = 0;
  ind.tick(1000);
  assert.equal(strokes, 0); // stale skeleton cleared when debug panel was hidden
});

test('quest-hands separates pinch (grab-hold-cancel) and index (legal-only dwell) activators', () => {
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
  let selectedSquare = null;
  let clearCalls = 0;
  let ghostCalls = [];
  const interaction = {
    get selectedSquare() { return selectedSquare; },
    canSelectPiece: (sq) => sq === 'e2',
    isLegalTarget: (sq, from) => (from ?? selectedSquare) === 'e2' && sq === 'e4',
    pieceAt: (sq) => (sq === 'e2' ? { id: 'wp-e2', type: 'p', color: 'white', square: 'e2' } : null),
    tapPiece: (sq) => { if (sq === 'e2') { selectedSquare = 'e2'; return true; } return false; },
    tapSquare: (sq) => { if (sq === 'e4') { selectedSquare = null; return { ok: true }; } return { ok: false, reason: 'illegal' }; },
    clearSelection: () => { selectedSquare = null; clearCalls++; },
    setDragGhost: (piece, x, z, opts) => ghostCalls.push({ piece, x, z, opts }),
    clearDragGhost: () => ghostCalls.push(null)
  };

  const qh = createQuestHands({
    app: { scene, renderer: { xr: { getHand: (i) => (i === 0 ? handObj0 : handObj1) } } },
    content: { boardRoot, surface },
    placement: { state: { phase: 'playing' } },
    interaction,
    hints: { setHover() {} },
    handCursor: new HandCursor({ root: boardRoot }),
    questPanel: null,
    animator: { busy: false },
    game: { status: () => ({ over: false }) }
  });
  qh.setEnabled(true);
  qh.setActivator('pinch');

  // e2 local center is (0.025, 0, 0.125); ray straight down from wrist above e2.
  let joints = {
    wrist: { x: 0.025, y: 0.5, z: 0.125 },
    'middle-finger-metacarpal': { x: 0.025, y: 0.42, z: 0.125 },
    'thumb-tip': { x: 0.025, y: 0.3, z: 0.125 },
    'index-finger-tip': { x: 0.025, y: 0.3, z: 0.125 }
  };
  const handSource = { handedness: 'right', hand: { get: (n) => (joints[n] ? { name: n } : null) } };
  const frame = { getJointPose: (j) => (joints[j.name] ? { transform: { position: joints[j.name] } } : null) };
  handObj0.dispatchEvent({ type: 'connected', data: handSource });

  // Pinch-down on e2 grabs and shows dragGhost.
  qh.update(100, frame, {});
  assert.equal(selectedSquare, 'e2');
  assert.ok(ghostCalls.some((c) => c && c.piece.square === 'e2'));

  // Opening pinch on same square cancels selection instead of leaving it selected.
  joints['index-finger-tip'] = { x: 0.08, y: 0.3, z: 0.125 };
  qh.update(200, frame, {});
  assert.equal(selectedSquare, null);
  assert.ok(clearCalls >= 1);

  // Switch to index mode: pinch must NOT trigger grab; illegal square must NOT charge dwell.
  qh.setActivator('index');
  joints = {
    wrist: { x: 0.025, y: 0.5, z: 0.025 }, // above e4 (empty, no piece selected)
    'middle-finger-metacarpal': { x: 0.025, y: 0.42, z: 0.025 },
    'thumb-tip': { x: 0.025, y: 0.3, z: 0.025 },
    'index-finger-tip': { x: 0.025, y: 0.3, z: 0.025 }
  };
  qh.update(300, frame, {});
  qh.update(1200, frame, {});
  assert.equal(selectedSquare, null);
  assert.equal(qh.getSelectionTelemetry().dwellProgress, 0);
  assert.equal(qh.getSelectionTelemetry().mode, 'quest-hand');
  assert.equal(qh.getSelectionTelemetry().activator, 'index');
});

test('quest-hands clears grabbed piece and dragGhost when moving onto questPanel', () => {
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
  let selectedSquare = null;
  let ghostCleared = 0;
  let panelHit = null;
  const qh = createQuestHands({
    app: { scene, renderer: { xr: { getHand: (i) => (i === 0 ? handObj0 : handObj1) } } },
    content: { boardRoot, surface },
    placement: { state: { phase: 'playing' } },
    interaction: {
      get selectedSquare() { return selectedSquare; },
      canSelectPiece: (sq) => sq === 'e2',
      isLegalTarget: () => false,
      pieceAt: (sq) => (sq === 'e2' ? { id: 'wp-e2', type: 'p', color: 'white', square: 'e2' } : null),
      tapPiece: (sq) => { if (sq === 'e2') { selectedSquare = 'e2'; return true; } return false; },
      tapSquare: () => null,
      clearSelection: () => { selectedSquare = null; },
      setDragGhost() {},
      clearDragGhost: () => { ghostCleared++; }
    },
    hints: { setHover() {} },
    handCursor: new HandCursor({ root: boardRoot }),
    questPanel: {
      hitTest: () => panelHit,
      setHoveredButton() {},
      activateButton() {},
      modalOpen: false
    },
    animator: { busy: false },
    game: { status: () => ({ over: false }) }
  });
  qh.setEnabled(true);
  qh.setActivator('pinch');

  const joints = {
    wrist: { x: 0.025, y: 0.5, z: 0.125 },
    'middle-finger-metacarpal': { x: 0.025, y: 0.42, z: 0.125 },
    'thumb-tip': { x: 0.025, y: 0.3, z: 0.125 },
    'index-finger-tip': { x: 0.025, y: 0.3, z: 0.125 }
  };
  const handSource = { handedness: 'right', hand: { get: (n) => (joints[n] ? { name: n } : null) } };
  const frame = { getJointPose: (j) => (joints[j.name] ? { transform: { position: joints[j.name] } } : null) };
  handObj0.dispatchEvent({ type: 'connected', data: handSource });

  qh.update(100, frame, {});
  assert.equal(selectedSquare, 'e2');
  const clearedBefore = ghostCleared;

  panelHit = { buttonId: 'new-game', distance: 0.1 };
  qh.update(200, frame, {});
  assert.equal(selectedSquare, null);
  assert.ok(ghostCleared > clearedBefore);
});

test('hand-mode pinch vs index state flow enforces cancel-on-release, dragGhost, and legal-only dwell', async () => {
  const { createHandMode } = await import('../js/input/hand-mode.js');
  const { Game } = await import('../js/core/game.js');
  const { BoardView } = await import('../js/view/board-view.js');
  const { MoveHints } = await import('../js/view/move-hints.js');
  const { MoveAnimator } = await import('../js/view/animations.js');
  const { createInteraction } = await import('../js/view/interaction.js');

  const game = new Game();
  const boardRoot = new THREE.Group();
  const boardView = new BoardView(game);
  boardRoot.add(boardView.root);
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial()
  );
  surface.position.y = SURFACE_Y;
  boardRoot.add(surface);
  boardRoot.updateMatrixWorld(true);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  camera.position.set(0.025, 0.6, 0.125); // straight above e2
  camera.lookAt(0.025, 0, 0.125);
  camera.updateMatrixWorld(true);

  const sounds = [];
  const hints = new MoveHints({ root: boardRoot });
  const animator = new MoveAnimator({ boardView, duration: 10 });
  const interaction = createInteraction({
    camera,
    content: { boardRoot, surface, boardView },
    game,
    hints,
    animator,
    sound: { play: (s) => sounds.push(s) },
    hud: { flashStatus() {}, setStatus() {}, setCheck() {}, log() {} }
  });

  const ctx = {
    setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    stroke() {}, arc() {}, fill() {}
  };
  const canvas = { width: 100, height: 100, hidden: true, getContext: () => ctx, classList: { toggle() {} } };
  const elements = {
    canvas,
    chip: { hidden: true, dataset: {} },
    icon: { textContent: '' },
    title: { textContent: '' },
    detail: { textContent: '' }
  };

  const hooks = {};
  let emitResult = null;
  const app = {
    renderer: { xr: { getCamera: () => null, getCameraTexture: () => ({}) } },
    camera,
    session: { enabledFeatures: ['camera-access'] },
    onSessionStart: (fn) => { hooks.start = fn; },
    onSessionEnd: (fn) => { hooks.end = fn; },
    onXRFrame: (fn) => { hooks.frame = fn; },
    onTick: (fn) => { hooks.tick = fn; },
    onVisibilityChange: (fn) => { hooks.vis = fn; }
  };

  const hm = createHandMode({
    app,
    elements,
    content: { boardRoot, surface, boardView },
    placement: { state: { phase: 'playing' } },
    interaction,
    hints,
    handCursor: new HandCursor({ root: boardRoot }),
    animator,
    game,
    initialEnabled: true,
    initialActivator: 'pinch',
    initialDebugChip: false,
    detectorFactory: (opts) => {
      emitResult = opts.onResult;
      return { ready: true, load: async () => {}, detect() {}, dispose() {} };
    }
  });
  hooks.start();
  assert.equal(hm.activator, 'pinch');
  assert.equal(hm.indicator.debugVisible, false);

  function buildPinchLm(x, y, { closed = true } = {}) {
    const lm = Array.from({ length: 21 }, () => ({ x, y: y + 0.2 }));
    lm[0] = { x, y: y + 0.35 };
    lm[5] = { x: x - 0.05, y: y + 0.15 };
    lm[9] = { x, y: y + 0.15 }; // scale = 0.20
    lm[6] = { x: x - 0.04, y: y + 0.06 };
    lm[7] = { x: x - 0.02, y: y + 0.02 };
    lm[8] = { x, y };
    lm[3] = { x: x - 0.04, y: y + 0.08 };
    lm[4] = closed ? { x: x + 0.01, y } : { x: x - 0.16, y: y + 0.02 };
    lm[10] = { x, y: y + 0.04 }; lm[12] = { x, y: y + 0.18 };
    lm[14] = { x: x + 0.05, y: y + 0.06 }; lm[16] = { x: x + 0.05, y: y + 0.19 };
    lm[18] = { x: x + 0.10, y: y + 0.09 }; lm[20] = { x: x + 0.10, y: y + 0.21 };
    return lm;
  }

  function buildPointLm(x, y) {
    const lm = Array.from({ length: 21 }, () => ({ x, y: y + 0.2, z: 0 }));
    lm[0] = { x, y: y + 0.36, z: 0 };
    lm[5] = { x: x - 0.04, y: y + 0.16, z: 0 };
    lm[9] = { x, y: y + 0.16, z: 0 };
    lm[6] = { x: x - 0.02, y: y + 0.10, z: 0 };
    lm[7] = { x: x - 0.01, y: y + 0.05, z: 0 };
    lm[8] = { x, y, z: 0 };
    // Thumb overlaps index tip in 2D -> must NOT block index dwell mode!
    lm[3] = { x: x - 0.02, y: y + 0.06, z: 0 };
    lm[4] = { x, y, z: 0 };
    lm[10] = { x, y: y + 0.10, z: 0 }; lm[12] = { x, y: y + 0.22, z: 0 };
    lm[14] = { x: x + 0.05, y: y + 0.12, z: 0 }; lm[16] = { x: x + 0.05, y: y + 0.24, z: 0 };
    lm[18] = { x: x + 0.10, y: y + 0.14, z: 0 }; lm[20] = { x: x + 0.10, y: y + 0.26, z: 0 };
    return lm;
  }

  // Camera sits directly above e2 -> screen center (0.5, 0.5) hits e2.
  const send = (landmarks, ts, pinchFlag = false) => {
    emitResult({ hands: [{ landmarks, gesture: pinchFlag ? 'pinch' : 'point', label: pinchFlag ? 'Pinch' : 'Pointing', fingersUp: 1, pinch: pinchFlag, handedness: 'Right' }], timestamp: ts });
  };

  // 1) Pinch grab on e2 selects piece, plays 'select', shows dragGhost & selectedPieceOverlay.
  send(buildPinchLm(0.5, 0.5, { closed: true }), 100, true);
  assert.equal(interaction.selectedSquare, 'e2');
  assert.equal(boardView.selectedPieceOverlay.visible, true);
  assert.equal(boardView.dragGhost.visible, true);
  assert.equal(sounds.at(-1), 'select');

  // 2) Opening pinch on same square cancels selection completely and hides dragGhost.
  send(buildPinchLm(0.5, 0.5, { closed: false }), 250, false);
  assert.equal(interaction.selectedSquare, null);
  assert.equal(boardView.selectedPieceOverlay.visible, false);
  assert.equal(boardView.dragGhost.visible, false);
  assert.equal(sounds.at(-1), 'cancel');

  // 3) Re-grab e2, drag to illegal square e5, open pinch -> cancels selection.
  send(buildPinchLm(0.5, 0.5, { closed: true }), 500, true);
  assert.equal(interaction.selectedSquare, 'e2');
  // Move camera directly over e5 (z = -0.025) so center ray hits e5.
  camera.position.set(0.025, 0.6, -0.025);
  camera.lookAt(0.025, 0, -0.025);
  camera.updateMatrixWorld(true);
  send(buildPinchLm(0.5, 0.5, { closed: true }), 600, true);
  assert.equal(boardView.dragGhost.visible, true);
  assert.equal(boardView.dragGhost.material.color.getHex(), boardView.dragGhostInvalidColor);
  send(buildPinchLm(0.5, 0.5, { closed: false }), 700, false);
  assert.equal(interaction.selectedSquare, null);
  assert.equal(boardView.dragGhost.visible, false);

  // 3b) Re-grab e2 (after 450ms post-drop cooldown), drag to legal e4, slide off-board briefly
  //     (120ms < SURFACE_GRACE_MS), and open pinch -> MUST cancel selection instead of committing e4.
  camera.position.set(0.025, 0.6, 0.125);
  camera.lookAt(0.025, 0, 0.125);
  camera.updateMatrixWorld(true);
  send(buildPinchLm(0.5, 0.5, { closed: true }), 1300, true);
  assert.equal(interaction.selectedSquare, 'e2');
  camera.position.set(0.025, 0.6, 0.025);
  camera.lookAt(0.025, 0, 0.025);
  camera.updateMatrixWorld(true);
  send(buildPinchLm(0.5, 0.5, { closed: true }), 1400, true);
  // Move camera far off-board before opening pinch 120ms later.
  camera.position.set(2.0, 0.6, 2.0);
  camera.lookAt(2.0, 0, 2.0);
  camera.updateMatrixWorld(true);
  send(buildPinchLm(0.5, 0.5, { closed: false }), 1520, false);
  assert.equal(interaction.selectedSquare, null);
  assert.equal(game.pieces().some((p) => p.square === 'e2' && p.id === 'white-p-e2'), true);
  assert.equal(boardView.dragGhost.visible, false);

  // 4) Re-grab e2, drag to legal square e4 (z = 0.025), open pinch -> executes move!
  camera.position.set(0.025, 0.6, 0.125);
  camera.lookAt(0.025, 0, 0.125);
  camera.updateMatrixWorld(true);
  send(buildPinchLm(0.5, 0.5, { closed: true }), 2000, true);
  camera.position.set(0.025, 0.6, 0.025);
  camera.lookAt(0.025, 0, 0.025);
  camera.updateMatrixWorld(true);
  send(buildPinchLm(0.5, 0.5, { closed: true }), 2100, true);
  assert.equal(boardView.dragGhost.material.color.getHex(), boardView.dragGhostValidColor);
  send(buildPinchLm(0.5, 0.5, { closed: false }), 2200, false);
  assert.equal(game.pieces().some((p) => p.square === 'e4' && p.id === 'white-p-e2'), true);
  assert.equal(boardView.dragGhost.visible, false);
  animator.update(2200);
  animator.update(2700); // finish move animation

  // 5) Switch to index mode (now Black's turn!): pointing with thumb overlapping index
  //    selects e7, staying on already-selected e7 does NOT deselect, illegal e4 doesn't
  //    charge dwell, and legal e5 moves the pawn via index dwell!
  hm.setActivator('index');
  assert.equal(hm.activator, 'index');
  assert.equal(hm.getSelectionTelemetry().mode, 'hand:index');
  camera.position.set(0.025, 0.6, -0.125); // e7
  camera.lookAt(0.025, 0, -0.125);
  camera.updateMatrixWorld(true);
  send(buildPointLm(0.5, 0.5), 3200, true);
  send(buildPointLm(0.5, 0.5), 4100, true);
  assert.equal(interaction.selectedSquare, 'e7');
  // Staying on already-selected e7 must NOT deselect it!
  send(buildPointLm(0.5, 0.5), 4700, true);
  send(buildPointLm(0.5, 0.5), 5700, true);
  assert.equal(interaction.selectedSquare, 'e7');
  // Move camera to illegal square e4 (z = 0.025) -> dwellProgress stays 0.
  camera.position.set(0.025, 0.6, 0.025);
  camera.lookAt(0.025, 0, 0.025);
  camera.updateMatrixWorld(true);
  send(buildPointLm(0.5, 0.5), 5800, true);
  send(buildPointLm(0.5, 0.5), 6700, true);
  assert.equal(interaction.selectedSquare, 'e7');
  assert.equal(hm.getSelectionTelemetry().dwellProgress, 0);

  // Move camera to legal square e5 (z = -0.025) -> dwell moves e7 -> e5!
  camera.position.set(0.025, 0.6, -0.025);
  camera.lookAt(0.025, 0, -0.025);
  camera.updateMatrixWorld(true);
  send(buildPointLm(0.5, 0.5), 6800, true);
  send(buildPointLm(0.5, 0.5), 7700, true);
  assert.equal(game.pieces().some((p) => p.square === 'e5' && p.id === 'black-p-e7'), true);

  hm.setDebugVisible(true);
  assert.equal(hm.indicator.debugVisible, true);
});
