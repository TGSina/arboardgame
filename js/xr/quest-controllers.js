import * as THREE from 'three';
import { MAX_TABLE_OFFSET } from './manipulation.js';

const DEFAULT_RAY_LEN = 1.6;
const STICK_DEADZONE = 0.18;

export function createQuestControllers({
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
  onNewGame,
  onCancelPromotion
}) {
  const { scene, renderer, camera } = app;
  const { boardRoot, setBoardScale } = content;

  const raycaster = new THREE.Raycaster();
  const dragPlane = new THREE.Plane();
  const dragStart = new THREE.Vector3();
  const dragPoint = new THREE.Vector3();
  const boardStart = new THREE.Vector3();
  const anchorPos = new THREE.Vector3();
  const targetWorld = new THREE.Vector3();
  const planeNormal = new THREE.Vector3(0, 1, 0);
  const anchorOffset = new THREE.Vector3();
  const inverseAnchor = new THREE.Matrix4();
  const camQuat = new THREE.Quaternion();
  const camForward = new THREE.Vector3();
  const camRight = new THREE.Vector3();

  const slots = [0, 1].map((index) => {
    const ctrl = renderer.xr.getController(index);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -1)
    ]);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x6ef3ff, transparent: true, opacity: 0.85 });
    const rayLine = new THREE.Line(lineGeo, lineMat);
    rayLine.scale.z = DEFAULT_RAY_LEN;
    rayLine.visible = false;
    ctrl.add(rayLine);

    const cursor = new THREE.Mesh(
      new THREE.SphereGeometry(0.0055, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x6ef3ff })
    );
    cursor.visible = false;
    scene.add(ctrl, cursor);

    return {
      index,
      ctrl,
      rayLine,
      cursor,
      connected: false,
      inputSource: null,
      prevButtons: []
    };
  });

  let dragSlot = null;
  let lastFrameTs = null;
  let ownedHoveredButton = null;
  let ownedHoveredSquare = null;

  function applyClampedBoardOffset(nextWorld) {
    placement.group.updateWorldMatrix(true, false);
    anchorPos.setFromMatrixPosition(placement.group.matrixWorld);
    planeNormal.set(0, 1, 0).transformDirection(placement.group.matrixWorld);

    anchorOffset.copy(nextWorld).sub(anchorPos);
    anchorOffset.addScaledVector(planeNormal, -anchorOffset.dot(planeNormal));
    const distance = anchorOffset.length();
    if (distance > MAX_TABLE_OFFSET) {
      anchorOffset.multiplyScalar(MAX_TABLE_OFFSET / distance);
    }
    targetWorld.copy(anchorPos).add(anchorOffset);
    inverseAnchor.copy(placement.group.matrixWorld).invert();
    boardRoot.position.copy(targetWorld.applyMatrix4(inverseAnchor));
    boardRoot.updateWorldMatrix(true, false);
  }

  function beginRayDrag(slot) {
    if (placement.state.phase !== 'playing' || questPanel.modalOpen || animator.busy) return;
    placement.group.updateWorldMatrix(true, false);
    boardRoot.updateWorldMatrix(true, false);
    boardRoot.getWorldPosition(boardStart);
    planeNormal.set(0, 1, 0).transformDirection(placement.group.matrixWorld);
    dragPlane.setFromNormalAndCoplanarPoint(planeNormal, boardStart);
    raycaster.setFromXRController(slot.ctrl);
    if (!raycaster.ray.intersectPlane(dragPlane, dragStart)) return;
    dragSlot = slot;
    interaction.clearSelection();
  }

  function updateRayDrag() {
    if (!dragSlot) return;
    raycaster.setFromXRController(dragSlot.ctrl);
    if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return;
    targetWorld.copy(boardStart).add(dragPoint).sub(dragStart);
    applyClampedBoardOffset(targetWorld);
  }

  function endRayDrag(slot = null) {
    if (!slot || dragSlot === slot) dragSlot = null;
  }

  function handleSelect(slot) {
    raycaster.setFromXRController(slot.ctrl);
    const panelHit = questPanel.hitTest(raycaster);
    const sqHit = placement.state.phase === 'playing' && !questPanel.modalOpen
      ? interaction.squareFromController(slot.ctrl)
      : null;

    if (panelHit?.buttonId && (!sqHit || panelHit.distance <= sqHit.distance)) {
      questPanel.activateButton(panelHit.buttonId);
      return;
    }
    if (questPanel.modalOpen) return;
    if (placement.state.phase === 'placing') {
      placement.requestPlace();
      return;
    }
    if (!animator.busy && sqHit) {
      interaction.pick('xr', undefined, undefined, slot.ctrl);
    }
  }

  function handleButtonPress(slot, buttonIndex) {
    const handedness = slot.inputSource?.handedness;
    const isLeft = handedness === 'left';
    const modal = questPanel.modalType;

    // Thumbstick click resets board transform
    if (buttonIndex === 3) {
      if (placement.state.phase === 'playing' && !modal) {
        manipulation.resetTransform();
        hud.flashStatus('Board transform reset');
      }
      return;
    }

    // Face button A (right) / X (left)
    if (buttonIndex === 4) {
      if (isLeft) {
        if (modal === 'promotion') {
          questPanel.activateButton('promo:b');
        } else if (placement.state.phase === 'playing') {
          questPanel.closeModal();
          placement.reset();
        }
      } else {
        if (modal === 'promotion') questPanel.activateButton('promo:q');
        else if (modal === 'resign') questPanel.activateButton('resign:confirm');
        else if (modal === 'result') questPanel.activateButton('game:new');
        else if (placement.state.phase === 'playing' && game.status().over) onNewGame();
      }
      return;
    }

    // Face button B (right) / Y (left)
    if (buttonIndex === 5) {
      if (isLeft) {
        if (modal === 'promotion') {
          questPanel.activateButton('promo:n');
        } else if (placement.state.phase === 'playing') {
          if (game.status().over) {
            questPanel.closeModal();
            onNewGame();
          } else if (!modal) {
            questPanel.showResign();
          }
        }
      } else {
        if (modal === 'promotion') {
          questPanel.activateButton('promo:r');
        } else if (modal === 'resign' || modal === 'result') {
          questPanel.activateButton('modal:cancel');
        } else if (interaction.selectedSquare) {
          interaction.clearSelection();
        } else if (interaction.promotionPending) {
          onCancelPromotion();
        } else {
          questPanel.toggleHelp();
        }
      }
    }
  }

  function pollGamepad(slot, dt) {
    const gp = slot.inputSource?.gamepad;
    if (!gp) return;

    const buttons = gp.buttons ?? [];
    for (let i = 0; i < buttons.length; i++) {
      const pressed = Boolean(buttons[i]?.pressed);
      const prev = Boolean(slot.prevButtons[i]);
      slot.prevButtons[i] = pressed;
      if (pressed && !prev) handleButtonPress(slot, i);
    }

    if (placement.state.phase !== 'playing' || questPanel.modalOpen || animator.busy) return;
    const axes = gp.axes ?? [];
    const sx = axes[2] ?? 0;
    const sy = axes[3] ?? 0;
    if (Math.abs(sx) < STICK_DEADZONE && Math.abs(sy) < STICK_DEADZONE) return;

    const isLeft = slot.inputSource?.handedness === 'left';
    if (isLeft) {
      camera.getWorldQuaternion(camQuat);
      camForward.set(0, 0, -1).applyQuaternion(camQuat);
      camForward.y = 0;
      if (camForward.lengthSq() < 1e-4) camForward.set(0, 0, -1);
      else camForward.normalize();
      camRight.set(1, 0, 0).applyQuaternion(camQuat);
      camRight.y = 0;
      if (camRight.lengthSq() < 1e-4) camRight.set(1, 0, 0);
      else camRight.normalize();

      boardRoot.updateWorldMatrix(true, false);
      boardRoot.getWorldPosition(boardStart);
      const speed = 0.45 * dt;
      targetWorld.copy(boardStart);
      if (Math.abs(sx) >= STICK_DEADZONE) targetWorld.addScaledVector(camRight, sx * speed);
      if (Math.abs(sy) >= STICK_DEADZONE) targetWorld.addScaledVector(camForward, -sy * speed);
      applyClampedBoardOffset(targetWorld);
    } else {
      if (Math.abs(sx) >= STICK_DEADZONE) {
        boardRoot.rotation.y -= sx * dt * 1.8;
      }
      if (Math.abs(sy) >= STICK_DEADZONE) {
        setBoardScale(boardRoot.scale.x * Math.exp(-sy * dt * 1.1));
      }
    }
  }

  for (const slot of slots) {
    slot.ctrl.addEventListener('connected', (event) => {
      slot.connected = true;
      slot.inputSource = event.data ?? null;
      slot.prevButtons = [];
      slot.rayLine.visible = true;
    });
    slot.ctrl.addEventListener('disconnected', () => {
      slot.connected = false;
      slot.inputSource = null;
      slot.prevButtons = [];
      slot.rayLine.visible = false;
      slot.cursor.visible = false;
      endRayDrag(slot);
    });
    slot.ctrl.addEventListener('select', () => handleSelect(slot));
    slot.ctrl.addEventListener('squeezestart', () => beginRayDrag(slot));
    slot.ctrl.addEventListener('squeezeend', () => endRayDrag(slot));
  }

  function update(ts) {
    const dt = lastFrameTs === null ? 0.016 : Math.min(0.05, Math.max(0.001, (ts - lastFrameTs) / 1000));
    lastFrameTs = ts;

    questPanel.updatePose({
      camera,
      boardRoot,
      currentPhase: placement.state.phase
    });
    updateRayDrag();

    let hoveredSquare = null;
    let hoveredButton = null;

    for (const slot of slots) {
      if (!slot.connected) continue;
      pollGamepad(slot, dt);

      raycaster.setFromXRController(slot.ctrl);
      const panelHit = questPanel.hitTest(raycaster);
      const sqHit = placement.state.phase === 'playing' && !questPanel.modalOpen && !dragSlot
        ? interaction.squareFromController(slot.ctrl)
        : null;

      if (sqHit && (!panelHit || sqHit.distance < panelHit.distance)) {
        hoveredSquare = sqHit.square;
        slot.rayLine.scale.z = sqHit.distance;
        slot.cursor.position.copy(sqHit.point);
        slot.cursor.visible = true;
        slot.rayLine.visible = true;
        continue;
      }

      if (panelHit) {
        if (panelHit.buttonId) hoveredButton = panelHit.buttonId;
        slot.rayLine.scale.z = panelHit.distance;
        slot.cursor.position.copy(panelHit.point);
        slot.cursor.visible = true;
        slot.rayLine.visible = true;
        continue;
      }

      slot.rayLine.scale.z = DEFAULT_RAY_LEN;
      slot.cursor.visible = false;
      slot.rayLine.visible = true;
    }

    // Only clear hover state if controllers owned it, avoiding per-frame redraws
    // when Quest XRHand or gaze dwell is hovering a panel button or board square.
    if (hoveredButton !== null || ownedHoveredButton !== null) {
      questPanel.setHoveredButton(hoveredButton);
      ownedHoveredButton = hoveredButton;
    }
    if (hoveredSquare !== null || ownedHoveredSquare !== null) {
      hints.setHover?.(hoveredSquare);
      ownedHoveredSquare = hoveredSquare;
    }
  }

  function reset() {
    dragSlot = null;
    lastFrameTs = null;
    if (ownedHoveredSquare !== null) {
      hints.setHover?.(null);
      ownedHoveredSquare = null;
    }
    if (ownedHoveredButton !== null) {
      questPanel.setHoveredButton(null);
      ownedHoveredButton = null;
    }
    questPanel.hide();
    for (const slot of slots) {
      slot.cursor.visible = false;
      slot.prevButtons = [];
    }
  }

  return { update, reset, slots };
}
