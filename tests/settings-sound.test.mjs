import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettingsStore } from '../js/ui/settings.js';
import { createSoundEffects } from '../js/ui/sound-effects.js';
import { createSheetController } from '../js/ui/sheets.js';
import { setLocale } from '../js/ui/i18n.js';

class FakeParam {
  constructor() { this.peaks = []; }
  setValueAtTime() {}
  linearRampToValueAtTime(v) { this.peaks.push(v); }
  exponentialRampToValueAtTime() {}
}

class FakeAudioContext {
  constructor() {
    this.currentTime = 1;
    this.state = 'running';
    this.destination = {};
    this.oscillators = [];
    this.gains = [];
  }
  createOscillator() {
    const osc = { frequency: new FakeParam(), connect() {}, start() {}, stop() {} };
    this.oscillators.push(osc);
    return osc;
  }
  createGain() {
    const g = { gain: new FakeParam(), connect() {} };
    this.gains.push(g);
    return g;
  }
}

function makeFakeElement() {
  const listeners = new Map();
  return {
    hidden: true,
    innerHTML: '',
    textContent: '',
    addEventListener(type, fn) { listeners.set(type, fn); },
    focus() {},
    trigger(type, ev = {}) { listeners.get(type)?.(ev); }
  };
}

test('settings store validates theme/handActivator values and notifies subscribers on change', () => {
  const store = createSettingsStore({ persist: false });
  const events = [];
  store.onChange((k, v) => events.push([k, v]));

  assert.equal(store.get('sound'), true);
  assert.equal(store.get('theme'), 'walnut');
  assert.equal(store.get('handActivator'), 'pinch');
  assert.equal(store.get('handDebugChip'), false);
  assert.equal(store.set('theme', 'aubergine'), 'aubergine');
  assert.equal(store.set('theme', 'invalid-theme'), 'aubergine');
  assert.equal(store.set('handActivator', 'index'), 'index');
  assert.equal(store.set('handActivator', 'both'), 'index');
  assert.equal(store.set('handDebugChip', true), true);
  assert.equal(store.set('sound', false), false);
  assert.equal(store.set('sound', false), false); // unchanged -> no duplicate event

  assert.deepEqual(events, [
    ['theme', 'aubergine'],
    ['handActivator', 'index'],
    ['handDebugChip', true],
    ['sound', false]
  ]);
});

test('sound effects support muting, ducking, and cancel cue without breaking playback', () => {
  const audio = new FakeAudioContext();
  const sound = createSoundEffects({ getAudioContext: () => audio });

  sound.setMuted(true);
  assert.equal(sound.isMuted(), true);
  assert.equal(sound.play('select'), false);
  assert.equal(audio.oscillators.length, 0);

  sound.setMuted(false);
  assert.equal(sound.play('select'), true);
  const normalPeak = audio.gains[0].gain.peaks[0];

  sound.setDuck(true);
  assert.equal(sound.play('select'), true);
  const duckedPeak = audio.gains[1].gain.peaks[0];
  assert.ok(duckedPeak < normalPeak);

  assert.equal(sound.play('cancel'), true);
  assert.equal(audio.oscillators.length, 3);
});

test('sheet controller shows hand activator/debug/gaze/stereo, omits board zoom/reset, and keeps Debug HUD', () => {
  const element = makeFakeElement();
  const titleEl = makeFakeElement();
  const bodyEl = makeFakeElement();
  const closeBtn = makeFakeElement();
  const settings = createSettingsStore({ persist: false });
  const stereoCalls = [];

  const sheet = createSheetController({
    element,
    titleEl,
    bodyEl,
    closeBtn,
    settings,
    getStereo: () => false,
    onToggleStereo: (next) => stereoCalls.push(next)
  });

  setLocale('fa', { persist: false });
  try {
    sheet.openRules();
    assert.equal(sheet.open, true);
    assert.equal(sheet.mode, 'rules');
    assert.equal(element.hidden, false);
    assert.match(titleEl.textContent, /راهنما/);
    assert.match(bodyEl.innerHTML, /قلعه/);

    sheet.openSettings();
    assert.equal(sheet.mode, 'settings');
    assert.equal(titleEl.textContent, 'تنظیمات');
    assert.match(bodyEl.innerHTML, /چوب گردو/);
    assert.match(bodyEl.innerHTML, /data-setting="gazeMode"/);
    assert.match(bodyEl.innerHTML, /data-stereo-toggle/);
    assert.match(bodyEl.innerHTML, /data-board-action="toggle-debug"/);
    // Removed per user request (Edit button in-game handles zoom/reset much better).
    assert.doesNotMatch(bodyEl.innerHTML, /data-board-action="zoom-out"/);
    assert.doesNotMatch(bodyEl.innerHTML, /data-board-action="zoom-in"/);
    assert.doesNotMatch(bodyEl.innerHTML, /data-board-action="reset-transform"/);
    // Hand sub-settings stay hidden when handMode is OFF.
    assert.doesNotMatch(bodyEl.innerHTML, /data-hand-activator="pinch"/);

    // Enabling handMode reveals activator selector and gesture status panel toggle.
    settings.set('handMode', true);
    sheet.refresh();
    assert.match(bodyEl.innerHTML, /data-hand-activator="pinch"/);
    assert.match(bodyEl.innerHTML, /data-hand-activator="index"/);
    assert.match(bodyEl.innerHTML, /data-setting="handDebugChip"/);

    // Toggling stereo closes sheet and invokes callback.
    bodyEl.trigger('change', { target: { checked: true, dataset: { stereoToggle: '' } } });
    assert.equal(sheet.open, false);
    assert.deepEqual(stereoCalls, [true]);
  } finally {
    setLocale('en', { persist: false });
  }
});
