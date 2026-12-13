// DOM overlay controller: status line, debug text panel, log lines, debug-button state.
import { L, turnBadgeText } from './i18n.js';

export function createHud({ statusEl, turnEl, turnLabelEl, hudEl, btnDebug, btnAnchor }) {
  const logLines = [];
  const t0 = performance.now();
  let baseStatus = '';
  let statusTimer = null;
  let lastTurnStatus = null;
  let debugState = false;
  let anchorState = true;

  function setStatus(text) {
    baseStatus = text;
    statusEl.textContent = text;
  }

  function setCheck(on) {
    statusEl.classList.toggle('is-check', on);
  }

  function setTurn(status) {
    lastTurnStatus = status;
    if (!status) {
      turnEl.hidden = true;
      return;
    }

    turnEl.hidden = false;
    turnEl.dataset.turn = status.over && status.winner ? status.winner : status.turn;
    turnEl.dataset.state = status.state;
    turnLabelEl.textContent = turnBadgeText(status);
  }

  /** Shows text briefly, then restores the base status. */
  function flashStatus(text) {
    statusEl.textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { statusEl.textContent = baseStatus; }, 1400);
  }

  function log(msg) {
    logLines.push(`${((performance.now() - t0) / 1000).toFixed(1)}s ${msg}`);
    if (logLines.length > 6) logLines.shift();
  }

  function setDebugUi(on) {
    debugState = Boolean(on);
    btnDebug.textContent = debugState ? L('اشکال‌زدایی: روشن', 'Debug: ON') : L('اشکال‌زدایی: خاموش', 'Debug: OFF');
    hudEl.hidden = !on;
    btnAnchor.hidden = !on;
  }

  function setAnchorButton(on) {
    anchorState = Boolean(on);
    btnAnchor.textContent = anchorState ? L('تکیه‌گاه: روشن', 'Anchor: ON') : L('تکیه‌گاه: خاموش', 'Anchor: OFF');
  }

  function refreshLocale() {
    setTurn(lastTurnStatus);
    setDebugUi(debugState);
    setAnchorButton(anchorState);
  }

  function render(text) {
    hudEl.textContent = text;
  }

  return {
    setStatus,
    setCheck,
    setTurn,
    flashStatus,
    log,
    setDebugUi,
    setAnchorButton,
    refreshLocale,
    render,
    getLog: () => logLines
  };
}
