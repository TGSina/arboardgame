import { L, resultDialogCopy } from './i18n.js';

export function createGameDialog({ element, title, message, primary, secondary, onNewGame, onResign }) {
  let mode = null;
  let lastStatus = null;

  function close() {
    mode = null;
    lastStatus = null;
    element.hidden = true;
  }

  function showResult(status) {
    mode = 'result';
    lastStatus = status;
    const copy = resultDialogCopy(status);
    title.textContent = copy.title;
    message.textContent = copy.message;
    primary.textContent = L('بازی جدید', 'New game');
    secondary.textContent = L('بستن', 'Dismiss');
    element.hidden = false;
    primary.focus();
  }

  function showResign() {
    mode = 'resign';
    lastStatus = null;
    title.textContent = L('تسلیم شوید؟', 'Resign game?');
    message.textContent = L('با تسلیم شدن، حریف برنده این دست خواهد شد.', 'The other side will win this game.');
    primary.textContent = L('تسلیم می‌شوم', 'Resign');
    secondary.textContent = L('ادامه بازی', 'Keep playing');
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

  return { showResult, showResign, refreshLocale, close, get open() { return mode !== null; } };
}
