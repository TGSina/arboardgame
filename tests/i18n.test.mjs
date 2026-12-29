import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arButtonLabel,
  getLocale,
  isRtl,
  L,
  num,
  onLocaleChange,
  resultDialogCopy,
  setLocale,
  statusSentence,
  turnBadgeText
} from '../js/ui/i18n.js';
import { createHud } from '../js/ui/hud.js';
import { checkARSupport } from '../js/xr/support.js';
import { formatHandDetail } from '../js/ui/hand-indicator.js';

function makeElement() {
  return {
    dataset: {},
    classList: { toggle() {} },
    textContent: '',
    hidden: false
  };
}

test('setLocale switches RTL/LTR, notifies listeners, and formats Persian digits', () => {
  const seen = [];
  const off = onLocaleChange((next) => seen.push(next));
  try {
    setLocale('fa', { persist: false });
    assert.equal(getLocale(), 'fa');
    assert.equal(isRtl(), true);
    assert.equal(L('سلام', 'Hello'), 'سلام');
    assert.equal(num('12345'), '۱۲۳۴۵');
    assert.equal(num(-5), '\u2066−۵\u2069');
    assert.equal(arButtonLabel('START AR'), 'شروع واقعیت افزوده');

    setLocale('en', { persist: false });
    assert.equal(getLocale(), 'en');
    assert.equal(isRtl(), false);
    assert.equal(L('سلام', 'Hello'), 'Hello');
    assert.equal(num('123'), '123');
    assert.equal(arButtonLabel('START AR'), 'START AR');
    assert.deepEqual(seen, ['fa', 'en']);
  } finally {
    off();
    setLocale('en', { persist: false });
  }
});

test('Persian translations cover status, dialogs, HUD, AR support, and hand detail', async () => {
  setLocale('fa', { persist: false });
  try {
    assert.match(statusSentence({ state: 'playing', turn: 'white' }, 'e4'), /نوبت سفید/);
    assert.match(statusSentence({ state: 'check', turn: 'black' }, 'Qh5+'), /کیش/);
    assert.equal(turnBadgeText({ state: 'playing', turn: 'black', over: false }), 'نوبت سیاه');
    assert.equal(resultDialogCopy({ state: 'checkmate', winner: 'white', loser: 'black' }).title, 'کیش و مات');

    const hud = createHud({
      statusEl: makeElement(),
      turnEl: makeElement(),
      turnLabelEl: makeElement(),
      hudEl: makeElement(),
      btnDebug: makeElement(),
      btnAnchor: makeElement()
    });
    hud.setTurn({ turn: 'white', state: 'playing', over: false });
    hud.setDebugUi(true);
    assert.equal(hud.getLog().length, 0);

    const support = await checkARSupport({ isSecureContext: true, xr: { isSessionSupported: async () => true } });
    assert.match(support.title, /واقعیت افزوده/);

    assert.equal(formatHandDetail({ label: 'Open palm', fingersUp: 5, handedness: 'Right' }), 'کف باز — ۵ انگشت — دست راست');
  } finally {
    setLocale('en', { persist: false });
  }
});
