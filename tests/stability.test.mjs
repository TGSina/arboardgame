import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Game } from '../js/core/game.js';
import { createBoardScene } from '../js/view/board-scene.js';
import { createDebug } from '../js/debug/debug.js';
import { setupGestures } from '../js/xr/gestures.js';
import { checkARSupport } from '../js/xr/support.js';

function withStubDocument(fn) {
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 0,
        font: '',
        textAlign: '',
        textBaseline: '',
        fillRect() {},
        strokeRect() {},
        fillText() {}
      })
    })
  };
  try {
    return fn();
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

test('WebXR availability diagnostics cover fallback and supported states', async () => {
  const insecure = await checkARSupport({ isSecureContext: false, xr: {} });
  assert.equal(insecure.supported, false);
  assert.equal(insecure.code, 'insecure-context');

  const noXr = await checkARSupport({ isSecureContext: true, xr: null });
  assert.equal(noXr.supported, false);
  assert.equal(noXr.code, 'no-webxr');

  const unsupported = await checkARSupport({
    isSecureContext: true,
    xr: { isSessionSupported: async () => false }
  });
  assert.equal(unsupported.supported, false);
  assert.equal(unsupported.code, 'unsupported');

  const rejected = await checkARSupport({
    isSecureContext: true,
    xr: { isSessionSupported: async () => { throw new Error('blocked'); } }
  });
  assert.equal(rejected.supported, false);
  assert.equal(rejected.code, 'error');

  const supported = await checkARSupport({
    isSecureContext: true,
    xr: { isSessionSupported: async () => true }
  });
  assert.equal(supported.supported, true);
  assert.equal(supported.code, 'supported');
});

test('board scene skips steady-state and rigid-translation shadow updates, refreshing on moves, animations, and scale', () => {
  withStubDocument(() => {
    const game = new Game();
    const content = createBoardScene({ game, shadowMapSize: 512, outlines: false });

    assert.equal(content.sun.shadow.mapSize.x, 512);
    assert.equal(content.boardView.pickMesh.visible, false);
    for (const batch of content.boardView.batches.values()) {
      assert.equal(batch.outline.visible, false);
    }

    assert.equal(content.consumeShadowDirty(false), true);
    assert.equal(content.consumeShadowDirty(false), false);

    assert.equal(content.consumeShadowDirty(true), true);
    assert.equal(content.consumeShadowDirty(false), false);

    // sun is a child of boardRoot, so anchor jitter / rigid translation must not trigger shadow re-renders.
    content.boardRoot.position.x = 0.25;
    assert.equal(content.consumeShadowDirty(false), false);

    content.setBoardScale(1.4);
    assert.equal(content.consumeShadowDirty(false), true);
    assert.equal(content.consumeShadowDirty(false), false);

    game.tryMove('e2', 'e4');
    content.boardView.syncFrom(game);
    assert.equal(content.consumeShadowDirty(false), true);
    assert.equal(content.consumeShadowDirty(false), false);
  });
});

test('repeated game resets reuse pooled instances and debug cleanup disposes helpers and planes', () => {
  withStubDocument(() => {
    const game = new Game();
    const content = createBoardScene({ game });
    const initialGeometries = new Set(
      [...content.boardView.batches.values()].map((batch) => batch.surface.geometry)
    );

    for (let i = 0; i < 20; i++) {
      game.tryMove('e2', 'e4');
      game.tryMove('e7', 'e5');
      content.boardView.syncFrom(game);
      game.reset();
      content.boardView.syncFrom(game);
    }

    assert.equal(content.boardView.pieceInstances.size, 32);
    for (const batch of content.boardView.batches.values()) {
      assert.ok(initialGeometries.has(batch.surface.geometry));
    }

    content.boardView.setModelDebugVisible(true);
    assert.equal(content.boardView.modelDebugPivots.size, 32);
    content.boardView.setModelDebugVisible(false);
    assert.equal(content.boardView.modelDebugPivots.size, 0);
    assert.equal(content.boardView.modelDebug.children.length, 0);
  });

  const scene = new THREE.Scene();
  const dbg = createDebug(scene);
  const plane = {
    orientation: 'horizontal',
    lastChangedTime: 1,
    polygon: [
      { x: -0.2, z: -0.2 },
      { x: 0.2, z: -0.2 },
      { x: 0.2, z: 0.2 },
      { x: -0.2, z: 0.2 }
    ],
    planeSpace: {}
  };
  const frame = {
    detectedPlanes: new Set([plane]),
    getHitTestResults: () => [],
    getPose: () => ({ transform: { matrix: new THREE.Matrix4().elements } })
  };
  dbg.update(frame, {});
  assert.equal(dbg.stats.planes, 1);
  dbg.clear();
  assert.equal(dbg.stats.planes, -1);
  assert.equal(dbg.root.children.length, 2); // AxesHelper + Points only
});

test('gestures.reset() clears active pointers after interruption', () => {
  const listeners = new Map();
  const el = {
    addEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    setPointerCapture() {},
    dispatch(type, props = {}) {
      for (const fn of listeners.get(type) ?? []) fn({ type, preventDefault() {}, ...props });
    }
  };
  let drags = 0;
  let taps = 0;
  const gestures = setupGestures(el, { onDrag: () => drags++, onTap: () => taps++ });
  el.dispatch('pointerdown', { pointerId: 1, clientX: 10, clientY: 10 });
  gestures.reset();
  el.dispatch('pointermove', { pointerId: 1, clientX: 40, clientY: 40 });
  el.dispatch('pointerup', { pointerId: 1, clientX: 40, clientY: 40 });
  assert.equal(drags, 0);
  assert.equal(taps, 0);
});
