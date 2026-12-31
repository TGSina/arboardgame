// Persistent UI/AR preferences store (browser-safe; no warnings in Node).
import { DEFAULT_THEME, THEME_IDS } from '../theme/themes.js';

const STORAGE_KEY = 'arch.settings.v1';

const hasBrowserStorage = () => {
  try {
    return typeof globalThis.window !== 'undefined' && typeof globalThis.localStorage !== 'undefined';
  } catch {
    return false;
  }
};

const prefersReducedMotion = () => {
  try {
    return Boolean(globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
};

const HAND_ACTIVATORS = Object.freeze(['pinch', 'index']);

export function createSettingsStore({ initial = {}, persist = true } = {}) {
  const defaults = {
    sound: true,
    theme: DEFAULT_THEME,
    outlines: true,
    reducedMotion: prefersReducedMotion(),
    rulesSeen: false,
    coachSeen: false,
    handMode: false,
    handActivator: 'pinch',
    handDebugChip: false,
    gazeMode: false
  };

  let saved = {};
  if (persist && hasBrowserStorage()) {
    try {
      const raw = globalThis.localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw) ?? {};
    } catch {
      saved = {};
    }
  }

  const state = {
    ...defaults,
    ...saved,
    ...initial
  };
  if (!THEME_IDS.includes(state.theme)) state.theme = DEFAULT_THEME;
  if (!HAND_ACTIVATORS.includes(state.handActivator)) state.handActivator = 'pinch';

  const listeners = new Set();

  function save() {
    if (!persist || !hasBrowserStorage()) return;
    try {
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota or private browsing errors.
    }
  }

  function get(key) {
    return state[key];
  }

  function set(key, value, { persist: shouldPersist = true } = {}) {
    if (!(key in defaults)) return state[key];
    if (key === 'theme' && !THEME_IDS.includes(value)) return state.theme;
    if (key === 'handActivator' && !HAND_ACTIVATORS.includes(value)) return state.handActivator;
    const normalized = key === 'theme' || key === 'handActivator' ? value : Boolean(value);
    if (state[key] === normalized) return normalized;
    state[key] = normalized;
    if (shouldPersist) save();
    for (const fn of listeners) fn(key, normalized, { ...state });
    return normalized;
  }

  function snapshot() {
    return { ...state };
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return { get, set, snapshot, onChange };
}
