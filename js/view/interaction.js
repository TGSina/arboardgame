import * as THREE from 'three';
import { colRowToSquare } from '../core/squares.js';
import { localToSquare } from './board.js';
import { L, statusSentence } from '../ui/i18n.js';

export function createInteraction({ camera, getXRCamera, controller, content, game, hints, animator, hud, sound = null, onPromotionRequired, onStatus, onGameOver, onSelectionChange = null, selectionDebug = false }) {
  const { boardRoot, surface, boardView } = content;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const localPoint = new THREE.Vector3();
  let selectedSquare = null;
  let selectedPiece = null;
  let pendingPromotion = null;
  let showSelectionDebug = selectionDebug;

  function pieceAt(square) {
    return game.pieces().find((piece) => piece.square === square) ?? null;
  }

  function clearSelection({ playCancelSound = false } = {}) {
    const hadSelection = selectedSquare !== null || selectedPiece !== null;
    selectedSquare = null;
    selectedPiece = null;
    hints.clearTargets();
    hints.setSelected(null);
    boardView.setSelectedPiece?.(null);
    boardView.clearDragGhost?.();
    if (hadSelection) {
      if (playCancelSound) sound?.play('cancel');
      onSelectionChange?.(null);
    }
  }

  function selectPiece(piece) {
    selectedSquare = piece.square;
    selectedPiece = { id: piece.id, type: piece.type, color: piece.color, square: piece.square };
    hints.setSelected(piece.square);
    hints.setTargets(game.legalTargetsFrom(piece.square));
    boardView.setSelectedPiece?.(selectedPiece);
    sound?.play('select');
    onSelectionChange?.({ ...selectedPiece });
  }

  function isLegalTarget(square, fromSquare = selectedSquare) {
    if (!fromSquare || !square) return false;
    return game.legalMovesFrom(fromSquare).some((move) => move.to === square);
  }

  function snapshotPieces() {
    const snapshot = new Map();
    for (const piece of game.pieces()) {
      const instance = boardView.getPieceInstance(piece.id);
      if (!instance) continue;
      snapshot.set(piece.id, {
        type: piece.type,
        color: piece.color,
        x: instance.position.x,
        y: instance.position.y,
        z: instance.position.z
      });
    }
    return snapshot;
  }

  function attemptMove(to, promotion) {
    if (!selectedSquare || animator.busy || pendingPromotion || game.status().over) return null;
    const candidates = game.legalMovesFrom(selectedSquare).filter((move) => move.to === to);
    if (candidates.length === 0) {
      hud.flashStatus(L('حرکت غیرمجاز', 'Illegal move'));
      return { ok: false, reason: 'illegal' };
    }

    if (candidates.some((move) => move.promotion) && !promotion) {
      pendingPromotion = { from: selectedSquare, to };
      boardView.clearDragGhost?.();
      onPromotionRequired?.(game.turn());
      return { ok: false, reason: 'promotion-required' };
    }

    const before = snapshotPieces();
    const result = game.tryMove(selectedSquare, to, promotion);
    if (!result.ok) {
      hud.flashStatus(
        result.reason === 'promotion-required'
          ? L('مهره ترفیع را انتخاب کنید', 'Choose a promotion piece')
          : L('حرکت غیرمجاز', 'Illegal move')
      );
      return result;
    }

    clearSelection();
    hints.setLastMove(result.move);
    boardView.syncFrom(game);
    animator.start(result.move, before);
    hints.setCheckedKing?.(result.status.inCheck ? game.kingSquare(result.status.inCheck) : null);
    hud.setCheck?.(result.status.state === 'check');
    if (result.move.capturedId) sound?.play('capture');
    else sound?.play('move');
    if (result.status.state === 'check') sound?.play('check');
    if (result.status.over) sound?.play('game-over');
    if (onStatus) onStatus(result.status, result.move.san);
    else hud.setStatus(statusSentence(result.status, result.move.san));
    if (result.status.over) onGameOver?.(result.status);
    return result;
  }

  function tapPiece(square) {
    if (animator.busy || pendingPromotion || game.status().over) return false;
    const piece = pieceAt(square);
    if (!piece) return false;

    if (!selectedSquare) {
      if (piece.color !== game.turn()) return false;
      selectPiece(piece);
      return true;
    }

    if (piece.square === selectedSquare) {
      clearSelection();
      return true;
    }

    if (piece.color === game.turn()) {
      selectPiece(piece);
      return true;
    }

    return attemptMove(piece.square);
  }

  function tapSquare(square) {
    if (animator.busy || pendingPromotion || game.status().over) return null;
    if (!selectedSquare) {
      const piece = pieceAt(square);
      if (piece?.color === game.turn()) selectPiece(piece);
      return null;
    }
    if (square === selectedSquare) {
      clearSelection();
      return null;
    }
    return attemptMove(square);
  }

  function choosePromotion(piece) {
    if (!pendingPromotion || animator.busy) return null;
    selectedSquare = pendingPromotion.from;
    const fromPiece = pieceAt(pendingPromotion.from);
    selectedPiece = fromPiece ? { id: fromPiece.id, type: fromPiece.type, color: fromPiece.color, square: fromPiece.square } : null;
    const { to } = pendingPromotion;
    pendingPromotion = null;
    return attemptMove(to, piece);
  }

  function cancelPromotion() {
    if (!pendingPromotion) return false;
    pendingPromotion = null;
    clearSelection();
    return true;
  }

  function squareFromController(xrController = controller) {
    if (!xrController) return null;
    raycaster.setFromXRController(xrController);
    const surfaceHit = raycaster.intersectObject(surface, false)[0];
    if (!surfaceHit) return null;
    boardRoot.worldToLocal(localPoint.copy(surfaceHit.point));
    const square = localToSquare(localPoint.x, localPoint.z);
    if (!square) return null;
    return {
      square: colRowToSquare(square.col, square.row),
      point: surfaceHit.point,
      distance: surfaceHit.distance
    };
  }

  function pick(kind, x, y, xrController = controller) {
    if (animator.busy || pendingPromotion || game.status().over) return;
    let squareName;
    if (kind === 'xr') {
      const hit = squareFromController(xrController);
      if (!hit) return;
      squareName = hit.square;
    } else {
      ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
      const xrCamera = getXRCamera?.();
      const viewCamera = xrCamera?.cameras?.[0] ?? camera;
      raycaster.setFromCamera(ndc, viewCamera);

      const surfaceHit = raycaster.intersectObject(surface, false)[0];
      if (!surfaceHit) return;
      boardRoot.worldToLocal(localPoint.copy(surfaceHit.point));
      const square = localToSquare(localPoint.x, localPoint.z);
      if (!square) return;
      squareName = colRowToSquare(square.col, square.row);
    }

    const piece = pieceAt(squareName);
    if (showSelectionDebug) {
      hud.log?.(`tap ${squareName}${piece ? ` (${piece.color} ${piece.type})` : ' (empty)'}`);
    }
    if (piece) tapPiece(squareName);
    else tapSquare(squareName);
  }

  return {
    pick,
    squareFromController,
    tapPiece,
    tapSquare,
    pieceAt,
    canSelectPiece(square) {
      const piece = pieceAt(square);
      return Boolean(piece && piece.color === game.turn());
    },
    isLegalTarget,
    setDragGhost(piece, localX, localZ, opts) {
      if (!piece) {
        boardView.clearDragGhost?.();
        return;
      }
      boardView.setDragGhost?.(piece.type, piece.color, localX, localZ, opts);
    },
    clearDragGhost() {
      boardView.clearDragGhost?.();
    },
    choosePromotion,
    cancelPromotion,
    clearSelection,
    setSelectionDebug(on) {
      showSelectionDebug = on;
      hints.setSelectionDebug?.(on);
    },
    get selectedSquare() { return selectedSquare; },
    get selectedPiece() { return selectedPiece ? { ...selectedPiece } : null; },
    get promotionPending() { return pendingPromotion !== null; },
    get busy() { return animator.busy || pendingPromotion !== null; }
  };
}
