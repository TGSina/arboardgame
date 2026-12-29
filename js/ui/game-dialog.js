import { L, resultDialogCopy } from './i18n.js';

export function createGameDialog({
  element,
  title,
  message,
  primary,
  secondary,
  endSlotsEl = null,
  onNewGame,
  onResign,
  onEndAction = null
}) {
  let mode = null;
  let lastStatus = null;
  let endActions = null;

  function renderEndSlots() {
    if (!endSlotsEl) return;
    const showSlots = mode === 'result' && Boolean(endActions);
    endSlotsEl.hidden = !showSlots;
    if (!showSlots) {
      if (endSlotsEl.replaceChildren) endSlotsEl.replaceChildren();
      else endSlotsEl.textContent = '';
      if (primary) primary.hidden = false;
      return;
    }

    const doc = element?.ownerDocument ?? globalThis.document;
    if (!doc?.createElement || !endSlotsEl.replaceChildren) return;

    const buttons = [];
    const addBtn = (action, label) => {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.dataset.endAction = action;
      btn.textContent = label;
      btn.addEventListener('click', () => {
        close();
        onEndAction?.(action);
      });
      buttons.push(btn);
    };

    if (endActions.rematch === 'start' || endActions.rematch === 'join') {
      addBtn('rematch', endActions.rematch === 'join' ? L('پیوستن به بازی دوباره', 'Join rematch') : L('بازی دوباره', 'Rematch'));
    }
    if (endActions.replay) {
      addBtn('replay', L('بازپخش', 'Replay'));
    }
    if (endActions.new_game) {
      addBtn('new_game', L('بازی جدید', 'New game'));
    }
    if (endActions.offer?.sku) {
      addBtn('buy', L('مشاهده بسته', 'View pack'));
    }
    if (endActions.back !== false) {
      addBtn('back', endActions.new_game ? L('خروج', 'Exit') : L('بازگشت به بازی‌ها', 'Back to games'));
    }
    endSlotsEl.replaceChildren(...buttons);
    // Avoid duplicating "New game" or running standalone hot-seat reset inside a 3miz host embed.
    if (primary) primary.hidden = true;
  }

  function setEndActions(actions) {
    endActions = actions ? { ...actions } : null;
    if (mode === 'result') renderEndSlots();
  }

  function close() {
    mode = null;
    lastStatus = null;
    element.hidden = true;
    renderEndSlots();
  }

  function showResult(status) {
    mode = 'result';
    lastStatus = status;
    const copy = resultDialogCopy(status);
    title.textContent = copy.title;
    message.textContent = copy.message;
    primary.textContent = L('بازی جدید', 'New game');
    secondary.textContent = L('بستن', 'Dismiss');
    primary.hidden = false;
    renderEndSlots();
    element.hidden = false;
    if (!primary.hidden) primary.focus();
    else secondary.focus();
  }

  function showResign() {
    mode = 'resign';
    lastStatus = null;
    title.textContent = L('تسلیم شوید؟', 'Resign game?');
    message.textContent = L('با تسلیم شدن، حریف برنده این دست خواهد شد.', 'The other side will win this game.');
    primary.textContent = L('تسلیم می‌شوم', 'Resign');
    secondary.textContent = L('ادامه بازی', 'Keep playing');
    primary.hidden = false;
    renderEndSlots();
    element.hidden = false;
    secondary.focus();
  }

  function refreshLocale() {
    if (mode === 'result' && lastStatus) showResult(lastStatus);
    else if (mode === 'resign') showResign();
  }

  primary.addEventListener('click', () => {
    const action = mode;
    close();
    if (action === 'result') onNewGame();
    if (action === 'resign') onResign();
  });
  secondary.addEventListener('click', close);
  element.addEventListener('beforexrselect', (event) => event.preventDefault());
  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });

  return { showResult, showResign, setEndActions, refreshLocale, close, get open() { return mode !== null; } };
}
