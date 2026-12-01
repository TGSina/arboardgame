import * as THREE from 'three';
import { GLTFLoader } from '../../lib/three/addons/loaders/GLTFLoader.js';
import { SQUARE } from './board.js';

const PIECE_NODES = Object.freeze({ p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' });
const TARGET_FOOTPRINT = SQUARE * 0.8;

function requireMesh(root, name) {
  const object = root.getObjectByName(name);
  if (!(object instanceof THREE.Mesh)) throw new Error(`Chess GLB is missing mesh node "${name}"`);
  return object;
}

function normalizePieceGeometry(mesh) {
  const geometry = mesh.geometry.clone();
  geometry.applyMatrix4(mesh.matrixWorld);
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  const size = bounds.getSize(new THREE.Vector3());
  const minY = bounds.min.y;
  const footprint = Math.max(size.x, size.z);
  if (!Number.isFinite(footprint) || footprint <= 0 || size.y <= 0) {
    geometry.dispose();
    throw new Error(`Chess GLB mesh "${mesh.name}" has invalid dimensions`);
  }
  const scale = TARGET_FOOTPRINT / footprint;
  const center = bounds.getCenter(new THREE.Vector3());
  geometry.scale(scale, scale, scale);
  geometry.translate(-center.x * scale, -minY * scale, -center.z * scale);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export class ChessModelLoader {
  constructor({ url = './assets/models/chess-set.glb', loader = new GLTFLoader() } = {}) {
    this.url = url;
    this.loader = loader;
  }

  async load() {
    const gltf = await this.loader.loadAsync(this.url);
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const board = scene.getObjectByName('board');
    if (!board?.isObject3D || board.isMesh) throw new Error('Chess GLB is missing the board group node');
    const surface = requireMesh(board, 'surface');
    const pieces = {};
    for (const [type, name] of Object.entries(PIECE_NODES)) {
      pieces[type] = normalizePieceGeometry(requireMesh(scene, name));
    }
    board.removeFromParent();
    return { board, surface, pieces };
  }
}
