// Native Meta Quest 3 WebXR hand tracking (XRHand, 25 joints per hand).
// Uses real 3D depth-tested joint spheres (1 InstancedMesh per hand) and shares
// the same HandPointer + HandCursor workflow as Android Chrome MediaPipe mode.
import * as THREE from 'three';
import { colRowToSquare } from '../core/squares.js';
import { localToSquare, SQUARE } from '../view/board.js';
import { createHandPointer } from '../input/hand-pointer.js';

const JOINT_NAMES = Object.freeze([
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
  'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
  'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
  'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip'
]);

const PINCH_ENTER_M = 0.028;
const PINCH_EXIT_M = 0.044;
const DEFAULT_RAY_LEN = 1.1;
const NEG_Z = new THREE.Vector3(0, 0, -1);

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
      pointer: createHandPointer({ dwellMs: 800, cooldownMs: 450 }),
      prevPanelPinch: false
    };
  });

  let enabled = false;
  let activeHand = null;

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
      slot.pointer.reset();
      slot.prevPanelPinch = false;
      if (activeHand === slot) {
        activeHand = null;
        handCursor?.hide();
        hints.setHover?.(null);
      }
    });
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (!enabled) reset();
    return enabled;
  }

  function reset() {
    activeHand = null;
    for (const slot of hands) {
      slot.jointsMesh.visible = false;
      slot.rayLine.visible = false;
      slot.pointer.reset();
      slot.prevPanelPinch = false;
    }
    handCursor?.hide();
    hints.setHover?.(null);
  }

  function handlePointerAction(slot, result) {
    const { action, from, to } = result;
    if (!action || animator.busy || game.status().over || isBlocked()) return;

    if (action === 'pinch-down' && to) {
      if (!interaction.selectedSquare && interaction.canSelectPiece?.(to)) {
        interaction.tapPiece(to);
        slot.pointer.beginGrab(to);
      } else {
        const piece = interaction.pieceAt?.(to);
        if (piece) interaction.tapPiece(to);
        else interaction.tapSquare(to);
      }
    } else if (action === 'drop' && from && to) {
      interaction.tapSquare(to);
    } else if (action === 'dwell' && to) {
      const piece = interaction.pieceAt?.(to);
      if (piece) interaction.tapPiece(to);
      else interaction.tapSquare(to);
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
      }

      slot.jointsMesh.count = count;
      slot.jointsMesh.instanceMatrix.needsUpdate = true;
      slot.jointsMesh.visible = count > 0;

      if (!hasThumb || !hasIndex || !hasWrist) {
        slot.rayLine.visible = false;
        slot.pointer.reset();
        continue;
      }

      const pinchDist = thumbPos.distanceTo(indexPos);
      const isPinching = slot.pointer.pinching ? pinchDist < PINCH_EXIT_M : pinchDist < PINCH_ENTER_M;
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
        if (isPinching && !slot.prevPanelPinch) {
          questPanel.activateButton(panelHit.buttonId);
        }
        slot.prevPanelPinch = isPinching;
        slot.pointer.reset();
        continue;
      }
      slot.prevPanelPinch = false;

      if (boardHit && !focusedSlot) {
        focusedSlot = slot;
        slot.rayLine.scale.z = boardHit.distance;
        boardRoot.worldToLocal(localPoint.copy(boardHit.point));
        const squarePos = localToSquare(localPoint.x, localPoint.z);
        const colFloat = localPoint.x / SQUARE + 4;
        const rowFloat = localPoint.z / SQUARE + 4;
        const square = squarePos ? colRowToSquare(squarePos.col, squarePos.row) : null;

        const result = slot.pointer.update({
          square,
          colFloat,
          rowFloat,
          pinchActive: isPinching,
          allowDwell: false,
          timestamp: ts
        });

        hints.setHover?.(result.square);
        handCursor?.show({
          localX: localPoint.x,
          localZ: localPoint.z,
          grabbing: result.grabbing,
          pinching: result.pinching,
          dwellProgress: result.dwellProgress,
          showOrb: true
        });
        handlePointerAction(slot, result);
      } else if (slot === activeHand) {
        slot.pointer.update({ square: null, pinchActive: isPinching, timestamp: ts });
      }
    }

    if (hoveredButton) questPanel?.setHoveredButton(hoveredButton);
    if (focusedSlot) {
      activeHand = focusedSlot;
    } else if (activeHand) {
      activeHand = null;
      handCursor?.hide();
      hints.setHover?.(null);
    }
  }

  return {
    update,
    setEnabled,
    reset,
    hands,
    get enabled() { return enabled; },
    get connected() { return hands.some((h) => h.connected); }
  };
}
