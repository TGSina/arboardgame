import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Game } from '../js/core/game.js';
import { SURFACE_Y } from '../js/view/board.js';
import { BoardView } from '../js/view/board-view.js';
import { MoveHints } from '../js/view/move-hints.js';
import { MoveAnimator } from '../js/view/animations.js';
import { createInteraction } from '../js/view/interaction.js';
import { createHud } from '../js/ui/hud.js';
import { createPromotionDialog } from '../js/ui/promotion.js';
import { pieceLabel, selectedPieceText, setLocale } from '../js/ui/i18n.js';
import { createQuestPanel } from '../js/xr/quest-panel.js';

function makeElement() {
  return {
    dataset: {},
    classList: { toggle() {} },
    textContent: '',
    hidden: false,
    attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    focus() {},
    addEventListener() {}
  };
}

test('pieceLabel and selectedPieceText cover all 6 piece types in EN and FA', () => {
  const expectedEn = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
  const expectedFa = { p: 'سرباز', n: 'اسب', b: 'فیل', r: 'رخ', q: 'وزیر', k: 'شاه' };
  try {
    setLocale('en', { persist: false });
    for (const [type, name] of Object.entries(expectedEn)) {
      assert.equal(pieceLabel(type), name);
      assert.equal(pieceLabel(type.toUpperCase()), name);
      assert.equal(selectedPieceText({ type, color: 'white', square: 'e2' }), `Selected: White ${name} (e2)`);
    }
    assert.equal(selectedPieceText(null), '');
    assert.equal(selectedPieceText({ type: 'p' }), '');

    setLocale('fa', { persist: false });
    for (const [type, name] of Object.entries(expectedFa)) {
      assert.equal(pieceLabel(type), name);
      assert.equal(
        selectedPieceText({ type, color: 'black', square: 'e7' }),
        `انتخاب‌شده: ${name} سیاه (\u2066e7\u2069)`
      );
    }
  } finally {
    setLocale('en', { persist: false });
  }
});

test('interaction emits onSelectionChange on select, switch, move, and clear without duplicates', () => {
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

  const hints = new MoveHints({ root: boardRoot });
  const animator = new MoveAnimator({ boardView, duration: 10 });
  const hud = { flashStatus() {}, setStatus() {}, setCheck() {} };
  const events = [];
  const interaction = createInteraction({
    camera: new THREE.PerspectiveCamera(),
    content: { boardRoot, surface, boardView },
    game,
    hints,
    animator,
    hud,
    onSelectionChange: (piece) => events.push(piece)
  });

  interaction.clearSelection();
  assert.equal(events.length, 0);

  interaction.tapPiece('e2');
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'p');
  assert.equal(events[0].color, 'white');
  assert.equal(events[0].square, 'e2');
  assert.equal(interaction.selectedPiece.square, 'e2');

  interaction.tapPiece('g1');
  assert.equal(events.length, 2);
  assert.equal(events[1].type, 'n');
  assert.equal(events[1].square, 'g1');

  interaction.tapSquare('f3');
  assert.equal(events.length, 3);
  assert.equal(events[2], null);
  assert.equal(interaction.selectedPiece, null);
});

test('boardView always highlights and lifts the selected piece, shows dragGhost colors, and clears on cancel', () => {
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

  const hints = new MoveHints({ root: boardRoot });
  const animator = new MoveAnimator({ boardView, duration: 10 });
  const sounds = [];
  const interaction = createInteraction({
    camera: new THREE.PerspectiveCamera(),
    content: { boardRoot, surface, boardView },
    game,
    hints,
    animator,
    sound: { play: (name) => sounds.push(name) },
    hud: { flashStatus() {}, setStatus() {}, setCheck() {} }
  });

  interaction.tapPiece('e2');
  assert.equal(sounds.at(-1), 'select');
  assert.equal(boardView.selectedPieceOverlay.visible, true);
  assert.ok(boardView.getPieceInstance('white-p-e2').position.y > SURFACE_Y);
  assert.equal(interaction.isLegalTarget('e4'), true);
  assert.equal(interaction.isLegalTarget('e5'), false);

  interaction.setDragGhost(interaction.selectedPiece, 0.025, 0.025, { valid: true });
  assert.equal(boardView.dragGhost.visible, true);
  assert.equal(boardView.dragGhost.material.color.getHex(), boardView.dragGhostValidColor);

  interaction.setDragGhost(interaction.selectedPiece, 0.025, -0.025, { valid: false });
  assert.equal(boardView.dragGhost.material.color.getHex(), boardView.dragGhostInvalidColor);

  interaction.clearSelection({ playCancelSound: true });
  assert.equal(sounds.at(-1), 'cancel');
  assert.equal(boardView.selectedPieceOverlay.visible, false);
  assert.equal(boardView.dragGhost.visible, false);
  assert.equal(boardView.getPieceInstance('white-p-e2').position.y, SURFACE_Y);

  // Loading GLB geometries while a knight is selected preserves the knight overlay geometry.
  interaction.tapPiece('g1');
  const fakeGeos = Object.fromEntries(
    ['p', 'r', 'n', 'b', 'q', 'k'].map((t) => [t, new THREE.BoxGeometry(0.01, 0.01, 0.01)])
  );
  boardView.setModelGeometries(fakeGeos);
  assert.equal(boardView.selectedPieceOverlay.geometry, fakeGeos.n);
});

test('HUD selected-piece readout and promotion dialog follow locale switches', () => {
  const selectedEl = makeElement();
  const hud = createHud({
    statusEl: makeElement(),
    turnEl: makeElement(),
    turnLabelEl: makeElement(),
    selectedEl,
    hudEl: makeElement(),
    btnDebug: makeElement(),
    btnAnchor: makeElement()
  });
  const promoBtns = ['q', 'r', 'b', 'n'].map((key) => {
    const btn = makeElement();
    btn.dataset.promotion = key;
    return btn;
  });
  const promoEl = makeElement();
  promoEl.querySelector = () => makeElement();
  promoEl.querySelectorAll = () => promoBtns;
  const promo = createPromotionDialog({ element: promoEl, onChoose() {} });

  try {
    setLocale('en', { persist: false });
    hud.setSelectedPiece({ type: 'q', color: 'white', square: 'd1' });
    assert.equal(selectedEl.hidden, false);
    assert.equal(selectedEl.dataset.color, 'white');
    assert.equal(selectedEl.dataset.type, 'q');
    assert.equal(selectedEl.textContent, 'Selected: White Queen (d1)');
    assert.equal(promoBtns[0].attrs['aria-label'], 'Promote to queen');

    setLocale('fa', { persist: false });
    hud.refreshLocale();
    promo.refreshLocale();
    assert.equal(selectedEl.textContent, 'انتخاب‌شده: وزیر سفید (\u2066d1\u2069)');
    assert.equal(promoBtns[0].textContent, 'وزیر');

    hud.setSelectedPiece(null);
    assert.equal(selectedEl.hidden, true);
    assert.equal(selectedEl.textContent, '');
  } finally {
    setLocale('en', { persist: false });
  }
});

test('Quest panel draws selected piece text without overlapping the Controller Guide heading', () => {
  const drawn = [];
  const previous = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        fillStyle: '', strokeStyle: '', lineWidth: 0, font: '',
        textAlign: '', textBaseline: '',
        clearRect() {}, beginPath() {}, roundRect() {}, rect() {},
        fill() {}, stroke() {},
        fillText(text, _x, y) { drawn.push({ text, y }); }
      })
    })
  };
  try {
    setLocale('en', { persist: false });
    const panel = createQuestPanel({ scene: new THREE.Scene() });
    panel.setSelectedPiece({ type: 'n', color: 'black', square: 'b8' });
    panel.updatePose({
      camera: new THREE.PerspectiveCamera(),
      boardRoot: new THREE.Group(),
      currentPhase: 'playing'
    });
    const selDraw = drawn.find((d) => d.text === 'Selected: Black Knight (b8)');
    const guideDraw = drawn.find((d) => d.text === 'Controller Guide');
    assert.ok(selDraw, 'expected selected piece label to be drawn');
    assert.ok(guideDraw, 'expected Controller Guide heading to be drawn');
    // Selected strip occupies y=84..110; 20px Controller Guide heading needs top >= 114 (center >= 124).
    assert.ok(guideDraw.y >= 124, `expected guide heading y >= 124, got ${guideDraw.y}`);
  } finally {
    setLocale('en', { persist: false });
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});
