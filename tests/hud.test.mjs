import test from 'node:test';
import assert from 'node:assert/strict';
import { createHud } from '../js/ui/hud.js';

function makeElement() {
  return {
    dataset: {},
    classList: { toggle() {} },
    textContent: '',
    hidden: false
  };
}

test('turn badge shows the side to move and the winner when play ends', () => {
  const turnEl = makeElement();
  const turnLabelEl = makeElement();
  const hud = createHud({
    statusEl: makeElement(),
    turnEl,
    turnLabelEl,
    hudEl: makeElement(),
    btnDebug: makeElement(),
    btnAnchor: makeElement()
  });

  hud.setTurn({ turn: 'white', state: 'playing', over: false });
  assert.equal(turnEl.hidden, false);
  assert.equal(turnEl.dataset.turn, 'white');
  assert.equal(turnLabelEl.textContent, 'white to move');

  hud.setTurn({ turn: 'black', state: 'checkmate', winner: 'white', over: true });
  assert.equal(turnEl.dataset.turn, 'white');
  assert.equal(turnLabelEl.textContent, 'white wins');

  hud.setTurn(null);
  assert.equal(turnEl.hidden, true);
});
