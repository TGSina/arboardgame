// App-wide constants and URL flags. URL options are empty in non-browser environments.
import { detectPlatformProfile, detectQuestPlatform } from './xr/platform.js';
import { DEFAULT_THEME, THEME_IDS } from './theme/themes.js';

const query = new URLSearchParams(globalThis.location?.search ?? '');

function parseTheme() {
  const raw = query.get('theme');
  return raw && THEME_IDS.includes(raw) ? raw : DEFAULT_THEME;
}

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
  hasOutlinesFlag: query.has('outlines'),
  // Visual board & HUD theme (?theme=walnut|aubergine|classic)
  theme: parseTheme(),
  hasThemeFlag: query.has('theme') && THEME_IDS.includes(query.get('theme')),
  // Optional locale override (?locale=fa|en)
  locale: query.get('locale') === 'fa' || query.get('locale') === 'en' ? query.get('locale') : null,
  // Meta Quest headset mode (?quest=1 to force on, ?quest=0 to disable)
  quest: detectQuestPlatform(),
  platform: detectPlatformProfile(),
  // ?hands=1|0 overrides saved hand-gesture preference on start
  hands: query.get('hands') === '1',
  hasHandsFlag: query.has('hands'),
  // ?handgpu=1 asks MediaPipe for its GPU delegate; CPU is the safer default
  handDelegate: query.get('handgpu') === '1' ? 'GPU' : 'CPU',
  // ?gaze=1|0 overrides saved gaze-dwell fallback preference
  gaze: query.get('gaze') === '1',
  hasGazeFlag: query.has('gaze'),
  // ?stereo=1 launches side-by-side Stereo AR mode for passive VR Box headsets
  stereo: query.get('stereo') === '1',
  // ?ipd=<0.04..0.08> tunes eye separation (meters) for Stereo AR
  ipd: parseNumber('ipd', 0.064, 0.04, 0.08),
  // ?mode=3d launches the non-AR 3D tabletop view directly
  mode3d: query.get('mode') === '3d',
  // ?showcase=1 enables 3miz Contract 43 CS-35 embed mode (no HUD, muted, 1x DPR, <=30 fps)
  showcase: query.get('showcase') === '1',
  // ?host=<origin> activates the dormant Contract 43 postMessage bridge
  hostOrigin: query.get('host')
});

export const SCALE = Object.freeze({ MIN: 0.4, MAX: 3, STEP: 1.15 });

// XR "select" and the DOM tap can both fire for one touch: accept only one within this window
export const TAP_DEDUPE_MS = 350;
export const DEBUG_LAYER_UPDATE_MS = 150;

// M8.1 hand test: capture/inference cadence and the long edge of the ML input.
export const HAND_DETECT_INTERVAL_MS = 120;
export const HAND_CAPTURE_MAX_EDGE = 256;
