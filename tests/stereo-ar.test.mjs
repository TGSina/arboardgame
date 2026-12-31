import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  clampIpd,
  computeOrientationQuaternion,
  computeVirtualPlaneHit,
  createStereoAR,
  isLandscapeViewport
} from '../js/xr/stereo-ar.js';

function makeStereoHarness() {
  const camera = new THREE.PerspectiveCamera(70, 2, 0.01, 20);
  camera.position.set(1, 2, 3);
  const viewports = [];
  const renders = [];
  let customFn = null;
  let tracksStopped = 0;

  const renderer = {
    setScissorTest() {},
    setScissor() {},
    setViewport: (...args) => viewports.push(args),
    setSize() {},
    render: (scene, cam) => renders.push({ scene, cam })
  };
  const app = {
    scene: new THREE.Scene(),
    camera,
    renderer,
    setCustomRenderer: (fn) => { customFn = fn; }
  };
  const boardRoot = new THREE.Group();
  const placement = {
    group: new THREE.Group(),
    state: { phase: 'placing', anchorState: 'none', baseYaw: 0 }
  };
  const content = {
    boardRoot,
    setBoardScale(s) { boardRoot.scale.setScalar(s); },
    markShadowDirty() {}
  };
  const bgEl = { hidden: true };
  const controlsEl = { hidden: true };
  const rotatePromptEl = { hidden: true };
  const videoLeft = { srcObject: null, play: async () => {} };
  const videoRight = { srcObject: null, play: async () => {} };

  const events = { entered: 0, exited: 0, placed: 0, paused: 0 };
  const stereo = createStereoAR({
    app,
    placement,
    content,
    bgEl,
    controlsEl,
    rotatePromptEl,
    videoLeft,
    videoRight,
    ipd: 0.064,
    placeDwellMs: 1000,
    onEnter: () => events.entered++,
    onPlaced: () => events.placed++,
    onExit: ({ pausedForPortrait } = {}) => {
      events.exited++;
      if (pausedForPortrait) events.paused++;
    }
  });

  return {
    stereo, camera, renderer, app, placement, boardRoot,
    bgEl, controlsEl, rotatePromptEl, videoLeft, videoRight,
    viewports, renders, events,
    getCustomFn: () => customFn,
    getTracksStopped: () => tracksStopped,
    incTracksStopped: () => { tracksStopped++; }
  };
}

test('clampIpd keeps eye separation inside safe VR Box bounds', () => {
  assert.equal(clampIpd(0.064), 0.064);
  assert.equal(clampIpd(0.01), 0.04);
  assert.equal(clampIpd(0.2), 0.08);
  assert.equal(clampIpd(NaN), 0.064);
});

test('isLandscapeViewport and computeVirtualPlaneHit enforce horizontal bounds safely', () => {
  assert.equal(isLandscapeViewport(800, 400), true);
  assert.equal(isLandscapeViewport(400, 800), false);
  assert.equal(isLandscapeViewport(500, 500), false);

  const raycaster = new THREE.Raycaster();
  raycaster.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.2, -1).normalize());
  assert.equal(computeVirtualPlaneHit(raycaster), null); // looking upward

  raycaster.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.5, -0.866).normalize());
  const hit = computeVirtualPlaneHit(raycaster, { planeY: -0.58, minDist: 0.72, maxDist: 1.85 });
  assert.ok(hit);
  assert.ok(Math.abs(hit.y - (-0.58)) < 1e-6);
  assert.ok(Math.hypot(hit.x, hit.z) >= 0.72 && Math.hypot(hit.x, hit.z) <= 1.85);
});

test('computeOrientationQuaternion returns unit quaternion across screen angles', () => {
  const q0 = computeOrientationQuaternion(0, 90, 0, 0);
  assert.ok(Math.abs(q0.length() - 1) < 1e-6);
  const q90 = computeOrientationQuaternion(45, 75, -10, 90);
  assert.ok(Math.abs(q90.length() - 1) < 1e-6);
});

test('Stereo AR gates portrait mode with rotate prompt and auto-enters on landscape rotation', async () => {
  const prevWinW = globalThis.innerWidth;
  const prevWinH = globalThis.innerHeight;
  const prevAdd = globalThis.addEventListener;
  const prevRem = globalThis.removeEventListener;
  const listeners = new Map();
  globalThis.addEventListener = (type, fn) => {
    const arr = listeners.get(type) ?? [];
    arr.push(fn);
    listeners.set(type, arr);
  };
  globalThis.removeEventListener = (type, fn) => {
    const arr = (listeners.get(type) ?? []).filter((f) => f !== fn);
    listeners.set(type, arr);
  };
  globalThis.innerWidth = 400;
  globalThis.innerHeight = 800;

  try {
    const h = makeStereoHarness();
    const entered = await h.stereo.enter({ useCamera: false });
    assert.equal(entered, false);
    assert.equal(h.stereo.active, false);
    assert.equal(h.stereo.waitingForLandscape, true);
    assert.equal(h.rotatePromptEl.hidden, false);
    assert.equal(h.controlsEl.hidden, true);

    // Rotate to landscape -> automatically activates in 'placing' phase.
    globalThis.innerWidth = 800;
    globalThis.innerHeight = 400;
    for (const fn of listeners.get('resize') ?? []) fn();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(h.stereo.active, true);
    assert.equal(h.stereo.waitingForLandscape, false);
    assert.equal(h.rotatePromptEl.hidden, true);
    assert.equal(h.controlsEl.hidden, false);
    assert.equal(h.stereo.phase, 'placing');

    // Rotate back to portrait -> pauses cleanly and shows rotate prompt again.
    globalThis.innerWidth = 400;
    globalThis.innerHeight = 800;
    for (const fn of listeners.get('resize') ?? []) fn();
    assert.equal(h.stereo.active, false);
    assert.equal(h.stereo.waitingForLandscape, true);
    assert.equal(h.events.paused, 1);
    assert.equal(h.rotatePromptEl.hidden, false);

    h.stereo.exit();
    assert.equal(h.stereo.waitingForLandscape, false);
    assert.equal(h.rotatePromptEl.hidden, true);
  } finally {
    globalThis.innerWidth = prevWinW;
    globalThis.innerHeight = prevWinH;
    globalThis.addEventListener = prevAdd;
    globalThis.removeEventListener = prevRem;
  }
});

test('createStereoAR starts in placing phase, places on steady gaze, supports 3D toolbar, and restores cleanly on exit', async () => {
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevWinW = globalThis.innerWidth;
  const prevWinH = globalThis.innerHeight;
  globalThis.innerWidth = 800;
  globalThis.innerHeight = 400;

  const h = makeStereoHarness();
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop: () => h.incTracksStopped() }]
        })
      }
    },
    configurable: true
  });

  try {
    await h.stereo.enter({ useCamera: true });
    assert.equal(h.stereo.active, true);
    assert.equal(h.events.entered, 1);
    assert.equal(h.bgEl.hidden, false);
    assert.equal(h.controlsEl.hidden, false);
    assert.equal(h.stereo.phase, 'placing');
    assert.equal(h.placement.state.phase, 'placing');
    assert.equal(h.placement.group.visible, false);
    assert.equal(typeof h.getCustomFn(), 'function');
    assert.ok(h.videoLeft.srcObject && h.videoRight.srcObject);

    // Steady gaze on virtual tabletop places board after placeDwellMs (1000ms).
    assert.equal(h.stereo.update(0), true);
    assert.equal(h.stereo.phase, 'placing');
    assert.equal(h.stereo.update(500), true);
    assert.ok(Math.abs(h.stereo.placeProgress - 0.5) < 1e-6);
    assert.equal(h.stereo.update(1050), true);
    assert.equal(h.stereo.phase, 'playing');
    assert.equal(h.placement.state.phase, 'playing');
    assert.equal(h.placement.state.anchorState, 'stereo');
    assert.equal(h.placement.group.visible, true);
    assert.equal(h.events.placed, 1);

    // Dual-viewport rendering renders both eyes cleanly.
    h.getCustomFn()(h.renderer, h.app.scene, h.camera);
    assert.equal(h.renders.length, 2);
    assert.deepEqual(h.viewports, [
      [0, 0, 400, 400],
      [400, 0, 400, 400]
    ]);

    // 3D toolbar Re-place returns to placing phase.
    h.stereo.toolbar.activateButton('replace');
    assert.equal(h.stereo.phase, 'placing');
    assert.equal(h.placement.group.visible, false);

    // Exit restores camera, placement, and stops camera tracks.
    h.stereo.exit();
    assert.equal(h.stereo.active, false);
    assert.equal(h.events.exited, 1);
    assert.equal(h.bgEl.hidden, true);
    assert.equal(h.controlsEl.hidden, true);
    assert.equal(h.getCustomFn(), null);
    assert.equal(h.getTracksStopped(), 1);
    assert.equal(h.videoLeft.srcObject, null);
    assert.equal(h.videoRight.srcObject, null);
    assert.equal(h.placement.state.phase, 'placing');
    assert.equal(h.placement.state.anchorState, 'none');
    assert.deepEqual(h.camera.position.toArray(), [1, 2, 3]);
  } finally {
    globalThis.innerWidth = prevWinW;
    globalThis.innerHeight = prevWinH;
    if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    else delete globalThis.navigator;
  }
});

test('Stereo AR toolbar cooldown prevents repeat-firing and placing mode follows camera heading', async () => {
  const prevWinW = globalThis.innerWidth;
  const prevWinH = globalThis.innerHeight;
  globalThis.innerWidth = 800;
  globalThis.innerHeight = 400;

  try {
    const h = makeStereoHarness();
    await h.stereo.enter({ useCamera: false });

    // Hold gaze straight on the 3D Recenter button -> triggers once, then stays in cooldown.
    const rc = new THREE.Raycaster(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.06, -1.05).normalize()
    );
    let firstProgressSeen = false;
    let secondCycleArmed = false;
    assert.equal(h.stereo.toolbar.updateGaze(rc, 0), true);
    assert.equal(h.stereo.toolbar.updateGaze(rc, 500), true);
    if (h.stereo.toolbar.progress > 0.5) firstProgressSeen = true;
    assert.equal(h.stereo.toolbar.updateGaze(rc, 950), true); // fires at 950ms
    assert.equal(h.stereo.toolbar.hoveredId, null);
    assert.equal(h.stereo.toolbar.updateGaze(rc, 1000), true); // inside cooldown
    assert.equal(h.stereo.toolbar.hoveredId, null);
    assert.equal(h.stereo.toolbar.updateGaze(rc, 1500), true); // still inside cooldown
    assert.equal(h.stereo.toolbar.hoveredId, null);
    // After cooldown expires (1950ms), looking at button can arm again cleanly.
    assert.equal(h.stereo.toolbar.updateGaze(rc, 2000), true);
    if (h.stereo.toolbar.hoveredId === 'recenter') secondCycleArmed = true;
    assert.equal(firstProgressSeen, true);
    assert.equal(secondCycleArmed, true);

    // Turning camera 90 degrees right while placing repositions the 3D toolbar ahead of viewer.
    h.camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
    h.camera.updateMatrixWorld(true);
    h.stereo.update(2100);
    assert.ok(h.stereo.toolbar.root.position.x > 0.9);
    assert.ok(Math.abs(h.stereo.toolbar.root.position.z) < 0.1);

    // Place board while facing right (+X), then turn away and recenter -> looks back at board!
    h.camera.quaternion.setFromEuler(new THREE.Euler(-0.5, -Math.PI / 2, 0, 'YXZ'));
    h.camera.updateMatrixWorld(true);
    h.stereo.update(2200);
    h.stereo.update(3300);
    assert.equal(h.stereo.phase, 'playing');
    assert.ok(h.placement.group.position.x > 0.5);

    h.stereo.beginLook(0, 0);
    h.stereo.lookTo(300, 0);
    h.stereo.endLook();
    h.stereo.recenter();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(h.camera.quaternion);
    const toBoard = new THREE.Vector3(
      h.placement.group.position.x,
      0,
      h.placement.group.position.z
    ).normalize();
    fwd.y = 0;
    fwd.normalize();
    assert.ok(fwd.dot(toBoard) > 0.99);

    h.stereo.exit();
  } finally {
    globalThis.innerWidth = prevWinW;
    globalThis.innerHeight = prevWinH;
  }
});

test('Stereo AR exit during pending motion permission aborts cleanly without firing onEnter or leaking listener', async () => {
  const prevWinW = globalThis.innerWidth;
  const prevWinH = globalThis.innerHeight;
  const prevDev = globalThis.DeviceOrientationEvent;
  const prevAdd = globalThis.addEventListener;
  globalThis.innerWidth = 800;
  globalThis.innerHeight = 400;

  let resolvePerm;
  let orientationListeners = 0;
  globalThis.DeviceOrientationEvent = {
    requestPermission: () => new Promise((r) => { resolvePerm = r; })
  };
  globalThis.addEventListener = (type) => {
    if (type === 'deviceorientation') orientationListeners++;
  };

  try {
    const h = makeStereoHarness();
    const enterPromise = h.stereo.enter({ useCamera: false });
    assert.equal(h.stereo.active, true);
    h.stereo.exit();
    resolvePerm('granted');
    const entered = await enterPromise;
    assert.equal(entered, false);
    assert.equal(h.events.entered, 0);
    assert.equal(orientationListeners, 0);
  } finally {
    globalThis.innerWidth = prevWinW;
    globalThis.innerHeight = prevWinH;
    globalThis.DeviceOrientationEvent = prevDev;
    globalThis.addEventListener = prevAdd;
  }
});
