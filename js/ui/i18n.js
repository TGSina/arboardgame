// Bilingual localization helpers (Persian RTL + English LTR), including Persian numerals and Bidi isolation.
export const LOCALES = Object.freeze(['fa', 'en']);
const STORAGE_KEY = 'arch.locale';
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

const queryLocale = () => {
  try {
    const raw = new URLSearchParams(globalThis.location?.search ?? '').get('locale');
    return raw === 'fa' || raw === 'en' ? raw : null;
  } catch {
    return null;
  }
};

const hasBrowserStorage = () => {
  try {
    return typeof globalThis.window !== 'undefined' && typeof globalThis.localStorage !== 'undefined';
  } catch {
    return false;
  }
};

const storedLocale = () => {
  if (!hasBrowserStorage()) return null;
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    return raw === 'fa' || raw === 'en' ? raw : null;
  } catch {
    return null;
  }
};

let currentLocale = queryLocale() ?? storedLocale() ?? 'en';
const listeners = new Set();

export function getLocale() {
  return currentLocale;
}

export function isRtl(locale = currentLocale) {
  return locale === 'fa';
}

export function setLocale(next, { persist = true } = {}) {
  const normalized = next === 'fa' ? 'fa' : 'en';
  const changed = normalized !== currentLocale;
  currentLocale = normalized;
  if (typeof globalThis.document !== 'undefined' && globalThis.document.documentElement) {
    const root = globalThis.document.documentElement;
    root.lang = normalized;
    root.dir = normalized === 'fa' ? 'rtl' : 'ltr';
  }
  if (persist && hasBrowserStorage()) {
    try {
      globalThis.localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      // Storage may be unavailable in private mode.
    }
  }
  if (changed) {
    for (const fn of listeners) fn(normalized);
  }
  return normalized;
}

export function onLocaleChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Picks Persian or English copy for the active locale. */
export function L(fa, en) {
  return currentLocale === 'fa' ? fa : en;
}

/** Isolates a left-to-right token inside RTL prose (e.g., algebraic notation, SAN, numbers with sign). */
export const isolateLtr = (text) => `\u2066${text}\u2069`;

/** Wraps an untrusted/dynamic token in Unicode First-Strong Isolate marks (`\u2068...\u2069`). */
export const isolate = (text) => `\u2068${String(text ?? '')}\u2069`;

/** Strips control/bidi override characters, collapses whitespace, and trims a display name. */
export function cleanName(raw, maxLen = 40) {
  const cleaned = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen).trim() : cleaned;
}

/** Formats digits into Persian numerals when locale === 'fa'. */
export function num(value) {
  const str = String(value).replace(/-/g, '−');
  if (currentLocale !== 'fa') return str;
  const converted = str.replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
  return /^[−+]/.test(converted) ? isolateLtr(converted) : converted;
}

const SIDE_LABELS = {
  white: { fa: 'سفید', en: 'White' },
  black: { fa: 'سیاه', en: 'Black' }
};

const SIDE_LOWER = {
  white: { fa: 'سفید', en: 'white' },
  black: { fa: 'سیاه', en: 'black' }
};

const PIECE_LABELS = Object.freeze({
  p: { fa: 'سرباز', en: 'Pawn' },
  n: { fa: 'اسب', en: 'Knight' },
  b: { fa: 'فیل', en: 'Bishop' },
  r: { fa: 'رخ', en: 'Rook' },
  q: { fa: 'وزیر', en: 'Queen' },
  k: { fa: 'شاه', en: 'King' }
});

export function pieceLabel(type) {
  if (!type) return '';
  const key = String(type).toLowerCase();
  return PIECE_LABELS[key]?.[currentLocale] ?? String(type);
}

export function selectedPieceText(piece) {
  if (!piece?.type || !piece?.color || !piece?.square) return '';
  const name = pieceLabel(piece.type);
  const side = sideLabel(piece.color);
  if (currentLocale === 'fa') {
    return `انتخاب‌شده: ${name} ${side} (${isolateLtr(piece.square)})`;
  }
  return `Selected: ${side} ${name} (${piece.square})`;
}

export function sideLabel(side, { lower = false } = {}) {
  const table = lower ? SIDE_LOWER : SIDE_LABELS;
  return table[side]?.[currentLocale] ?? String(side);
}

const DRAW_STATUS_LABELS = {
  'insufficient-material': { fa: 'کمبود مهره', en: 'insufficient material' },
  'threefold-repetition': { fa: 'تکرار سه‌گانه', en: 'threefold repetition' },
  'fifty-move-rule': { fa: 'قانون ۵۰ حرکت', en: 'the fifty-move rule' }
};

const DRAW_REASON_SENTENCES = {
  'insufficient-material': {
    fa: 'بازی به‌دلیل کمبود مهره مساوی شد.',
    en: 'Draw by insufficient material.'
  },
  'threefold-repetition': {
    fa: 'بازی به‌دلیل تکرار سه‌گانه مساوی شد.',
    en: 'Draw by threefold repetition.'
  },
  'fifty-move-rule': {
    fa: 'بازی به‌دلیل قانون ۵۰ حرکت مساوی شد.',
    en: 'Draw by the fifty-move rule.'
  }
};

export function statusSentence(status, san) {
  if (!status) return '';
  if (status.state === 'checkmate') {
    return L(
      `کیش و مات: ${sideLabel(status.winner)} برنده شد.`,
      `Checkmate: ${sideLabel(status.winner)} wins.`
    );
  }
  if (status.state === 'stalemate') {
    return L('پات: بازی مساوی شد.', 'Stalemate: draw.');
  }
  if (status.state === 'resigned') {
    return L(
      `${sideLabel(status.loser)} تسلیم شد. ${sideLabel(status.winner)} برنده شد.`,
      `${sideLabel(status.loser)} resigned. ${sideLabel(status.winner)} wins.`
    );
  }
  if (status.state === 'draw') {
    const reason = DRAW_STATUS_LABELS[status.reason]?.[currentLocale] ?? L('تساوی', 'draw');
    return L(`تساوی: ${reason}.`, `Draw: ${reason}.`);
  }
  if (currentLocale === 'fa') {
    const check = status.state === 'check' ? ' — کیش' : '';
    const sanPart = san ? ` — ${isolateLtr(san)}` : '';
    return `نوبت ${sideLabel(status.turn)}${check}${sanPart}`;
  }
  return `${sideLabel(status.turn)} to move${status.state === 'check' ? ' - check' : ''}${san ? ` · ${san}` : ''}.`;
}

export function turnBadgeText(status) {
  if (!status) return '';
  if (status.state === 'checkmate' || status.state === 'resigned') {
    return L(`${sideLabel(status.winner)} برد`, `${sideLabel(status.winner, { lower: true })} wins`);
  }
  if (status.over) {
    return L('مساوی', 'Draw');
  }
  return L(`نوبت ${sideLabel(status.turn)}`, `${sideLabel(status.turn, { lower: true })} to move`);
}

export function resultDialogCopy(status) {
  if (status.state === 'checkmate') {
    return {
      title: L('کیش و مات', 'Checkmate'),
      message: L(
        `${sideLabel(status.winner)} برنده شد. ${sideLabel(status.loser)} مات شد.`,
        `${sideLabel(status.winner)} wins. ${sideLabel(status.loser)} is checkmated.`
      )
    };
  }
  if (status.state === 'stalemate') {
    return {
      title: L('پات', 'Stalemate'),
      message: L('بازی با تساوی به پایان رسید.', 'The game is a draw.')
    };
  }
  if (status.state === 'resigned') {
    return {
      title: L('تسلیم', 'Resignation'),
      message: L(
        `${sideLabel(status.loser)} تسلیم شد. ${sideLabel(status.winner)} برنده شد.`,
        `${sideLabel(status.loser)} resigned. ${sideLabel(status.winner)} wins.`
      )
    };
  }
  return {
    title: L('تساوی', 'Draw'),
    message: DRAW_REASON_SENTENCES[status.reason]?.[currentLocale] ?? L('بازی مساوی شد.', 'The game is a draw.')
  };
}

export function drawReasonText(reason) {
  return DRAW_REASON_SENTENCES[reason]?.[currentLocale] ?? L('بازی مساوی شد.', 'The game is a draw.');
}

const GESTURE_LABELS = {
  'open palm': { fa: 'کف باز', en: 'Open palm' },
  'open hand': { fa: 'کف باز', en: 'Open hand' },
  fist: { fa: 'مشت', en: 'Fist' },
  point: { fa: 'اشاره', en: 'Point' },
  pointing: { fa: 'اشاره', en: 'Pointing' },
  victory: { fa: 'پیروزی', en: 'Victory' },
  pinch: { fa: 'نیشگون', en: 'Pinch' },
  'thumb up': { fa: 'لایک', en: 'Thumb up' },
  'one finger': { fa: 'یک انگشت', en: 'One finger' },
  'two fingers': { fa: 'دو انگشت', en: 'Two fingers' },
  'three fingers': { fa: 'سه انگشت', en: 'Three fingers' },
  'four fingers': { fa: 'چهار انگشت', en: 'Four fingers' },
  hand: { fa: 'دست', en: 'Hand' }
};

export function gestureLabel(rawLabel) {
  if (!rawLabel) return '';
  const key = String(rawLabel).toLowerCase();
  return GESTURE_LABELS[key]?.[currentLocale] ?? rawLabel;
}

export function arButtonLabel(rawText) {
  const key = String(rawText ?? '').trim().toUpperCase();
  if (key === 'START AR') return L('شروع واقعیت افزوده', 'START AR');
  if (key === 'STOP AR') return L('توقف واقعیت افزوده', 'STOP AR');
  if (key === 'AR NOT SUPPORTED') return L('واقعیت افزوده پشتیبانی نمی‌شود', 'AR NOT SUPPORTED');
  if (key === 'AR NOT ALLOWED') return L('دسترسی واقعیت افزوده مجاز نیست', 'AR NOT ALLOWED');
  return rawText;
}
