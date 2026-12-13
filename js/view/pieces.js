import * as THREE from 'three';
import { DEFAULT_THEME, resolveTheme } from '../theme/themes.js';

export const PIECE_TYPES = Object.freeze(['p', 'r', 'n', 'b', 'q', 'k']);

const GEOMETRIES = new Map();
const MATERIALS = new Map();
const LATHE_SEGMENTS = 28;
const OUTLINE_SCALE = 1.1;

function lathe(points, segments = LATHE_SEGMENTS) {
  return new THREE.LatheGeometry(
    points.map(([radius, y]) => new THREE.Vector2(radius, y)),
    segments
  );
}

function mergeParts(parts) {
  const attributes = { position: [], normal: [], uv: [] };

  for (const { geometry, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1] } of parts) {
    const transformed = geometry.clone();
    const transform = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...scale)
    );
    transformed.applyMatrix4(transform);
    const flat = transformed.index ? transformed.toNonIndexed() : transformed;

    for (const name of Object.keys(attributes)) {
      const attribute = flat.getAttribute(name);
      if (attribute) attributes[name].push(...attribute.array);
    }

    if (flat !== transformed) flat.dispose();
    transformed.dispose();
    geometry.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(attributes.position, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(attributes.normal, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(attributes.uv, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

// Shared turned-lathe pedestal profile (flared foot, beaded step, smooth waist, collar)
function turnedBase(radiusScale = 1, waistHeight = 0.022, neckRadius = 0.0065) {
  const r = (v) => v * radiusScale;
  return [
    [0, 0],
    [r(0.0135), 0],
    [r(0.016), 0.0018],
    [r(0.0165), 0.0036],
    [r(0.0142), 0.0052],
    [r(0.0115), 0.0072],
    [r(0.0096), 0.0105],
    [neckRadius * 1.15, waistHeight * 0.65],
    [neckRadius, waistHeight]
  ];
}

function createPawnGeometry() {
  return mergeParts([
    {
      geometry: lathe([
        ...turnedBase(0.96, 0.0205, 0.0054),
        [0.0086, 0.0218],
        [0.0084, 0.0234],
        [0.0052, 0.0246],
        [0, 0.0246]
      ])
    },
    { geometry: new THREE.SphereGeometry(0.0074, 22, 16), position: [0, 0.0305, 0] }
  ]);
}

function createRookGeometry() {
  const battlements = [];
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    battlements.push({
      geometry: new THREE.CylinderGeometry(0.0036, 0.004, 0.0055, 8),
      position: [Math.cos(angle) * 0.0092, 0.0415, Math.sin(angle) * 0.0092]
    });
  }
  return mergeParts([
    {
      geometry: lathe([
        ...turnedBase(1.06, 0.029, 0.0082),
        [0.0118, 0.031],
        [0.0134, 0.0332],
        [0.0136, 0.0385],
        [0.0085, 0.0385],
        [0.0082, 0.0355],
        [0, 0.0355]
      ])
    },
    ...battlements
  ]);
}

function createKnightGeometry() {
  const profile = new THREE.Shape();
  profile.moveTo(-0.0085, 0.0082);
  profile.lineTo(0.0095, 0.0082);
  profile.quadraticCurveTo(0.0105, 0.0155, 0.0055, 0.0195);
  profile.quadraticCurveTo(0.0115, 0.0225, 0.0155, 0.0262);
  profile.quadraticCurveTo(0.0152, 0.0298, 0.0078, 0.0315);
  profile.lineTo(0.0042, 0.0382);
  profile.lineTo(0.0005, 0.0342);
  profile.lineTo(-0.0045, 0.0378);
  profile.quadraticCurveTo(-0.0092, 0.0315, -0.0115, 0.0235);
  profile.quadraticCurveTo(-0.0125, 0.0145, -0.0085, 0.0082);
  profile.closePath();

  return mergeParts([
    {
      geometry: lathe([
        ...turnedBase(1.04, 0.0082, 0.0108),
        [0, 0.0085]
      ])
    },
    {
      geometry: new THREE.ExtrudeGeometry(profile, {
        depth: 0.0082,
        bevelEnabled: true,
        bevelThickness: 0.0016,
        bevelSize: 0.0014,
        bevelSegments: 2,
        curveSegments: 8
      }),
      position: [0, 0, -0.0041]
    }
  ]);
}

function createBishopGeometry() {
  return mergeParts([
    {
      geometry: lathe([
        ...turnedBase(1.02, 0.025, 0.0058),
        [0.0094, 0.0265],
        [0.0092, 0.0282],
        [0.0058, 0.0295],
        [0.0086, 0.0345],
        [0.0082, 0.0385],
        [0.0045, 0.0432],
        [0, 0.0446]
      ])
    },
    { geometry: new THREE.SphereGeometry(0.0032, 14, 10), position: [0, 0.0468, 0] }
  ]);
}

function createQueenGeometry() {
  const points = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI * 2) / 6;
    points.push({
      geometry: new THREE.SphereGeometry(0.0023, 10, 8),
      position: [Math.cos(angle) * 0.0086, 0.0452, Math.sin(angle) * 0.0086]
    });
  }

  return mergeParts([
    {
      geometry: lathe([
        ...turnedBase(1.08, 0.0295, 0.0064),
        [0.0104, 0.0315],
        [0.0102, 0.0332],
        [0.0064, 0.0345],
        [0.0096, 0.0405],
        [0.0112, 0.0442],
        [0.0072, 0.0442],
        [0.0048, 0.0462],
        [0, 0.0465]
      ])
    },
    { geometry: new THREE.SphereGeometry(0.0038, 14, 10), position: [0, 0.0495, 0] },
    ...points
  ]);
}

function createKingGeometry() {
  return mergeParts([
    {
      geometry: lathe([
        ...turnedBase(1.12, 0.032, 0.007),
        [0.0116, 0.0342],
        [0.0114, 0.036],
        [0.0072, 0.0376],
        [0.0102, 0.0445],
        [0.0116, 0.0478],
        [0.0068, 0.0492],
        [0, 0.0498]
      ])
    },
    { geometry: new THREE.BoxGeometry(0.0038, 0.0125, 0.0038), position: [0, 0.0555, 0] },
    { geometry: new THREE.BoxGeometry(0.0115, 0.0034, 0.0038), position: [0, 0.0572, 0] }
  ]);
}

const FACTORIES = Object.freeze({
  p: createPawnGeometry,
  r: createRookGeometry,
  n: createKnightGeometry,
  b: createBishopGeometry,
  q: createQueenGeometry,
  k: createKingGeometry
});

export function createPieceGeometry(type) {
  const factory = FACTORIES[type];
  if (!factory) throw new Error(`Unknown chess piece type: ${type}`);
  if (!GEOMETRIES.has(type)) GEOMETRIES.set(type, factory());
  return GEOMETRIES.get(type);
}

export function createPieceMaterials(color, themeOrId = DEFAULT_THEME) {
  if (color !== 'white' && color !== 'black') throw new Error(`Unknown chess color: ${color}`);
  const sceneTheme = typeof themeOrId === 'string' ? resolveTheme(themeOrId).scene : themeOrId;
  if (!MATERIALS.has(color)) {
    const white = color === 'white';
    MATERIALS.set(color, {
      surface: new THREE.MeshPhysicalMaterial({
        color: white ? sceneTheme.whitePiece : sceneTheme.blackPiece,
        roughness: white ? 0.34 : 0.3,
        metalness: 0.03,
        clearcoat: 0.28,
        clearcoatRoughness: 0.28
      }),
      outline: new THREE.MeshBasicMaterial({
        color: white ? sceneTheme.whiteOutline : sceneTheme.blackOutline,
        side: THREE.BackSide
      })
    });
  }
  return MATERIALS.get(color);
}

export function applyPieceMaterialsTheme(themeOrId = DEFAULT_THEME) {
  const sceneTheme = typeof themeOrId === 'string' ? resolveTheme(themeOrId).scene : themeOrId;
  for (const color of ['white', 'black']) {
    const mats = createPieceMaterials(color, sceneTheme);
    const white = color === 'white';
    mats.surface.color.setHex(white ? sceneTheme.whitePiece : sceneTheme.blackPiece);
    mats.outline.color.setHex(white ? sceneTheme.whiteOutline : sceneTheme.blackOutline);
  }
}

export { OUTLINE_SCALE };
