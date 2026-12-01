// DOM overlay controller: status line, debug text panel, log lines, debug-button state.
export function createHud({ statusEl, turnEl, turnLabelEl, hudEl, btnDebug, btnAnchor }) {
  const logLines = [];
  const t0 = performance.now();
  let baseStatus = '';
  let statusTimer = null;

  function setStatus(text) {
    baseStatus = text;
    statusEl.textContent = text;
  }

  function setCheck(on) {
    statusEl.classList.toggle('is-check', on);
  }

  function setTurn(status) {
    if (!status) {
      turnEl.hidden = true;
      return;
    }

    turnEl.hidden = false;
    turnEl.dataset.turn = status.over && status.winner ? status.winner : status.turn;
    turnEl.dataset.state = status.state;
    if (status.state === 'checkmate' || status.state === 'resigned') {
      turnLabelEl.textContent = `${status.winner} wins`;
    } else if (status.over) {
      turnLabelEl.textContent = 'Draw';
    } else {
      turnLabelEl.textContent = `${status.turn} to move`;
    }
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
    btnDebug.textContent = 'Debug: ' + (on ? 'ON' : 'OFF');
    hudEl.hidden = !on;
    btnAnchor.hidden = !on;
  }

  function setAnchorButton(on) {
    btnAnchor.textContent = 'Anchor: ' + (on ? 'ON' : 'OFF');
  }

  function render(text) {
    hudEl.textContent = text;
  }

  return { setStatus, setCheck, setTurn, flashStatus, log, setDebugUi, setAnchorButton, render, getLog: () => logLines };
}
