import * as THREE from 'three';
import { SQUARE, SURFACE_Y } from './board.js';
import {
  applyPieceMaterialsTheme,
  createPieceGeometry,
  createPieceMaterials,
  OUTLINE_SCALE,
  PIECE_TYPES
} from './pieces.js';
import { DEFAULT_THEME, resolveTheme } from '../theme/themes.js';

const COLORS = ['white', 'black'];
const MAX_PIECES_PER_BATCH = 64;
const MAX_PIECES = 32;

function createContactShadowTexture() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext?.('2d');
  if (!g || typeof g.createRadialGradient !== 'function') return null;
  const r = g.createRadialGradient(64, 64, 8, 64, 64, 60);
  r.addColorStop(0, 'rgba(18, 12, 26, .48)');
  r.addColorStop(0.55, 'rgba(18, 12, 26, .22)');
  r.addColorStop(1, 'rgba(18, 12, 26, 0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class BoardView {
  constructor(game, { onChange = null, theme = DEFAULT_THEME } = {}) {
    this.root = new THREE.Group();
    this.root.name = 'pieces';
    this.onChange = onChange;
    this.sceneTheme = typeof theme === 'string' ? resolveTheme(theme).scene : theme;
    this.batches = new Map();
    this.pieceInstances = new Map();
    this.modelGeometries = null;
    this.currentGame = game;
    this.modelDebug = new THREE.Group();
    this.modelDebug.name = 'model-bounds-and-pivots';
    this.modelDebug.visible = false;
    this.modelDebugPivots = new Map();
    this.transform = new THREE.Object3D();
    this.pickIds = [];
    this.pickMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.019, 0.021, 0.075, 8),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
      MAX_PIECES
    );
    this.pickMesh.name = 'piece-pickers';
    this.pickMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pickMesh.frustumCulled = false;
    this.pickMesh.visible = false;
    this.pickMesh.count = 0;
    this.root.add(this.pickMesh);

    const shadowTex = createContactShadowTexture();
    this.shadowMesh = shadowTex
      ? new THREE.InstancedMesh(
          new THREE.PlaneGeometry(SQUARE * 0.92, SQUARE * 0.92).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
          MAX_PIECES
        )
      : null;
    if (this.shadowMesh) {
      this.shadowMesh.name = 'piece-contact-shadows';
      this.shadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.shadowMesh.frustumCulled = false;
      this.shadowMesh.count = 0;
      this.root.add(this.shadowMesh);
    }

    this.captureGhost = new THREE.Mesh(
      createPieceGeometry('p'),
      new THREE.MeshStandardMaterial({ color: this.sceneTheme.whitePiece, transparent: true, depthWrite: false, roughness: 0.36 })
    );
    this.captureGhost.name = 'capture-animation';
    this.captureGhost.visible = false;
    this.root.add(this.captureGhost);

    this.promotionGhost = new THREE.Mesh(
      createPieceGeometry('p'),
      new THREE.MeshStandardMaterial({ color: this.sceneTheme.whitePiece, transparent: true, depthWrite: false, roughness: 0.36 })
    );
    this.promotionGhost.name = 'promotion-animation';
    this.promotionGhost.visible = false;
    this.root.add(this.promotionGhost);

    // Always-on 3D selection highlight overlay on the active piece (never casts shadows).
    this.selectedPieceId = null;
    this.selectedPieceOverlay = new THREE.Mesh(
      createPieceGeometry('p'),
      new THREE.MeshStandardMaterial({
        color: this.sceneTheme.selectedHint ?? 0xffc23d,
        emissive: this.sceneTheme.selectedHint ?? 0xffc23d,
        emissiveIntensity: 0.72,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        roughness: 0.25
      })
    );
    this.selectedPieceOverlay.name = 'selected-piece-highlight';
    this.selectedPieceOverlay.castShadow = false;
    this.selectedPieceOverlay.receiveShadow = false;
    this.selectedPieceOverlay.visible = false;
    this.root.add(this.selectedPieceOverlay);

    // Lifted translucent piece preview rendered while dragging a pinched piece.
    this.dragGhostValidColor = 0x22c472;
    this.dragGhostInvalidColor = this.sceneTheme.captureHint ?? 0xef5a3c;
    this.dragGhost = new THREE.Mesh(
      createPieceGeometry('p'),
      new THREE.MeshStandardMaterial({
        color: this.dragGhostValidColor,
        emissive: this.dragGhostValidColor,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        roughness: 0.28
      })
    );
    this.dragGhost.name = 'pinch-drag-ghost';
    this.dragGhost.castShadow = false;
    this.dragGhost.receiveShadow = false;
    this.dragGhost.renderOrder = 990;
    this.dragGhost.visible = false;
    this.root.add(this.dragGhost);

    this.root.add(this.modelDebug);

    applyPieceMaterialsTheme(this.sceneTheme);
    for (const color of COLORS) {
      const materials = createPieceMaterials(color, this.sceneTheme);
      for (const type of PIECE_TYPES) {
        const key = `${color}-${type}`;
        const geometry = createPieceGeometry(type);
        const surface = new THREE.InstancedMesh(geometry, materials.surface, MAX_PIECES_PER_BATCH);
        const outline = new THREE.InstancedMesh(geometry, materials.outline, MAX_PIECES_PER_BATCH);
        const ids = [];

        surface.name = `pieces-${key}`;
        outline.name = `outlines-${key}`;
        surface.userData.pieceIds = ids;
        outline.userData.pieceIds = ids;
        surface.castShadow = true;
        surface.receiveShadow = true;
        surface.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        outline.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        surface.frustumCulled = false;
        outline.frustumCulled = false;
        surface.count = 0;
        outline.count = 0;
        this.root.add(surface, outline);
        this.batches.set(key, { color, type, ids, surface, outline });
      }
    }

    this.syncFrom(game);
  }

  setTheme(themeOrId) {
    this.sceneTheme = typeof themeOrId === 'string' ? resolveTheme(themeOrId).scene : themeOrId;
    applyPieceMaterialsTheme(this.sceneTheme);
    const selHex = this.sceneTheme.selectedHint ?? 0xffc23d;
    this.selectedPieceOverlay.material.color.setHex(selHex);
    this.selectedPieceOverlay.material.emissive.setHex(selHex);
    this.dragGhostInvalidColor = this.sceneTheme.captureHint ?? 0xef5a3c;
    this.onChange?.();
  }

  #setShadowPose(index, x, y, z, scale = 1) {
    if (!this.shadowMesh) return;
    const heightFactor = Math.max(0.35, 1 - Math.max(0, y - SURFACE_Y) / 0.08);
    this.transform.position.set(x, SURFACE_Y + 0.00025, z);
    this.transform.rotation.set(0, 0, 0);
    this.transform.scale.setScalar(scale * heightFactor);
    this.transform.updateMatrix();
    this.shadowMesh.setMatrixAt(index, this.transform.matrix);
  }

  syncFrom(game) {
    this.currentGame = game;
    this.selectedPieceId = null;
    this.selectedPieceOverlay.visible = false;
    this.pieceInstances.clear();
    this.pickIds.length = 0;
    this.pickMesh.count = 0;
    if (this.shadowMesh) this.shadowMesh.count = 0;
    for (const batch of this.batches.values()) {
      batch.ids.length = 0;
      batch.surface.count = 0;
      batch.outline.count = 0;
    }

    for (const piece of game.pieces()) {
      const batch = this.batches.get(`${piece.color}-${piece.type}`);
      if (!batch) throw new Error(`Unsupported piece in game state: ${piece.color} ${piece.type}`);
      if (batch.surface.count >= MAX_PIECES_PER_BATCH) {
        throw new Error(`Too many ${piece.color} ${piece.type} pieces to render`);
      }

      const instanceId = batch.surface.count++;
      batch.outline.count++;
      const pickInstanceId = this.pickMesh.count++;
      const shadowInstanceId = this.shadowMesh ? this.shadowMesh.count++ : -1;
      batch.ids[instanceId] = piece.id;
      this.pickIds[pickInstanceId] = piece.id;

      this.transform.position.set(
        (piece.col - 3.5) * SQUARE,
        SURFACE_Y,
        (piece.row - 3.5) * SQUARE
      );
      this.transform.rotation.set(0, piece.type === 'n' && piece.color === 'black' ? Math.PI : 0, 0);
      this.transform.scale.setScalar(1);
      this.transform.updateMatrix();
      batch.surface.setMatrixAt(instanceId, this.transform.matrix);
      const position = this.transform.position.clone();
      const rotationY = this.transform.rotation.y;

      this.transform.scale.setScalar(OUTLINE_SCALE);
      this.transform.updateMatrix();
      batch.outline.setMatrixAt(instanceId, this.transform.matrix);

      if (shadowInstanceId >= 0) {
        this.#setShadowPose(shadowInstanceId, position.x, position.y, position.z, 1);
      }

      this.transform.position.copy(position);
      this.transform.position.y += 0.0375;
      this.transform.rotation.set(0, 0, 0);
      this.transform.scale.setScalar(1);
      this.transform.updateMatrix();
      this.pickMesh.setMatrixAt(pickInstanceId, this.transform.matrix);

      this.pieceInstances.set(piece.id, {
        batch, instanceId, pickInstanceId, shadowInstanceId, type: piece.type, color: piece.color,
        position, rotationY
      });
    }

    for (const batch of this.batches.values()) {
      batch.surface.userData.pieceIds = batch.ids;
      batch.outline.userData.pieceIds = batch.ids;
      batch.surface.instanceMatrix.needsUpdate = true;
      batch.outline.instanceMatrix.needsUpdate = true;
    }
    this.pickMesh.instanceMatrix.needsUpdate = true;
    if (this.shadowMesh) this.shadowMesh.instanceMatrix.needsUpdate = true;
    if (this.modelDebug.visible) this.#updateModelDebug();
    this.onChange?.();
  }

  getPieceInstance(id) {
    return this.pieceInstances.get(id) ?? null;
  }

  setModelGeometries(geometries) {
    for (const type of PIECE_TYPES) {
      if (!geometries[type]) throw new Error(`Missing model geometry for piece type: ${type}`);
    }
    this.modelGeometries = geometries;
    for (const batch of this.batches.values()) {
      batch.surface.geometry = geometries[batch.type];
      batch.outline.geometry = geometries[batch.type];
    }
    this.captureGhost.geometry = geometries.p;
    this.promotionGhost.geometry = geometries.p;
    const selectedInst = this.selectedPieceId ? this.pieceInstances.get(this.selectedPieceId) : null;
    this.selectedPieceOverlay.geometry = selectedInst ? geometries[selectedInst.type] : geometries.p;
    this.dragGhost.geometry = geometries.p;
    if (this.modelDebug.visible) this.#updateModelDebug();
    this.onChange?.();
  }

  setOutlinesVisible(visible) {
    for (const batch of this.batches.values()) {
      batch.outline.visible = visible;
    }
  }

  setModelDebugVisible(visible) {
    this.modelDebug.visible = visible;
    if (visible) this.#updateModelDebug();
    else this.#clearModelDebug();
  }

  getPieceIdAtPick(instanceId) {
    return this.pickIds[instanceId] ?? null;
  }

  setPiecePose(id, x, y, z, rotationY, scale = 1) {
    const piece = this.pieceInstances.get(id);
    if (!piece) return false;

    piece.position.set(x, y, z);
    piece.rotationY = rotationY;
    const debugPivot = this.modelDebugPivots.get(id);
    if (debugPivot) {
      debugPivot.position.copy(piece.position);
      debugPivot.rotation.y = rotationY;
      debugPivot.scale.setScalar(scale);
    }
    this.transform.position.copy(piece.position);
    this.transform.rotation.set(0, rotationY, 0);
    this.transform.scale.setScalar(scale);
    this.transform.updateMatrix();
    piece.batch.surface.setMatrixAt(piece.instanceId, this.transform.matrix);

    this.transform.scale.setScalar(scale * OUTLINE_SCALE);
    this.transform.updateMatrix();
    piece.batch.outline.setMatrixAt(piece.instanceId, this.transform.matrix);
    piece.batch.surface.instanceMatrix.needsUpdate = true;
    piece.batch.outline.instanceMatrix.needsUpdate = true;

    if (this.shadowMesh && piece.shadowInstanceId >= 0) {
      this.#setShadowPose(piece.shadowInstanceId, x, y, z, scale);
      this.shadowMesh.instanceMatrix.needsUpdate = true;
    }

    this.transform.position.set(x, y + 0.0375, z);
    this.transform.rotation.set(0, 0, 0);
    this.transform.scale.setScalar(1);
    this.transform.updateMatrix();
    this.pickMesh.setMatrixAt(piece.pickInstanceId, this.transform.matrix);
    this.pickMesh.instanceMatrix.needsUpdate = true;
    this.onChange?.();
    return true;
  }

  showCaptureGhost(type, color, x, y, z) {
    this.captureGhost.geometry = this.modelGeometries?.[type] ?? createPieceGeometry(type);
    this.captureGhost.material.color.setHex(
      color === 'white' ? this.sceneTheme.whitePiece : this.sceneTheme.blackPiece
    );
    this.captureGhost.material.opacity = 1;
    this.captureGhost.position.set(x, y, z);
    this.captureGhost.scale.setScalar(1);
    this.captureGhost.visible = true;
  }

  setCaptureGhostProgress(progress) {
    const scale = 1 - progress;
    this.captureGhost.scale.setScalar(scale);
    this.captureGhost.material.opacity = scale;
    if (progress >= 1) this.captureGhost.visible = false;
  }

  showPromotionGhost(type, color, x, y, z) {
    this.promotionGhost.geometry = this.modelGeometries?.[type] ?? createPieceGeometry(type);
    this.promotionGhost.material.color.setHex(
      color === 'white' ? this.sceneTheme.whitePiece : this.sceneTheme.blackPiece
    );
    this.promotionGhost.material.opacity = 1;
    this.promotionGhost.position.set(x, y, z);
    this.promotionGhost.scale.setScalar(1);
    this.promotionGhost.visible = true;
  }

  setSelectedPiece(piece) {
    if (this.selectedPieceId && (!piece || piece.id !== this.selectedPieceId)) {
      const prev = this.pieceInstances.get(this.selectedPieceId);
      if (prev) {
        this.setPiecePose(this.selectedPieceId, prev.position.x, SURFACE_Y, prev.position.z, prev.rotationY, 1);
      }
      this.selectedPieceId = null;
      this.selectedPieceOverlay.visible = false;
    }
    if (!piece?.id) return;
    const inst = this.pieceInstances.get(piece.id);
    if (!inst) return;
    this.selectedPieceId = piece.id;
    const liftedY = SURFACE_Y + 0.012;
    this.setPiecePose(piece.id, inst.position.x, liftedY, inst.position.z, inst.rotationY, 1.04);
    this.selectedPieceOverlay.geometry = this.modelGeometries?.[inst.type] ?? createPieceGeometry(inst.type);
    this.selectedPieceOverlay.position.set(inst.position.x, liftedY, inst.position.z);
    this.selectedPieceOverlay.rotation.set(0, inst.rotationY, 0);
    this.selectedPieceOverlay.scale.setScalar(1.09);
    this.selectedPieceOverlay.visible = true;
  }

  /** Shows a lifted translucent 3D piece preview while pinch-dragging (no shadow updates). */
  setDragGhost(type, color, localX, localZ, { valid = true, neutral = false } = {}) {
    if (!type || !Number.isFinite(localX) || !Number.isFinite(localZ)) {
      this.clearDragGhost();
      return;
    }
    this.dragGhost.geometry = this.modelGeometries?.[type] ?? createPieceGeometry(type);
    const hex = neutral
      ? (this.sceneTheme.selectedHint ?? 0xffc23d)
      : valid
        ? this.dragGhostValidColor
        : this.dragGhostInvalidColor;
    this.dragGhost.material.color.setHex(hex);
    this.dragGhost.material.emissive.setHex(hex);
    this.dragGhost.position.set(localX, SURFACE_Y + 0.045, localZ);
    this.dragGhost.rotation.set(0, type === 'n' && color === 'black' ? Math.PI : 0, 0);
    this.dragGhost.scale.setScalar(1.06);
    this.dragGhost.visible = true;
  }

  clearDragGhost() {
    this.dragGhost.visible = false;
  }

  setPromotionGhostPose(x, y, z, progress) {
    const scale = progress < 0.8 ? 1 : 1 - (progress - 0.8) / 0.2;
    this.promotionGhost.position.set(x, y, z);
    this.promotionGhost.scale.setScalar(scale);
    this.promotionGhost.material.opacity = scale;
    if (progress >= 1) this.promotionGhost.visible = false;
  }

  #clearModelDebug() {
    for (const child of this.modelDebug.children) {
      child.traverse((object) => {
        object.geometry?.dispose();
        if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
        else object.material?.dispose();
      });
    }
    this.modelDebug.clear();
    this.modelDebugPivots.clear();
  }

  #updateModelDebug() {
    this.#clearModelDebug();

    for (const piece of this.currentGame.pieces()) {
      const instance = this.pieceInstances.get(piece.id);
      if (!instance) continue;
      const geometry = instance.batch.surface.geometry;
      geometry.computeBoundingBox();
      const pivot = new THREE.Group();
      pivot.position.copy(instance.position);
      pivot.rotation.y = instance.rotationY;
      pivot.add(new THREE.Box3Helper(geometry.boundingBox.clone(), 0xffc857));
      pivot.add(new THREE.AxesHelper(0.02));
      this.modelDebug.add(pivot);
      this.modelDebugPivots.set(piece.id, pivot);
    }
  }
}
