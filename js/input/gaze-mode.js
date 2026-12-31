// Hands-free gaze-reticle dwell selection (fallback for low-FPS phones, Quest,
// and the input foundation for Stereo AR / VR Box headsets).
import * as THREE from 'three';
import { colRowToSquare } from '../core/squares.js';
import { localToSquare, SQUARE } from '../view/board.js';
import { createHandPointer } from './hand-pointer.js';

const CENTER_NDC = new THREE.Vector2(0, 0);

export function createGazeMode({
  camera,
  getXRCamera,
  content,
  placement,
  interaction,
  hints,
  handCursor,
  reticleEl = null,
  animator,
  game,
  questPanel = null,
  isBlocked = () => false,
  dwellMs = 800
}) {
  const { boardRoot, surface } = content;
  const raycaster = new THREE.Raycaster();
  const localPoint = new THREE.Vector3();
  const pointer = createHandPointer({ dwellMs, cooldownMs: 550 });
  let enabled = false;
  let lastPanelButton = null;
  let panelDwellStart = 0;

  function syncReticle(visible) {
    if (reticleEl) reticleEl.hidden = !visible;
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    if (!enabled) reset();
    else syncReticle(true);
    return enabled;
  }

  function clearBoardHover() {
    pointer.reset();
    handCursor?.hide();
    hints.setHover?.(null);
  }

  function reset() {
    clearBoardHover();
    if (lastPanelButton !== null) {
      lastPanelButton = null;
      questPanel?.setHoveredButton(null);
    }
    panelDwellStart = 0;
    syncReticle(false);
  }

  function update(ts) {
    if (!enabled) return;
    const xrCam = getXRCamera?.();
    const viewCam = xrCam?.cameras?.[0] ?? camera;
    raycaster.setFromCamera(CENTER_NDC, viewCam);
    syncReticle(true);

    if (questPanel && questPanel.root?.visible) {
      const panelHit = questPanel.hitTest(raycaster);
      if (panelHit?.buttonId) {
        questPanel.setHoveredButton(panelHit.buttonId);
        if (lastPanelButton !== panelHit.buttonId) {
          lastPanelButton = panelHit.buttonId;
          panelDwellStart = ts;
        } else if (ts - panelDwellStart >= dwellMs) {
          questPanel.activateButton(panelHit.buttonId);
          panelDwellStart = ts + 1000;
        }
        handCursor?.hide();
        hints.setHover?.(null);
        return;
      }
      if (lastPanelButton !== null) {
        lastPanelButton = null;
        questPanel.setHoveredButton(null);
      }
    }

    if (placement.state.phase !== 'playing' || isBlocked() || animator.busy || game.status().over) {
      pointer.reset();
      handCursor?.hide();
      return;
    }

    const hit = raycaster.intersectObject(surface, false)[0];
    if (!hit) {
      pointer.update({ square: null, allowDwell: false, timestamp: ts });
      handCursor?.hide();
      hints.setHover?.(null);
      return;
    }

    boardRoot.worldToLocal(localPoint.copy(hit.point));
    const sq = localToSquare(localPoint.x, localPoint.z);
    const square = sq ? colRowToSquare(sq.col, sq.row) : null;
    const colFloat = localPoint.x / SQUARE + 4;
    const rowFloat = localPoint.z / SQUARE + 4;

    const result = pointer.update({
      square,
      colFloat,
      rowFloat,
      pinchActive: false,
      allowDwell: true,
      timestamp: ts
    });

    hints.setHover?.(result.square);
    handCursor?.show({
      localX: localPoint.x,
      localZ: localPoint.z,
      dwellProgress: result.dwellProgress,
      showOrb: false
    });

    if (result.action === 'dwell' && result.to) {
      const piece = interaction.pieceAt?.(result.to);
      if (piece) interaction.tapPiece(result.to);
      else interaction.tapSquare(result.to);
    }
  }

  return {
    update,
    setEnabled,
    clearBoardHover,
    reset,
    get enabled() { return enabled; }
  };
}
