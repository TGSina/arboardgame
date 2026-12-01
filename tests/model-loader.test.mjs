import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from '../lib/three/addons/loaders/GLTFLoader.js';
import { Game } from '../js/core/game.js';
import { createBoardScene } from '../js/view/board-scene.js';
import { ChessModelLoader } from '../js/view/model-loader.js';

const pieceNames = ['pawn', 'rook', 'knight', 'bishop', 'queen', 'king'];

test('generated GLB contains the named board and piece meshes within the asset budget', () => {
  const bytes = readFileSync(new URL('../assets/models/chess-set.glb', import.meta.url));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const jsonLength = bytes.readUInt32LE(12);
  const document = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  const names = new Set(document.nodes.map((node) => node.name));
  const surfaceNode = document.nodes.find((node) => node.name === 'surface');
  const surfacePrimitives = document.meshes[surfaceNode.mesh].primitives;

  assert.ok(names.has('board'));
  assert.ok(names.has('surface'));
  assert.equal(surfacePrimitives.length, 1);
  assert.ok(surfacePrimitives[0].attributes.COLOR_0 !== undefined);
  for (const name of pieceNames) assert.ok(names.has(name), `missing ${name} model node`);
  assert.ok(bytes.length < 5 * 1024 * 1024);
  assert.ok(document.accessors.length > 0);
});

test('vendored GLTFLoader loads the shipped GLB through the production model loader', async () => {
  const bytes = readFileSync(new URL('../assets/models/chess-set.glb', import.meta.url));
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(data, '');
  const models = await new ChessModelLoader({ loader: { loadAsync: async () => gltf } }).load();

  assert.equal(Object.keys(models.pieces).length, 6);
  assert.equal(models.board.name, 'board');
  assert.equal(models.surface.isMesh, true);

  for (const [type, geometry] of Object.entries(models.pieces)) {
    const pos = geometry.getAttribute('position');
    const nrm = geometry.getAttribute('normal');
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const ab = new THREE.Vector3(), ac = new THREE.Vector3(), face = new THREE.Vector3();
    const na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      face.crossVectors(ab, ac);
      na.fromBufferAttribute(nrm, i);
      nb.fromBufferAttribute(nrm, i + 1);
      nc.fromBufferAttribute(nrm, i + 2);
      const avgNormal = na.add(nb).add(nc);
      assert.ok(face.dot(avgNormal) >= -1e-9, `inverted winding in ${type} at vertex ${i}`);
    }
  }
});

test('board scene swaps the loaded GLB board and pieces cleanly', async () => {
  const bytes = readFileSync(new URL('../assets/models/chess-set.glb', import.meta.url));
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(data, '');
  const { board, surface, pieces } = await new ChessModelLoader({ loader: { loadAsync: async () => gltf } }).load();

  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 0,
        font: '',
        textAlign: '',
        textBaseline: '',
        fillRect() {},
        strokeRect() {},
        fillText() {}
      })
    })
  };
  try {
    const content = createBoardScene({ game: new Game() });
    content.boardView.setModelGeometries(pieces);
    content.setBoardModel(board, surface);

    assert.equal(content.boardRoot.getObjectByName('boardModel'), board);
    assert.equal(board.getObjectByName('surface'), content.surface);
    assert.equal(content.surface.receiveShadow, true);
    assert.equal(content.surface.castShadow, false);
    assert.equal(board.getObjectByName('frame').castShadow, true);
    assert.equal(board.getObjectByName('frame').receiveShadow, true);
    assert.equal(content.boardView.getPieceInstance('white-k-e1').batch.surface.geometry, pieces.k);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('loader centers model pivots at the base and normalizes piece footprints', async () => {
  const scene = new THREE.Group();
  const board = new THREE.Group();
  board.name = 'board';
  scene.add(board);
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), new THREE.MeshStandardMaterial());
  surface.name = 'surface';
  board.add(surface);
  for (const name of pieceNames) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.04, 0.03), new THREE.MeshStandardMaterial());
    mesh.name = name;
    mesh.position.set(0.1, 0.12, -0.08);
    scene.add(mesh);
  }
  const loader = { loadAsync: async () => ({ scene }) };
  const models = await new ChessModelLoader({ loader }).load();

  for (const geometry of Object.values(models.pieces)) {
    const bounds = geometry.boundingBox;
    const size = bounds.getSize(new THREE.Vector3());
    assert.ok(Math.abs(Math.max(size.x, size.z) - 0.04) < 1e-6);
    assert.ok(Math.abs(bounds.min.y) < 1e-6);
    assert.ok(Math.abs((bounds.min.x + bounds.max.x) / 2) < 1e-6);
    assert.ok(Math.abs((bounds.min.z + bounds.max.z) / 2) < 1e-6);
  }
});
