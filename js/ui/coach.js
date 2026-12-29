// Optional first-time Coach tip sequence (AR placement -> piece selection).
// Persisted via settings store (`coachSeen`) and safe against beforexrselect leaks.
import { L } from './i18n.js';

export function createCoach({ element, textEl, nextBtn, settings, onDone = () => {} }) {
  let step = null; // null | 'place' | 'move'

  function render() {
    if (!element || !step) {
      if (element) element.hidden = true;
      return;
    }
    element.hidden = false;
    if (textEl) {
      textEl.textContent = step === 'place'
        ? L(
            'راهنمای سریع: دوربین را روی میز صاف بگیرید و وقتی شبکه پیدا شد ضربه بزنید.',
            'Quick tip: aim at a flat table and tap when the grid appears to place the board.'
          )
        : L(
            'راهنمای سریع: روی یک مهره خودتان و سپس خانه مقصد ضربه بزنید. با «ویرایش» صفحه را جابه‌جا کنید.',
            'Quick tip: tap a piece, then a highlighted square to move. Use Edit to adjust the board.'
          );
    }
    if (nextBtn) {
      nextBtn.textContent = step === 'place' ? L('متوجه شدم', 'Got it') : L('بستن', 'Dismiss');
    }
  }

  function show(nextStep) {
    if (!element || settings?.get?.('coachSeen')) return false;
    step = nextStep;
    render();
    return true;
  }

  function dismiss({ persist = true } = {}) {
    step = null;
    if (element) element.hidden = true;
    if (persist) settings?.set?.('coachSeen', true);
    onDone();
  }

  function refreshLocale() {
    if (step) render();
  }

  nextBtn?.addEventListener?.('click', () => {
    if (step === 'place') {
      step = null;
      render();
    } else {
      dismiss({ persist: true });
    }
  });
  element?.addEventListener?.('beforexrselect', (event) => event.preventDefault());

  return {
    showPlaceTip: () => show('place'),
    showMoveTip: () => show('move'),
    dismiss,
    refreshLocale,
    get open() { return step !== null; },
    get step() { return step; }
  };
}
