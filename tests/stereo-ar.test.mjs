import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { clampIpd, computeOrientationQuaternion, createStereoAR } from '../js/xr/stereo-ar.js';

test('clampIpd keeps eye separation inside safe VR Box bounds', () => {
  assert.equal(clampIpd(0.064), 0.064);
  assert.equal(clampIpd(0.01), 0.04);
  assert.equal(clampIpd(0.2), 0.08);
  assert.equal(clampIpd(NaN), 0.064);
});

test('computeOrientationQuaternion returns unit quaternion across screen angles', () => {
  const q0 = computeOrientationQuaternion(0, 90, 0, 0);
  assert.ok(Math.abs(q0.length() - 1) < 1e-6);
  const q90 = computeOrientationQuaternion(45, 75, -10, 90);
  assert.ok(Math.abs(q90.length() - 1) < 1e-6);
});

test('createStereoAR enters dual-viewport stereo rendering, switches phase, and restores state cleanly on exit', async () => {
  const camera = new THREE.PerspectiveCamera(70, 0.5, 0.01, 20);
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
  const videoLeft = { srcObject: null, play: async () => {} };
  const videoRight = { srcObject: null, play: async () => {} };

  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevWinW = globalThis.innerWidth;
  const prevWinH = globalThis.innerHeight;
  globalThis.innerWidth = 800;
  globalThis.innerHeight = 400;
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop: () => { tracksStopped++; } }]
        })
      }
    },
    configurable: true
  });

  try {
    let entered = 0;
    let exited = 0;
    const stereo = createStereoAR({
      app,
      placement,
      content,
      bgEl,
      videoLeft,
      videoRight,
      ipd: 0.064,
      onEnter: () => entered++,
      onExit: () => exited++
    });

    await stereo.enter({ useCamera: true });
    assert.equal(stereo.active, true);
    assert.equal(entered, 1);
    assert.equal(bgEl.hidden, false);
    assert.equal(placement.state.phase, 'playing');
    assert.equal(placement.state.anchorState, 'stereo');
    assert.equal(typeof customFn, 'function');
    assert.ok(videoLeft.srcObject && videoRight.srcObject);

    customFn(renderer, app.scene, camera);
    assert.equal(renders.length, 2);
    assert.deepEqual(viewports, [
      [0, 0, 400, 400],
      [400, 0, 400, 400]
    ]);

    stereo.exit();
    assert.equal(stereo.active, false);
    assert.equal(exited, 1);
    assert.equal(bgEl.hidden, true);
    assert.equal(customFn, null);
    assert.equal(tracksStopped, 1);
    assert.equal(videoLeft.srcObject, null);
    assert.equal(videoRight.srcObject, null);
    assert.equal(placement.state.phase, 'placing');
    assert.equal(placement.state.anchorState, 'none');
    assert.deepEqual(camera.position.toArray(), [1, 2, 3]);
  } finally {
    globalThis.innerWidth = prevWinW;
    globalThis.innerHeight = prevWinH;
    if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    else delete globalThis.navigator;
  }
});
