import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Game } from '../js/core/game.js';
import { createBoardScene } from '../js/view/board-scene.js';
import { createPieceMaterials } from '../js/view/pieces.js';
import { MoveHints } from '../js/view/move-hints.js';
import { applyTheme, DEFAULT_THEME, resolveTheme, THEME_IDS, THEMES } from '../js/theme/themes.js';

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
        fillRect() {},
        strokeRect() {},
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

test('themes define non-pure-black/white palettes and resolve unknown ids safely', () => {
  assert.deepEqual(THEME_IDS, ['walnut', 'aubergine', 'classic']);
  assert.equal(resolveTheme('unknown-id').id, DEFAULT_THEME);
  for (const id of THEME_IDS) {
    const theme = THEMES[id];
    assert.ok(theme.label.fa && theme.label.en);
    assert.notEqual(theme.css.paper.toLowerCase(), '#ffffff');
    assert.notEqual(theme.css.ink.toLowerCase(), '#000000');
    assert.notEqual(theme.css.pageBg.toLowerCase(), '#000000');
  }
});

test('applyTheme sets CSS custom properties and data-theme on root element', () => {
  const props = new Map();
  const root = {
    dataset: {},
    style: { setProperty: (k, v) => props.set(k, v) }
  };

  applyTheme('aubergine', root);
  assert.equal(root.dataset.theme, 'aubergine');
  assert.equal(props.get('--paper'), THEMES.aubergine.css.paper);
  assert.equal(props.get('--accent'), THEMES.aubergine.css.accent);
  assert.equal(props.get('--gold'), THEMES.aubergine.css.gold);

  applyTheme({ paper: '#faf4e6', ink: '#1b1229' }, root);
  assert.equal(props.get('--paper'), '#faf4e6');
});

test('boardScene.setTheme and MoveHints.setTheme switch board, pieces, and hint colors dynamically', () => {
  withStubCanvasDocument(() => {
    const content = createBoardScene({ game: new Game(), theme: 'walnut' });
    const hints = new MoveHints({ root: content.boardRoot });
    hints.setTheme(content.theme.scene);

    assert.equal(content.theme.id, 'walnut');
    const frame = content.boardRoot.getObjectByName('boardModel').getObjectByName('frame');
    assert.equal(frame.material.color.getHex(), THEMES.walnut.scene.frameColor);
    assert.equal(createPieceMaterials('black').surface.color.getHex(), THEMES.walnut.scene.blackPiece);
    assert.equal(hints.selectedColor.getHex(), THEMES.walnut.scene.selectedHint);

    content.setTheme('aubergine');
    hints.setTheme(content.theme.scene);
    assert.equal(content.theme.id, 'aubergine');
    assert.equal(frame.material.color.getHex(), THEMES.aubergine.scene.frameColor);
    assert.equal(createPieceMaterials('black').surface.color.getHex(), THEMES.aubergine.scene.blackPiece);
    assert.equal(hints.selectedColor.getHex(), THEMES.aubergine.scene.selectedHint);

    // Restore default materials so other tests see a clean state
    content.setTheme(DEFAULT_THEME);
  });
});
