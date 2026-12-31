// Non-WebXR Camera + Side-by-Side Stereo AR mode for passive VR Box headsets.
// Phone WebXR `immersive-ar` on Android Chrome is monoscopic only (1 camera view),
// so Stereo AR uses `getUserMedia` (rear camera duplicated into left/right halves)
// + Three.js `StereoCamera` dual viewports + `DeviceOrientationEvent` head tracking
// + landscape-only gating + steady-gaze virtual tabletop placement + 3D gaze toolbar.
import * as THREE from 'three';
import { BOARD_SIZE } from '../view/board.js';
import { L } from '../ui/i18n.js';

const DEFAULT_IPD = 0.064;
const MIN_IPD = 0.04;
const MAX_IPD = 0.08;
const DEG = Math.PI / 180;

const VIRTUAL_PLANE_Y = -0.58;
const MIN_PLACE_DIST = 0.72;
const MAX_PLACE_DIST = 1.85;
const PLACE_DWELL_MS = 1800;
const PLACE_STABILITY_RADIUS = 0.11;
const TOOLBAR_DWELL_MS = 900;

const DEFAULT_DRAG_PITCH = -0.5;
const CENTER_NDC = new THREE.Vector2(0, 0);
const ZEE = new THREE.Vector3(0, 0, 1);
const EULER = new THREE.Euler();
const Q_SCREEN = new THREE.Quaternion();
const Q_DEVICE_OFFSET = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -PI/2 around X

export function clampIpd(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_IPD;
  return Math.min(MAX_IPD, Math.max(MIN_IPD, num));
}

export function isLandscapeViewport(
  width = globalThis.innerWidth ?? 0,
  height = globalThis.innerHeight ?? 0
) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false;
  return w > h;
}

/**
 * Intersects a gaze ray with the virtual horizontal tabletop plane at y = planeY,
 * clamping distance from viewer XZ so the board is never placed inside the face or too far.
 */
export function computeVirtualPlaneHit(
  raycaster,
  {
    planeY = VIRTUAL_PLANE_Y,
    minDist = MIN_PLACE_DIST,
    maxDist = MAX_PLACE_DIST,
    out = new THREE.Vector3()
  } = {}
) {
  const origin = raycaster?.ray?.origin;
  const dir = raycaster?.ray?.direction;
  if (!origin || !dir || dir.y >= -0.08) return null;
  const t = (planeY - origin.y) / dir.y;
  if (!Number.isFinite(t) || t <= 0) return null;

  let x = origin.x + dir.x * t;
  let z = origin.z + dir.z * t;
  const dx = x - origin.x;
  const dz = z - origin.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) return null;
  if (dist < minDist || dist > maxDist) {
    const clamped = Math.min(maxDist, Math.max(minDist, dist));
    const scale = clamped / dist;
    x = origin.x + dx * scale;
    z = origin.z + dz * scale;
  }
  return out.set(x, planeY, z);
}

/**
 * Converts W3C DeviceOrientation angles (degrees) + screen orientation angle into a
 * Three.js camera quaternion. Pure math (no DOM needed) for unit testing.
 */
export function computeOrientationQuaternion(alpha, beta, gamma, screenAngleDeg = 0, out = new THREE.Quaternion()) {
  const a = (Number.isFinite(alpha) ? alpha : 0) * DEG;
  const b = (Number.isFinite(beta) ? beta : 0) * DEG;
  const g = (Number.isFinite(gamma) ? gamma : 0) * DEG;
  const orient = (Number.isFinite(screenAngleDeg) ? screenAngleDeg : 0) * DEG;

  EULER.set(b, a, -g, 'YXZ');
  out.setFromEuler(EULER);
  out.multiply(Q_DEVICE_OFFSET);
  Q_SCREEN.setFromAxisAngle(ZEE, -orient);
  out.multiply(Q_SCREEN);
  return out;
}

function makeCanvas(width, height) {
  if (typeof globalThis.document === 'undefined' || typeof globalThis.document.createElement !== 'function') {
    return null;
  }
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function createCaptionSprite(width = 512, height = 96) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas?.getContext?.('2d') ?? null;
  const texture = canvas ? new THREE.CanvasTexture(canvas) : null;
  if (texture) texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.086), mat);
  mesh.renderOrder = 995;
  let lastText = '';

  function setText(text) {
    if (!ctx || !texture || text === lastText) return;
    lastText = text;
    ctx.clearRect(0, 0, width, height);
    if (!text) {
      texture.needsUpdate = true;
      return;
    }
    ctx.fillStyle = 'rgba(26, 21, 35, 0.9)';
    ctx.strokeStyle = '#ffc23d';
    ctx.lineWidth = 4;
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(8, 12, width - 16, height - 24, 24);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(8, 12, width - 16, height - 24);
      ctx.strokeRect(8, 12, width - 16, height - 24);
    }
    ctx.fillStyle = '#f6ecdc';
    ctx.font = 'bold 28px Vazirmatn, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, height / 2);
    texture.needsUpdate = true;
  }

  return { mesh, setText };
}

function createStereoToolbar3D(scene, { onAction = () => {} } = {}) {
  const root = new THREE.Group();
  root.name = 'stereo-toolbar-3d';
  root.visible = false;
  scene.add(root);

  const defs = [
    { id: 'replace', label: () => L('جای‌گذاری مجدد', 'Re-place'), x: -0.21 },
    { id: 'recenter', label: () => L('مرکز دید', 'Recenter'), x: 0 },
    { id: 'exit', label: () => L('خروج', 'Exit'), x: 0.21 }
  ];

  const buttons = defs.map((def) => {
    const canvas = makeCanvas(256, 92);
    const ctx = canvas?.getContext?.('2d') ?? null;
    const texture = canvas ? new THREE.CanvasTexture(canvas) : null;
    if (texture) texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.068), mat);
    mesh.position.set(def.x, 0, 0);
    mesh.userData.stereoButtonId = def.id;
    mesh.renderOrder = 996;
    root.add(mesh);
    return { ...def, canvas, ctx, texture, mesh, lastKey: '' };
  });

  function drawButton(btn, hovered, progress) {
    if (!btn.ctx || !btn.texture) return;
    const label = btn.label();
    const bucket = Math.round(progress * 20);
    const key = `${label}|${hovered ? 1 : 0}|${bucket}`;
    if (key === btn.lastKey) return;
    btn.lastKey = key;

    const { ctx, canvas } = btn;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = hovered
      ? (btn.id === 'exit' ? '#611c24' : '#372c52')
      : 'rgba(26, 21, 35, 0.9)';
    ctx.strokeStyle = hovered ? '#ffc23d' : (btn.id === 'exit' ? '#ef5a3c' : '#b9aecb');
    ctx.lineWidth = hovered ? 6 : 4;
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(6, 8, w - 12, h - 16, 20);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(6, 8, w - 12, h - 16);
      ctx.strokeRect(6, 8, w - 12, h - 16);
    }

    if (hovered && progress > 0) {
      ctx.fillStyle = '#ffc23d';
      ctx.fillRect(18, h - 20, (w - 36) * Math.min(1, progress), 8);
    }

    ctx.fillStyle = '#f6ecdc';
    ctx.font = 'bold 28px Vazirmatn, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 - (hovered && progress > 0 ? 4 : 0));
    btn.texture.needsUpdate = true;
  }

  let hoveredId = null;
  let hoverStart = 0;
  let cooldownUntil = 0;
  let lastProgress = 0;

  function refresh(progress = 0) {
    for (const btn of buttons) {
      drawButton(btn, btn.id === hoveredId, btn.id === hoveredId ? progress : 0);
    }
  }

  function hitTest(raycaster) {
    if (!root.visible) return null;
    root.updateMatrixWorld(true);
    const hits = raycaster.intersectObjects(buttons.map((b) => b.mesh), false);
    if (!hits.length) return null;
    return {
      buttonId: hits[0].object.userData.stereoButtonId ?? null,
      distance: hits[0].distance
    };
  }

  function updateGaze(raycaster, ts) {
    const hit = hitTest(raycaster);
    if (!hit?.buttonId) {
      if (hoveredId !== null) {
        hoveredId = null;
        hoverStart = 0;
        lastProgress = 0;
        refresh(0);
      }
      cooldownUntil = 0;
      return false;
    }

    if (ts < cooldownUntil) {
      return true;
    }

    if (hoveredId !== hit.buttonId) {
      hoveredId = hit.buttonId;
      hoverStart = ts;
      lastProgress = 0;
      refresh(0);
      return true;
    }

    const progress = Math.min(1, Math.max(0, (ts - hoverStart) / TOOLBAR_DWELL_MS));
    lastProgress = progress;
    refresh(progress);
    if (progress >= 1) {
      const id = hoveredId;
      hoveredId = null;
      hoverStart = 0;
      cooldownUntil = ts + 1000;
      lastProgress = 0;
      refresh(0);
      onAction(id);
    }
    return true;
  }

  function setVisible(visible) {
    root.visible = Boolean(visible);
    if (root.visible) refresh(0);
    else {
      hoveredId = null;
      hoverStart = 0;
      cooldownUntil = 0;
      lastProgress = 0;
    }
  }

  return {
    root,
    hitTest,
    updateGaze,
    setVisible,
    refresh,
    activateButton: (id) => onAction(id),
    get hoveredId() { return hoveredId; },
    get progress() { return lastProgress; }
  };
}

export function createStereoAR({
  app,
  placement,
  content,
  bgEl = null,
  controlsEl = null,
  rotatePromptEl = null,
  videoLeft = null,
  videoRight = null,
  ipd = DEFAULT_IPD,
  placeDwellMs = PLACE_DWELL_MS,
  stabilityRadius = PLACE_STABILITY_RADIUS,
  onEnter = () => {},
  onExit = () => {},
  onPlaced = () => {},
  onError = () => {}
}) {
  const { camera, renderer, scene } = app;
  const { boardRoot } = content;
  const stereoCamera = new THREE.StereoCamera();
  stereoCamera.eyeSep = clampIpd(ipd);
  stereoCamera.aspect = 0.5;

  const worldQuat = new THREE.Quaternion();
  const baseYawQuat = new THREE.Quaternion();
  const fwd = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const raycaster = new THREE.Raycaster();
  const hitPos = new THREE.Vector3();
  const anchorPos = new THREE.Vector3();
  const tmpCamPos = new THREE.Vector3();

  // 3D gaze-placement ghost board (visible only in Stereo AR 'placing' phase).
  const placeGhost = new THREE.Group();
  placeGhost.name = 'stereo-place-ghost';
  placeGhost.visible = false;
  const ghostGrid = new THREE.GridHelper(BOARD_SIZE, 8, 0xffc23d, 0xffc23d);
  ghostGrid.material.transparent = true;
  ghostGrid.material.opacity = 0.85;
  ghostGrid.material.depthTest = false;
  const ghostFill = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_SIZE, BOARD_SIZE).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })
  );
  const ghostArrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.022, 0.048, 3),
    new THREE.MeshBasicMaterial({ color: 0xffc23d })
  );
  ghostArrow.rotation.x = Math.PI / 2;
  ghostArrow.position.set(0, 0.012, BOARD_SIZE / 2 + 0.045);
  const placeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.068, 0.088, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffc23d, depthTest: false, transparent: true, opacity: 0.95 })
  );
  placeRing.position.y = 0.004;
  placeRing.renderOrder = 993;
  const placeFill = new THREE.Mesh(
    new THREE.CircleGeometry(0.068, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x22c472, transparent: true, opacity: 0.62, depthTest: false, depthWrite: false, side: THREE.DoubleSide })
  );
  placeFill.position.y = 0.005;
  placeFill.scale.setScalar(0.001);
  placeFill.renderOrder = 994;
  const placeCaption = createCaptionSprite();
  placeCaption.mesh.position.set(0, 0.14, 0);
  placeGhost.add(ghostFill, ghostGrid, ghostArrow, placeRing, placeFill, placeCaption.mesh);
  scene.add(placeGhost);

  const toolbar = createStereoToolbar3D(scene, {
    onAction(id) {
      if (id === 'replace') startPlacing();
      else if (id === 'recenter') recenter();
      else if (id === 'exit') exit();
    }
  });

  let active = false;
  let waitingForLandscape = false;
  let pendingUseCamera = true;
  let pausedForPortrait = false;
  let stream = null;
  let hasGyro = false;
  let calibrated = false;
  let prevScale = 1;
  let prevPhase = 'placing';
  let prevAnchorState = 'none';
  let prevGroupVisible = false;
  let prevGroupMatrix = new THREE.Matrix4();
  let prevBoardPos = new THREE.Vector3();
  let prevBoardRot = new THREE.Euler();
  let prevCamPos = new THREE.Vector3();
  let prevCamQuat = new THREE.Quaternion();
  let prevAspect = 1;
  let dragYaw = 0;
  let dragPitch = DEFAULT_DRAG_PITCH;
  let lastDragX = null;
  let lastDragY = null;
  let lastWidth = 0;
  let lastHeight = 0;

  let stereoPhase = 'placing'; // 'placing' | 'playing'
  let toolbarAnchorYaw = 0;
  let hasPlaceAnchor = false;
  let placeHoldStart = 0;
  let placeProgress = 0;

  function angleDiff(a, b) {
    return Math.atan2(Math.sin(a - b), Math.cos(a - b));
  }

  function headingFromQuat(quat) {
    fwd.set(0, 0, -1).applyQuaternion(quat);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) return 0;
    fwd.normalize();
    return Math.atan2(-fwd.x, -fwd.z);
  }

  function screenAngle() {
    return Number(globalThis.screen?.orientation?.angle ?? globalThis.window?.orientation ?? 0);
  }

  function syncToolbarPose({ yawOverride = null } = {}) {
    if (stereoPhase === 'placing') {
      // Anchored comfortably ahead just below eye-level along the viewer's heading so
      // turning around to scan a real table never leaves the 3D toolbar behind you.
      const yaw = Number.isFinite(yawOverride) ? yawOverride : headingFromQuat(camera.quaternion);
      toolbarAnchorYaw = yaw;
      const dist = 1.05;
      toolbar.root.position.set(-Math.sin(yaw) * dist, -0.06, -Math.cos(yaw) * dist);
      toolbar.root.rotation.set(0, yaw, 0);
      toolbar.root.updateMatrixWorld(true);
      return;
    }
    const boardPos = placement.group.position;
    const yaw = placement.state.baseYaw || 0;
    const distBehind = BOARD_SIZE / 2 + 0.14;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    toolbar.root.position.set(
      boardPos.x - sinY * distBehind,
      boardPos.y + 0.17,
      boardPos.z - cosY * distBehind
    );
    toolbar.root.rotation.set(0, yaw, 0);
    toolbar.root.updateMatrixWorld(true);
  }

  function resetPlaceHold() {
    hasPlaceAnchor = false;
    placeHoldStart = 0;
    placeProgress = 0;
    placeFill.scale.setScalar(0.001);
  }

  function startPlacing() {
    stereoPhase = 'placing';
    resetPlaceHold();
    placement.group.visible = false;
    placement.state.phase = 'placing';
    placement.state.anchorState = 'stereo-placing';
    placeGhost.visible = active;
    if (active) {
      toolbar.setVisible(true);
      syncToolbarPose();
    }
  }

  function finalizePlacement(pos) {
    stereoPhase = 'playing';
    resetPlaceHold();
    placeGhost.visible = false;

    camera.getWorldPosition(tmpCamPos);
    const yaw = Math.atan2(tmpCamPos.x - pos.x, tmpCamPos.z - pos.z);
    placement.group.position.copy(pos);
    placement.group.quaternion.identity();
    placement.group.scale.setScalar(1);
    placement.group.updateMatrix();
    placement.group.matrixWorldNeedsUpdate = true;
    placement.group.updateMatrixWorld(true);
    placement.group.visible = true;

    boardRoot.position.set(0, 0, 0);
    boardRoot.rotation.set(0, Number.isFinite(yaw) ? yaw : 0, 0);
    content.setBoardScale?.(1);
    placement.state.phase = 'playing';
    placement.state.anchorState = 'stereo';
    placement.state.baseYaw = Number.isFinite(yaw) ? yaw : 0;
    content.markShadowDirty?.();

    syncToolbarPose();
    onPlaced();
  }

  function applyDragOrientation() {
    EULER.set(dragPitch, dragYaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(EULER);
    camera.updateMatrixWorld(true);
  }

  function calibrateFromCurrentQuat(quat) {
    fwd.set(0, 0, -1).applyQuaternion(quat);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) {
      baseYawQuat.identity();
    } else {
      fwd.normalize();
      const yaw = Math.atan2(-fwd.x, -fwd.z);
      baseYawQuat.setFromAxisAngle(up, -yaw);
    }
    calibrated = true;
  }

  const onDeviceOrientation = (event) => {
    if (!active || event.alpha === null || event.beta === null || event.gamma === null) return;
    hasGyro = true;
    computeOrientationQuaternion(event.alpha, event.beta, event.gamma, screenAngle(), worldQuat);
    if (!calibrated) calibrateFromCurrentQuat(worldQuat);
    camera.quaternion.copy(baseYawQuat).multiply(worldQuat);
    camera.updateMatrixWorld(true);
  };

  function handleViewportChange() {
    if (!waitingForLandscape && !active) return;
    const landscape = isLandscapeViewport();
    if (waitingForLandscape && landscape) {
      waitingForLandscape = false;
      pausedForPortrait = false;
      if (rotatePromptEl) rotatePromptEl.hidden = true;
      enter({ useCamera: pendingUseCamera });
      return;
    }
    if (active && !landscape) {
      pausedForPortrait = true;
      waitingForLandscape = true;
      pauseForPortrait();
      return;
    }
    if (active && landscape) {
      calibrated = false;
      lastWidth = 0;
      lastHeight = 0;
    }
  }

  function attachViewportListeners() {
    globalThis.addEventListener?.('resize', handleViewportChange);
    globalThis.addEventListener?.('orientationchange', handleViewportChange);
  }

  function detachViewportListeners() {
    globalThis.removeEventListener?.('resize', handleViewportChange);
    globalThis.removeEventListener?.('orientationchange', handleViewportChange);
  }

  function recenter() {
    if (!active) return;
    if (stereoPhase === 'playing') {
      const boardPos = placement.group.position;
      const hasOffset = Math.hypot(boardPos.x, boardPos.z) > 1e-4;
      const targetYaw = hasOffset ? Math.atan2(-boardPos.x, -boardPos.z) : 0;
      if (hasGyro) {
        const rawYaw = headingFromQuat(worldQuat);
        baseYawQuat.setFromAxisAngle(up, targetYaw - rawYaw);
        calibrated = true;
        camera.quaternion.copy(baseYawQuat).multiply(worldQuat);
        camera.updateMatrixWorld(true);
      } else {
        dragYaw = targetYaw;
        dragPitch = DEFAULT_DRAG_PITCH;
        applyDragOrientation();
      }
      return;
    }
    if (hasGyro) {
      calibrated = false;
      calibrateFromCurrentQuat(worldQuat);
      camera.quaternion.copy(baseYawQuat).multiply(worldQuat);
      camera.updateMatrixWorld(true);
    } else {
      dragYaw = 0;
      dragPitch = DEFAULT_DRAG_PITCH;
      applyDragOrientation();
    }
    resetPlaceHold();
    syncToolbarPose({ yawOverride: headingFromQuat(camera.quaternion) });
  }

  async function requestMotionPermission() {
    const req = globalThis.DeviceOrientationEvent?.requestPermission;
    if (typeof req === 'function') {
      try {
        await req.call(globalThis.DeviceOrientationEvent);
      } catch (err) {
        onError(`Motion permission denied: ${err?.message || err}`);
      }
    }
  }

  function tryLockLandscape() {
    const lock = globalThis.screen?.orientation?.lock;
    if (typeof lock === 'function') {
      try {
        lock.call(globalThis.screen.orientation, 'landscape')?.catch?.(() => {});
      } catch {
        // Orientation lock requires fullscreen/gesture on some browsers.
      }
    }
  }

  async function startCamera() {
    const mediaDevices = globalThis.navigator?.mediaDevices;
    if (!mediaDevices?.getUserMedia) {
      onError('Camera API unavailable — continuing in stereo 3D mode.');
      return false;
    }
    try {
      stream = await mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });
      if (!active) {
        stopCamera();
        return false;
      }
      if (videoLeft) {
        videoLeft.srcObject = stream;
        videoLeft.play?.().catch(() => {});
      }
      if (videoRight) {
        videoRight.srcObject = stream;
        videoRight.play?.().catch(() => {});
      }
      return true;
    } catch (err) {
      onError(`Camera unavailable: ${err?.message || err}`);
      return false;
    }
  }

  function stopCamera() {
    if (stream) {
      for (const track of stream.getTracks?.() ?? []) track.stop?.();
      stream = null;
    }
    if (videoLeft) videoLeft.srcObject = null;
    if (videoRight) videoRight.srcObject = null;
  }

  function renderStereo(r, sc, cam) {
    const width = Math.max(2, Number(globalThis.innerWidth) || 800);
    const height = Math.max(2, Number(globalThis.innerHeight) || 400);
    const halfW = Math.floor(width / 2);
    if (width !== lastWidth || height !== lastHeight) {
      lastWidth = width;
      lastHeight = height;
      r.setSize(width, height);
    }
    const eyeAspect = halfW / height;
    if (Math.abs(cam.aspect - eyeAspect) > 1e-4) {
      cam.aspect = eyeAspect;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    stereoCamera.eyeSep = clampIpd(stereoCamera.eyeSep);
    stereoCamera.update(cam);

    r.setScissorTest(true);
    r.setScissor(0, 0, halfW, height);
    r.setViewport(0, 0, halfW, height);
    r.render(sc, stereoCamera.cameraL);

    r.setScissor(halfW, 0, width - halfW, height);
    r.setViewport(halfW, 0, width - halfW, height);
    r.render(sc, stereoCamera.cameraR);
    r.setScissorTest(false);
  }

  function teardownVisuals() {
    active = false;
    globalThis.removeEventListener?.('deviceorientation', onDeviceOrientation, true);
    stopCamera();
    placeGhost.visible = false;
    toolbar.setVisible(false);
    if (bgEl) bgEl.hidden = true;
    if (controlsEl) controlsEl.hidden = true;
    app.setCustomRenderer?.(null);

    const width = Math.max(1, Number(globalThis.innerWidth) || 800);
    const height = Math.max(1, Number(globalThis.innerHeight) || 600);
    renderer.setScissorTest?.(false);
    renderer.setViewport?.(0, 0, width, height);
    renderer.setSize?.(width, height);
    camera.position.copy(prevCamPos);
    camera.quaternion.copy(prevCamQuat);
    camera.aspect = prevAspect;
    camera.updateProjectionMatrix();
    placement.group.matrix.copy(prevGroupMatrix);
    placement.group.matrix.decompose(
      placement.group.position,
      placement.group.quaternion,
      placement.group.scale
    );
    placement.group.matrixWorldNeedsUpdate = true;
    placement.group.updateMatrixWorld(true);
    placement.group.visible = prevGroupVisible;
    boardRoot.position.copy(prevBoardPos);
    boardRoot.rotation.copy(prevBoardRot);
    content.setBoardScale?.(prevScale);
    placement.state.phase = prevPhase;
    placement.state.anchorState = prevAnchorState;
  }

  function pauseForPortrait() {
    teardownVisuals();
    if (rotatePromptEl) rotatePromptEl.hidden = false;
    onExit({ pausedForPortrait: true });
  }

  async function enter({ useCamera = true } = {}) {
    if (active) return true;
    pendingUseCamera = Boolean(useCamera);
    attachViewportListeners();

    if (!isLandscapeViewport()) {
      waitingForLandscape = true;
      pausedForPortrait = false;
      tryLockLandscape();
      if (rotatePromptEl) rotatePromptEl.hidden = false;
      return false;
    }

    waitingForLandscape = false;
    pausedForPortrait = false;
    if (rotatePromptEl) rotatePromptEl.hidden = true;
    active = true;
    hasGyro = false;
    calibrated = false;
    prevScale = boardRoot.scale?.x ?? 1;
    prevPhase = placement.state.phase;
    prevAnchorState = placement.state.anchorState;
    prevGroupVisible = placement.group.visible;
    prevGroupMatrix.copy(placement.group.matrix);
    prevBoardPos.copy(boardRoot.position);
    prevBoardRot.copy(boardRoot.rotation);
    prevCamPos.copy(camera.position);
    prevCamQuat.copy(camera.quaternion);
    prevAspect = camera.aspect || 1;
    lastWidth = 0;
    lastHeight = 0;
    dragYaw = 0;
    dragPitch = DEFAULT_DRAG_PITCH;

    camera.position.set(0, 0, 0);
    applyDragOrientation();
    startPlacing();

    if (bgEl) bgEl.hidden = false;
    if (controlsEl) controlsEl.hidden = false;
    app.setCustomRenderer?.(renderStereo);

    await requestMotionPermission();
    if (!active) return false;
    if (!isLandscapeViewport()) {
      pausedForPortrait = true;
      waitingForLandscape = true;
      pauseForPortrait();
      return false;
    }
    globalThis.addEventListener?.('deviceorientation', onDeviceOrientation, true);
    onEnter({ cameraRequested: useCamera });
    if (useCamera) await startCamera();
    return true;
  }

  function cancelPending() {
    waitingForLandscape = false;
    pausedForPortrait = false;
    detachViewportListeners();
    if (rotatePromptEl) rotatePromptEl.hidden = true;
  }

  function exit() {
    const wasActive = active;
    const wasWaiting = waitingForLandscape;
    cancelPending();
    if (!wasActive) {
      if (wasWaiting) onExit({ pausedForPortrait: false });
      return;
    }
    teardownVisuals();
    onExit({ pausedForPortrait: false });
  }

  /**
   * Advances Stereo AR gaze toolbar + virtual-surface placement dwell.
   * Returns true when Stereo AR consumed the gaze ray (placing or hovering toolbar).
   */
  function update(ts = 0) {
    if (!active) return false;
    raycaster.setFromCamera(CENTER_NDC, camera);
    const camYaw = headingFromQuat(camera.quaternion);

    const toolbarConsumed = toolbar.updateGaze(raycaster, ts);
    if (stereoPhase === 'placing' && !toolbarConsumed && Math.abs(angleDiff(camYaw, toolbarAnchorYaw)) > 0.6) {
      syncToolbarPose({ yawOverride: camYaw });
    }
    if (toolbarConsumed) {
      if (stereoPhase === 'placing') {
        placeGhost.visible = false;
        resetPlaceHold();
      }
      return true;
    }

    if (stereoPhase !== 'placing') return false;

    const hit = computeVirtualPlaneHit(raycaster, { out: hitPos });
    if (!hit) {
      resetPlaceHold();
      placeGhost.visible = true;
      placeGhost.position.set(-Math.sin(camYaw) * 1.05, VIRTUAL_PLANE_Y, -Math.cos(camYaw) * 1.05);
      placeGhost.rotation.set(0, camYaw, 0);
      placeCaption.mesh.lookAt(camera.position);
      placeCaption.setText(L('به سمت میز یا زمین نگاه کنید', 'Look down at a flat surface'));
      return true;
    }

    placeGhost.visible = true;
    placeGhost.position.copy(hit);
    camera.getWorldPosition(tmpCamPos);
    const yaw = Math.atan2(tmpCamPos.x - hit.x, tmpCamPos.z - hit.z);
    placeGhost.rotation.set(0, Number.isFinite(yaw) ? yaw : 0, 0);
    placeCaption.mesh.lookAt(camera.position);
    placeCaption.setText(L('سر را ثابت نگه دارید تا صفحه قرار بگیرد', 'Hold steady to place board'));

    if (!hasPlaceAnchor || hit.distanceTo(anchorPos) > stabilityRadius) {
      anchorPos.copy(hit);
      hasPlaceAnchor = true;
      placeHoldStart = ts;
      placeProgress = 0;
    } else {
      placeProgress = Math.min(1, Math.max(0, (ts - placeHoldStart) / placeDwellMs));
    }

    placeFill.scale.setScalar(Math.max(0.001, placeProgress));
    if (placeProgress >= 1) {
      finalizePlacement(anchorPos);
    }
    return true;
  }

  function beginLook(x, y) {
    lastDragX = x;
    lastDragY = y;
  }

  function lookTo(x, y) {
    if (!active || hasGyro) return;
    if (lastDragX === null || lastDragY === null) {
      beginLook(x, y);
      return;
    }
    dragYaw -= (x - lastDragX) * 0.006;
    dragPitch = THREE.MathUtils.clamp(dragPitch - (y - lastDragY) * 0.006, -1.25, 0.35);
    lastDragX = x;
    lastDragY = y;
    applyDragOrientation();
  }

  function endLook() {
    lastDragX = null;
    lastDragY = null;
  }

  function setIpd(nextIpd) {
    stereoCamera.eyeSep = clampIpd(nextIpd);
    return stereoCamera.eyeSep;
  }

  return {
    enter,
    exit,
    cancelPending,
    replace: startPlacing,
    recenter,
    update,
    beginLook,
    lookTo,
    endLook,
    setIpd,
    renderStereo,
    toolbar,
    get active() { return active; },
    get waitingForLandscape() { return waitingForLandscape; },
    get pausedForPortrait() { return pausedForPortrait; },
    get phase() { return stereoPhase; },
    get placeProgress() { return placeProgress; },
    get hasCamera() { return Boolean(stream); },
    get hasGyro() { return hasGyro; },
    get ipd() { return stereoCamera.eyeSep; }
  };
}
