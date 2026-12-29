import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { detectPlatformProfile } from '../js/xr/platform.js';
import {
  createHandPointer,
  pinchRatio,
  pointerPoint,
  resolveSquareWithHysteresis
} from '../js/input/hand-pointer.js';
import { HandCursor } from '../js/view/hand-cursor.js';
import { createGazeMode } from '../js/input/gaze-mode.js';
import { createQuestPanel } from '../js/xr/quest-panel.js';
import { createSettingsStore } from '../js/ui/settings.js';
import { setLocale } from '../js/ui/i18n.js';

function makeHand({ pinchDist = 0.25 } = {}) {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.7 }));
  lm[0] = { x: 0.5, y: 0.9 }; // wrist
  lm[9] = { x: 0.5, y: 0.5 }; // middle MCP -> scale = 0.4
  lm[4] = { x: 0.45, y: 0.4 };
  lm[8] = { x: 0.45 + pinchDist, y: 0.4 };
  return lm;
}

test('detectPlatformProfile classifies all target platforms and capabilities', () => {
  const a56Chrome = 'Mozilla/5.0 (Linux; Android 17; SM-A566B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.8154.112 Mobile Safari/537.36';
  const androidFirefox = 'Mozilla/5.0 (Android 17; Mobile; rv:136.0) Gecko/136.0 Firefox/136.0';
  const quest3 = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/34.0.0.0 Chrome/128.0.6613.137 VR Safari/537.36';
  const iosSafari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
  const desktop = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';

  const android = detectPlatformProfile({ userAgent: a56Chrome, search: '' });
  assert.equal(android.id, 'android-chrome-ar');
  assert.equal(android.capabilities.webxrAR, true);
  assert.equal(android.capabilities.cameraHandTracking, true);
  assert.equal(android.capabilities.nativeHandTracking, false);
  assert.equal(android.capabilities.stereoAR, false);

  const stereo = detectPlatformProfile({ userAgent: a56Chrome, search: '?stereo=1' });
  assert.equal(stereo.stereo, true);
  assert.equal(stereo.capabilities.stereoAR, true);

  const ff = detectPlatformProfile({ userAgent: androidFirefox, search: '' });
  assert.equal(ff.id, 'android-non-chrome');
  assert.equal(ff.capabilities.webxrAR, false);
  assert.equal(ff.capabilities.gazeDwell, true);

  const q = detectPlatformProfile({ userAgent: quest3, search: '' });
  assert.equal(q.id, 'quest-browser');
  assert.equal(q.capabilities.nativeHandTracking, true);
  assert.equal(q.capabilities.domOverlay, false);

  const ios = detectPlatformProfile({ userAgent: iosSafari, search: '' });
  assert.equal(ios.id, 'ios-safari');
  assert.equal(ios.capabilities.webxrAR, false);

  const desk = detectPlatformProfile({ userAgent: desktop, search: '' });
  assert.equal(desk.id, 'desktop');
  assert.equal(desk.capabilities.webxrAR, false);
});

test('pinchRatio and pointerPoint track fingertip and pinch midpoint accurately', () => {
  const open = makeHand({ pinchDist: 0.25 });
  assert.ok(Math.abs(pinchRatio(open) - 0.625) < 1e-6);
  assert.deepEqual(pointerPoint(open, { pinching: false }), { x: 0.7, y: 0.4 });

  const pinched = makeHand({ pinchDist: 0.08 });
  assert.ok(Math.abs(pinchRatio(pinched) - 0.2) < 1e-6);
  assert.deepEqual(pointerPoint(pinched, { pinching: true }), { x: 0.49, y: 0.4 });
  assert.equal(pinchRatio(null), Infinity);
});

test('resolveSquareWithHysteresis prevents jitter across square edges', () => {
  assert.equal(resolveSquareWithHysteresis(4.5, 4.5, null), 'e4');
  // Slightly past the right edge of e4 (col 5.08 < 5 + 0.14) stays on e4
  assert.equal(resolveSquareWithHysteresis(5.08, 4.5, 'e4', 0.14), 'e4');
  // Clearly inside f4 (col 5.25) switches to f4
  assert.equal(resolveSquareWithHysteresis(5.25, 4.5, 'e4', 0.14), 'f4');
  assert.equal(resolveSquareWithHysteresis(-0.5, 4.5, null), null);
});

test('createHandPointer supports smoothing, pinch grab-and-drop, pinch-tap, and dwell', () => {
  const pointer = createHandPointer({ dwellMs: 800, cooldownMs: 400 });

  // Adaptive smoothing + jump reset
  const p1 = pointer.smoothPoint(0.5, 0.5);
  assert.deepEqual(p1, { x: 0.5, y: 0.5 });
  const p2 = pointer.smoothPoint(0.51, 0.5);
  assert.ok(p2.x > 0.5 && p2.x < 0.51);
  const p3 = pointer.smoothPoint(0.95, 0.1);
  assert.deepEqual(p3, { x: 0.95, y: 0.1 });

  // Pinch grab-and-drop from e2 to e4
  let r = pointer.update({ square: 'e2', pinchValue: 0.3, timestamp: 100 });
  assert.equal(r.action, 'pinch-down');
  assert.equal(r.to, 'e2');
  pointer.beginGrab('e2');
  r = pointer.update({ square: 'e4', pinchValue: 0.35, timestamp: 250 });
  assert.equal(r.grabbing, true);
  r = pointer.update({ square: 'e4', pinchValue: 0.7, timestamp: 350 });
  assert.equal(r.action, 'drop');
  assert.equal(r.from, 'e2');
  assert.equal(r.to, 'e4');

  // Pinch-tap same square keeps release-same action
  r = pointer.update({ square: 'd2', pinchValue: 0.25, timestamp: 900 });
  assert.equal(r.action, 'pinch-down');
  pointer.beginGrab('d2');
  r = pointer.update({ square: 'd2', pinchValue: 0.7, timestamp: 1000 });
  assert.equal(r.action, 'release-same');

  // Dwell activates after 800ms and respects cooldown
  pointer.reset();
  r = pointer.update({ square: 'g1', pinchActive: false, allowDwell: true, timestamp: 2000 });
  assert.equal(r.action, null);
  assert.equal(r.dwellProgress, 0);
  r = pointer.update({ square: 'g1', pinchActive: false, allowDwell: true, timestamp: 2400 });
  assert.ok(Math.abs(r.dwellProgress - 0.5) < 1e-6);
  r = pointer.update({ square: 'g1', pinchActive: false, allowDwell: true, timestamp: 2800 });
  assert.equal(r.action, 'dwell');
  assert.equal(r.to, 'g1');
  r = pointer.update({ square: 'g1', pinchActive: false, allowDwell: true, timestamp: 2900 });
  assert.equal(r.action, null);
});

test('HandCursor renders foreground orb/grab/dwell states and disposes cleanly', () => {
  const root = new THREE.Group();
  const cursor = new HandCursor({ root });
  assert.equal(cursor.root.visible, false);
  assert.equal(cursor.orb.material.depthTest, false);

  cursor.show({ localX: 0.025, localZ: 0.025, grabbing: true, pinching: true, dwellProgress: 0.5, showOrb: true });
  assert.equal(cursor.root.visible, true);
  assert.equal(cursor.grabDisc.visible, true);
  assert.equal(cursor.dwellFill.visible, true);
  assert.equal(cursor.orb.visible, true);

  cursor.show({ localX: 0.025, localZ: 0.025, dwellProgress: 0.6, showOrb: false });
  assert.equal(cursor.orb.visible, false);
  assert.equal(cursor.grabDisc.visible, false);

  cursor.hide();
  assert.equal(cursor.root.visible, false);
  cursor.dispose();
  assert.equal(root.children.length, 0);
});

test('createGazeMode triggers dwell selection on the center-ray square', () => {
  const boardRoot = new THREE.Group();
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial()
  );
  boardRoot.add(surface);
  boardRoot.updateMatrixWorld(true);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  camera.position.set(0.025, 0.6, 0.025); // directly above e4
  camera.lookAt(0.025, 0, 0.025);
  camera.updateMatrixWorld(true);

  const cursor = new HandCursor({ root: boardRoot });
  const reticleEl = { hidden: true };
  const taps = [];
  const gaze = createGazeMode({
    camera,
    getXRCamera: () => null,
    content: { boardRoot, surface },
    placement: { state: { phase: 'playing' } },
    interaction: {
      pieceAt: () => null,
      tapPiece: (sq) => taps.push(['piece', sq]),
      tapSquare: (sq) => taps.push(['square', sq])
    },
    hints: { setHover() {} },
    handCursor: cursor,
    reticleEl,
    animator: { busy: false },
    game: { status: () => ({ over: false }) },
    dwellMs: 800
  });

  gaze.setEnabled(true);
  assert.equal(reticleEl.hidden, false);
  gaze.update(0);
  gaze.update(400);
  assert.equal(taps.length, 0);
  gaze.update(850);
  assert.deepEqual(taps, [['square', 'e4']]);
  gaze.setEnabled(false);
  assert.equal(reticleEl.hidden, true);
  assert.equal(cursor.root.visible, false);
});

test('settings store persists handMode and gazeMode; quest panel toggles hands cleanly', () => {
  const store = createSettingsStore({ persist: false });
  assert.equal(store.get('handMode'), false);
  assert.equal(store.get('gazeMode'), false);
  store.set('handMode', true);
  store.set('gazeMode', true);
  assert.equal(store.get('handMode'), true);
  assert.equal(store.get('gazeMode'), true);

  const previous = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        fillStyle: '', strokeStyle: '', lineWidth: 0, font: '',
        textAlign: '', textBaseline: '',
        clearRect() {}, beginPath() {}, roundRect() {}, rect() {},
        fill() {}, stroke() {}, fillText() {}
      })
    })
  };
  try {
    let toggled = 0;
    const panel = createQuestPanel({
      scene: new THREE.Scene(),
      onToggleHands: () => { toggled++; }
    });
    panel.setHandsEnabled(true);
    setLocale('fa', { persist: false });
    panel.refreshLocale();
    assert.equal(panel.activateButton('hand:toggle'), true);
    assert.equal(toggled, 1);
  } finally {
    setLocale('en', { persist: false });
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});
