import * as THREE from 'three';
import { RoundedBoxGeometry } from '../../lib/three/addons/geometries/RoundedBoxGeometry.js';
import { DEFAULT_THEME, resolveTheme } from '../theme/themes.js';

export const SQUARE = 0.05;                       // 5 cm squares
export const BOARD_SIZE = SQUARE * 8;             // 0.40 m playing area
export const FRAME = 0.02;                        // wooden border
export const FULL_SIZE = BOARD_SIZE + FRAME * 2;  // 0.44 m
export const THICK = 0.012;                       // board thickness
export const SURFACE_Y = THICK + 0.0006;          // height where pawns stand
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

// col 0..7 = files a..h, row 0 = far side (rank 8), row 7 = near side (rank 1)
export function squareToLocal(col, row) {
  return new THREE.Vector3((col - 3.5) * SQUARE, SURFACE_Y, (row - 3.5) * SQUARE);
}

export function localToSquare(x, z) {
  const col = Math.floor(x / SQUARE + 4);
  const row = Math.floor(z / SQUARE + 4);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  return { col, row };
}

function drawRoundedRect(g, x, y, w, h, r) {
  if (typeof g.beginPath === 'function' && typeof g.roundRect === 'function') {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    return true;
  }
  return false;
}

function paintWoodGrain(g, px, baseColor) {
  g.fillStyle = baseColor;
  g.fillRect(0, 0, px, px);
  if (typeof g.beginPath !== 'function' || typeof g.moveTo !== 'function' || typeof g.lineTo !== 'function') {
    return;
  }
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 36; i++) {
    const y = rnd() * px;
    const w = (0.012 + rnd() * 0.045) * px;
    g.fillStyle = rnd() > 0.5 ? 'rgba(255, 228, 178, .055)' : 'rgba(54, 24, 12, .065)';
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= px; x += px / 8) {
      g.lineTo(x, y + Math.sin((x / px) * 5 + i) * px * 0.011);
    }
    for (let x = px; x >= 0; x -= px / 8) {
      g.lineTo(x, y + w + Math.sin((x / px) * 5 + i + 1) * px * 0.011);
    }
    g.closePath();
    g.fill();
  }
}

export function makeBoardTexture(themeOrId = DEFAULT_THEME, locale = 'en') {
  const sceneTheme = typeof themeOrId === 'string' ? resolveTheme(themeOrId).scene : themeOrId;
  const px = 1100;
  const border = 50;
  const s = 125; // 2500 px per metre
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');

  paintWoodGrain(g, px, sceneTheme.woodGrainBase);

  // Subtle recessed bezel around the playing field (lacquer plate feel)
  if (drawRoundedRect(g, border - 8, border - 8, s * 8 + 16, s * 8 + 16, 10)) {
    g.fillStyle = sceneTheme.woodBezel;
    g.fill();
  }

  g.strokeStyle = sceneTheme.trimColor;
  g.lineWidth = 3.5;
  if (drawRoundedRect(g, border - 5, border - 5, s * 8 + 10, s * 8 + 10, 8)) {
    g.stroke();
  } else {
    g.strokeRect(border - 3, border - 3, s * 8 + 6, s * 8 + 6);
  }

  // Playing squares with soft rounded corners and subtle inner edge definition
  for (let r = 0; r < 8; r++) {
    for (let col = 0; col < 8; col++) {
      const x = border + col * s;
      const y = border + r * s;
      const dark = isDarkSquare(col, r);
      g.fillStyle = dark ? sceneTheme.darkSquare : sceneTheme.lightSquare;
      if (drawRoundedRect(g, x + 1, y + 1, s - 2, s - 2, 7)) {
        g.fill();
        g.strokeStyle = dark ? 'rgba(18, 12, 26, .22)' : 'rgba(120, 86, 48, .16)';
        g.lineWidth = 1.5;
        g.stroke();
      } else {
        g.fillRect(x, y, s, s);
      }
    }
  }

  g.fillStyle = sceneTheme.coordColor;
  g.font = '700 30px Vazirmatn, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 8; i++) {
    const rankNum = String(8 - i);
    const rankText = locale === 'fa' ? FA_DIGITS[Number(rankNum)] : rankNum;
    g.fillText('abcdefgh'[i], border + i * s + s / 2, px - border / 2);
    g.fillText(rankText, border / 2, border + i * s + s / 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createBoard({ theme = DEFAULT_THEME, locale = 'en' } = {}) {
  const sceneTheme = typeof theme === 'string' ? resolveTheme(theme).scene : theme;
  const group = new THREE.Group();
  group.name = 'boardModel';

  const slab = new THREE.Mesh(
    new RoundedBoxGeometry(FULL_SIZE, THICK, FULL_SIZE, 4, 0.0045),
    new THREE.MeshPhysicalMaterial({
      color: sceneTheme.frameColor,
      roughness: 0.48,
      metalness: 0.02,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35
    })
  );
  slab.position.y = THICK / 2;
  slab.castShadow = true;
  slab.receiveShadow = true;
  slab.name = 'frame';

  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(FULL_SIZE - 0.004, FULL_SIZE - 0.004).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      map: makeBoardTexture(sceneTheme, locale),
      roughness: 0.56,
      metalness: 0.02
    })
  );
  surface.position.y = THICK + 0.0004;
  surface.receiveShadow = true;
  surface.name = 'surface';

  group.add(slab, surface);
  return { group, slab, surface };
}

export function isDarkSquare(col, row) {
  return (col + row) % 2 !== 0;
}
