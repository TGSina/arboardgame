import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createTabletopFallback } from '../js/xr/tabletop-fallback.js';

function makeFixture({ showcase = false } = {}) {
  const camera = new THREE.PerspectiveCamera(70, 1, 0.01, 20);
  const group = new THREE.Group();
  const boardRoot = new THREE.Group();
  group.add(boardRoot);
  let shadowMarked = 0;
  let entered = null;
  let exited = 0;
  let scale = 1;
  const placement = { group, state: { phase: 'placing', anchorState: 'none', baseYaw: 1 } };
  const content = {
    boardRoot,
    markShadowDirty: () => { shadowMarked++; },
    setBoardScale: (s) => { scale = s; boardRoot.scale.setScalar(s); return s; }
  };
  const tt = createTabletopFallback({
    app: { camera },
    placement,
    content,
    showcase,
    onEnter: (info) => { entered = info; },
    onExit: () => { exited++; }
  });
  return { tt, camera, placement, boardRoot, get scale() { return scale; }, get shadowMarked() { return shadowMarked; }, get entered() { return entered; }, get exited() { return exited; } };
}

test('tabletop fallback centers board, positions camera, orbits, clamps zoom, and exits cleanly', () => {
  const fx = makeFixture();
  assert.equal(fx.tt.active, false);

  fx.tt.enter();
  assert.equal(fx.tt.active, true);
  assert.equal(fx.scale, 1);
  assert.equal(fx.placement.state.phase, 'playing');
  assert.equal(fx.placement.state.anchorState, 'tabletop');
  assert.equal(fx.placement.group.visible, true);
  assert.equal(fx.shadowMarked, 1);
  assert.deepEqual(fx.entered, { showcase: false });
  assert.ok(fx.camera.position.y > 0.3);

  const yaw0 = fx.tt.state.yaw;
  fx.tt.beginOrbit(100, 100);
  fx.tt.orbitTo(150, 130);
  fx.tt.endOrbit();
  assert.ok(fx.tt.state.yaw < yaw0);
  assert.ok(fx.tt.state.pitch > 0.88);

  // Zoom clamps safely within [0.42, 1.65]
  assert.equal(fx.tt.zoomBy(100), 0.42);
  assert.equal(fx.tt.zoomBy(0.01), 1.65);

  fx.tt.resetView();
  assert.equal(fx.tt.state.yaw, 0);

  fx.tt.exit();
  assert.equal(fx.tt.active, false);
  assert.equal(fx.exited, 1);

  // Scale and placement phase are normalized on enter and restored on exit.
  fx.placement.state.phase = 'placing';
  fx.placement.state.anchorState = 'none';
  fx.boardRoot.scale.setScalar(2.4);
  fx.tt.enter();
  assert.equal(fx.scale, 1);
  assert.equal(fx.placement.state.phase, 'playing');
  fx.tt.exit();
  assert.equal(fx.scale, 2.4);
  assert.equal(fx.placement.state.phase, 'placing');
  assert.equal(fx.placement.state.anchorState, 'none');
});

test('showcase mode blocks manual orbit, marks showcase anchorState, and gently auto-rotates', () => {
  const fx = makeFixture({ showcase: true });
  fx.tt.enter();
  assert.equal(fx.placement.state.anchorState, 'showcase');
  assert.deepEqual(fx.entered, { showcase: true });

  fx.tt.orbitBy(200, 100);
  assert.equal(fx.tt.state.yaw, 0);

  fx.tt.update(0);
  fx.tt.update(500); // dt clamped to 0.1s -> +0.022 rad (prevents tab-switch spin jumps)
  assert.ok(Math.abs(fx.tt.state.yaw - 0.022) < 1e-6);
  fx.tt.update(550); // +0.05s -> +0.011 rad
  assert.ok(Math.abs(fx.tt.state.yaw - 0.033) < 1e-6);

  // setShowcase(true) transitions an active tabletop instance into showcase mode (host init.showcase)
  const fx2 = makeFixture({ showcase: false });
  fx2.tt.enter();
  fx2.tt.setShowcase(true);
  assert.equal(fx2.tt.showcase, true);
  assert.equal(fx2.placement.state.anchorState, 'showcase');
  fx2.tt.orbitBy(200, 100);
  assert.equal(fx2.tt.state.yaw, 0);
});

test('attachWheel zooms camera on scroll events', () => {
  const fx = makeFixture();
  fx.tt.enter();
  const listeners = new Map();
  const el = {
    addEventListener: (t, fn) => listeners.set(t, fn),
    removeEventListener: (t) => listeners.delete(t)
  };
  const detach = fx.tt.attachWheel(el);
  const d0 = fx.tt.state.distance;
  let prevented = false;
  listeners.get('wheel')({ deltaY: -100, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.ok(fx.tt.state.distance < d0);
  detach();
  assert.equal(listeners.size, 0);
});
