// Composition root: creates the modules and wires them together. No business logic lives here.
import { Game } from './core/game.js';
import { DEBUG_LAYER_UPDATE_MS, FLAGS, SCALE, TAP_DEDUPE_MS } from './config.js';
import { createXRSession } from './xr/session.js';
import { checkARSupport } from './xr/support.js';
import { createPlacement } from './xr/placement.js';
import { createQuestPanel } from './xr/quest-panel.js';
import { createQuestControllers } from './xr/quest-controllers.js';
import { setupGestures } from './xr/gestures.js';
import { BoardManipulation } from './xr/manipulation.js';
import { BOARD_SIZE } from './view/board.js';
import { createBoardScene } from './view/board-scene.js';
import { MoveAnimator } from './view/animations.js';
import { createInteraction } from './view/interaction.js';
import { MoveHints } from './view/move-hints.js';
import { ChessModelLoader } from './view/model-loader.js';
import { createHud } from './ui/hud.js';
import { createPromotionDialog } from './ui/promotion.js';
import { createGameDialog } from './ui/game-dialog.js';
import { createSoundEffects } from './ui/sound-effects.js';
import { createDebug, createBoardDebug } from './debug/debug.js';
import { createDebugHud } from './debug/debug-hud.js';
import { createHandMode } from './input/hand-mode.js';
import { applyTheme } from './theme/themes.js';
import { getLocale, L, num, onLocaleChange, setLocale, statusSentence } from './ui/i18n.js';

const $ = (id) => document.getElementById(id);
applyTheme(FLAGS.theme);
setLocale(FLAGS.locale ?? getLocale(), { persist: Boolean(FLAGS.locale) });
const el = {
  landing: $('landing'), landingHeading: $('landing-heading'), landingLang: $('btn-landing-lang'),
  landingTitle: $('landing-title'), landingMessage: $('landing-message'), landingHint: $('landing-hint'),
  overlay: $('overlay'), touchpad: $('touchpad'), status: $('status'),
  turn: $('turn-indicator'), turnLabel: $('turn-label'), hud: $('hud'),
  reset: $('reset'), resetTransform: $('btn-reset-transform'), mode: $('btn-mode'), resign: $('btn-resign'),
  newGame: $('btn-new-game'), debug: $('btn-debug'), anchor: $('btn-anchor'),
  zoomIn: $('btn-zoom-in'), zoomOut: $('btn-zoom-out'), promotion: $('promotion-dialog'),
  gameDialog: $('game-dialog'), gameTitle: $('game-title'), gameMessage: $('game-message'),
  gamePrimary: $('game-primary'), gameSecondary: $('game-secondary'),
  handCanvas: $('hand-layer'), handChip: $('hand-chip'), handIcon: $('hand-icon'),
  handTitle: $('hand-title'), handDetail: $('hand-detail')
};

// ---- modules
const hud = createHud({
  statusEl: el.status, turnEl: el.turn, turnLabelEl: el.turnLabel,
  hudEl: el.hud, btnDebug: el.debug, btnAnchor: el.anchor
});
const sound = createSoundEffects({
  onError: (message) => {
    hud.log(message);
    hud.flashStatus(message);
  }
});
const app = createXRSession({
  overlay: el.overlay,
  log: hud.log,
  antialias: FLAGS.antialias,
  shadowMapSize: FLAGS.shadowMapSize,
  xrFramebufferScale: FLAGS.xrFramebufferScale,
  cameraAccess: FLAGS.hands,
  isQuest: FLAGS.quest
});
// M8.1: opt-in and completely isolated from chess/game state.
const handMode = FLAGS.hands
  ? createHandMode({
      app,
      elements: {
        canvas: el.handCanvas, chip: el.handChip, icon: el.handIcon,
        title: el.handTitle, detail: el.handDetail
      },
      log: hud.log,
      delegate: FLAGS.handDelegate
    })
  : null;
void handMode;
function refreshSupportBanner() {
  checkARSupport().then((support) => {
    if (!el.landing) return;
    el.landing.dataset.state = support.supported ? 'supported' : 'fallback';
    el.landingTitle.textContent = support.title;
    el.landingMessage.textContent = support.message;
    if (!support.supported) hud.log(`ar fallback (${support.code})`);
  });
}
refreshSupportBanner();
const requestedFen = FLAGS.debug || FLAGS.selectionDebug ? new URLSearchParams(location.search).get('fen') : null;
let game;
try {
  game = new Game(requestedFen === null ? undefined : requestedFen);
} catch (err) {
  game = new Game();
  hud.log(`invalid ?fen=: ${err.message}`);
}
const content = createBoardScene({
  game,
  shadowMapSize: FLAGS.shadowMapSize,
  outlines: FLAGS.outlines,
  theme: FLAGS.theme,
  locale: getLocale()
});
const hints = new MoveHints({ root: content.boardRoot });
hints.setTheme(content.theme.scene);
const animator = new MoveAnimator({ boardView: content.boardView });
if (!FLAGS.modelsProcedural) {
  new ChessModelLoader().load()
    .then(({ board, surface, pieces }) => {
      content.boardView.setModelGeometries(pieces);
      content.setBoardModel(board, surface);
      hud.log('chess models loaded');
    })
    .catch((error) => {
      console.warn('Chess model load failed; using procedural set.', error);
      hud.log(`model load failed; using procedural set: ${error.message}`);
    });
}
function statusText(status, san) {
  return statusSentence(status, san);
}
function syncGameControls(status = game.status()) {
  const playing = placement?.state.phase === 'playing';
  el.resign.hidden = !playing || status.over;
  el.newGame.hidden = !playing || !status.over;
}
let questPanel = null;
function updateGameStatus(status, san) {
  const text = statusText(status, san);
  hud.setTurn(status);
  hud.setCheck(status.state === 'check');
  hints.setCheckedKing(status.inCheck ? game.kingSquare(status.inCheck) : null);
  hud.setStatus(text);
  questPanel?.setStatus(text);
  questPanel?.setGameOver(status.over);
  syncGameControls(status);
}
const boardDebug = createBoardDebug();
content.boardRoot.add(boardDebug);
const dbg = createDebug(app.scene);
const controller = FLAGS.quest ? null : app.renderer.xr.getController(0);
if (controller) app.scene.add(controller);
let interaction;
const promotionDialog = createPromotionDialog({
  element: el.promotion,
  onChoose: (piece) => interaction?.choosePromotion(piece)
});

const placement = createPlacement({
  app,
  boardRoot: content.boardRoot,
  boardSize: BOARD_SIZE,
  log: hud.log,
  isQuest: FLAGS.quest,
  hooks: {
    onReset() {
      el.reset.hidden = true;
      el.mode.hidden = true;
      el.resetTransform.hidden = true;
      el.resign.hidden = true;
      el.newGame.hidden = true;
      setEditMode(false);
      animator.cancel();
      content.markShadowDirty();
      promotionDialog.close();
      gameDialog?.close();
      questPanel?.closeModal();
      questPanel?.setPhase('placing', false);
      questPanel?.setStatus(L(
        'به سمت میز نشانه بگیرید و ماشه را برای گذاشتن صفحه بکشید.',
        'Aim at a table (or space in front) and pull Trigger to place.'
      ));
      interaction?.cancelPromotion();
      interaction?.clearSelection();
      hints.setCheckedKing(null);
      hud.setCheck(false);
      hud.setTurn(null);
      hud.setStatus(L(
        'گوشی را به‌آرامی روی سطح صاف حرکت دهید. وقتی شبکه ظاهر شد برای گذاشتن صفحه ضربه بزنید. با دو انگشت اندازه را تغییر دهید.',
        'Scan a flat surface (move the phone slowly). Tap when the grid sits where you want the board. Pinch to resize.'
      ));
    },
    onPlaced() {
      el.reset.hidden = false;
      el.mode.hidden = false;
      questPanel?.setPhase('playing', game.status().over);
      updateGameStatus(game.status());
      if (game.status().over) {
        sound.play('game-over');
        if (FLAGS.quest) questPanel.showResult(game.status());
        else gameDialog.showResult(game.status());
      }
      hud.log('board placed');
    }
  }
});
const manipulation = new BoardManipulation({
  camera: app.camera,
  getXRCamera: () => app.renderer.xr.getCamera(app.camera),
  placement,
  boardRoot: content.boardRoot,
  setBoardScale: content.setBoardScale
});
placement.setTheme(content.theme.scene);
const debugHud = createDebugHud({ app, placement, dbg, content, hud });
const gameDialog = createGameDialog({
  element: el.gameDialog,
  title: el.gameTitle,
  message: el.gameMessage,
  primary: el.gamePrimary,
  secondary: el.gameSecondary,
  onNewGame: startNewGame,
  onResign: resignGame
});
let debugOn = false;      // debug HUD + layers (see setDebug)
let editMode = false;
let attaching = false;    // debug hit-test fan is being created
let lastTapTime = -Infinity;
let pinchBase = 1;
let lastHudTs = 0;
let lastDebugLayerTs = 0;
interaction = createInteraction({
  camera: app.camera,
  getXRCamera: () => app.renderer.xr.getCamera(app.camera),
  controller,
  content,
  game,
  hints,
  animator,
  hud,
  sound,
  onStatus: updateGameStatus,
  onGameOver: (status) => (FLAGS.quest ? questPanel.showResult(status) : gameDialog.showResult(status)),
  selectionDebug: FLAGS.selectionDebug,
  onPromotionRequired: (color) => (FLAGS.quest ? questPanel.showPromotion(color) : promotionDialog.show(color))
});
let questControllers = null;
if (FLAGS.quest) {
  questPanel = createQuestPanel({
    scene: app.scene,
    onChoosePromotion: (piece) => interaction?.choosePromotion(piece),
    onCancelPromotion: () => interaction?.cancelPromotion(),
    onNewGame: startNewGame,
    onResign: resignGame,
    onResetPlacement: () => placement.reset()
  });
  questControllers = createQuestControllers({
    app,
    content,
    placement,
    manipulation,
    interaction,
    hints,
    animator,
    game,
    hud,
    questPanel,
    onNewGame: startNewGame,
    onCancelPromotion: () => interaction?.cancelPromotion()
  });
  hud.log('quest controller mode');
}

// ---- state
let gestures;
function handleInput(kind, x, y) {
  const now = performance.now();
  if (now - lastTapTime < TAP_DEDUPE_MS || gestures.recentlyGestured()) return;
  lastTapTime = now;
  if (placement.state.phase === 'placing') {
    placement.requestPlace();
    return;
  }
  if (editMode) return;
  if (!animator.busy && !promotionDialog.open && !gameDialog.open) interaction.pick(kind, x, y);
}

gestures = setupGestures(el.touchpad, {
  onTap: (x, y) => handleInput('dom', x, y),
  onDragStart: (x, y) => {
    if (editMode && !animator.busy && !promotionDialog.open && !gameDialog.open) manipulation.beginDrag(x, y);
  },
  onDrag: (x, y) => {
    if (editMode && !animator.busy && !promotionDialog.open && !gameDialog.open) manipulation.dragTo(x, y);
  },
  onDragEnd: () => manipulation.endDrag(),
  onPinchStart: (gesture) => {
    if (animator.busy || promotionDialog.open || gameDialog.open) return;
    manipulation.endDrag();
    if (editMode) {
      manipulation.startTransform();
      manipulation.beginDrag(gesture.centerX, gesture.centerY);
    }
    else pinchBase = content.boardRoot.scale.x;
  },
  onTransform: ({ ratio, angleDelta, centerX, centerY }) => {
    if (animator.busy || promotionDialog.open || gameDialog.open) return;
    if (editMode) {
      manipulation.dragTo(centerX, centerY);
      manipulation.transform({ ratio, angleDelta });
    } else {
      content.setBoardScale(pinchBase * ratio);
    }
  },
  onPinchEnd: () => manipulation.endDrag()
});
if (controller) controller.addEventListener('select', () => handleInput('xr'));

// ---- buttons
document.querySelectorAll('#controls button').forEach((b) =>
  b.addEventListener('beforexrselect', (e) => e.preventDefault()));

const zoom = (factor) => hud.flashStatus(
  L(
    `مقیاس صفحه ×${num(content.setBoardScale(content.boardRoot.scale.x * factor).toFixed(2))}`,
    `Board scale ×${content.setBoardScale(content.boardRoot.scale.x * factor).toFixed(2)}`
  )
);
el.zoomIn.addEventListener('click', () => zoom(SCALE.STEP));
el.zoomOut.addEventListener('click', () => zoom(1 / SCALE.STEP));
el.reset.addEventListener('click', () => placement.reset());
el.mode.addEventListener('click', () => {
  setEditMode(!editMode);
  hud.flashStatus(editMode
    ? L('حالت ویرایش: با یک انگشت بکشید یا با دو انگشت بچرخانید و اندازه دهید', 'Edit: drag to move; pinch to move, rotate and resize')
    : L('حالت بازی', 'Play mode'));
});
el.resetTransform.addEventListener('click', () => {
  manipulation.resetTransform();
  hud.flashStatus(L('چیدمان صفحه بازنشانی شد', 'Board transform reset'));
});
el.resign.addEventListener('click', () => {
  if (placement.state.phase === 'playing' && !game.status().over) gameDialog.showResign();
});
el.newGame.addEventListener('click', () => {
  gameDialog.close();
  startNewGame();
});
el.anchor.addEventListener('click', () => hud.setAnchorButton(placement.toggleAnchor()));
el.debug.addEventListener('click', () => setDebug(!debugOn));

// ---- debug on/off (off by default; ?debug=1 starts it on)
async function attachDebugSources() {
  const session = app.session;
  if (attaching || dbg.ready || !app.hit.viewerSpace || !session) return;
  attaching = true;
  try {
    await dbg.attach(session, app.hit.viewerSpace);
    if (!debugOn || app.session !== session) {
      dbg.detach();
      return;
    }
    hud.log(`debug fan ready (${dbg.sourceCount} rays)`);
  } catch (err) {
    hud.log('debug attach failed: ' + err.message);
  } finally {
    attaching = false;
  }
}

function setDebug(on) {
  debugOn = on;
  lastDebugLayerTs = 0;
  interaction.setSelectionDebug(on || FLAGS.selectionDebug);
  hud.setDebugUi(on);
  hud.setAnchorButton(placement.state.useAnchor);
  dbg.setVisible(on);
  boardDebug.visible = on;
  content.boardView.setModelDebugVisible(on);
  if (on) {
    attachDebugSources();
  } else {
    dbg.detach();
    dbg.clear();
  }
}

function setEditMode(on) {
  editMode = Boolean(on && placement.state.phase === 'playing');
  manipulation.endDrag();
  interaction?.clearSelection();
  el.mode.textContent = editMode ? L('بازی', 'Play') : L('ویرایش', 'Edit');
  el.mode.setAttribute('aria-pressed', String(editMode));
  el.resetTransform.hidden = !editMode;
}

function syncStaticLocale() {
  document.title = L('شطرنج واقعیت افزوده', 'AR Chess');
  if (el.landingHeading) el.landingHeading.textContent = L('شطرنج واقعیت افزوده', 'AR Chess');
  if (el.landingLang) el.landingLang.textContent = L('EN', 'فارسی');
  if (el.landingHint) {
    el.landingHint.textContent = L(
      'شطرنج دونفره روی هر میز یا سطح صاف. پس از گذاشتن صفحه، با دکمه ویرایش می‌توانید صفحه را بکشید، بچرخانید و اندازه آن را تغییر دهید.',
      'Play two-player local chess on any flat surface. After placement, use Edit mode to drag with one finger or use two fingers to move, twist, and resize.'
    );
  }
  el.resetTransform.textContent = L('بازنشانی صفحه', 'Reset transform');
  el.resign.textContent = L('تسلیم', 'Resign');
  el.newGame.textContent = L('بازی جدید', 'New game');
  el.reset.textContent = L('جای‌گذاری مجدد', 'Re-place');
  el.zoomOut.setAttribute('aria-label', L('کوچک کردن صفحه', 'Decrease board size'));
  el.zoomIn.setAttribute('aria-label', L('بزرگ کردن صفحه', 'Increase board size'));
  el.mode.textContent = editMode ? L('بازی', 'Play') : L('ویرایش', 'Edit');
  if (el.handTitle && el.handChip?.dataset.state !== 'detected') {
    el.handTitle.textContent = L('تشخیص دست', 'Hand test');
    el.handDetail.textContent = L('دستتان را به دوربین نشان دهید', 'Show your hand to the camera');
  }
  app.syncARButtonLabel?.();
}

el.landingLang?.addEventListener('click', () => {
  setLocale(getLocale() === 'fa' ? 'en' : 'fa');
});

onLocaleChange((nextLocale) => {
  syncStaticLocale();
  refreshSupportBanner();
  content.setLocale(nextLocale);
  hud.refreshLocale();
  promotionDialog.refreshLocale();
  gameDialog.refreshLocale();
  questPanel?.refreshLocale();
  if (placement.state.phase === 'playing') {
    updateGameStatus(game.status());
  } else {
    hud.setStatus(L(
      'گوشی را به‌آرامی روی سطح صاف حرکت دهید. وقتی شبکه ظاهر شد برای گذاشتن صفحه ضربه بزنید. با دو انگشت اندازه را تغییر دهید.',
      'Scan a flat surface (move the phone slowly). Tap when the grid sits where you want the board. Pinch to resize.'
    ));
  }
});

syncStaticLocale();

function startNewGame() {
  setEditMode(false);
  animator.cancel();
  promotionDialog.close();
  questPanel?.closeModal();
  interaction.cancelPromotion();
  game.reset();
  content.boardView.syncFrom(game);
  hints.clear();
  interaction.clearSelection();
  updateGameStatus(game.status());
  hud.log('new game');
}

function resignGame() {
  if (!game.resign()) return;
  const status = game.status();
  sound.play('game-over');
  updateGameStatus(status);
  if (FLAGS.quest) questPanel.showResult(status);
  else gameDialog.showResult(status);
}

// ---- frame hooks
app.onXRFrame((ts, frame, refSpace) => {
  questControllers?.update(ts, frame, refSpace);
  if (debugOn && dbg.ready && ts - lastDebugLayerTs >= DEBUG_LAYER_UPDATE_MS) {
    lastDebugLayerTs = ts;
    dbg.update(frame, refSpace);
  }
});
app.onTick((ts) => {
  const animating = animator.update(ts);
  hints.update(ts);
  if (placement.group.visible && content.consumeShadowDirty(animating)) {
    app.requestShadowUpdate();
  }
});
app.onAfterRender((ts) => {
  if (debugOn && ts - lastHudTs > 250) { lastHudTs = ts; debugHud.update(); }
});
app.onHitTestReady(() => { if (debugOn) attachDebugSources(); });
app.onVisibilityChange((hidden) => {
  if (hidden) {
    gestures.reset();
    manipulation.endDrag();
  }
});

// ---- session lifecycle
app.onSessionStart(() => {
  document.body.classList.add('ar-active');
  placement.reset();
  hud.log('session started');
});
app.onSessionEnd(() => {
  document.body.classList.remove('ar-active');
  lastDebugLayerTs = 0;
  gestures.reset();
  manipulation.endDrag();
  questControllers?.reset();
  placement.reset();
  dbg.detach();
  dbg.clear();
});

addEventListener('error', (e) => hud.log('ERR ' + e.message));
addEventListener('unhandledrejection', (e) => hud.log('PROMISE ' + (e.reason?.message || e.reason)));

setDebug(FLAGS.debug || FLAGS.selectionDebug);
