// Non-WebXR Camera + Side-by-Side Stereo AR mode for passive VR Box headsets.
// Phone WebXR `immersive-ar` on Android Chrome is monoscopic only (1 camera view),
// so Stereo AR uses `getUserMedia` (rear camera duplicated into left/right halves)
// + Three.js `StereoCamera` dual viewports + `DeviceOrientationEvent` head tracking
// + dual center gaze reticles wired to gazeMode's 0.8 s dwell selection.
import * as THREE from 'three';

const DEFAULT_IPD = 0.064;
const MIN_IPD = 0.04;
const MAX_IPD = 0.08;
const DEG = Math.PI / 180;

const ZEE = new THREE.Vector3(0, 0, 1);
const EULER = new THREE.Euler();
const Q_SCREEN = new THREE.Quaternion();
const Q_DEVICE_OFFSET = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -PI/2 around X

export function clampIpd(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_IPD;
  return Math.min(MAX_IPD, Math.max(MIN_IPD, num));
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

export function createStereoAR({
  app,
  placement,
  content,
  bgEl = null,
  videoLeft = null,
  videoRight = null,
  ipd = DEFAULT_IPD,
  onEnter = () => {},
  onExit = () => {},
  onError = () => {}
}) {
  const { camera, renderer } = app;
  const { boardRoot } = content;
  const stereoCamera = new THREE.StereoCamera();
  stereoCamera.eyeSep = clampIpd(ipd);
  stereoCamera.aspect = 0.5;

  const worldQuat = new THREE.Quaternion();
  const baseYawQuat = new THREE.Quaternion();
  const fwd = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  let active = false;
  let stream = null;
  let hasGyro = false;
  let calibrated = false;
  let prevScale = 1;
  let prevPhase = 'placing';
  let prevAnchorState = 'none';
  let prevCamPos = new THREE.Vector3();
  let prevCamQuat = new THREE.Quaternion();
  let prevAspect = 1;
  let dragYaw = 0;
  let dragPitch = -0.45;
  let lastDragX = null;
  let lastDragY = null;
  let lastWidth = 0;
  let lastHeight = 0;

  function screenAngle() {
    return Number(globalThis.screen?.orientation?.angle ?? globalThis.window?.orientation ?? 0);
  }

  function applyBoardInFront() {
    // Fixed comfortable tabletop view in front of the viewer (looking slightly down).
    placement.group.matrix.identity();
    placement.group.matrixWorldNeedsUpdate = true;
    placement.group.updateMatrixWorld(true);
    placement.group.visible = true;
    boardRoot.position.set(0, -0.34, -0.66);
    boardRoot.rotation.set(0, 0, 0);
    content.setBoardScale?.(1);
    placement.state.phase = 'playing';
    placement.state.anchorState = 'stereo';
    placement.state.baseYaw = 0;
    content.markShadowDirty?.();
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

  function recenter() {
    if (!active) return;
    if (hasGyro) {
      calibrated = false;
    } else {
      dragYaw = 0;
      dragPitch = -0.45;
      applyDragOrientation();
    }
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

  function renderStereo(r, scene, cam) {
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
    r.render(scene, stereoCamera.cameraL);

    r.setScissor(halfW, 0, width - halfW, height);
    r.setViewport(halfW, 0, width - halfW, height);
    r.render(scene, stereoCamera.cameraR);
    r.setScissorTest(false);
  }

  async function enter({ useCamera = true } = {}) {
    if (active) return true;
    active = true;
    hasGyro = false;
    calibrated = false;
    prevScale = boardRoot.scale?.x ?? 1;
    prevPhase = placement.state.phase;
    prevAnchorState = placement.state.anchorState;
    prevCamPos.copy(camera.position);
    prevCamQuat.copy(camera.quaternion);
    prevAspect = camera.aspect || 1;
    lastWidth = 0;
    lastHeight = 0;
    dragYaw = 0;
    dragPitch = -0.45;

    camera.position.set(0, 0, 0);
    applyDragOrientation();
    applyBoardInFront();

    if (bgEl) bgEl.hidden = false;
    app.setCustomRenderer?.(renderStereo);

    await requestMotionPermission();
    globalThis.addEventListener?.('deviceorientation', onDeviceOrientation, true);
    onEnter({ cameraRequested: useCamera });
    if (useCamera) await startCamera();
    return true;
  }

  function exit() {
    if (!active) return;
    active = false;
    globalThis.removeEventListener?.('deviceorientation', onDeviceOrientation, true);
    stopCamera();
    if (bgEl) bgEl.hidden = true;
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
    content.setBoardScale?.(prevScale);
    placement.state.phase = prevPhase;
    placement.state.anchorState = prevAnchorState;
    onExit();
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
    dragPitch = THREE.MathUtils.clamp(dragPitch - (y - lastDragY) * 0.006, -1.25, 0.45);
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
    recenter,
    beginLook,
    lookTo,
    endLook,
    setIpd,
    renderStereo,
    get active() { return active; },
    get hasCamera() { return Boolean(stream); },
    get hasGyro() { return hasGyro; },
    get ipd() { return stereoCamera.eyeSep; }
  };
}
