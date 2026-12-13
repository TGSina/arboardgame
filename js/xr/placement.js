// Placement: reticle, ghost board preview, placing/playing phase, anchor tracking.
import * as THREE from 'three';

export function createPlacement({ app, boardRoot, boardSize, hooks = {}, log = () => {}, isQuest = false }) {
  const { scene, camera, hit } = app;
  const tmpV = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpForward = new THREE.Vector3();

  const state = {
    phase: 'placing',          // 'placing' | 'playing'
    anchor: null,
    anchorState: 'none',
    useAnchor: true,
    anchorPoseOk: false,
    baseYaw: 0,
    pendingPlace: false
  };

  // reticle (where the surface hit is)
  const reticleMat = new THREE.MeshBasicMaterial({ color: 0xffc23d });
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2),
    reticleMat
  );
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  // ghost preview of the board footprint (size = board size x current scale)
  const ghost = new THREE.Group();
  ghost.matrixAutoUpdate = false;
  ghost.visible = false;
  const ghostInner = new THREE.Group();
  ghost.add(ghostInner);
  const grid = new THREE.GridHelper(boardSize, 8, 0xffc23d, 0xffc23d);
  grid.material.transparent = true;
  grid.material.opacity = 0.9;
  grid.material.depthTest = false;
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(boardSize, boardSize).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide })
  );
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.045, 3), new THREE.MeshBasicMaterial({ color: 0xffc23d }));
  arrow.rotation.x = Math.PI / 2;               // points toward the player's side (+z)
  arrow.position.set(0, 0.01, boardSize / 2 + 0.04);
  ghostInner.add(fill, grid, arrow);
  scene.add(ghost);

  // placement group: pose comes from the hit (then from the anchor); boardRoot adds yaw + scale
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  group.visible = false;
  group.add(boardRoot);
  scene.add(group);

  function yawTowardCamera(obj) {
    tmpV.setFromMatrixPosition(camera.matrixWorld);
    obj.worldToLocal(tmpV);
    const yaw = Math.atan2(tmpV.x, tmpV.z);
    return Number.isFinite(yaw) ? yaw : 0;
  }

  let placeToken = 0;

  function reset() {
    placeToken++;
    state.anchor?.delete?.();
    state.anchor = null;
    state.anchorState = 'none';
    state.anchorPoseOk = false;
    state.phase = 'placing';
    state.pendingPlace = false;
    state.baseYaw = 0;
    boardRoot.position.set(0, 0, 0);
    boardRoot.rotation.set(0, 0, 0);
    group.visible = false;
    hooks.onReset?.();
  }

  function placeBoard(h) {
    const token = ++placeToken;
    group.matrix.copy(reticle.matrix);
    group.matrixWorldNeedsUpdate = true;
    group.updateMatrixWorld(true);
    state.baseYaw = yawTowardCamera(group);
    boardRoot.rotation.y = state.baseYaw;   // your side faces you

    group.visible = true;
    state.phase = 'playing';
    hooks.onPlaced?.();

    // the anchor is requested inside the XR frame callback (required by the spec)
    state.anchor = null;
    state.anchorPoseOk = false;
    if (h && typeof h.createAnchor === 'function') {
      state.anchorState = 'creating';
      h.createAnchor()
        .then((a) => {
          if (token !== placeToken || state.phase !== 'playing') {
            a?.delete?.();
            return;
          }
          state.anchor = a;
          state.anchorState = 'ok';
          log('anchor ok');
        })
        .catch((err) => {
          if (token !== placeToken) return;
          state.anchorState = 'failed: ' + err.name;
          log('anchor failed: ' + err.message);
        });
    } else {
      state.anchorState = h ? 'unsupported' : 'fallback';
      log(h ? 'anchors unsupported' : 'placed using fallback pose');
    }
  }

  /** Called on a tap while placing: the board is placed on the next XR frame (needs an active frame). */
  function requestPlace() {
    if (hit.ok || isQuest) state.pendingPlace = true;
  }

  function setFallbackReticle(frame, refSpace) {
    const pose = frame?.getViewerPose?.(refSpace);
    if (pose) {
      const p = pose.transform.position;
      const o = pose.transform.orientation;
      tmpV.set(p.x, p.y, p.z);
      tmpQuat.set(o.x, o.y, o.z, o.w);
    } else {
      camera.getWorldPosition(tmpV);
      camera.getWorldQuaternion(tmpQuat);
    }
    tmpForward.set(0, 0, -1).applyQuaternion(tmpQuat);
    tmpForward.y = 0;
    if (tmpForward.lengthSq() < 1e-4) tmpForward.set(0, 0, -1);
    else tmpForward.normalize();
    reticle.matrix.makeTranslation(
      tmpV.x + tmpForward.x * 0.68,
      tmpV.y - 0.42,
      tmpV.z + tmpForward.z * 0.68
    );
    reticle.matrixWorldNeedsUpdate = true;
  }

  function toggleAnchor() {
    state.useAnchor = !state.useAnchor;
    log('anchor use ' + (state.useAnchor ? 'ON' : 'OFF'));
    return state.useAnchor;
  }

  app.onXRFrame((ts, frame, refSpace) => {
    const placing = state.phase === 'placing';
    const hasHit = hit.ok;
    const questFallback = isQuest && placing && !hasHit;
    if (hasHit || hit.hasPose) {
      reticle.matrix.copy(hit.matrix);
      reticle.matrixWorldNeedsUpdate = true;
    } else if (questFallback) {
      setFallbackReticle(frame, refSpace);
    }
    reticle.visible = placing && (hasHit || questFallback);
    ghost.visible = placing && (hasHit || questFallback);
    if (ghost.visible) {
      ghost.matrix.copy(reticle.matrix);
      ghost.matrixWorldNeedsUpdate = true;
      ghost.updateMatrixWorld(true);
      ghostInner.rotation.y = yawTowardCamera(ghost);
      ghostInner.scale.setScalar(boardRoot.scale.x);
    }

    if (state.pendingPlace) {
      state.pendingPlace = false;
      if (placing && ((hasHit && hit.last) || questFallback)) {
        placeBoard(hasHit ? hit.last : null);
      }
    }

    if (state.anchor && state.useAnchor && state.phase === 'playing') {
      const pose = frame.getPose(state.anchor.anchorSpace, refSpace);
      state.anchorPoseOk = !!pose;
      if (pose) {
        group.matrix.fromArray(pose.transform.matrix);
        group.matrixWorldNeedsUpdate = true;
      }
    }
  });

  function setTheme(sceneTheme) {
    if (!sceneTheme || sceneTheme.reticle === undefined) return;
    reticleMat.color.setHex(sceneTheme.reticle);
    fill.material.color.setHex(sceneTheme.reticle);
    if (Array.isArray(grid.material)) grid.material.forEach((m) => m.color?.setHex(sceneTheme.reticle));
    else grid.material.color?.setHex(sceneTheme.reticle);
    arrow.material.color.setHex(sceneTheme.selectedHint ?? sceneTheme.reticle);
  }

  return { state, group, reticle, reset, requestPlace, toggleAnchor, setTheme };
}
