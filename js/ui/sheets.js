// Modal sheets (Rules & Settings) styled with sticky action footers and beforexrselect isolation.
import { THEME_IDS, THEMES } from '../theme/themes.js';
import { getLocale, L, num, setLocale } from './i18n.js';

function swatchHex(hexNumber) {
  return `#${hexNumber.toString(16).padStart(6, '0')}`;
}

export function createSheetController({
  element,
  titleEl,
  bodyEl,
  closeBtn,
  settings,
  platform = null,
  getDebug = () => false,
  getAnchor = () => true,
  onToggleDebug = () => {},
  onToggleAnchor = () => {},
  onResetTransform = () => {},
  onZoom = () => {},
  onClose = () => {}
}) {
  let mode = null; // null | 'rules' | 'settings'

  function close() {
    if (!mode) return;
    mode = null;
    element.hidden = true;
    bodyEl.innerHTML = '';
    onClose();
  }

  function renderRules() {
    titleEl.textContent = L('راهنمای بازی و واقعیت افزوده', 'Rules & AR Guide');
    closeBtn.textContent = L('متوجه شدم', 'Got it');
    bodyEl.innerHTML = `
      <div class="sheet-section">
        <h3>${L('چیدمان صفحه روی میز', 'Placing & Adjusting the Board')}</h3>
        <ul>
          <li>${L('دوربین را روی میز یا زمین صاف بگیرید؛ وقتی شبکه ظاهر شد ضربه بزنید تا صفحه قرار بگیرد.', 'Point the camera at a flat table or floor and tap when the grid appears to place the board.')}</li>
          <li>${L('در حالت «بازی»، روی مهره خودتان و سپس خانه مقصد ضربه بزنید. با دو انگشت می‌توانید صفحه را بزرگ و کوچک کنید.', 'In Play mode, tap your piece then a destination square. Pinch with two fingers to scale.')}</li>
          <li>${L('با دکمه «ویرایش»، با یک انگشت صفحه را روی میز بکشید یا با دو انگشت هم‌زمان جابه‌جا، چرخش و تغییر اندازه دهید.', 'Use Edit mode to drag with one finger, or move, twist, and scale together with two fingers.')}</li>
        </ul>
      </div>
      <div class="sheet-section">
        <h3>${L('قوانین مهم شطرنج', 'Key Chess Rules')}</h3>
        <ul>
          <li>${L('قلعه: شاه و رخ بدون حرکت قبلی، مسیر خالی و بدون عبور یا بودن شاه در کیش.', 'Castling: neither king nor rook has moved, path is clear, and the king is not in or passing through check.')}</li>
          <li>${L('آن‌پاسان: گرفتن سرباز حریف بلافاصله پس از حرکت دوخانه‌ای آن.', 'En passant: capture an enemy pawn immediately after its two-square advance.')}</li>
          <li>${L('ترفیع: وقتی سرباز به ردیف آخر برسد به وزیر، رخ، فیل یا اسب تبدیل می‌شود.', 'Promotion: when a pawn reaches the last rank, choose Queen, Rook, Bishop, or Knight.')}</li>
          <li>${L('پایان بازی: کیش و مات، پات، تکرار سه‌گانه، قانون ۵۰ حرکت یا کمبود مهره.', `Game end: checkmate, stalemate, threefold repetition, ${num(50)}-move rule, or insufficient material.`)}</li>
        </ul>
      </div>
      <div class="sheet-section">
        <h3>${L('کنترل با دست و نگاه (M8)', 'Hand & Gaze Control (M8)')}</h3>
        <ul>
          <li>${L('نیشگون (شست و اشاره): برداشتن مهره خودی و رها کردن در خانه مقصد، یا دو بار نیشگون.', 'Pinch (thumb & index): grab your piece and release on the target square, or pinch-tap both squares.')}</li>
          <li>${L('اشاره یا نگاه ثابت: حدود ۰.۸ ثانیه روی یک خانه بمانید تا انتخاب شود.', 'Point or Gaze dwell: hold steady on a square for 0.8 s to select or move.')}</li>
        </ul>
      </div>
    `;
  }

  function renderSettings() {
    const snap = settings.snapshot();
    const locale = getLocale();
    const debugOn = getDebug();
    const anchorOn = getAnchor();

    titleEl.textContent = L('تنظیمات', 'Settings');
    closeBtn.textContent = L('تایید', 'Done');

    const themeCards = THEME_IDS.map((id) => {
      const th = THEMES[id];
      const active = snap.theme === id;
      const label = L(th.label.fa, th.label.en);
      return `
        <button type="button" class="theme-choice${active ? ' active' : ''}" data-theme-pick="${id}" aria-pressed="${active}">
          <span class="theme-swatches" aria-hidden="true">
            <i style="background:${th.scene.lightSquare}"></i>
            <i style="background:${th.scene.darkSquare}"></i>
            <i style="background:${swatchHex(th.scene.frameColor)}"></i>
          </span>
          <span>${label}</span>
        </button>
      `;
    }).join('');

    bodyEl.innerHTML = `
      <div class="sheet-section">
        <h3>${L('زبان و نمایش', 'Language & Theme')}</h3>
        <div class="setting-row">
          <span>${L('زبان برنامه', 'Language')}</span>
          <div class="seg-group">
            <button type="button" class="seg-btn${locale === 'fa' ? ' active' : ''}" data-locale-pick="fa" aria-pressed="${locale === 'fa'}">فارسی</button>
            <button type="button" class="seg-btn${locale === 'en' ? ' active' : ''}" data-locale-pick="en" aria-pressed="${locale === 'en'}">English</button>
          </div>
        </div>
        <div class="theme-grid" role="group" aria-label="${L('انتخاب طرح صفحه', 'Board theme')}">
          ${themeCards}
        </div>
      </div>

      <div class="sheet-section">
        <h3>${L('تجربه بازی', 'Gameplay & Comfort')}</h3>
        <label class="opt-row">
          <input type="checkbox" data-setting="sound" ${snap.sound ? 'checked' : ''}>
          <span>
            <strong>${L('افکت‌های صوتی', 'Sound effects')}</strong>
            <small>${L('صدای انتخاب مهره، حرکت، زدن مهره و کیش', 'Synthesized cues for select, move, capture, and check')}</small>
          </span>
        </label>
        <label class="opt-row">
          <input type="checkbox" data-setting="outlines" ${snap.outlines ? 'checked' : ''}>
          <span>
            <strong>${L('حاشیه خوانایی مهره‌ها', 'Piece outlines')}</strong>
            <small>${L('خط دور مهره‌ها برای دید بهتر روی پس‌زمینه واقعی', 'Ink/ivory silhouette outlines for AR contrast')}</small>
          </span>
        </label>
        <label class="opt-row">
          <input type="checkbox" data-setting="reducedMotion" ${snap.reducedMotion ? 'checked' : ''}>
          <span>
            <strong>${L('حرکت ملایم‌تر', 'Reduced motion')}</strong>
            <small>${L('کاهش پالس‌ها و انیمیشن‌های رابط کاربری', 'Minimize UI pulse and transition animations')}</small>
          </span>
        </label>
        <label class="opt-row">
          <input type="checkbox" data-setting="handMode" ${snap.handMode ? 'checked' : ''} ${platform && !platform.capabilities.webxrAR ? 'disabled' : ''}>
          <span>
            <strong>${L('کنترل با حرکت دست (M8)', 'Hand-gesture control (M8)')}</strong>
            <small>${platform?.isQuest
              ? L('ردیابی سه‌بعدی دست متا کوئست ۳ (XRHand)', 'Native Meta Quest 3 3D hand tracking (XRHand)')
              : platform?.capabilities?.cameraHandTracking
                ? L('تشخیص دست روی دستگاه با دوربین واقعیت افزوده', 'On-device AR camera hand tracking (restart AR if toggled mid-session)')
                : L('روی این مرورگر هنوز در دسترس نیست (نیازمند P3)', 'Not available in this browser yet (queued with P3 fallback)')}</small>
          </span>
        </label>
        <label class="opt-row">
          <input type="checkbox" data-setting="gazeMode" ${snap.gazeMode ? 'checked' : ''}>
          <span>
            <strong>${L('انتخاب با نگاه (Gaze dwell)', 'Gaze dwell selection')}</strong>
            <small>${L('نشانه‌گر وسط صفحه با مکث ۰.۸ ثانیه‌ای — مناسب حالت بدون لمس و هدست VR Box', 'Center reticle with 0.8 s dwell — hands-free & VR Box foundation')}</small>
          </span>
        </label>
      </div>

      <div class="sheet-section">
        <h3>${L('تنظیمات صفحه و ابزار فنی', 'Board & Diagnostics')}</h3>
        <div class="sheet-inline-actions">
          <button type="button" class="sheet-pill-btn" data-board-action="zoom-out">${L('کوچک‌تر', 'Smaller')}</button>
          <button type="button" class="sheet-pill-btn" data-board-action="zoom-in">${L('بزرگ‌تر', 'Larger')}</button>
          <button type="button" class="sheet-pill-btn" data-board-action="reset-transform">${L('بازنشانی صفحه', 'Reset transform')}</button>
        </div>
        <div class="sheet-inline-actions" style="margin-top:8px;">
          <button type="button" class="sheet-pill-btn${debugOn ? ' active' : ''}" data-board-action="toggle-debug" aria-pressed="${debugOn}">
            ${debugOn ? L('پنل اشکال‌زدایی: روشن', 'Debug HUD: ON') : L('پنل اشکال‌زدایی: خاموش', 'Debug HUD: OFF')}
          </button>
          <button type="button" class="sheet-pill-btn${anchorOn ? ' active' : ''}" data-board-action="toggle-anchor" aria-pressed="${anchorOn}" ${debugOn ? '' : 'hidden'}>
            ${anchorOn ? L('تکیه‌گاه AR: روشن', 'Anchor: ON') : L('تکیه‌گاه AR: خاموش', 'Anchor: OFF')}
          </button>
        </div>
      </div>
    `;
  }

  function open(nextMode) {
    mode = nextMode;
    if (mode === 'rules') renderRules();
    else renderSettings();
    element.hidden = false;
    closeBtn?.focus?.();
  }

  function refresh() {
    if (!mode) return;
    if (mode === 'rules') renderRules();
    else renderSettings();
  }

  bodyEl.addEventListener?.('click', (event) => {
    const target = event.target?.closest?.('[data-theme-pick], [data-locale-pick], [data-board-action]');
    if (!target) return;
    if (target.dataset.themePick) {
      settings.set('theme', target.dataset.themePick);
      renderSettings();
      return;
    }
    if (target.dataset.localePick) {
      setLocale(target.dataset.localePick);
      renderSettings();
      return;
    }
    const action = target.dataset.boardAction;
    if (action === 'zoom-in') onZoom(1);
    else if (action === 'zoom-out') onZoom(-1);
    else if (action === 'reset-transform') onResetTransform();
    else if (action === 'toggle-debug') {
      onToggleDebug();
      renderSettings();
    } else if (action === 'toggle-anchor') {
      onToggleAnchor();
      renderSettings();
    }
  });

  bodyEl.addEventListener?.('change', (event) => {
    const input = event.target;
    const key = input?.dataset?.setting;
    if (!key) return;
    settings.set(key, Boolean(input.checked));
  });

  closeBtn?.addEventListener?.('click', close);
  element?.addEventListener?.('click', (event) => {
    if (event.target === element) close();
  });
  element?.addEventListener?.('beforexrselect', (event) => event.preventDefault());
  element?.addEventListener?.('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  return {
    openRules: () => open('rules'),
    openSettings: () => open('settings'),
    refresh,
    close,
    get open() { return mode !== null; },
    get mode() { return mode; }
  };
}
