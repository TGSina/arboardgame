import { L, pieceLabel, sideLabel } from './i18n.js';

export function createPromotionDialog({ element, onChoose }) {
  const title = element.querySelector('#promotion-title');
  const buttons = [...element.querySelectorAll('[data-promotion]')];
  let open = false;
  let lastColor = null;

  function renderButtons() {
    buttons.forEach((button) => {
      const key = button.dataset.promotion;
      const name = pieceLabel(key);
      if (!name) return;
      button.textContent = L(name, key.toUpperCase());
      button.setAttribute('aria-label', L(`ترفیع به ${name}`, `Promote to ${name.toLowerCase()}`));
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
