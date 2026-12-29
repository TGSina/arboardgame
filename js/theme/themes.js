// Theme definitions and runtime CSS token applicator (no external branding).
// Colors avoid pure #000/#fff and use warm paper, deep aubergine, and natural wood tones.

export const THEME_IDS = Object.freeze(['walnut', 'aubergine', 'classic']);
export const DEFAULT_THEME = 'walnut';

export const THEMES = Object.freeze({
  walnut: {
    id: 'walnut',
    label: { fa: 'چوب گردو', en: 'Walnut' },
    css: {
      pageBg: '#120d1a',
      surface: '#1a1523',
      surface2: '#201a2a',
      plate: '#2a2140',
      plate2: '#372c52',
      plateInk: '#120c1a',
      cream: '#f6ecdc',
      mute: '#b9aecb',
      paper: '#fff6e4',
      paper2: '#fdeccf',
      ink: '#1b1229',
      ink2: '#40364f',
      ink3: '#685e74',
      accent: '#6c3df0',
      accentInk: '#5a2bd4',
      gold: '#ffc23d',
      goldDk: '#c98a12',
      danger: '#d33b3b',
      good: '#00a049'
    },
    scene: {
      frameColor: 0x8a5f38,
      woodGrainBase: '#b98a55',
      woodBezel: '#2a1c22',
      trimColor: '#e2b659',
      coordColor: '#f6ecdc',
      lightSquare: '#f3e6c8',
      darkSquare: '#7c5333',
      whitePiece: 0xf6edd8,
      whiteOutline: 0x1b1229,
      blackPiece: 0x241d3a,
      blackOutline: 0xf5efe1,
      selectedHint: 0xffc23d,
      emptyHint: 0x13a3c4,
      captureHint: 0xef5a3c,
      lastFromHint: 0xf4c24f,
      lastToHint: 0xe38a2d,
      reticle: 0xffc23d
    }
  },
  aubergine: {
    id: 'aubergine',
    label: { fa: 'بادمجانی و طلا', en: 'Aubergine & Gold' },
    css: {
      pageBg: '#100b17',
      surface: '#1a1523',
      surface2: '#221c2c',
      plate: '#2a2140',
      plate2: '#372c52',
      plateInk: '#120c1a',
      cream: '#f5efe1',
      mute: '#aca3a6',
      paper: '#f7f1e3',
      paper2: '#ece3d0',
      ink: '#1b1229',
      ink2: '#40364f',
      ink3: '#685e74',
      accent: '#8f6ef5',
      accentInk: '#6c3df0',
      gold: '#ffc23d',
      goldDk: '#c18708',
      danger: '#e05252',
      good: '#22c472'
    },
    scene: {
      frameColor: 0x2a2140,
      woodGrainBase: '#372c52',
      woodBezel: '#120c1a',
      trimColor: '#ffc23d',
      coordColor: '#f5efe1',
      lightSquare: '#ede4d3',
      darkSquare: '#4b3d6b',
      whitePiece: 0xf6ecdc,
      whiteOutline: 0x120c1a,
      blackPiece: 0x1f1930,
      blackOutline: 0xffc23d,
      selectedHint: 0xffc23d,
      emptyHint: 0x8f6ef5,
      captureHint: 0xf06a6a,
      lastFromHint: 0xf5b82e,
      lastToHint: 0xb39dfa,
      reticle: 0x8f6ef5
    }
  },
  classic: {
    id: 'classic',
    label: { fa: 'کلاسیک', en: 'Classic' },
    css: {
      pageBg: '#120d1a',
      surface: '#1a1523',
      surface2: '#221c2c',
      plate: '#23322b',
      plate2: '#2e4239',
      plateInk: '#121814',
      cream: '#f5ecd0',
      mute: '#c2ccb9',
      paper: '#fffcf4',
      paper2: '#f5ecd0',
      ink: '#1b1229',
      ink2: '#40364f',
      ink3: '#685e74',
      accent: '#254f39',
      accentInk: '#1b3b2a',
      gold: '#e3a104',
      goldDk: '#9c6c0b',
      danger: '#d33b3b',
      good: '#00a049'
    },
    scene: {
      frameColor: 0x5a381c,
      woodGrainBase: '#4a2f1a',
      woodBezel: '#2a1c12',
      trimColor: '#c9a46a',
      coordColor: '#f3d9a4',
      lightSquare: '#f5ecd0',
      darkSquare: '#3f7d3a',
      whitePiece: 0xfff2d6,
      whiteOutline: 0x1b1229,
      blackPiece: 0x24242c,
      blackOutline: 0xf5efe1,
      selectedHint: 0x00d8ff,
      emptyHint: 0x35f0c2,
      captureHint: 0xff4b55,
      lastFromHint: 0xffc857,
      lastToHint: 0xff7a45,
      reticle: 0x00e5ff
    }
  }
});

const CSS_VARS = Object.freeze({
  pageBg: '--page-bg',
  surface: '--surface',
  surface2: '--surface-2',
  plate: '--plate',
  plate2: '--plate-2',
  plateInk: '--plate-ink',
  cream: '--cream',
  mute: '--mute',
  paper: '--paper',
  paper2: '--paper-2',
  ink: '--ink',
  ink2: '--ink-2',
  ink3: '--ink-3',
  accent: '--accent',
  accentInk: '--accent-ink',
  gold: '--gold',
  goldDk: '--gold-dk',
  danger: '--danger',
  good: '--good',
  font: '--font-text'
});

export function resolveTheme(id) {
  return THEMES[id] ?? THEMES[DEFAULT_THEME];
}

function normalizeTokenKey(key) {
  if (!key) return null;
  if (key.startsWith('--')) return key;
  const camel = key.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
  return CSS_VARS[camel] ?? CSS_VARS[key] ?? null;
}

export function applyTheme(themeOrId, root = globalThis.document?.documentElement) {
  const isObj = typeof themeOrId === 'object' && themeOrId !== null;
  const baseId = typeof themeOrId === 'string'
    ? resolveTheme(themeOrId).id
    : typeof themeOrId?.id === 'string' && THEMES[themeOrId.id]
      ? themeOrId.id
      : null;
  const tokens = typeof themeOrId === 'string'
    ? resolveTheme(themeOrId).css
    : isObj
      ? themeOrId.css ?? themeOrId
      : null;
  if (!root?.style || !tokens) return tokens;
  for (const [key, value] of Object.entries(tokens)) {
    if (!value || typeof value !== 'string') continue;
    const cssVar = normalizeTokenKey(key);
    if (cssVar) root.style.setProperty(cssVar, value);
  }
  if (baseId && root.dataset) {
    root.dataset.theme = baseId;
  }
  return tokens;
}
