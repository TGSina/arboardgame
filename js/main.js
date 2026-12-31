// Composition root: creates the modules and wires them together. No business logic lives here.
import { Game } from './core/game.js';
import { DEBUG_LAYER_UPDATE_MS, FLAGS, SCALE, TAP_DEDUPE_MS } from './config.js';
import { createXRSession } from './xr/session.js';
import { checkARSupport } from './xr/support.js';
import { createPlacement } from './xr/placement.js';
import { createTabletopFallback } from './xr/tabletop-fallback.js';
import { createStereoAR } from './xr/stereo-ar.js';
import { createQuestPanel } from './xr/quest-panel.js';
import { createQuestControllers } from './xr/quest-controllers.js';
import { createQuestHands } from './xr/quest-hands.js';
import { setupGestures } from './xr/gestures.js';
import { BoardManipulation } from './xr/manipulation.js';
import { BOARD_SIZE } from './view/board.js';
import { createBoardScene } from './view/board-scene.js';
import { MoveAnimator } from './view/animations.js';
import { createInteraction } from './view/interaction.js';
import { MoveHints } from './view/move-hints.js';
import { HandCursor } from './view/hand-cursor.js';
import { ChessModelLoader } from './view/model-loader.js';
import { createHud } from './ui/hud.js';
import { createPromotionDialog } from './ui/promotion.js';
import { createGameDialog } from './ui/game-dialog.js';
import { createCoach } from './ui/coach.js';
import { createSoundEffects } from './ui/sound-effects.js';
import { createDebug, createBoardDebug } from './debug/debug.js';
import { createDebugHud } from './debug/debug-hud.js';
import { createHandMode } from './input/hand-mode.js';
import { createGazeMode } from './input/gaze-mode.js';
import { applyTheme, THEME_IDS, THEMES } from './theme/themes.js';
import { getLocale, L, num, onLocaleChange, setLocale, statusSentence } from './ui/i18n.js';
import { ICON } from './ui/icons.js';
import { createSettingsStore } from './ui/settings.js';
import { createSheetController } from './ui/sheets.js';
import { createHostLink } from './net/host-link.js';

const $ = (id) => document.getElementById(id);
const settings = createSettingsStore({
  initial: {
    ...(FLAGS.hasThemeFlag ? { theme: FLAGS.theme } : {}),
    ...(FLAGS.hasOutlinesFlag ? { outlines: FLAGS.outlines } : {}),
    ...(FLAGS.hasHandsFlag ? { handMode: FLAGS.hands } : {}),
    ...(FLAGS.hasGazeFlag ? { gazeMode: FLAGS.gaze } : {})
  }
});
applyTheme(settings.get('theme'));
setLocale(FLAGS.locale ?? getLocale(), { persist: Boolean(FLAGS.locale) });
document.body?.classList?.toggle('reduced', settings.get('reducedMotion'));
const el = {
  landing: $('landing'), landingHeading: $('landing-heading'), landingLang: $('btn-landing-lang'),
  landingTitle: $('landing-title'), landingMessage: $('landing-message'), landingThemes: $('landing-themes'),
  btnPlay3d: $('btn-play-3d'), btnPlayStereo: $('btn-play-stereo'), landingHint: $('landing-hint'),
  stereoBg: $('stereo-bg'), stereoControls: $('stereo-controls'),
  stereoRotatePrompt: $('stereo-rotate-prompt'), stereoRotateTitle: $('stereo-rotate-title'),
  stereoRotateMessage: $('stereo-rotate-message'), btnStereoRotateCancel: $('btn-stereo-rotate-cancel'),
  stereoVideoLeft: $('stereo-video-left'), stereoVideoRight: $('stereo-video-right'),
  btnStereoReplace: $('btn-stereo-replace'), btnStereoRecenter: $('btn-stereo-recenter'), btnStereoExit: $('btn-stereo-exit'),
  overlay: $('overlay'), touchpad: $('touchpad'), status: $('status'),
  turn: $('turn-indicator'), turnLabel: $('turn-label'), selectedPiece: $('selected-piece'), hud: $('hud'),
  reset: $('reset'), resetTransform: $('btn-reset-transform'), mode: $('btn-mode'), resign: $('btn-resign'),
  newGame: $('btn-new-game'), debug: $('btn-debug'), anchor: $('btn-anchor'),
  btnHand: $('btn-hand'), btnRules: $('btn-rules'), btnSound: $('btn-sound'), btnSettings: $('btn-settings'),
  btnExit3d: $('btn-exit-3d'), zoomIn: $('btn-zoom-in'), zoomOut: $('btn-zoom-out'), promotion: $('promotion-dialog'),
  gameDialog: $('game-dialog'), gameTitle: $('game-title'), gameMessage: $('game-message'),
  gameEndSlots: $('game-end-slots'), gamePrimary: $('game-primary'), gameSecondary: $('game-secondary'),
  coachTip: $('coach-tip'), coachText: $('coach-text'), coachNext: $('coach-next'),
  infoSheet: $('info-sheet'), sheetTitle: $('sheet-title'), sheetBody: $('sheet-body'), sheetClose: $('sheet-close'),
  handCanvas: $('hand-layer'), gazeReticle: $('gaze-reticle'), handChip: $('hand-chip'), handIcon: $('hand-icon'),
  handTitle: $('hand-title'), handDetail: $('hand-detail')
};

// ---- modules
const hud = createHud({
  statusEl: el.status, turnEl: el.turn, turnLabelEl: el.turnLabel, selectedEl: el.selectedPiece,
  hudEl: el.hud, btnDebug: el.debug, btnAnchor: el.anchor
});
const sound = createSoundEffects({
  onError: (message) => {
    hud.log(message);
    hud.flashStatus(message);
  }
});
sound.setMuted(FLAGS.showcase || !settings.get('sound'));
const app = createXRSession({
  overlay: el.overlay,
  log: hud.log,
  antialias: FLAGS.antialias,
  shadowMapSize: FLAGS.shadowMapSize,
  xrFramebufferScale: FLAGS.xrFramebufferScale,
  cameraAccess: !FLAGS.quest && !FLAGS.showcase && settings.get('handMode'),
  isQuest: FLAGS.quest,
  showcase: FLAGS.showcase
});
let tabletop = null;
let stereoAR = null;
let arSupported = false;
let arSupportResolved = false;
let didAutoEnterTabletop = false;
let showcaseActive = FLAGS.showcase;
let wasQuestHandsConnected = false;
function syncExit3dButton() {
  if (el.btnExit3d) el.btnExit3d.hidden = !tabletop?.active || !arSupported || showcaseActive;
}
function refreshSupportBanner() {
  checkARSupport().then((support) => {
    arSupportResolved = true;
    arSupported = support.supported;
    syncExit3dButton();
    if (!el.landing) return;
    el.landing.dataset.state = support.supported ? 'supported' : 'fallback';
    el.landingTitle.textContent = support.title;
    el.landingMessage.textContent = support.message;
    if (!support.supported) {
      hud.log(`ar fallback (${support.code})`);
      if (!didAutoEnterTabletop && !showcaseActive && !app.session && !tabletop?.active
          && !stereoAR?.active && !stereoAR?.waitingForLandscape) {
        didAutoEnterTabletop = true;
        tabletop?.enter();
      }
    }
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
  outlines: settings.get('outlines'),
  theme: settings.get('theme'),
  locale: getLocale()
});
const hints = new MoveHints({ root: content.boardRoot });
hints.setTheme(content.theme.scene);
const handCursor = new HandCursor({ root: content.boardRoot });
handCursor.setTheme(content.theme.scene);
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
  const playing = placement?.state.phase === 'playing' || tabletop?.active;
  el.resign.hidden = !playing || status.over;
  el.newGame.hidden = !playing || !status.over;
}
let questPanel = null;
let handMode = null;
let questHands = null;
let gazeMode = null;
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
      handCursor.hide();
      handMode?.indicator?.setPlaying?.(false);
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
      coach?.showPlaceTip();
    },
    onPlaced() {
      el.reset.hidden = false;
      el.mode.hidden = false;
      handMode?.indicator?.setPlaying?.(true);
      questPanel?.setPhase('playing', game.status().over);
      updateGameStatus(game.status());
      coach?.showMoveTip();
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
tabletop = createTabletopFallback({
  app,
  placement,
  content,
  showcase: FLAGS.showcase,
  onEnter({ showcase }) {
    document.body?.classList?.add('tabletop-active');
    if (showcase || showcaseActive) {
      showcaseActive = true;
      document.body?.classList?.add('showcase-mode');
      sound.setMuted(true);
      syncExit3dButton();
      hud.log('showcase mode active');
      return;
    }
    el.reset.hidden = true;
    el.mode.hidden = true;
    el.resetTransform.hidden = true;
    syncExit3dButton();
    updateGameStatus(game.status());
    if (game.status().over) {
      sound.play('game-over');
      gameDialog.showResult(game.status());
    }
    hud.log('3D tabletop mode active');
  },
  onExit() {
    document.body?.classList?.remove('tabletop-active', 'showcase-mode');
    syncExit3dButton();
    syncGameControls(game.status());
  }
});
tabletop.attachWheel(el.touchpad);
let stereoReturnToTabletop = false;
async function toggleStereoAR(next) {
  if (!stereoAR) return;
  if (!next) {
    stereoAR.exit();
    return;
  }
  if (app.session) {
    try { await app.session.end(); } catch { /* ignore */ }
  }
  stereoReturnToTabletop = Boolean(tabletop?.active);
  if (tabletop?.active) tabletop.exit();
  await stereoAR.enter({ useCamera: true });
}

stereoAR = createStereoAR({
  app,
  placement,
  content,
  bgEl: el.stereoBg,
  controlsEl: el.stereoControls,
  rotatePromptEl: el.stereoRotatePrompt,
  videoLeft: el.stereoVideoLeft,
  videoRight: el.stereoVideoRight,
  ipd: FLAGS.ipd,
  onEnter({ cameraRequested }) {
    if (tabletop?.active) tabletop.exit();
    document.body?.classList?.add('stereo-active');
    gazeMode?.setEnabled(true);
    hud.log(`stereo AR active (camera=${cameraRequested}, ipd=${FLAGS.ipd.toFixed(3)}m)`);
  },
  onPlaced() {
    sound.play('select');
    updateGameStatus(game.status());
    hud.log('stereo AR board placed via gaze');
  },
  onExit({ pausedForPortrait = false } = {}) {
    document.body?.classList?.remove('stereo-active');
    gazeMode?.setEnabled(settings.get('gazeMode'));
    if (!pausedForPortrait && (stereoReturnToTabletop || (arSupportResolved && !arSupported)) && !showcaseActive && !app.session) {
      stereoReturnToTabletop = false;
      tabletop?.enter();
    }
    hud.log(pausedForPortrait ? 'stereo AR paused (portrait)' : 'stereo AR exited');
  },
  onError(message) {
    hud.log(`stereo AR: ${message}`);
    hud.flashStatus(message);
  }
});
if (el.btnPlayStereo) {
  el.btnPlayStereo.hidden = !FLAGS.platform.isMobile && !FLAGS.stereo;
  el.btnPlayStereo.addEventListener('click', () => toggleStereoAR(true));
}
el.btnStereoReplace?.addEventListener('click', () => stereoAR.replace());
el.btnStereoRecenter?.addEventListener('click', () => stereoAR.recenter());
el.btnStereoExit?.addEventListener('click', () => stereoAR.exit());
el.btnStereoRotateCancel?.addEventListener('click', () => stereoAR.exit());
placement.setTheme(content.theme.scene);
const debugHud = createDebugHud({
  app,
  placement,
  dbg,
  content,
  hud,
  getSelectionTelemetry: () => (
    questHands?.connected
      ? questHands.getSelectionTelemetry()
      : handMode?.active
        ? handMode.getSelectionTelemetry()
        : null
  )
});
const coach = createCoach({
  element: el.coachTip,
  textEl: el.coachText,
  nextBtn: el.coachNext,
  settings
});
let hostLink = null;
const gameDialog = createGameDialog({
  element: el.gameDialog,
  title: el.gameTitle,
  message: el.gameMessage,
  primary: el.gamePrimary,
  secondary: el.gameSecondary,
  endSlotsEl: el.gameEndSlots,
  onNewGame: startNewGame,
  onResign: resignGame,
  onEndAction: (action) => hostLink?.endAction(action)
});
hostLink = createHostLink({
  hostOrigin: FLAGS.hostOrigin,
  handlers: {
    onInit(init) {
      if (init.locale) setLocale(init.locale, { persist: false });
      if (init.theme) applyTheme(init.theme);
      // Host overrides must stay ephemeral so embedded/showcase sessions don't overwrite standalone storage.
      if (typeof init.sound === 'boolean') settings.set('sound', init.sound, { persist: false });
      if (typeof init.reduced_motion === 'boolean') settings.set('reducedMotion', init.reduced_motion, { persist: false });
      if (init.showcase) {
        showcaseActive = true;
        document.body?.classList?.add('showcase-mode');
        sound.setMuted(true);
        handMode?.setEnabled(false);
        gazeMode?.setEnabled(false);
        tabletop?.setShowcase?.(true);
        tabletop?.enter();
        syncExit3dButton();
      }
      hud.log(`host init (${init.table_id ?? 'local'})`);
    },
    onAudio({ duck }) {
      sound.setDuck(duck);
    },
    onEndActions(actions) {
      gameDialog.setEndActions(actions);
    },
    onCmdFailed(reqId, code) {
      hud.log(`host cmd_failed #${reqId}: ${code}`);
    },
    onVisibility(visible) {
      if (!visible) {
        gestures?.reset();
        manipulation.endDrag();
      }
    }
  }
});
let debugOn = false;      // debug HUD + layers (see setDebug)
const sheet = createSheetController({
  element: el.infoSheet,
  titleEl: el.sheetTitle,
  bodyEl: el.sheetBody,
  closeBtn: el.sheetClose,
  settings,
  platform: FLAGS.platform,
  getDebug: () => debugOn,
  getAnchor: () => placement.state.useAnchor,
  getStereo: () => Boolean(stereoAR?.active || stereoAR?.waitingForLandscape),
  onToggleDebug: () => setDebug(!debugOn),
  onToggleAnchor: () => hud.setAnchorButton(placement.toggleAnchor()),
  onToggleStereo: (next) => toggleStereoAR(next)
});
const modalBlocked = () => promotionDialog.open || gameDialog.open || sheet.open;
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
  onGameOver: (status) => {
    if (FLAGS.quest) questPanel.showResult(status);
    else gameDialog.showResult(status);
    hostLink?.endShown();
  },
  onSelectionChange: (piece) => {
    hud.setSelectedPiece(piece);
    questPanel?.setSelectedPiece(piece);
  },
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
    onResetPlacement: () => placement.reset(),
    onToggleHands: () => settings.set('handMode', !settings.get('handMode'))
  });
  questPanel.setHandsEnabled(settings.get('handMode'));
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
  questHands = createQuestHands({
    app,
    content,
    placement,
    interaction,
    hints,
    handCursor,
    questPanel,
    animator,
    game,
    isBlocked: modalBlocked,
    log: hud.log
  });
  questHands.setEnabled(settings.get('handMode'));
  questHands.setActivator(settings.get('handActivator'));
  hud.log('quest controller + XRHand mode');
} else if (!FLAGS.showcase && (FLAGS.platform.capabilities.cameraHandTracking || FLAGS.hands)) {
  handMode = createHandMode({
    app,
    elements: {
      canvas: el.handCanvas, chip: el.handChip, icon: el.handIcon,
      title: el.handTitle, detail: el.handDetail
    },
    content,
    placement,
    interaction,
    hints,
    handCursor,
    animator,
    game,
    isBlocked: () => modalBlocked() || editMode,
    initialEnabled: settings.get('handMode'),
    initialActivator: settings.get('handActivator'),
    initialDebugChip: settings.get('handDebugChip'),
    log: hud.log,
    delegate: FLAGS.handDelegate
  });
}

gazeMode = createGazeMode({
  camera: app.camera,
  getXRCamera: () => app.renderer.xr.getCamera(app.camera),
  content,
  placement,
  interaction,
  hints,
  handCursor,
  reticleEl: el.gazeReticle,
  animator,
  game,
  questPanel,
  isBlocked: () => modalBlocked() || editMode
});
gazeMode.setEnabled(!FLAGS.showcase && settings.get('gazeMode'));

// ---- state
let gestures;
function handleInput(kind, x, y) {
  if (showcaseActive) return;
  const now = performance.now();
  if (now - lastTapTime < TAP_DEDUPE_MS || gestures.recentlyGestured()) return;
  lastTapTime = now;
  if (placement.state.phase === 'placing') {
    placement.requestPlace();
    return;
  }
  if (editMode) return;
  if (!animator.busy && !modalBlocked()) interaction.pick(kind, x, y);
}

gestures = setupGestures(el.touchpad, {
  onTap: (x, y) => handleInput('dom', x, y),
  onDragStart: (x, y) => {
    if (stereoAR.active && !animator.busy && !modalBlocked()) stereoAR.beginLook(x, y);
    else if (tabletop.active && !showcaseActive && !animator.busy && !modalBlocked()) tabletop.beginOrbit(x, y);
    else if (editMode && !animator.busy && !modalBlocked()) manipulation.beginDrag(x, y);
  },
  onDrag: (x, y) => {
    if (stereoAR.active && !animator.busy && !modalBlocked()) stereoAR.lookTo(x, y);
    else if (tabletop.active && !showcaseActive && !animator.busy && !modalBlocked()) tabletop.orbitTo(x, y);
    else if (editMode && !animator.busy && !modalBlocked()) manipulation.dragTo(x, y);
  },
  onDragEnd: () => {
    stereoAR.endLook();
    tabletop.endOrbit();
    manipulation.endDrag();
  },
  onPinchStart: (gesture) => {
    if (animator.busy || modalBlocked()) return;
    tabletop.endOrbit();
    manipulation.endDrag();
    if (tabletop.active) pinchBase = 1;
    else if (editMode) {
      manipulation.startTransform();
      manipulation.beginDrag(gesture.centerX, gesture.centerY);
    }
    else pinchBase = content.boardRoot.scale.x;
  },
  onTransform: ({ ratio, angleDelta, centerX, centerY }) => {
    if (animator.busy || modalBlocked()) return;
    if (tabletop.active) {
      if (ratio > 0) {
        tabletop.zoomBy(ratio / pinchBase);
        pinchBase = ratio;
      }
    } else if (editMode) {
      manipulation.dragTo(centerX, centerY);
      manipulation.transform({ ratio, angleDelta });
    } else {
      content.setBoardScale(pinchBase * ratio);
    }
  },
  onPinchEnd: () => {
    tabletop.endOrbit();
    manipulation.endDrag();
  }
});
if (controller) controller.addEventListener('select', () => handleInput('xr'));

// ---- buttons
document.querySelectorAll('#controls button').forEach((b) =>
  b.addEventListener('beforexrselect', (e) => e.preventDefault()));

const zoom = (factor) => {
  if (tabletop.active) {
    tabletop.zoomBy(factor);
    return;
  }
  const next = content.setBoardScale(content.boardRoot.scale.x * factor).toFixed(2);
  hud.flashStatus(L(`مقیاس صفحه ×${num(next)}`, `Board scale ×${next}`));
};
el.zoomIn.addEventListener('click', () => zoom(SCALE.STEP));
el.zoomOut.addEventListener('click', () => zoom(1 / SCALE.STEP));
el.btnPlay3d?.addEventListener('click', () => tabletop.enter());
el.btnExit3d?.addEventListener('click', () => {
  if (showcaseActive || !arSupported) return;
  tabletop.exit();
});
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
el.btnRules?.addEventListener('click', () => {
  settings.set('rulesSeen', true);
  syncToolBar();
  sheet.openRules();
});
el.btnHand?.addEventListener('click', () => {
  const next = !settings.get('handMode');
  settings.set('handMode', next);
  hud.flashStatus(next
    ? L('کنترل با دست روشن شد', 'Hand control ON')
    : L('کنترل با دست خاموش شد', 'Hand control OFF'));
});
el.btnSound?.addEventListener('click', () => {
  settings.set('sound', !settings.get('sound'));
});
el.btnSettings?.addEventListener('click', () => {
  sheet.openSettings();
});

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
  el.debug.hidden = !on;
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
  sheet.refresh();
}

function setEditMode(on) {
  editMode = Boolean(on && placement.state.phase === 'playing');
  manipulation.endDrag();
  interaction?.clearSelection();
  el.mode.textContent = editMode ? L('بازی', 'Play') : L('ویرایش', 'Edit');
  el.mode.setAttribute('aria-pressed', String(editMode));
  el.resetTransform.hidden = !editMode;
}

function renderLandingThemes() {
  if (!el.landingThemes) return;
  const active = settings.get('theme');
  el.landingThemes.replaceChildren(
    ...THEME_IDS.map((id) => {
      const th = THEMES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'landing-theme-pill';
      btn.setAttribute('aria-pressed', String(active === id));
      const dot = document.createElement('span');
      dot.className = 'landing-theme-dot';
      dot.style.background = th.scene.darkSquare;
      const text = document.createElement('span');
      text.textContent = L(th.label.fa, th.label.en);
      btn.append(dot, text);
      btn.addEventListener('click', () => settings.set('theme', id));
      return btn;
    })
  );
}

function syncToolBar() {
  const soundOn = settings.get('sound');
  const handOn = settings.get('handMode');
  const canHands = Boolean(FLAGS.quest || FLAGS.platform.capabilities.cameraHandTracking || FLAGS.hands);
  if (el.btnHand) {
    el.btnHand.hidden = !canHands;
    el.btnHand.innerHTML = ICON.hand;
    el.btnHand.classList.toggle('is-active', handOn);
    el.btnHand.setAttribute('aria-pressed', String(handOn));
    const label = handOn ? L('خاموش کردن کنترل دست', 'Disable hand control') : L('روشن کردن کنترل دست', 'Enable hand control');
    el.btnHand.title = label;
    el.btnHand.setAttribute('aria-label', label);
  }
  if (el.btnRules) {
    el.btnRules.innerHTML = ICON.book;
    el.btnRules.classList.toggle('pulse', !settings.get('rulesSeen'));
    const label = L('راهنمای بازی و واقعیت افزوده', 'Rules & AR guide');
    el.btnRules.title = label;
    el.btnRules.setAttribute('aria-label', label);
  }
  if (el.btnSound) {
    el.btnSound.innerHTML = soundOn ? ICON.sound : ICON.mute;
    el.btnSound.classList.toggle('is-muted', !soundOn);
    el.btnSound.setAttribute('aria-pressed', String(soundOn));
    const label = soundOn ? L('قطع صدا', 'Mute sound') : L('وصل صدا', 'Unmute sound');
    el.btnSound.title = label;
    el.btnSound.setAttribute('aria-label', label);
  }
  if (el.btnSettings) {
    el.btnSettings.innerHTML = ICON.gear;
    const label = L('تنظیمات', 'Settings');
    el.btnSettings.title = label;
    el.btnSettings.setAttribute('aria-label', label);
  }
}

settings.onChange((key, value) => {
  if (key === 'theme') {
    applyTheme(value);
    const active = content.setTheme(value);
    hints.setTheme(active.scene);
    handCursor.setTheme(active.scene);
    placement.setTheme(active.scene);
    renderLandingThemes();
  } else if (key === 'sound') {
    sound.setMuted(!value);
    syncToolBar();
  } else if (key === 'outlines') {
    content.boardView.setOutlinesVisible(value);
  } else if (key === 'reducedMotion') {
    document.body?.classList?.toggle('reduced', value);
  } else if (key === 'rulesSeen') {
    syncToolBar();
  } else if (key === 'handMode') {
    if (!FLAGS.quest) app.setCameraAccessRequested(value);
    handMode?.setEnabled(value);
    questHands?.setEnabled(value);
    questPanel?.setHandsEnabled(value);
    syncToolBar();
    sheet.refresh();
  } else if (key === 'handActivator') {
    handMode?.setActivator(value);
    questHands?.setActivator(value);
    sheet.refresh();
  } else if (key === 'handDebugChip') {
    handMode?.setDebugVisible(value);
    sheet.refresh();
  } else if (key === 'gazeMode') {
    if (!stereoAR?.active) gazeMode?.setEnabled(value);
    sheet.refresh();
  }
});

function syncStaticLocale() {
  document.title = L('شطرنج واقعیت افزوده', 'AR Chess');
  if (el.landingHeading) el.landingHeading.textContent = L('شطرنج واقعیت افزوده', 'AR Chess');
  if (el.landingLang) el.landingLang.textContent = L('EN', 'فارسی');
  if (el.btnPlay3d) el.btnPlay3d.textContent = L('بازی سه‌بعدی (بدون دوربین)', 'Play in 3D');
  if (el.btnPlayStereo) el.btnPlayStereo.textContent = L('واقعیت افزوده دوچشمی', 'Stereo AR');
  if (el.stereoRotateTitle) el.stereoRotateTitle.textContent = L('گوشی را افقی بگیرید', 'Rotate to landscape');
  if (el.stereoRotateMessage) el.stereoRotateMessage.textContent = L('واقعیت افزوده دوچشمی فقط در حالت افقی فعال می‌شود.', 'Stereo AR is available only in landscape orientation.');
  if (el.btnStereoRotateCancel) el.btnStereoRotateCancel.textContent = L('انصراف', 'Cancel');
  if (el.btnStereoReplace) el.btnStereoReplace.setAttribute('aria-label', L('جای‌گذاری مجدد صفحه', 'Re-place board'));
  if (el.btnStereoRecenter) el.btnStereoRecenter.setAttribute('aria-label', L('مرکز دید', 'Recenter view'));
  if (el.btnStereoExit) el.btnStereoExit.setAttribute('aria-label', L('خروج از حالت دوچشمی', 'Exit Stereo AR'));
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
  if (el.btnExit3d) el.btnExit3d.textContent = L('بازگشت به AR', 'Back to AR');
  el.zoomOut.setAttribute('aria-label', L('کوچک کردن صفحه', 'Decrease board size'));
  el.zoomIn.setAttribute('aria-label', L('بزرگ کردن صفحه', 'Increase board size'));
  el.mode.textContent = editMode ? L('بازی', 'Play') : L('ویرایش', 'Edit');
  if (el.handTitle && el.handChip?.dataset.state !== 'detected') {
    el.handTitle.textContent = L('کنترل دست', 'Hand control');
    el.handDetail.textContent = L('دستتان را به دوربین نشان دهید', 'Show your hand to the camera');
  }
  renderLandingThemes();
  syncToolBar();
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
  coach.refreshLocale();
  questPanel?.refreshLocale();
  stereoAR?.toolbar?.refresh?.();
  sheet.refresh();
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
  handCursor.hide();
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
  hostLink?.endShown();
}

// ---- frame hooks
app.onXRFrame((ts, frame, refSpace) => {
  questControllers?.update(ts, frame, refSpace);
  questHands?.update(ts, frame, refSpace);
  const qhConnected = Boolean(questHands?.connected);
  if (qhConnected && !wasQuestHandsConnected) {
    // Clear any panel hover owned by gaze before questHands takes over.
    gazeMode?.reset();
  }
  wasQuestHandsConnected = qhConnected;
  if (!handMode?.active && !qhConnected) {
    gazeMode?.update(ts);
  }
  if (debugOn && dbg.ready && ts - lastDebugLayerTs >= DEBUG_LAYER_UPDATE_MS) {
    lastDebugLayerTs = ts;
    dbg.update(frame, refSpace);
  }
});
app.onTick((ts) => {
  tabletop.update(ts);
  if (stereoAR.active) {
    const handled = stereoAR.update(ts);
    if (handled) gazeMode?.clearBoardHover?.();
    else gazeMode?.update(ts);
  }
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
  stereoAR.exit();
  tabletop.exit();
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
  questHands?.reset();
  gazeMode?.reset();
  handCursor.hide();
  placement.reset();
  dbg.detach();
  dbg.clear();
});

addEventListener('error', (e) => hud.log('ERR ' + e.message));
addEventListener('unhandledrejection', (e) => hud.log('PROMISE ' + (e.reason?.message || e.reason)));

setDebug(FLAGS.debug || FLAGS.selectionDebug);
if (FLAGS.showcase || FLAGS.mode3d) {
  tabletop.enter();
} else if (FLAGS.stereo) {
  toggleStereoAR(true);
}
