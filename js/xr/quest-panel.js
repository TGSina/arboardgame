import * as THREE from 'three';
import { isRtl, L, resultDialogCopy, selectedPieceText, sideLabel } from '../ui/i18n.js';

const WIDTH = 768;
const HEIGHT = 432;
const PANEL_W = 0.42;
const PANEL_H = PANEL_W * (HEIGHT / WIDTH);

const FONT = 'Vazirmatn, system-ui, sans-serif';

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
  onResetPlacement = () => {},
  onToggleHands = null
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
  let statusText = L(
    'به سمت میز نشانه بگیرید و ماشه را برای گذاشتن صفحه بکشید.',
    'Aim at a table (or space in front) and pull Trigger to place.'
  );
  let helpExpanded = true;
  let modal = null; // null | { type: 'promotion', color } | { type: 'resign' } | { type: 'result', title, detail }
  let hoveredId = null;
  let buttons = []; // [{ id, x, y, w, h, label, primary }]
  let dirty = true;
  let gameOver = false;
  let handsEnabled = false;
  let selectedPiece = null;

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

  function setHandsEnabled(on) {
    const next = Boolean(on);
    if (handsEnabled === next) return;
    handsEnabled = next;
    dirty = true;
  }

  function setSelectedPiece(piece) {
    const next = piece?.type && piece?.color && piece?.square
      ? { type: piece.type, color: piece.color, square: piece.square }
      : null;
    if (
      selectedPiece?.type === next?.type
      && selectedPiece?.color === next?.color
      && selectedPiece?.square === next?.square
    ) {
      return;
    }
    selectedPiece = next;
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
    const copy = resultDialogCopy(status);
    modal = { type: 'result', title: copy.title, detail: copy.message, status };
    hoveredId = null;
    dirty = true;
  }

  function refreshLocale() {
    if (modal?.type === 'result' && modal.status) {
      const copy = resultDialogCopy(modal.status);
      modal.title = copy.title;
      modal.detail = copy.message;
    }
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
        { id: 'promo:q', label: L('[A] وزیر', '[A] Queen'), primary: true },
        { id: 'promo:r', label: L('[B] رخ', '[B] Rook'), primary: false },
        { id: 'promo:b', label: L('[X] فیل', '[X] Bishop'), primary: false },
        { id: 'promo:n', label: L('[Y] اسب', '[Y] Knight'), primary: false }
      ];
      const bw = 160;
      const gap = 16;
      const startX = (WIDTH - (choices.length * bw + (choices.length - 1) * gap)) / 2;
      choices.forEach((c, i) => {
        buttons.push({ ...c, x: startX + i * (bw + gap), y: 204, w: bw, h: 72 });
      });
      buttons.push({ id: 'modal:cancel', label: L('انصراف', 'Cancel'), x: WIDTH / 2 - 90, y: 306, w: 180, h: 50, primary: false });
      return;
    }

    if (modal?.type === 'resign') {
      buttons.push(
        { id: 'resign:confirm', label: L('[A] تایید تسلیم', '[A] Confirm Resign'), x: 136, y: 230, w: 236, h: 66, primary: true },
        { id: 'modal:cancel', label: L('[B] ادامه بازی', '[B] Keep Playing'), x: 396, y: 230, w: 236, h: 66, primary: false }
      );
      return;
    }

    if (modal?.type === 'result') {
      buttons.push(
        { id: 'game:new', label: L('[A] بازی جدید', '[A] New Game'), x: 136, y: 236, w: 236, h: 66, primary: true },
        { id: 'modal:cancel', label: L('[B] بستن', '[B] Dismiss'), x: 396, y: 236, w: 236, h: 66, primary: false }
      );
      return;
    }

    if (onToggleHands) {
      const rtl = isRtl();
      buttons.push({
        id: 'hand:toggle',
        label: handsEnabled ? L('دست: روشن', 'Hands: ON') : L('دست: خاموش', 'Hands: OFF'),
        x: rtl ? 34 : WIDTH - 196,
        y: 26,
        w: 162,
        h: 46,
        primary: handsEnabled
      });
    }
    const rowY = HEIGHT - 72;
    buttons.push({
      id: 'help:toggle',
      label: helpExpanded ? L('[B] بستن راهنما', '[B] Hide Help') : L('[B] نمایش راهنما', '[B] Show Help'),
      x: 28,
      y: rowY,
      w: 190,
      h: 46,
      primary: false
    });
    if (phase === 'playing') {
      buttons.push({ id: 'board:replace', label: L('[X] جای‌گذاری مجدد', '[X] Re-place'), x: 238, y: rowY, w: 190, h: 46, primary: false });
      if (gameOver) {
        buttons.push({ id: 'game:new', label: L('[A/Y] بازی جدید', '[A/Y] New Game'), x: 448, y: rowY, w: 292, h: 46, primary: true });
      } else {
        buttons.push({ id: 'game:resign', label: L('[Y] تسلیم', '[Y] Resign'), x: 448, y: rowY, w: 292, h: 46, primary: false });
      }
    }
  }

  function redraw() {
    if (!dirty || !ctx) return;
    dirty = false;
    layoutButtons();
    const rtl = isRtl();

    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawRoundRect(ctx, 4, 4, WIDTH - 8, HEIGHT - 8, 22, 'rgba(26, 21, 35, 0.95)', 'rgba(255, 194, 61, 0.55)');

    // Header status bar
    drawRoundRect(ctx, 20, 18, WIDTH - 40, 62, 14, 'rgba(42, 33, 64, 0.95)', null);
    ctx.fillStyle = '#ffc23d';
    ctx.font = `700 20px ${FONT}`;
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    const headerMaxW = onToggleHands ? WIDTH - 248 : WIDTH - 72;
    ctx.fillText(L('متا کوئست ۳ — شطرنج AR', 'META QUEST 3 · AR CHESS'), rtl ? WIDTH - 36 : 36, 36, headerMaxW);

    ctx.fillStyle = '#f6ecdc';
    ctx.font = `600 21px ${FONT}`;
    ctx.fillText(statusText, rtl ? WIDTH - 36 : 36, 63, headerMaxW);

    if (selectedPiece) {
      drawRoundRect(ctx, 20, 84, WIDTH - 40, 26, 9, '#ffc23d', '#1b1229');
      ctx.fillStyle = '#1b1229';
      ctx.font = `700 16px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(selectedPieceText(selectedPiece), WIDTH / 2, 97, WIDTH - 64);
      ctx.textAlign = rtl ? 'right' : 'left';
    }

    if (modal) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f6ecdc';
      ctx.font = `700 28px ${FONT}`;
      const heading = modal.type === 'promotion'
        ? L(`ترفیع سرباز ${sideLabel(modal.color)}`, `${sideLabel(modal.color)} Pawn Promotion`)
        : modal.type === 'resign'
          ? L('تسلیم می‌شوید؟', 'Resign this game?')
          : modal.title;
      ctx.fillText(heading, WIDTH / 2, 130);

      ctx.fillStyle = '#b9aecb';
      ctx.font = `20px ${FONT}`;
      const sub = modal.type === 'promotion'
        ? L('نشانه بگیرید و ماشه را بکشید یا A / B / X / Y بزنید', 'Point and pull Trigger, or press A / B / X / Y')
        : modal.type === 'resign'
          ? L('حریف برنده این دست خواهد شد.', 'The opposing side will win this game.')
          : modal.detail;
      ctx.fillText(sub, WIDTH / 2, 170, WIDTH - 64);
    } else if (helpExpanded) {
      const guideShift = selectedPiece ? 14 : 0;
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.font = `700 20px ${FONT}`;
      ctx.fillStyle = '#ffc23d';
      ctx.fillText(L('راهنمای دسته', 'Controller Guide'), rtl ? WIDTH - 32 : 32, 114 + guideShift);

      const lines = [
        [L('ماشه (Trigger)', 'Trigger'), L('گذاشتن صفحه — انتخاب مهره و خانه مقصد', 'Place board · Select piece & move square')],
        [L('گریپ (نگه‌داشتن)', 'Grip (hold)'), L('کشیدن افقی صفحه روی میز', 'Drag board horizontally across table')],
        [L('آنالوگ راست', 'Right Stick'), L('چرخش (چپ/راست) — اندازه (بالا/پایین)', 'Rotate (Left/Right) · Scale (Up/Down)')],
        [L('آنالوگ چپ / کلیک', 'Left Stick / Click'), L('جابه‌جایی صفحه — کلیک آنالوگ برای بازنشانی', 'Slide board · Click Stick to Reset Transform')],
        ['X / Y / B', L('جای‌گذاری مجدد — تسلیم — لغو انتخاب یا راهنما', 'Re-place · Resign · Clear selection or Hide help')]
      ];
      let y = 148 + guideShift;
      for (const [key, desc] of lines) {
        ctx.fillStyle = '#ffc23d';
        ctx.font = `700 18px ${FONT}`;
        ctx.fillText(key, rtl ? WIDTH - 32 : 32, y);
        ctx.fillStyle = '#f6ecdc';
        ctx.font = `18px ${FONT}`;
        ctx.fillText(desc, rtl ? WIDTH - 230 : 226, y, WIDTH - 252);
        y += 38;
      }
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#b9aecb';
      ctx.font = `20px ${FONT}`;
      ctx.fillText(L('راهنما بسته است — دکمه B یا نمایش راهنما را بزنید.', 'Helper minimized — press B or select Show Help below.'), WIDTH / 2, 200);
    }

    for (const btn of buttons) {
      const hovered = btn.id === hoveredId;
      const fill = hovered
        ? '#6c3df0'
        : btn.primary
          ? '#ffc23d'
          : 'rgba(246, 236, 220, 0.12)';
      const stroke = hovered ? '#f6ecdc' : 'rgba(246, 236, 220, 0.45)';
      drawRoundRect(ctx, btn.x, btn.y, btn.w, btn.h, 12, fill, stroke);
      ctx.fillStyle = !hovered && btn.primary ? '#1b1229' : '#f6ecdc';
      ctx.font = `700 19px ${FONT}`;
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
    if (id === 'hand:toggle') {
      onToggleHands?.();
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
    setHandsEnabled,
    setSelectedPiece,
    showPromotion,
    showResign,
    showResult,
    refreshLocale,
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
