// Native Meta Quest 3 WebXR hand tracking (XRHand, 25 joints per hand).
// Uses real 3D depth-tested joint spheres (1 InstancedMesh per hand), hand-size-normalized
// pinch thresholds, dropout hold, panel-hover ownership, pointing dwell, and HandCursor.
import * as THREE from 'three';
import { colRowToSquare } from '../core/squares.js';
import { localToSquare, SQUARE } from '../view/board.js';
import { createHandPointer, DROPOUT_HOLD_MS } from '../input/hand-pointer.js';

const JOINT_NAMES = Object.freeze([
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
  'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
  'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
  'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip'
]);

const DEFAULT_PALM_SPAN_M = 0.085;
const DEFAULT_RAY_LEN = 1.1;
const MISS_FLASH_MS = 280;
const NEG_Z = new THREE.Vector3(0, 0, -1);

function normalizedPinchThresholds(palmSpan) {
  const span = Number.isFinite(palmSpan) && palmSpan > 0.03 ? palmSpan : DEFAULT_PALM_SPAN_M;
  return {
    enter: THREE.MathUtils.clamp(span * 0.36, 0.024, 0.042),
    exit: THREE.MathUtils.clamp(span * 0.54, 0.038, 0.062)
  };
}

export function createQuestHands({
  app,
  content,
  placement,
  interaction,
  hints,
  handCursor,
  questPanel,
  animator,
  game,
  isBlocked = () => false,
  log = () => {}
}) {
  const { scene, renderer } = app;
  const { boardRoot, surface } = content;

  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const thumbPos = new THREE.Vector3();
  const indexPos = new THREE.Vector3();
  const wristPos = new THREE.Vector3();
  const middleMcpPos = new THREE.Vector3();
  const middleTipPos = new THREE.Vector3();
  const ringTipPos = new THREE.Vector3();
  const rayDir = new THREE.Vector3();
  const localPoint = new THREE.Vector3();
  const dummy = new THREE.Object3D();

  const jointGeo = new THREE.SphereGeometry(0.007, 8, 6);
  const jointMat = new THREE.MeshBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.9 });
  const rayGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -1)
  ]);

  const hands = [0, 1].map((index) => {
    const xrHand = renderer.xr.getHand(index);
    const jointsMesh = new THREE.InstancedMesh(jointGeo, jointMat, JOINT_NAMES.length);
    jointsMesh.count = 0;
    jointsMesh.frustumCulled = false;
    jointsMesh.visible = false;

    const rayLine = new THREE.Line(
      rayGeo,
      new THREE.LineBasicMaterial({ color: 0xffc23d, transparent: true, opacity: 0.85 })
    );
    rayLine.visible = false;
    scene.add(xrHand, jointsMesh, rayLine);

    return {
      index,
      xrHand,
      jointsMesh,
      rayLine,
      inputSource: null,
      connected: false,
      pointer: createHandPointer({ dwellMs: 900, dwellGraceMs: 320, cooldownMs: 450 }),
      prevPanelPinch: false,
      lastSeenAt: -Infinity,
      holdingDropout: false,
      lastRatio: Infinity,
      lastPinchEnter: 0.031,
      lastPinchExit: 0.046,
      lastSurfaceHit: false,
      lastDwellProgress: 0,
      grabbedPiece: null,
      missUntil: 0
    };
  });

  let enabled = false;
  let activator = 'pinch'; // 'pinch' | 'index'
  let activeHand = null;
  let lastHoveredButton = null;

  function clearSlotGrab(slot, { cancelSelection = false, playCancelSound = false } = {}) {
    const hadGrab = slot.grabbedPiece !== null;
    slot.grabbedPiece = null;
    interaction.clearDragGhost?.();
    if (cancelSelection && hadGrab) {
      interaction.clearSelection?.({ playCancelSound });
    }
  }

  function canDwellOnSquare(square) {
    if (!square || animator.busy) return false;
    const sel = interaction.selectedSquare;
    if (!sel) return Boolean(interaction.canSelectPiece?.(square));
    if (square === sel) return false;
    return Boolean(interaction.isLegalTarget?.(square) || interaction.canSelectPiece?.(square));
  }

  for (const slot of hands) {
    slot.xrHand.addEventListener('connected', (event) => {
      slot.connected = true;
      slot.inputSource = event.data ?? null;
      log(`quest hand connected (${slot.inputSource?.handedness ?? slot.index})`);
    });
    slot.xrHand.addEventListener('disconnected', () => {
      slot.connected = false;
      slot.inputSource = null;
      slot.jointsMesh.visible = false;
      slot.rayLine.visible = false;
      clearSlotGrab(slot, { cancelSelection: true, playCancelSound: false });
      slot.pointer.reset();
      slot.prevPanelPinch = false;
      slot.lastSeenAt = -Infinity;
      slot.holdingDropout = false;
      if (activeHand === slot) {
        activeHand = null;
        handCursor?.hide();
        hints.setHover?.(null);
      }
      if (lastHoveredButton !== null) {
        lastHoveredButton = null;
        questPanel?.setHoveredButton(null);
      }
    });
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (!enabled) reset();
    return enabled;
  }

  function setActivator(nextMode) {
    const normalized = nextMode === 'index' ? 'index' : 'pinch';
    if (normalized === activator) return activator;
    activator = normalized;
    reset();
    log(`quest hand activator -> ${activator}`);
    return activator;
  }

  function reset() {
    activeHand = null;
    if (lastHoveredButton !== null) {
      lastHoveredButton = null;
      questPanel?.setHoveredButton(null);
    }
    for (const slot of hands) {
      slot.jointsMesh.visible = false;
      slot.rayLine.visible = false;
      clearSlotGrab(slot, { cancelSelection: true, playCancelSound: false });
      slot.pointer.reset();
      slot.prevPanelPinch = false;
      slot.lastSeenAt = -Infinity;
      slot.holdingDropout = false;
      slot.lastSurfaceHit = false;
      slot.lastDwellProgress = 0;
      slot.missUntil = 0;
    }
    handCursor?.hide();
    hints.setHover?.(null);
  }

  function handlePointerAction(slot, result, ts) {
    const { action, from, to } = result;
    if (!action || game.status().over || isBlocked()) return;
    if (animator.busy) {
      if (action === 'pinch-down') slot.pointer.deferPinchDown();
      else if (action === 'drop' || action === 'release-same') clearSlotGrab(slot, { cancelSelection: true, playCancelSound: false });
      return;
    }
    const isMiss = (beforeSel, ok) => (
      (!beforeSel && !ok)
      || (ok && typeof ok === 'object' && ok.ok === false && ok.reason !== 'promotion-required')
    );

    if (activator === 'pinch') {
      if (action === 'pinch-down' && to) {
        if (interaction.canSelectPiece?.(to)) {
          const piece = interaction.pieceAt?.(to);
          if (piece) {
            interaction.tapPiece(to);
            if (interaction.selectedSquare === to) {
              slot.grabbedPiece = { id: piece.id, type: piece.type, color: piece.color, square: to };
              slot.pointer.beginGrab(to);
              interaction.setDragGhost?.(slot.grabbedPiece, localPoint.x, localPoint.z, { neutral: true });
              log(`quest hand pinch grab ${to}`);
            }
          }
        } else {
          slot.missUntil = ts + MISS_FLASH_MS;
          log(`quest hand pinch miss ${to}`);
        }
      } else if (action === 'drop' && from) {
        if (!to || !slot.lastSurfaceHit) {
          clearSlotGrab(slot, { cancelSelection: true, playCancelSound: true });
          slot.missUntil = ts + MISS_FLASH_MS;
          log(`quest hand pinch drop off-board cancel ${from}`);
          return;
        }
        const ok = interaction.tapSquare(to);
        if (isMiss(from, ok)) {
          clearSlotGrab(slot, { cancelSelection: true, playCancelSound: true });
          slot.missUntil = ts + MISS_FLASH_MS;
          log(`quest hand pinch illegal drop cancel ${from}->${to}`);
        } else {
          slot.grabbedPiece = null;
          interaction.clearDragGhost?.();
          log(`quest hand drop ${from}->${to}`);
        }
      } else if (action === 'release-same' && from) {
        clearSlotGrab(slot, { cancelSelection: true, playCancelSound: true });
        log(`quest hand release-same cancel ${from}`);
      }
      return;
    }

    if (action === 'dwell' && to) {
      const piece = interaction.pieceAt?.(to);
      const beforeSel = interaction.selectedSquare;
      const ok = piece ? interaction.tapPiece(to) : interaction.tapSquare(to);
      if (isMiss(beforeSel, ok)) {
        slot.missUntil = ts + MISS_FLASH_MS;
        log(`quest hand index dwell miss ${to}`);
      } else {
        log(`quest hand index dwell ${to}`);
      }
    }
  }

  function update(ts, frame, refSpace) {
    if (!enabled || !frame || !refSpace) {
      for (const slot of hands) {
        slot.jointsMesh.visible = false;
        slot.rayLine.visible = false;
      }
      return;
    }

    let focusedSlot = null;
    let hoveredButton = null;

    for (const slot of hands) {
      const hand = slot.inputSource?.hand;
      if (!slot.connected || !hand) {
        slot.jointsMesh.visible = false;
        slot.rayLine.visible = false;
        continue;
      }

      let count = 0;
      let hasThumb = false;
      let hasIndex = false;
      let hasWrist = false;
      let hasMiddleMcp = false;
      let hasMiddleTip = false;
      let hasRingTip = false;

      for (const jointName of JOINT_NAMES) {
        const joint = hand.get?.(jointName);
        if (!joint) continue;
        const pose = frame.getJointPose?.(joint, refSpace);
        if (!pose) continue;
        const p = pose.transform.position;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(jointName.endsWith('-tip') ? 1.25 : 0.85);
        dummy.updateMatrix();
        slot.jointsMesh.setMatrixAt(count++, dummy.matrix);

        if (jointName === 'thumb-tip') { thumbPos.set(p.x, p.y, p.z); hasThumb = true; }
        else if (jointName === 'index-finger-tip') { indexPos.set(p.x, p.y, p.z); hasIndex = true; }
        else if (jointName === 'wrist') { wristPos.set(p.x, p.y, p.z); hasWrist = true; }
        else if (jointName === 'middle-finger-metacarpal') { middleMcpPos.set(p.x, p.y, p.z); hasMiddleMcp = true; }
        else if (jointName === 'middle-finger-tip') { middleTipPos.set(p.x, p.y, p.z); hasMiddleTip = true; }
        else if (jointName === 'ring-finger-tip') { ringTipPos.set(p.x, p.y, p.z); hasRingTip = true; }
      }

      slot.jointsMesh.count = count;
      slot.jointsMesh.instanceMatrix.needsUpdate = true;
      slot.jointsMesh.visible = count > 0;

      if (!hasThumb || !hasIndex || !hasWrist) {
        if (slot.lastSeenAt > -Infinity && ts - slot.lastSeenAt <= DROPOUT_HOLD_MS) {
          slot.holdingDropout = true;
          if (slot === activeHand) focusedSlot = slot;
          continue;
        }
        slot.holdingDropout = false;
        slot.prevPanelPinch = false;
        slot.lastSurfaceHit = false;
        slot.lastDwellProgress = 0;
        slot.rayLine.visible = false;
        clearSlotGrab(slot, { cancelSelection: true, playCancelSound: false });
        slot.pointer.reset();
        continue;
      }

      slot.lastSeenAt = ts;
      slot.holdingDropout = false;

      const palmSpan = hasMiddleMcp ? wristPos.distanceTo(middleMcpPos) : DEFAULT_PALM_SPAN_M;
      const { enter, exit } = normalizedPinchThresholds(palmSpan);
      const pinchDist = thumbPos.distanceTo(indexPos);
      slot.lastPinchEnter = enter;
      slot.lastPinchExit = exit;
      slot.lastRatio = pinchDist / Math.max(1e-4, palmSpan);
      const isPinching = slot.pointer.pinching ? pinchDist < exit : pinchDist < enter;

      const indexDist = indexPos.distanceTo(wristPos);
      const isPointing = !isPinching && (
        (!hasMiddleTip && !hasRingTip)
        || (
          (!hasMiddleTip || indexDist > middleTipPos.distanceTo(wristPos) * 1.08)
          && (!hasRingTip || indexDist > ringTipPos.distanceTo(wristPos) * 1.08)
        )
      );

      origin.copy(thumbPos).add(indexPos).multiplyScalar(0.5);
      rayDir.copy(origin).sub(wristPos);
      if (rayDir.lengthSq() < 1e-6) continue;
      rayDir.normalize();

      raycaster.set(origin, rayDir);
      slot.rayLine.position.copy(origin);
      slot.rayLine.quaternion.setFromUnitVectors(NEG_Z, rayDir);
      slot.rayLine.scale.z = DEFAULT_RAY_LEN;
      slot.rayLine.visible = true;

      const panelHit = questPanel?.hitTest(raycaster) ?? null;
      const canPlayBoard = placement.state.phase === 'playing' && !questPanel?.modalOpen && !isBlocked() && !animator.busy;
      const boardHit = canPlayBoard ? raycaster.intersectObject(surface, false)[0] ?? null : null;

      if (panelHit?.buttonId && (!boardHit || panelHit.distance <= boardHit.distance)) {
        hoveredButton = panelHit.buttonId;
        slot.rayLine.scale.z = panelHit.distance;
        clearSlotGrab(slot, { cancelSelection: true, playCancelSound: false });
        if (isPinching && !slot.prevPanelPinch) {
          questPanel.activateButton(panelHit.buttonId);
        }
        slot.prevPanelPinch = isPinching;
        slot.lastSurfaceHit = false;
        slot.lastDwellProgress = 0;
        slot.pointer.reset();
        continue;
      }
      slot.prevPanelPinch = false;

      if (boardHit && !focusedSlot) {
        focusedSlot = slot;
        slot.lastSurfaceHit = true;
        slot.rayLine.scale.z = boardHit.distance;
        boardRoot.worldToLocal(localPoint.copy(boardHit.point));
        const squarePos = localToSquare(localPoint.x, localPoint.z);
        const colFloat = localPoint.x / SQUARE + 4;
        const rowFloat = localPoint.z / SQUARE + 4;
        const square = squarePos ? colRowToSquare(squarePos.col, squarePos.row) : null;

        const isPinchMode = activator === 'pinch';
        const result = slot.pointer.update({
          square,
          colFloat,
          rowFloat,
          pinchActive: isPinchMode ? isPinching : false,
          allowDwell: !isPinchMode && isPointing && canDwellOnSquare(square),
          timestamp: ts
        });
        slot.lastDwellProgress = result.dwellProgress;
        if (isPinchMode && result.grabbing && slot.grabbedPiece) {
          const onOrigin = result.square === slot.grabbedPiece.square;
          const isLegal = !onOrigin && Boolean(interaction.isLegalTarget?.(result.square, slot.grabbedPiece.square));
          interaction.setDragGhost?.(slot.grabbedPiece, localPoint.x, localPoint.z, {
            neutral: onOrigin,
            valid: isLegal
          });
        }

        hints.setHover?.(result.square);
        handCursor?.show({
          localX: localPoint.x,
          localZ: localPoint.z,
          grabbing: isPinchMode && result.grabbing,
          pinching: isPinchMode && result.pinching,
          dwellProgress: isPinchMode ? 0 : result.dwellProgress,
          showOrb: true,
          miss: ts < slot.missUntil
        });
        handlePointerAction(slot, result, ts);
      } else if (slot === activeHand || slot.pointer.grabbing || slot.pointer.pinching || slot.pointer.pendingPinchDown) {
        slot.lastSurfaceHit = false;
        slot.lastDwellProgress = 0;
        if (slot.pointer.grabbing && !isPinching) {
          slot.pointer.cancelGrab();
          clearSlotGrab(slot, { cancelSelection: true, playCancelSound: true });
        }
        slot.pointer.update({ square: null, pinchActive: activator === 'pinch' ? isPinching : false, allowDwell: false, timestamp: ts });
      }
    }

    if (hoveredButton !== lastHoveredButton) {
      lastHoveredButton = hoveredButton;
      questPanel?.setHoveredButton(hoveredButton);
    }
    if (focusedSlot) {
      activeHand = focusedSlot;
    } else if (activeHand) {
      activeHand = null;
      handCursor?.hide();
      hints.setHover?.(null);
    }
  }

  function getSelectionTelemetry() {
    const slot = activeHand ?? hands[0];
    return {
      mode: 'quest-hand',
      activator,
      square: slot.pointer.hoverSquare,
      gesture: slot.pointer.pinching ? 'pinch' : '',
      ratio: slot.lastRatio,
      pinchEnter: slot.lastPinchEnter,
      pinchExit: slot.lastPinchExit,
      pinching: slot.pointer.pinching,
      grabbing: slot.pointer.grabbing,
      dwellProgress: slot.lastDwellProgress,
      surfaceHit: slot.lastSurfaceHit,
      holdingDropout: slot.holdingDropout,
      lastAction: slot.pointer.lastAction,
      lastTarget: slot.pointer.lastTarget
    };
  }

  return {
    update,
    setEnabled,
    setActivator,
    reset,
    getSelectionTelemetry,
    hands,
    get activator() { return activator; },
    get enabled() { return enabled; },
    get connected() { return hands.some((h) => h.connected); }
  };
}
