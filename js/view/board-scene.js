// Builds everything that lives under boardRoot: board model, game pieces, shadow catcher and light.
import * as THREE from 'three';
import { createBoard, FULL_SIZE, makeBoardTexture, THICK } from './board.js';
import { BoardView } from './board-view.js';
import { SCALE } from '../config.js';
import { DEFAULT_THEME, resolveTheme } from '../theme/themes.js';

export function createBoardScene({
  game,
  shadowMapSize = 1024,
  outlines = true,
  theme = DEFAULT_THEME,
  locale = 'en'
}) {
  let activeTheme = resolveTheme(theme);
  let activeLocale = locale;
  const boardRoot = new THREE.Group();

  const board = createBoard({ theme: activeTheme.scene, locale: activeLocale });
  boardRoot.add(board.group);

  let activeBoard = board.group;
  let hasModelBoard = false;
  let shadowDirty = true;
  const lastShadowMatrix = new Float32Array(16);
  let hasLastShadowMatrix = false;

  function markShadowDirty() {
    shadowDirty = true;
  }

  function consumeShadowDirty(animating = false) {
    if (shadowMapSize <= 0) {
      shadowDirty = false;
      return false;
    }
    boardRoot.updateWorldMatrix(true, false);
    const current = boardRoot.matrixWorld.elements;
    let moved = !hasLastShadowMatrix;
    if (!moved) {
      for (let i = 0; i < 16; i++) {
        if (Math.abs(current[i] - lastShadowMatrix[i]) > 1e-5) {
          moved = true;
          break;
        }
      }
    }
    if (moved) {
      lastShadowMatrix.set(current);
      hasLastShadowMatrix = true;
    }
    const dirty = shadowDirty || animating || moved;
    shadowDirty = false;
    return dirty;
  }

  function applyBoardTheme() {
    const sceneTheme = activeTheme.scene;
    const frame = activeBoard.getObjectByName('frame');
    if (frame?.isMesh && frame.material?.color) {
      frame.material.color.setHex(sceneTheme.frameColor);
      if ('roughness' in frame.material) frame.material.roughness = 0.48;
      if ('clearcoat' in frame.material) frame.material.clearcoat = 0.25;
      frame.material.needsUpdate = true;
    }
    if (board.surface.material?.map !== undefined) {
      const nextMap = makeBoardTexture(sceneTheme, activeLocale);
      if (hasModelBoard && !board.surface.geometry.getAttribute('uv')) {
        board.surface.geometry.dispose();
        board.surface.geometry = new THREE.PlaneGeometry(FULL_SIZE - 0.004, FULL_SIZE - 0.004).rotateX(-Math.PI / 2);
        board.surface.position.set(0, THICK + 0.0004, 0);
        board.surface.rotation.set(0, 0, 0);
        board.surface.scale.set(1, 1, 1);
      }
      board.surface.material.map?.dispose();
      board.surface.material.map = nextMap;
      if (board.surface.material.vertexColors) board.surface.material.vertexColors = false;
      board.surface.material.color?.setHex(0xffffff);
      board.surface.material.needsUpdate = true;
    }
    markShadowDirty();
  }

  function setBoardModel(modelBoard, modelSurface) {
    boardRoot.remove(activeBoard);
    if (activeBoard === board.group) {
      board.group.remove(board.surface);
      board.slab?.geometry.dispose();
      board.slab?.material.dispose();
    }
    const surfaceParent = modelSurface.parent;
    surfaceParent.remove(modelSurface);

    board.surface.geometry.dispose();
    board.surface.material.map?.dispose();
    board.surface.material.dispose();
    board.surface.geometry = modelSurface.geometry;
    board.surface.material = modelSurface.material;
    board.surface.position.copy(modelSurface.position);
    board.surface.rotation.copy(modelSurface.rotation);
    board.surface.scale.copy(modelSurface.scale);
    board.surface.castShadow = false;
    board.surface.receiveShadow = true;
    modelBoard.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
    });
    surfaceParent.add(board.surface);
    modelBoard.name = 'boardModel';
    activeBoard = modelBoard;
    hasModelBoard = true;
    boardRoot.add(modelBoard);
    applyBoardTheme();
  }

  // invisible plane that only catches shadows (grounds the board on the real table)
  const catcher = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ opacity: 0.35 })
  );
  catcher.position.y = 0.0002;
  catcher.receiveShadow = true;
  catcher.visible = shadowMapSize > 0;
  catcher.raycast = () => {};
  boardRoot.add(catcher);

  const boardView = new BoardView(game, { onChange: markShadowDirty, theme: activeTheme.scene });
  boardView.setOutlinesVisible(outlines);
  boardRoot.add(boardView.root);

  const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
  sun.position.set(0.25, 0.7, 0.35);
  sun.castShadow = shadowMapSize > 0;
  sun.shadow.mapSize.set(shadowMapSize || 512, shadowMapSize || 512);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.002;
  boardRoot.add(sun, sun.target);

  /** Scales board + pieces together (clamped) and keeps the shadow frustum matched. Returns the applied scale. */
  function setBoardScale(s) {
    s = THREE.MathUtils.clamp(s, SCALE.MIN, SCALE.MAX);
    boardRoot.scale.setScalar(s);
    const c = sun.shadow.camera, k = 0.34 * s;
    c.left = -k; c.right = k; c.top = k; c.bottom = -k;
    c.near = 0.05 * s; c.far = 2 * s;
    c.updateProjectionMatrix();
    markShadowDirty();
    return s;
  }

  function setTheme(themeId) {
    activeTheme = resolveTheme(themeId);
    applyBoardTheme();
    boardView.setTheme(activeTheme.scene);
    return activeTheme;
  }

  function setLocale(nextLocale) {
    if (nextLocale === activeLocale) return;
    activeLocale = nextLocale;
    applyBoardTheme();
  }

  setBoardScale(1);

  return {
    boardRoot, surface: board.surface, boardView, sun,
    setBoardScale, setBoardModel, markShadowDirty, consumeShadowDirty, setTheme, setLocale,
    get theme() { return activeTheme; }
  };
}
