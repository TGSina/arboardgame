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
  getStereo = () => false,
  onToggleDebug = () => {},
  onToggleAnchor = () => {},
  onToggleStereo = () => {},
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
        <h3>${L('کنترل با دست و نگاه', 'Hand & Gaze Control')}</h3>
        <ul>
          <li>${L('حالت نیشگون: مهره را با نیشگون بسته بگیرید، پیش‌نمایش مهره را به خانه مقصد ببرید و رها کنید؛ باز شدن زودهنگام نیشگون انتخاب را لغو می‌کند.', 'Pinch mode: grab your piece with a closed pinch, carry the preview to a legal square, and release; opening early cancels the selection.')}</li>
          <li>${L('حالت اشاره: انگشت اشاره را روی مهره خودی و سپس خانه مقصد مجاز نگه دارید تا پس از مکث کوتاه انتخاب یا حرکت انجام شود.', 'Index mode: hold your index finger steady on your piece and then on a legal destination square to select or move.')}</li>
          <li>${L('انتخاب با نگاه و حالت دوچشمی: نگاه ثابت روی یک خانه برای ۰.۸ ثانیه انتخاب یا حرکت انجام می‌دهد. حالت دوچشمی فقط در وضعیت افقی گوشی فعال می‌شود.', 'Gaze & Stereo AR: hold gaze on a square for 0.8 s to select or move. Stereo AR is landscape-only and lets you gaze to place the board first.')}</li>
        </ul>
      </div>
    `;
  }

  function renderSettings() {
    const snap = settings.snapshot();
    const locale = getLocale();
    const debugOn = getDebug();
    const anchorOn = getAnchor();
    const stereoOn = getStereo();
    const activator = snap.handActivator === 'index' ? 'index' : 'pinch';
    const handSupported = !platform || platform.capabilities.webxrAR;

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
          <input type="checkbox" data-setting="handMode" ${snap.handMode ? 'checked' : ''} ${handSupported ? '' : 'disabled'}>
          <span>
            <strong>${L('کنترل با حرکت دست', 'Hand-gesture control')}</strong>
            <small>${platform?.isQuest
              ? L('ردیابی سه‌بعدی دست متا کوئست ۳', 'Native Meta Quest 3 3D hand tracking')
              : platform?.capabilities?.cameraHandTracking
                ? L('تشخیص دست روی دستگاه با دوربین واقعیت افزوده', 'On-device AR camera hand tracking (restart AR if toggled mid-session)')
                : L('روی این مرورگر هنوز در دسترس نیست', 'Not available in this browser yet')}</small>
          </span>
        </label>
        ${snap.handMode && handSupported ? `
          <div class="setting-sub">
            <div class="setting-row">
              <span>${L('حالت انتخاب با دست', 'Hand gesture mode')}</span>
              <div class="seg-group" role="group" aria-label="${L('حالت انتخاب با دست', 'Hand gesture mode')}">
                <button type="button" class="seg-btn${activator === 'pinch' ? ' active' : ''}" data-hand-activator="pinch" aria-pressed="${activator === 'pinch'}">${L('نیشگون', 'Pinch')}</button>
                <button type="button" class="seg-btn${activator === 'index' ? ' active' : ''}" data-hand-activator="index" aria-pressed="${activator === 'index'}">${L('اشاره', 'Index')}</button>
              </div>
            </div>
            <small class="setting-sub-hint">${activator === 'pinch'
              ? L('مهره را با نیشگون بگیرید، نگه دارید و در خانه مقصد رها کنید؛ باز شدن زودهنگام انتخاب را لغو می‌کند.', 'Grab with a closed pinch and release on a legal square; opening early cancels the selection.')
              : L('انگشت اشاره را روی مهره یا خانه مقصد مجاز نگه دارید تا پس از مکث کوتاه انتخاب یا حرکت شود.', 'Hold your index finger steady on a legal piece or destination square to select or move.')}</small>
            <label class="opt-row opt-row-compact">
              <input type="checkbox" data-setting="handDebugChip" ${snap.handDebugChip ? 'checked' : ''}>
              <span>
                <strong>${L('پنل نمایش ژست دست', 'Hand gesture status panel')}</strong>
                <small>${L('نمایش اسکلت و وضعیت لحظه‌ای دست روی صفحه', 'Show live hand skeleton and gesture readout on screen')}</small>
              </span>
            </label>
          </div>
        ` : ''}
        <label class="opt-row">
          <input type="checkbox" data-setting="gazeMode" ${snap.gazeMode ? 'checked' : ''}>
          <span>
            <strong>${L('انتخاب با نگاه', 'Gaze selection')}</strong>
            <small>${L('نشانه‌گر وسط صفحه با مکث ۰.۸ ثانیه‌ای برای بازی بدون لمس', 'Center reticle with 0.8 s hold for hands-free play')}</small>
          </span>
        </label>
        <label class="opt-row">
          <input type="checkbox" data-stereo-toggle ${stereoOn ? 'checked' : ''}>
          <span>
            <strong>${L('واقعیت افزوده دوچشمی', 'Stereo AR')}</strong>
            <small>${L('فقط در حالت افقی گوشی؛ ابتدا سطح را با نگاه انتخاب کنید و سپس با نگاه بازی کنید.', 'Landscape only; gaze to place the board, then gaze to play.')}</small>
          </span>
        </label>
      </div>

      <div class="sheet-section">
        <h3>${L('ابزار اشکال‌زدایی', 'Diagnostics')}</h3>
        <div class="sheet-inline-actions">
          <button type="button" class="sheet-pill-btn${debugOn ? ' active' : ''}" data-board-action="toggle-debug" aria-pressed="${debugOn}">
            ${debugOn ? L('پنل اشکال‌زدایی: روشن', 'Debug HUD: ON') : L('پنل اشکال‌زدایی: خاموش', 'Debug HUD: OFF')}
          </button>
          <button type="button" class="sheet-pill-btn${anchorOn ? ' active' : ''}" data-board-action="toggle-anchor" aria-pressed="${anchorOn}" ${debugOn ? '' : 'hidden'}>
            ${anchorOn ? L('تکیه‌گاه: روشن', 'Anchor: ON') : L('تکیه‌گاه: خاموش', 'Anchor: OFF')}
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
    const target = event.target?.closest?.('[data-theme-pick], [data-locale-pick], [data-hand-activator], [data-board-action]');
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
    if (target.dataset.handActivator) {
      settings.set('handActivator', target.dataset.handActivator);
      renderSettings();
      return;
    }
    const action = target.dataset.boardAction;
    if (action === 'toggle-debug') {
      onToggleDebug();
      renderSettings();
    } else if (action === 'toggle-anchor') {
      onToggleAnchor();
      renderSettings();
    }
  });

  bodyEl.addEventListener?.('change', (event) => {
    const input = event.target;
    if (input?.dataset && 'stereoToggle' in input.dataset) {
      const next = Boolean(input.checked);
      close();
      onToggleStereo(next);
      return;
    }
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
