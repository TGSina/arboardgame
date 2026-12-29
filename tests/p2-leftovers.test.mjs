import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, gestureLabel, isolate, setLocale, statusSentence } from '../js/ui/i18n.js';
import { applyTheme } from '../js/theme/themes.js';
import { createSettingsStore } from '../js/ui/settings.js';
import { createCoach } from '../js/ui/coach.js';
import { createGameDialog } from '../js/ui/game-dialog.js';

function makeEl(tag = 'div') {
  const listeners = new Map();
  return {
    tag,
    hidden: false,
    textContent: '',
    dataset: {},
    children: [],
    style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
    addEventListener(type, fn) { listeners.set(type, fn); },
    click() { listeners.get('click')?.({ preventDefault() {} }); },
    focus() {},
    replaceChildren(...nodes) { this.children = nodes; }
  };
}

test('Persian gesture labels cover all 6 previously missing/mismatched labels and avoid middle-dot separators', () => {
  try {
    setLocale('fa', { persist: false });
    assert.equal(gestureLabel('open hand'), 'کف باز');
    assert.equal(gestureLabel('pointing'), 'اشاره');
    assert.equal(gestureLabel('one finger'), 'یک انگشت');
    assert.equal(gestureLabel('two fingers'), 'دو انگشت');
    assert.equal(gestureLabel('three fingers'), 'سه انگشت');
    assert.equal(gestureLabel('four fingers'), 'چهار انگشت');

    const status = statusSentence({ state: 'playing', turn: 'white' }, 'e4');
    assert.ok(!status.includes('·'), `Expected no middle dot in Persian status: ${status}`);
    assert.ok(status.includes('—'));
  } finally {
    setLocale('en', { persist: false });
  }
});

test('isolate and cleanName sanitize untrusted names and bidi control chars', () => {
  assert.equal(isolate('Ali'), '\u2068Ali\u2069');
  assert.equal(cleanName('  \u202EAlice\t\nBob\u200F  '), 'Alice Bob');
  assert.equal(cleanName('x'.repeat(60), 12).length, 12);
});

test('applyTheme supports partial camelCase, kebab-case, and custom CSS var overrides', () => {
  const root = { dataset: {}, style: { props: {}, setProperty(k, v) { this.props[k] = v; } } };
  applyTheme({ accent: '#123456', 'page-bg': '#222222', '--custom-ring': '#abcdef' }, root);
  assert.equal(root.style.props['--accent'], '#123456');
  assert.equal(root.style.props['--page-bg'], '#222222');
  assert.equal(root.style.props['--custom-ring'], '#abcdef');
  assert.equal(root.dataset.theme, undefined);

  applyTheme({ id: 'aubergine', accent: '#7755ff' }, root);
  assert.equal(root.dataset.theme, 'aubergine');
  assert.equal(root.style.props['--accent'], '#7755ff');
});

test('Coach tips show once and persist coachSeen when dismissed', () => {
  const settings = createSettingsStore({ persist: false });
  const el = makeEl();
  const textEl = makeEl();
  const nextBtn = makeEl();
  const coach = createCoach({ element: el, textEl, nextBtn, settings });

  assert.equal(coach.showPlaceTip(), true);
  assert.equal(el.hidden, false);
  assert.match(textEl.textContent, /flat table/i);

  nextBtn.click(); // advance past place tip without marking coachSeen yet
  assert.equal(el.hidden, true);
  assert.equal(settings.get('coachSeen'), false);

  assert.equal(coach.showMoveTip(), true);
  assert.match(textEl.textContent, /highlighted square/i);
  nextBtn.click(); // dismiss persists coachSeen
  assert.equal(settings.get('coachSeen'), true);
  assert.equal(coach.showPlaceTip(), false);
});

test('game-dialog keeps end_ui slots dormant standalone and wires host end actions when provided', () => {
  const actions = [];
  const doc = { createElement: (t) => makeEl(t) };
  const element = makeEl();
  element.ownerDocument = doc;
  const endSlotsEl = makeEl();
  const dialog = createGameDialog({
    element,
    title: makeEl(),
    message: makeEl(),
    primary: makeEl(),
    secondary: makeEl(),
    endSlotsEl,
    onNewGame() {},
    onResign() {},
    onEndAction: (a) => actions.push(a)
  });

  dialog.showResult({ state: 'checkmate', winner: 'white', loser: 'black' });
  assert.equal(endSlotsEl.hidden, true);

  dialog.setEndActions({ rematch: 'start', replay: true, new_game: false, back: true });
  assert.equal(endSlotsEl.hidden, false);
  assert.deepEqual(
    endSlotsEl.children.map((b) => b.dataset.endAction),
    ['rematch', 'replay', 'back']
  );
  endSlotsEl.children[0].click();
  assert.deepEqual(actions, ['rematch']);
  assert.equal(dialog.open, false);
});
