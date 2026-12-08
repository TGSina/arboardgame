import * as THREE from 'three';

const WIDTH = 768;
const HEIGHT = 432;
const PANEL_W = 0.42;
const PANEL_H = PANEL_W * (HEIGHT / WIDTH);

const SIDE = { white: 'White', black: 'Black' };
const DRAW_REASON = {
  'insufficient-material': 'Draw by insufficient material.',
  'threefold-repetition': 'Draw by threefold repetition.',
  'fifty-move-rule': 'Draw by the fifty-move rule.'
};

function drawRoundRect(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

export function createQuestPanel({
  scene,
  onChoosePromotion = () => {},
  onCancelPromotion = () => {},
  onNewGame = () => {},
  onResign = () => {},
  onResetPlacement = () => {}
}) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PANEL_W, PANEL_H),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
  );
  mesh.name = 'quest-helper-panel';
  mesh.renderOrder = 50;

  const root = new THREE.Group();
  root.name = 'quest-panel-root';
  root.visible = false;
  root.add(mesh);
  scene.add(root);

  let phase = 'placing';
  let statusText = 'Aim at a table (or space in front) and pull Trigger to place.';
  let helpExpanded = true;
  let modal = null; // null | { type: 'promotion', color } | { type: 'resign' } | { type: 'result', title, detail }
  let hoveredId = null;
  let buttons = []; // [{ id, x, y, w, h, label, primary }]
  let dirty = true;
  let gameOver = false;

  const tmpPos = new THREE.Vector3();
  const tmpForward = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpOffset = new THREE.Vector3();
  const tmpCamPos = new THREE.Vector3();

  function setStatus(text) {
    if (statusText === text) return;
    statusText = text;
    dirty = true;
  }

  function setPhase(nextPhase, over = gameOver) {
    if (phase === nextPhase && gameOver === over) return;
    phase = nextPhase;
    gameOver = over;
    dirty = true;
  }

  function setGameOver(over) {
    if (gameOver === over) return;
    gameOver = over;
    dirty = true;
  }

  function showPromotion(color) {
    modal = { type: 'promotion', color };
    hoveredId = null;
    dirty = true;
  }

  function showResign() {
    modal = { type: 'resign' };
    hoveredId = null;
    dirty = true;
  }

  function showResult(status) {
    let title = 'Draw';
    let detail = DRAW_REASON[status.reason] ?? 'The game is a draw.';
    if (status.state === 'checkmate') {
      title = 'Checkmate';
      detail = `${SIDE[status.winner]} wins. ${SIDE[status.loser]} is checkmated.`;
    } else if (status.state === 'stalemate') {
      title = 'Stalemate';
      detail = 'The game is a draw.';
    } else if (status.state === 'resigned') {
      title = 'Resignation';
      detail = `${SIDE[status.loser]} resigned. ${SIDE[status.winner]} wins.`;
    }
    modal = { type: 'result', title, detail };
    hoveredId = null;
    dirty = true;
  }

  function closeModal() {
    if (!modal) return false;
    modal = null;
    hoveredId = null;
    dirty = true;
    return true;
  }

  function toggleHelp() {
    helpExpanded = !helpExpanded;
    hoveredId = null;
    dirty = true;
    return helpExpanded;
  }

  function layoutButtons() {
    buttons = [];
    if (modal?.type === 'promotion') {
      const choices = [
        { id: 'promo:q', label: '[A] Queen', primary: true },
        { id: 'promo:r', label: '[B] Rook', primary: false },
        { id: 'promo:b', label: '[X] Bishop', primary: false },
        { id: 'promo:n', label: '[Y] Knight', primary: false }
      ];
      const bw = 160;
      const gap = 16;
      const startX = (WIDTH - (choices.length * bw + (choices.length - 1) * gap)) / 2;
      choices.forEach((c, i) => {
        buttons.push({ ...c, x: startX + i * (bw + gap), y: 204, w: bw, h: 72 });
      });
      buttons.push({ id: 'modal:cancel', label: 'Cancel', x: WIDTH / 2 - 90, y: 306, w: 180, h: 50, primary: false });
      return;
    }

    if (modal?.type === 'resign') {
      buttons.push(
        { id: 'resign:confirm', label: '[A] Confirm Resign', x: 136, y: 230, w: 236, h: 66, primary: true },
        { id: 'modal:cancel', label: '[B] Keep Playing', x: 396, y: 230, w: 236, h: 66, primary: false }
      );
      return;
    }

    if (modal?.type === 'result') {
      buttons.push(
        { id: 'game:new', label: '[A] New Game', x: 136, y: 236, w: 236, h: 66, primary: true },
        { id: 'modal:cancel', label: '[B] Dismiss', x: 396, y: 236, w: 236, h: 66, primary: false }
      );
      return;
    }

    const rowY = HEIGHT - 72;
    buttons.push({
      id: 'help:toggle',
      label: helpExpanded ? '[B] Hide Help' : '[B] Show Help',
      x: 28,
      y: rowY,
      w: 190,
      h: 46,
      primary: false
    });
    if (phase === 'playing') {
      buttons.push({ id: 'board:replace', label: '[X] Re-place', x: 238, y: rowY, w: 190, h: 46, primary: false });
      if (gameOver) {
        buttons.push({ id: 'game:new', label: '[A/Y] New Game', x: 448, y: rowY, w: 292, h: 46, primary: true });
      } else {
        buttons.push({ id: 'game:resign', label: '[Y] Resign', x: 448, y: rowY, w: 292, h: 46, primary: false });
      }
    }
  }

  function redraw() {
    if (!dirty || !ctx) return;
    dirty = false;
    layoutButtons();

    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawRoundRect(ctx, 4, 4, WIDTH - 8, HEIGHT - 8, 22, 'rgba(18, 20, 28, 0.92)', 'rgba(110, 243, 255, 0.45)');

    // Header status bar
    drawRoundRect(ctx, 20, 18, WIDTH - 40, 62, 14, 'rgba(34, 42, 56, 0.92)', null);
    ctx.fillStyle = '#7be8ff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('META QUEST 3 · AR CHESS', 36, 36);

    ctx.fillStyle = '#f5ecd0';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(statusText, 36, 63, WIDTH - 72);

    if (modal) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px system-ui, sans-serif';
      const heading = modal.type === 'promotion'
        ? `${SIDE[modal.color]} Pawn Promotion`
        : modal.type === 'resign'
          ? 'Resign this game?'
          : modal.title;
      ctx.fillText(heading, WIDTH / 2, 130);

      ctx.fillStyle = '#d4d0c5';
      ctx.font = '21px system-ui, sans-serif';
      const sub = modal.type === 'promotion'
        ? 'Point and pull Trigger, or press A / B / X / Y'
        : modal.type === 'resign'
          ? 'The opposing side will win this game.'
          : modal.detail;
      ctx.fillText(sub, WIDTH / 2, 170, WIDTH - 64);
    } else if (helpExpanded) {
      ctx.textAlign = 'left';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillStyle = '#7be8ff';
      ctx.fillText('Controller Guide', 32, 114);

      const lines = [
        ['Trigger', 'Place board · Select piece & move square'],
        ['Grip (hold)', 'Drag board horizontally across table'],
        ['Right Stick', 'Rotate (Left/Right) · Scale (Up/Down)'],
        ['Left Stick / Click', 'Slide board · Click Stick to Reset Transform'],
        ['X / Y / B', 'Re-place · Resign · Clear selection or Hide help']
      ];
      let y = 148;
      for (const [key, desc] of lines) {
        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 19px system-ui, sans-serif';
        ctx.fillText(key, 32, y);
        ctx.fillStyle = '#ece9df';
        ctx.font = '19px system-ui, sans-serif';
        ctx.fillText(desc, 226, y, WIDTH - 252);
        y += 38;
      }
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#b9b5aa';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText('Helper minimized — press B or select Show Help below.', WIDTH / 2, 200);
    }

    for (const btn of buttons) {
      const hovered = btn.id === hoveredId;
      const fill = hovered
        ? '#00a8c6'
        : btn.primary
          ? '#254f39'
          : 'rgba(255, 255, 255, 0.12)';
      const stroke = hovered ? '#ffffff' : 'rgba(245, 236, 208, 0.45)';
      drawRoundRect(ctx, btn.x, btn.y, btn.w, btn.h, 12, fill, stroke);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2, btn.w - 16);
    }

    texture.needsUpdate = true;
  }

  function hitTest(raycaster) {
    if (!root.visible) return null;
    redraw();
    const hit = raycaster.intersectObject(mesh, false)[0];
    if (!hit?.uv) return null;
    const cx = hit.uv.x * WIDTH;
    const cy = (1 - hit.uv.y) * HEIGHT;
    const btn = buttons.find((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
    return {
      buttonId: btn?.id ?? null,
      distance: hit.distance,
      point: hit.point
    };
  }

  function setHoveredButton(id) {
    if (hoveredId === id) return;
    hoveredId = id;
    dirty = true;
  }

  function activateButton(id) {
    if (!id) return false;
    if (id.startsWith('promo:')) {
      const piece = id.slice(6);
      closeModal();
      onChoosePromotion(piece);
      return true;
    }
    if (id === 'modal:cancel') {
      const wasPromo = modal?.type === 'promotion';
      closeModal();
      if (wasPromo) onCancelPromotion();
      return true;
    }
    if (id === 'resign:confirm') {
      closeModal();
      onResign();
      return true;
    }
    if (id === 'game:new') {
      closeModal();
      onNewGame();
      return true;
    }
    if (id === 'game:resign') {
      showResign();
      return true;
    }
    if (id === 'board:replace') {
      closeModal();
      onResetPlacement();
      return true;
    }
    if (id === 'help:toggle') {
      toggleHelp();
      return true;
    }
    return false;
  }

  function updatePose({ camera, boardRoot, currentPhase }) {
    if (currentPhase !== phase) setPhase(currentPhase, gameOver);
    redraw();
    root.visible = true;

    camera.getWorldPosition(tmpCamPos);
    if (currentPhase === 'placing') {
      camera.getWorldQuaternion(tmpQuat);
      tmpForward.set(0, 0, -1).applyQuaternion(tmpQuat);
      tmpForward.y = 0;
      if (tmpForward.lengthSq() < 1e-4) tmpForward.set(0, 0, -1);
      else tmpForward.normalize();
      root.position.copy(tmpCamPos).addScaledVector(tmpForward, 0.92);
      root.position.y = tmpCamPos.y - 0.08;
      root.scale.setScalar(1);
    } else {
      boardRoot.updateWorldMatrix(true, false);
      boardRoot.getWorldPosition(tmpPos);
      boardRoot.getWorldQuaternion(tmpQuat);
      const scale = THREE.MathUtils.clamp(boardRoot.scale.x, 0.75, 1.35);
      tmpOffset.set(0, 0.25 * scale, -0.31 * scale).applyQuaternion(tmpQuat);
      root.position.copy(tmpPos).add(tmpOffset);
      root.scale.setScalar(scale);
    }
    root.lookAt(tmpCamPos);
  }

  function hide() {
    root.visible = false;
  }

  return {
    root,
    mesh,
    setStatus,
    setPhase,
    setGameOver,
    showPromotion,
    showResign,
    showResult,
    closeModal,
    toggleHelp,
    hitTest,
    setHoveredButton,
    activateButton,
    updatePose,
    hide,
    get modalType() { return modal?.type ?? null; },
    get modalOpen() { return modal !== null; },
    get helpExpanded() { return helpExpanded; }
  };
}
