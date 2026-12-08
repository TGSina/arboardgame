// App-wide constants and URL flags. URL options are empty in non-browser environments.
import { detectQuestPlatform } from './xr/platform.js';

const query = new URLSearchParams(globalThis.location?.search ?? '');

function parseNumber(name, fallback, min, max) {
  const raw = query.get(name);
  if (raw === null || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function parseShadowSize() {
  const raw = query.get('shadow');
  if (raw === '0') return 0;
  if (raw === '512') return 512;
  return 1024;
}

export const FLAGS = Object.freeze({
  // ?debug=1 starts with the debug HUD and debug layers on (the Debug button toggles them at runtime)
  debug: query.get('debug') === '1',
  // ?selectionDebug=1 highlights and logs each board-square selection
  selectionDebug: query.get('selectionDebug') === '1',
  modelsProcedural: query.get('models') === 'procedural',
  antialias: query.get('aa') !== '0',
  shadowMapSize: parseShadowSize(),
  xrFramebufferScale: parseNumber('xrscale', 1, 0.5, 1),
  outlines: query.get('outlines') !== '0',
  // Meta Quest headset mode (?quest=1 to force on, ?quest=0 to disable)
  quest: detectQuestPlatform()
});

export const SCALE = Object.freeze({ MIN: 0.4, MAX: 3, STEP: 1.15 });

// XR "select" and the DOM tap can both fire for one touch: accept only one within this window
export const TAP_DEDUPE_MS = 350;
export const DEBUG_LAYER_UPDATE_MS = 150;
