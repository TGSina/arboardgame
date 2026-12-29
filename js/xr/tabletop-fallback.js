// Non-AR 3D tabletop fallback & 3miz ?showcase=1 live preview mode (Contract 43 CS-35).
// Reuses the exact same boardScene, boardView, MoveHints, MoveAnimator, and core/game.js.
import * as THREE from 'three';

const MIN_PITCH = 0.28;
const MAX_PITCH = 1.38;
const MIN_DIST = 0.42;
const MAX_DIST = 1.65;
const SHOWCASE_SPIN_RAD_PER_SEC = 0.22;

export function createTabletopFallback({
  app,
  placement,
  content,
  showcase = false,
  onEnter = () => {},
  onExit = () => {}
}) {
  const { camera } = app;
  const { boardRoot } = content;
  const target = new THREE.Vector3(0, 0.03, 0);

  let active = false;
  let yaw = 0.0;
  let pitch = 0.88;
  let distance = showcase ? 0.82 : 0.76;
  let lastTs = null;
  let lastDragX = null;
  let lastDragY = null;

  function applyCamera() {
    const sinP = Math.sin(pitch);
    const cosP = Math.cos(pitch);
    camera.position.set(
      target.x + distance * cosP * Math.sin(yaw),
      target.y + distance * sinP,
      target.z + distance * cosP * Math.cos(yaw)
    );
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
  }

  function enter() {
    if (active) return;
    active = true;
    lastTs = null;
    lastDragX = null;
    lastDragY = null;
    placement.group.matrix.identity();
    placement.group.matrixWorldNeedsUpdate = true;
    placement.group.updateMatrixWorld(true);
    placement.group.visible = true;
    boardRoot.position.set(0, 0, 0);
    boardRoot.rotation.set(0, 0, 0);
    placement.state.phase = 'playing';
    placement.state.anchorState = showcase ? 'showcase' : 'tabletop';
    placement.state.baseYaw = 0;
    content.markShadowDirty?.();
    applyCamera();
    onEnter({ showcase });
  }

  function exit() {
    if (!active) return;
    active = false;
    lastTs = null;
    lastDragX = null;
    lastDragY = null;
    onExit();
  }

  function beginOrbit(x, y) {
    lastDragX = x;
    lastDragY = y;
  }

  function orbitTo(x, y) {
    if (!active || showcase) return;
    if (lastDragX === null || lastDragY === null) {
      beginOrbit(x, y);
      return;
    }
    const dx = x - lastDragX;
    const dy = y - lastDragY;
    lastDragX = x;
    lastDragY = y;
    orbitBy(dx, dy);
  }

  function endOrbit() {
    lastDragX = null;
    lastDragY = null;
  }

  function orbitBy(dx, dy) {
    if (!active || showcase) return;
    yaw -= dx * 0.008;
    pitch = THREE.MathUtils.clamp(pitch + dy * 0.006, MIN_PITCH, MAX_PITCH);
    applyCamera();
  }

  function zoomBy(factor) {
    if (!active || !Number.isFinite(factor) || factor <= 0) return distance;
    distance = THREE.MathUtils.clamp(distance / factor, MIN_DIST, MAX_DIST);
    applyCamera();
    return distance;
  }

  function resetView() {
    yaw = 0.0;
    pitch = 0.88;
    distance = showcase ? 0.82 : 0.76;
    applyCamera();
  }

  function update(ts) {
    if (!active) return;
    if (showcase) {
      const dt = lastTs === null ? 0 : Math.min(0.1, Math.max(0, (ts - lastTs) / 1000));
      yaw += dt * SHOWCASE_SPIN_RAD_PER_SEC;
      applyCamera();
    }
    lastTs = ts;
  }

  function attachWheel(element) {
    if (!element?.addEventListener) return () => {};
    const onWheel = (event) => {
      if (!active || showcase) return;
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 1.12 : 1 / 1.12);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener?.('wheel', onWheel);
  }

  return {
    enter,
    exit,
    beginOrbit,
    orbitTo,
    endOrbit,
    orbitBy,
    zoomBy,
    resetView,
    update,
    attachWheel,
    get active() { return active; },
    get showcase() { return showcase; },
    get state() { return { active, showcase, yaw, pitch, distance }; }
  };
}
