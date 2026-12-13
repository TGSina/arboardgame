import { L, sideLabel } from './i18n.js';

const PROMO_NAMES = {
  q: { fa: 'وزیر', en: 'Queen', sym: '♕' },
  r: { fa: 'رخ', en: 'Rook', sym: '♖' },
  b: { fa: 'فیل', en: 'Bishop', sym: '♗' },
  n: { fa: 'اسب', en: 'Knight', sym: '♘' }
};

export function createPromotionDialog({ element, onChoose }) {
  const title = element.querySelector('#promotion-title');
  const buttons = [...element.querySelectorAll('[data-promotion]')];
  let open = false;
  let lastColor = null;

  function renderButtons() {
    buttons.forEach((button) => {
      const key = button.dataset.promotion;
      const meta = PROMO_NAMES[key];
      if (!meta) return;
      button.textContent = L(meta.fa, key.toUpperCase());
      button.setAttribute('aria-label', L(`ترفیع به ${meta.fa}`, `Promote to ${meta.en}`));
    });
  }

  function close() {
    open = false;
    lastColor = null;
    element.hidden = true;
  }

  function show(color) {
    lastColor = color;
    renderButtons();
    title.textContent = L(
      `ترفیع سرباز ${sideLabel(color)}`,
      `${sideLabel(color)} pawn promotion`
    );
    element.hidden = false;
    open = true;
    buttons[0]?.focus();
  }

  function refreshLocale() {
    renderButtons();
    if (open && lastColor) show(lastColor);
  }

  element.addEventListener('beforexrselect', (event) => event.preventDefault());
  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      if (!open) return;
      const piece = button.dataset.promotion;
      close();
      onChoose(piece);
    });
  });

  renderButtons();

  return { show, close, refreshLocale, get open() { return open; } };
}
