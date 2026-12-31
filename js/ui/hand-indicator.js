// Visible M8.1 hand-test overlay: a HUD chip and a holographic landmark
// skeleton drawn in screen space over the AR camera view. It never touches the
// board, the pieces, or the chess interaction layer.
import { HAND_CONNECTIONS, FINGER_TIPS } from '../input/hand-gesture.js';
import { gestureLabel, L, num } from './i18n.js';

const COLOR_LINE = '#ffc23d';
const COLOR_DOT = '#8f6ef5';
const COLOR_OUTLINE = 'rgba(18, 12, 26, 0.9)';

export function formatHandDetail(hand) {
  if (!hand) return '';
  const count = Number.isFinite(hand.fingersUp) ? hand.fingersUp : 0;
  const fingers = L(
    `${num(count)} انگشت`,
    `${count} finger${count === 1 ? '' : 's'}`
  );
  const rawSide = hand.handedness ? hand.handedness.toLowerCase() : '';
  const side = rawSide
    ? L(rawSide === 'left' ? 'دست چپ' : 'دست راست', `${rawSide} hand`)
    : '';
  return [gestureLabel(hand.label), fingers, side].filter(Boolean).join(' — ');
}

/**
 * @param {{
 *   canvas: HTMLCanvasElement,
 *   chip: HTMLElement,
 *   icon: HTMLElement,
 *   title: HTMLElement,
 *   detail: HTMLElement,
 *   holdMs?: number,
 *   maxFps?: number
 * }} options
 */
export function createHandIndicator({
  canvas,
  chip,
  icon,
  title,
  detail,
  holdMs = 450,
  maxFps = 30
}) {
  const context = canvas.getContext('2d');
  const current = new Array(21).fill(null).map(() => ({ x: 0, y: 0 }));
  let target = null;
  let hasCurrent = false;
  let lastSeen = 0;
  let lastDraw = 0;
  let lastStatus = '';
  let visible = false;
  let debugVisible = false;
  let cssWidth = 0;
  let cssHeight = 0;
  let lostReported = false;
  let playing = false;

  function isStatusBlocking(state) {
    return state === 'loading' || state === 'unavailable' || state === 'error';
  }

  function syncVisibility() {
    const showChip = visible && (debugVisible || isStatusBlocking(lastStatus));
    const showCanvas = visible && debugVisible;
    chip.hidden = !showChip;
    canvas.hidden = !showCanvas;
    if (!showCanvas) clearCanvas();
  }

  function setStatus(state, nextTitle, nextDetail) {
    chip.dataset.state = state;
    if (icon) {
      icon.textContent = state === 'error'
        ? '⚠'
        : state === 'unavailable'
          ? '🚫'
          : state === 'loading'
            ? '⏳'
            : '✋';
    }
    title.textContent = nextTitle;
    detail.textContent = nextDetail;
    lastStatus = state;
    syncVisibility();
  }

  function resize() {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(globalThis.innerWidth * dpr));
    const height = Math.max(1, Math.round(globalThis.innerHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    cssWidth = width / dpr;
    cssHeight = height / dpr;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function clearCanvas() {
    context.clearRect(0, 0, cssWidth, cssHeight);
  }

  function copyTarget() {
    if (!target) {
      hasCurrent = false;
      return;
    }
    for (let i = 0; i < 21; i++) {
      current[i].x = target[i].x;
      current[i].y = target[i].y;
    }
    hasCurrent = true;
  }

  function setHand(hand, extraDetail = '') {
    if (!hand?.landmarks || hand.landmarks.length < 21) return;
    target = hand.landmarks;
    lastSeen = performance.now();
    lostReported = false;
    if (!hasCurrent) copyTarget();
    const baseDetail = formatHandDetail(hand);
    const fullDetail = extraDetail ? `${baseDetail} — ${extraDetail}` : baseDetail;
    setStatus('detected', L('دست شناسایی شد', 'Hand detected'), fullDetail);
  }

  function clearHand() {
    target = null;
  }

  function draw(now) {
    if (!visible || !hasCurrent) return;
    if (now - lastDraw < 1000 / maxFps) return;
    lastDraw = now;

    const W = cssWidth;
    const H = cssHeight;
    context.clearRect(0, 0, W, H);
    if (!hasCurrent) return;

    const scale = Math.max(
      8,
      Math.hypot((current[0].x - current[9].x) * W, (current[0].y - current[9].y) * H)
    );
    const lineWidth = Math.min(playing ? 5.5 : 9, Math.max(playing ? 2 : 3, scale * (playing ? 0.055 : 0.09)));
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.globalAlpha = playing ? 0.62 : 1;

    const strokeSkeleton = () => {
      context.beginPath();
      for (const [from, to] of HAND_CONNECTIONS) {
        context.moveTo(current[from].x * W, current[from].y * H);
        context.lineTo(current[to].x * W, current[to].y * H);
      }
      context.stroke();
    };

    context.shadowBlur = 0;
    context.strokeStyle = COLOR_OUTLINE;
    context.lineWidth = lineWidth + 5;
    strokeSkeleton();

    context.shadowColor = COLOR_LINE;
    context.shadowBlur = 14;
    context.strokeStyle = COLOR_LINE;
    context.lineWidth = lineWidth;
    strokeSkeleton();

    context.shadowColor = COLOR_DOT;
    context.shadowBlur = 12;
    context.fillStyle = COLOR_DOT;
    for (const tip of FINGER_TIPS) {
      context.beginPath();
      context.arc(current[tip].x * W, current[tip].y * H, Math.max(3, lineWidth * 0.7), 0, Math.PI * 2);
      context.fill();
    }

    // A soft ring at the palm makes the presence easy to spot even at a glance.
    let palmX = 0;
    let palmY = 0;
    for (const id of [0, 5, 9, 13, 17]) {
      palmX += current[id].x;
      palmY += current[id].y;
    }
    context.shadowBlur = 10;
    context.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    context.lineWidth = Math.max(1.5, lineWidth * 0.35);
    context.beginPath();
    context.arc((palmX / 5) * W, (palmY / 5) * H, scale * 0.36, 0, Math.PI * 2);
    context.stroke();

    context.shadowBlur = 0;
    context.globalAlpha = 1;
  }

  function tick(now = performance.now()) {
    if (!visible || !debugVisible) return;
    if (canvas.width === 0 || cssWidth === 0) resize();

    if (target) {
      const alpha = 0.38;
      for (let i = 0; i < 21; i++) {
        current[i].x += (target[i].x - current[i].x) * alpha;
        current[i].y += (target[i].y - current[i].y) * alpha;
      }
    } else if (hasCurrent && now - lastSeen > holdMs) {
      hasCurrent = false;
      clearCanvas();
      if (!lostReported) {
        lostReported = true;
        setStatus('ready', L('کنترل دست', 'Hand control'), L('دست گم شد — دوباره نشان دهید', 'Hand lost - show it again'));
      }
    }

    draw(now);
  }

  function show() {
    visible = true;
    resize();
    syncVisibility();
  }

  function hide() {
    visible = false;
    target = null;
    hasCurrent = false;
    lostReported = false;
    syncVisibility();
    if (lastStatus === 'detected') {
      setStatus('ready', L('کنترل دست', 'Hand control'), L('دستتان را به دوربین نشان دهید', 'Show your hand to the camera'));
    }
  }

  function setDebugVisible(on) {
    debugVisible = Boolean(on);
    if (visible && debugVisible) resize();
    if (!debugVisible) {
      target = null;
      hasCurrent = false;
      lostReported = false;
    }
    syncVisibility();
  }

  function reset() {
    target = null;
    hasCurrent = false;
    lostReported = false;
    clearCanvas();
  }

  globalThis.addEventListener?.('resize', () => {
    if (visible) {
      resize();
      clearCanvas();
    }
  });

  return {
    show,
    hide,
    reset,
    tick,
    setHand,
    clearHand,
    setStatus,
    setReady: () => setStatus('ready', L('کنترل دست', 'Hand control'), L('دستتان را به دوربین نشان دهید', 'Show your hand to the camera')),
    setUnavailable: (message) => setStatus('unavailable', L('کنترل دست در دسترس نیست', 'Hand control unavailable'), message),
    setError: (message) => setStatus('error', L('خطا در کنترل دست', 'Hand control failed'), message),
    setDebugVisible,
    setPlaying: (on) => {
      playing = Boolean(on);
      canvas.classList?.toggle?.('is-playing', playing);
    },
    get visible() { return visible; },
    get debugVisible() { return debugVisible; }
  };
}
