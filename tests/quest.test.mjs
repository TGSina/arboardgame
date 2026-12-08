import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Game } from '../js/core/game.js';
import { SURFACE_Y } from '../js/view/board.js';
import { BoardView } from '../js/view/board-view.js';
import { MoveHints } from '../js/view/move-hints.js';
import { MoveAnimator } from '../js/view/animations.js';
import { createInteraction } from '../js/view/interaction.js';
import { BoardManipulation, MAX_TABLE_OFFSET } from '../js/xr/manipulation.js';
import { createPlacement } from '../js/xr/placement.js';
import { detectQuestPlatform } from '../js/xr/platform.js';
import { createQuestPanel } from '../js/xr/quest-panel.js';
import { createQuestControllers } from '../js/xr/quest-controllers.js';

function withStubCanvasDocument(fn) {
  const previous = globalThis.document;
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
        clearRect() {},
        beginPath() {},
        roundRect() {},
        rect() {},
        fill() {},
        stroke() {},
        fillText() {}
      })
    })
  };
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function aimAt(obj, from, to) {
  obj.position.copy(from);
  obj.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 0, -1),
    to.clone().sub(from).normalize()
  );
  obj.updateMatrixWorld(true);
}

test('detectQuestPlatform identifies Quest Browser without affecting Android phones', () => {
  const quest3UA = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/34.0.0.0 Chrome/128.0.6613.137 VR Safari/537.36';
  const androidPhoneUA = 'Mozilla/5.0 (Linux; Android 15; SM-A566B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36';
  const desktopUA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';

  assert.equal(detectQuestPlatform({ userAgent: quest3UA, search: '' }), true);
  assert.equal(detectQuestPlatform({ userAgent: androidPhoneUA, search: '' }), false);
  assert.equal(detectQuestPlatform({ userAgent: desktopUA, search: '' }), false);
  assert.equal(detectQuestPlatform({ userAgent: androidPhoneUA, search: '?quest=1' }), true);
  assert.equal(detectQuestPlatform({ userAgent: quest3UA, search: '?quest=0' }), false);
});

test('MoveHints.setHover shows and clears the controller square hover ring', () => {
  const root = new THREE.Group();
  const hints = new MoveHints({ root });
  assert.equal(hints.hoverRing.visible, false);

  hints.setHover('e4');
  assert.equal(hints.hoverRing.visible, true);
  assert.ok(Math.abs(hints.hoverRing.position.x - 0.025) < 1e-6);
  assert.ok(Math.abs(hints.hoverRing.position.z - 0.025) < 1e-6);

  hints.setHover(null);
  assert.equal(hints.hoverRing.visible, false);
});

test('Quest placement provides fallback reticle when hit-test misses, while Android stays strict', () => {
  const makeApp = () => {
    const frameCbs = [];
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.01, 20);
    camera.position.set(0, 1.4, 0);
    camera.updateMatrixWorld(true);
    return {
      scene,
      camera,
      hit: { hasPose: false, ok: false, last: null, matrix: new THREE.Matrix4() },
      onXRFrame: (cb) => frameCbs.push(cb),
      tickFrame: (ts = 16) => frameCbs.forEach((cb) => cb(ts, {}, {}))
    };
  };

  const androidApp = makeApp();
  const androidPlacement = createPlacement({
    app: androidApp,
    boardRoot: new THREE.Group(),
    boardSize: 0.4,
    isQuest: false
  });
  androidApp.tickFrame();
  assert.equal(androidPlacement.reticle.visible, false);
  androidPlacement.requestPlace();
  androidApp.tickFrame(32);
  assert.equal(androidPlacement.state.phase, 'placing');

  const questApp = makeApp();
  const questPlacement = createPlacement({
    app: questApp,
    boardRoot: new THREE.Group(),
    boardSize: 0.4,
    isQuest: true
  });
  questApp.tickFrame();
  assert.equal(questPlacement.reticle.visible, true);
  questPlacement.requestPlace();
  questApp.tickFrame(32);
  assert.equal(questPlacement.state.phase, 'playing');
  assert.equal(questPlacement.state.anchorState, 'fallback');
});

test('Quest controllers select and move pieces via raycast, handle modal buttons, and adjust board', () => {
  withStubCanvasDocument(() => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.01, 20);
    camera.position.set(0, 0.8, 0.6);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);

    const ctrl0 = new THREE.Group();
    const ctrl1 = new THREE.Group();
    const renderer = {
      xr: {
        getController: (index) => (index === 0 ? ctrl0 : ctrl1)
      }
    };
    const app = { scene, renderer, camera };

    const boardRoot = new THREE.Group();
    const placementGroup = new THREE.Group();
    placementGroup.add(boardRoot);
    scene.add(placementGroup);
    placementGroup.updateMatrixWorld(true);

    const game = new Game();
    const boardView = new BoardView(game);
    boardRoot.add(boardView.root);
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.44).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial()
    );
    surface.position.y = SURFACE_Y;
    boardRoot.add(surface);
    const content = {
      boardRoot,
      surface,
      boardView,
      setBoardScale: (s) => {
        const clamped = Math.min(3, Math.max(0.4, s));
        boardRoot.scale.setScalar(clamped);
        return clamped;
      }
    };

    const hints = new MoveHints({ root: boardRoot });
    const animator = new MoveAnimator({ boardView, duration: 10 });
    const hud = { flashStatus() {}, setStatus() {}, setCheck() {} };
    const placement = {
      group: placementGroup,
      state: { phase: 'playing', baseYaw: 0 },
      requestPlace() {},
      reset() { placement.state.phase = 'placing'; }
    };
    const manipulation = new BoardManipulation({
      camera,
      placement,
      boardRoot,
      setBoardScale: content.setBoardScale
    });

    const interaction = createInteraction({
      camera,
      controller: ctrl0,
      content,
      game,
      hints,
      animator,
      hud
    });

    let resetCount = 0;
    const questPanel = createQuestPanel({
      scene,
      onChoosePromotion: (p) => interaction.choosePromotion(p),
      onCancelPromotion: () => interaction.cancelPromotion(),
      onNewGame: () => { game.reset(); boardView.syncFrom(game); resetCount++; },
      onResign: () => { game.resign(); questPanel.showResult(game.status()); },
      onResetPlacement: () => placement.reset()
    });

    const qc = createQuestControllers({
      app,
      content,
      placement,
      manipulation,
      interaction,
      hints,
      animator,
      game,
      hud,
      questPanel,
      onNewGame: () => { game.reset(); boardView.syncFrom(game); resetCount++; },
      onCancelPromotion: () => interaction.cancelPromotion()
    });

    const rightSource = {
      handedness: 'right',
      gamepad: {
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 6 }, () => ({ pressed: false }))
      }
    };
    ctrl0.dispatchEvent({ type: 'connected', data: rightSource });

    // Aim right controller at e2 (col 4 -> x=0.025, row 6 -> z=0.125)
    aimAt(ctrl0, new THREE.Vector3(0.025, 0.5, 0.3), new THREE.Vector3(0.025, SURFACE_Y, 0.125));
    qc.update(16);
    assert.equal(hints.hoverSquare, 'e2');
    ctrl0.dispatchEvent({ type: 'select' });
    assert.equal(interaction.selectedSquare, 'e2');

    // Aim at e4 (col 4 -> x=0.025, row 4 -> z=0.025) and move
    aimAt(ctrl0, new THREE.Vector3(0.025, 0.5, 0.3), new THREE.Vector3(0.025, SURFACE_Y, 0.025));
    qc.update(32);
    assert.equal(hints.hoverSquare, 'e4');
    ctrl0.dispatchEvent({ type: 'select' });
    assert.equal(game.turn(), 'black');

    animator.update(0);
    animator.update(20);

    // Test Grip drag clamping
    aimAt(ctrl0, new THREE.Vector3(0.025, 0.5, 0.3), new THREE.Vector3(0.025, SURFACE_Y, 0.025));
    ctrl0.dispatchEvent({ type: 'squeezestart' });
    aimAt(ctrl0, new THREE.Vector3(0.025, 0.5, 0.3), new THREE.Vector3(2.0, SURFACE_Y, 0.025));
    qc.update(48);
    assert.ok(Math.abs(boardRoot.position.length() - MAX_TABLE_OFFSET) < 1e-4);
    ctrl0.dispatchEvent({ type: 'squeezeend' });

    // Test right thumbstick rotation & scale, then stick-click reset
    rightSource.gamepad.axes = [0, 0, 1, -1];
    qc.update(80);
    assert.ok(boardRoot.rotation.y < 0);
    assert.ok(boardRoot.scale.x > 1);
    rightSource.gamepad.axes = [0, 0, 0, 0];

    rightSource.gamepad.buttons[3].pressed = true;
    qc.update(96);
    rightSource.gamepad.buttons[3].pressed = false;
    assert.deepEqual(boardRoot.position.toArray(), [0, 0, 0]);
    assert.equal(boardRoot.scale.x, 1);

    // Test right B toggles helper when nothing selected
    const beforeHelp = questPanel.helpExpanded;
    rightSource.gamepad.buttons[5].pressed = true;
    qc.update(112);
    rightSource.gamepad.buttons[5].pressed = false;
    assert.equal(questPanel.helpExpanded, !beforeHelp);

    // Test resign modal + A confirm + A new game
    questPanel.showResign();
    rightSource.gamepad.buttons[4].pressed = true;
    qc.update(128);
    rightSource.gamepad.buttons[4].pressed = false;
    qc.update(136);
    assert.equal(game.status().state, 'resigned');
    assert.equal(questPanel.modalType, 'result');

    rightSource.gamepad.buttons[4].pressed = true;
    qc.update(144);
    rightSource.gamepad.buttons[4].pressed = false;
    qc.update(152);
    assert.equal(resetCount, 1);
    assert.equal(game.status().state, 'playing');
  });
});
