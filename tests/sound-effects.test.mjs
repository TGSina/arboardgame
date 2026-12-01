import test from 'node:test';
import assert from 'node:assert/strict';
import { createSoundEffects } from '../js/ui/sound-effects.js';

class FakeParam {
  setValueAtTime() {}
  linearRampToValueAtTime() {}
  exponentialRampToValueAtTime() {}
}

class FakeAudioContext {
  constructor() {
    this.currentTime = 1;
    this.state = 'suspended';
    this.destination = {};
    this.oscillators = [];
    this.resumeCalls = 0;
  }

  createOscillator() {
    const oscillator = {
      frequency: new FakeParam(),
      connect() {},
      start() {},
      stop() {}
    };
    this.oscillators.push(oscillator);
    return oscillator;
  }

  createGain() {
    return { gain: new FakeParam(), connect() {} };
  }

  resume() {
    this.resumeCalls++;
    this.state = 'running';
    return Promise.resolve();
  }
}

test('heroic sound cues use Web Audio and resume from a user gesture', () => {
  const audio = new FakeAudioContext();
  const sound = createSoundEffects({ getAudioContext: () => audio });

  for (const effect of ['select', 'move', 'capture', 'check', 'game-over']) {
    assert.equal(sound.play(effect), true);
  }

  assert.equal(audio.resumeCalls, 1);
  assert.equal(audio.oscillators.length, 13);
  assert.ok(audio.oscillators.every((oscillator) => oscillator.type === 'triangle' || oscillator.type === 'sawtooth'));
});

test('unsupported audio is reported once rather than failing silently', () => {
  const errors = [];
  const sound = createSoundEffects({ getAudioContext: () => null, onError: (message) => errors.push(message) });

  assert.equal(sound.play('select'), false);
  assert.equal(sound.play('move'), false);
  assert.deepEqual(errors, ['Audio is unavailable in this browser.']);
});
