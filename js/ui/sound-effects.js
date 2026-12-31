const CUES = Object.freeze({
  select: [
    { frequency: 659.25, endFrequency: 880, start: 0, duration: 0.12, waveform: 'triangle', volume: 0.09 }
  ],
  cancel: [
    { frequency: 330, endFrequency: 220, start: 0, duration: 0.11, waveform: 'triangle', volume: 0.05 }
  ],
  move: [
    { frequency: 392, start: 0, duration: 0.15, waveform: 'triangle', volume: 0.05 },
    { frequency: 523.25, start: 0.045, duration: 0.16, waveform: 'triangle', volume: 0.035 }
  ],
  capture: [
    { frequency: 220, endFrequency: 146.83, start: 0, duration: 0.23, waveform: 'sawtooth', volume: 0.035 },
    { frequency: 329.63, start: 0.015, duration: 0.18, waveform: 'triangle', volume: 0.04 }
  ],
  check: [
    { frequency: 392, start: 0, duration: 0.16, waveform: 'triangle', volume: 0.045 },
    { frequency: 523.25, start: 0.095, duration: 0.18, waveform: 'triangle', volume: 0.045 },
    { frequency: 659.25, start: 0.19, duration: 0.24, waveform: 'triangle', volume: 0.04 }
  ],
  'game-over': [
    { frequency: 130.81, start: 0, duration: 0.72, waveform: 'triangle', volume: 0.035 },
    { frequency: 523.25, start: 0, duration: 0.38, waveform: 'sawtooth', volume: 0.025 },
    { frequency: 659.25, start: 0.14, duration: 0.4, waveform: 'sawtooth', volume: 0.025 },
    { frequency: 783.99, start: 0.28, duration: 0.46, waveform: 'sawtooth', volume: 0.025 },
    { frequency: 1046.5, start: 0.43, duration: 0.62, waveform: 'triangle', volume: 0.045 }
  ]
});

export function createSoundEffects({ onError = () => {}, getAudioContext = () => {
  const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return AudioContextClass ? new AudioContextClass() : null;
} } = {}) {
  let context = null;
  let unavailableReported = false;
  let muted = false;
  let ducked = false;

  function setMuted(next) {
    muted = Boolean(next);
  }

  function isMuted() {
    return muted;
  }

  function setDuck(next) {
    ducked = Boolean(next);
  }

  function reportUnavailable(message) {
    if (unavailableReported) return;
    unavailableReported = true;
    onError(message);
  }

  function getContext() {
    if (context) return context;
    try {
      context = getAudioContext();
    } catch (error) {
      reportUnavailable(`Audio could not be initialized: ${error.message}`);
      return null;
    }
    if (!context) reportUnavailable('Audio is unavailable in this browser.');
    return context;
  }

  function play(name) {
    const cue = CUES[name];
    if (!cue) throw new Error(`Unknown sound effect: ${name}`);
    if (muted) return false;

    const audio = getContext();
    if (!audio) return false;
    if (audio.state === 'suspended') {
      audio.resume().catch((error) => onError(`Audio could not start: ${error.message}`));
    }

    const gainScale = ducked ? 0.35 : 1;
    const startAt = audio.currentTime + 0.012;
    for (const note of cue) {
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      const noteStart = startAt + note.start;
      const noteEnd = noteStart + note.duration;
      oscillator.type = note.waveform;
      oscillator.frequency.setValueAtTime(note.frequency, noteStart);
      if (note.endFrequency) oscillator.frequency.linearRampToValueAtTime(note.endFrequency, noteEnd);
      envelope.gain.setValueAtTime(0.0001, noteStart);
      envelope.gain.linearRampToValueAtTime(note.volume * gainScale, noteStart + 0.018);
      envelope.gain.exponentialRampToValueAtTime(0.0001, noteEnd);
      oscillator.connect(envelope);
      envelope.connect(audio.destination);
      oscillator.start(noteStart);
      oscillator.stop(noteEnd + 0.015);
    }
    return true;
  }

  return { play, setMuted, isMuted, setDuck };
}
