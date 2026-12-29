// 3D foreground interaction cursor for hand & gaze input.
// Drawn above the board surface with depthTest: false on the pointer orb/ring so
// players always see their pointer interacting in front of pieces (mitigates lack
// of real-hand depth occlusion on mobile WebXR). Zero per-frame allocations.
import * as THREE from 'three';
import { SQUARE, SURFACE_Y } from './board.js';

const ORB_LIFT_Y = SURFACE_Y + 0.088;
const RING_Y = SURFACE_Y + 0.004;

const COLOR_HOVER = 0xffc23d;
const COLOR_GRAB = 0x22c472;
const COLOR_DWELL = 0x8f6ef5;
const COLOR_MISS = 0xef5a3c;

export class HandCursor {
  constructor({ root }) {
    this.root = new THREE.Group();
    this.root.name = 'hand-cursor';
    this.root.visible = false;

    this.orbMat = new THREE.MeshBasicMaterial({
      color: COLOR_HOVER,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false
    });
    this.orb = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 14, 10), this.orbMat);
    this.orb.renderOrder = 999;

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, RING_Y, 0),
      new THREE.Vector3(0, ORB_LIFT_Y, 0)
    ]);
    this.lineMat = new THREE.LineBasicMaterial({
      color: COLOR_HOVER,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
      depthWrite: false
    });
    this.dropLine = new THREE.Line(lineGeo, this.lineMat);
    this.dropLine.renderOrder = 997;

    this.ringMat = new THREE.MeshBasicMaterial({
      color: COLOR_HOVER,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.017, 0.023, 28).rotateX(-Math.PI / 2),
      this.ringMat
    );
    this.ring.position.y = RING_Y;
    this.ring.renderOrder = 998;

    this.dwellMat = new THREE.MeshBasicMaterial({
      color: COLOR_DWELL,
      transparent: true,
      opacity: 0.65,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.dwellFill = new THREE.Mesh(
      new THREE.CircleGeometry(0.017, 24).rotateX(-Math.PI / 2),
      this.dwellMat
    );
    this.dwellFill.position.y = RING_Y + 0.0005;
    this.dwellFill.scale.setScalar(0.001);
    this.dwellFill.visible = false;
    this.dwellFill.renderOrder = 997;

    // Lifted ghost disc under the orb while pinching & moving a piece.
    this.grabDiscMat = new THREE.MeshBasicMaterial({
      color: COLOR_GRAB,
      transparent: true,
      opacity: 0.45,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.grabDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.019, 0.012, 20),
      this.grabDiscMat
    );
    this.grabDisc.position.y = ORB_LIFT_Y - 0.02;
    this.grabDisc.visible = false;
    this.grabDisc.renderOrder = 998;

    this.orb.position.y = ORB_LIFT_Y;
    this.root.add(this.dropLine, this.ring, this.dwellFill, this.grabDisc, this.orb);
    root.add(this.root);
    this.colors = { hover: COLOR_HOVER, grab: COLOR_GRAB, dwell: COLOR_DWELL, miss: COLOR_MISS };
  }

  setTheme(sceneTheme) {
    if (!sceneTheme) return;
    if (sceneTheme.selectedHint !== undefined) this.colors.hover = sceneTheme.selectedHint;
    if (sceneTheme.emptyHint !== undefined) this.colors.dwell = sceneTheme.emptyHint;
    if (sceneTheme.captureHint !== undefined) this.colors.miss = sceneTheme.captureHint;
    this.orbMat.color.setHex(this.colors.hover);
    this.lineMat.color.setHex(this.colors.hover);
    this.ringMat.color.setHex(this.colors.hover);
    this.dwellMat.color.setHex(this.colors.dwell);
  }

  /**
   * Positions the cursor above a local board coordinate.
   * @param {{localX:number, localZ:number, grabbing?:boolean, pinching?:boolean, dwellProgress?:number, showOrb?:boolean, miss?:boolean}} state
   */
  show({ localX, localZ, grabbing = false, pinching = false, dwellProgress = 0, showOrb = true, miss = false }) {
    this.root.visible = true;
    const x = THREE.MathUtils.clamp(localX, -SQUARE * 4.1, SQUARE * 4.1);
    const z = THREE.MathUtils.clamp(localZ, -SQUARE * 4.1, SQUARE * 4.1);
    this.root.position.set(x, 0, z);

    const activeColor = miss
      ? this.colors.miss
      : grabbing || pinching
        ? this.colors.grab
        : dwellProgress > 0
          ? this.colors.dwell
          : this.colors.hover;
    this.orbMat.color.setHex(activeColor);
    this.lineMat.color.setHex(activeColor);
    this.ringMat.color.setHex(activeColor);

    this.orb.visible = showOrb;
    this.dropLine.visible = showOrb;
    this.orb.scale.setScalar(miss ? 1.15 : grabbing || pinching ? 1.28 : 1);
    this.grabDisc.visible = Boolean(grabbing);

    if (dwellProgress > 0.01) {
      this.dwellFill.visible = true;
      this.dwellFill.scale.setScalar(Math.min(1, dwellProgress));
    } else {
      this.dwellFill.visible = false;
    }
  }

  hide() {
    this.root.visible = false;
    this.grabDisc.visible = false;
    this.dwellFill.visible = false;
  }

  dispose() {
    this.orb.geometry.dispose();
    this.orbMat.dispose();
    this.dropLine.geometry.dispose();
    this.lineMat.dispose();
    this.ring.geometry.dispose();
    this.ringMat.dispose();
    this.dwellFill.geometry.dispose();
    this.dwellMat.dispose();
    this.grabDisc.geometry.dispose();
    this.grabDiscMat.dispose();
    this.root.parent?.remove(this.root);
  }
}
