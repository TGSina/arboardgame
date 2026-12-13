// Captures the current WebXR camera-access texture into a small, CPU-readable
// top-left-origin RGBA frame for the on-device hand detector.
//
// The raw camera texture is opaque and may not be readable directly, so it is
// sampled by a fullscreen shader into a small render target and then read back.
// The capture runs inside the XR frame callback (the texture is only valid then)
// and saves/restores the renderer state so the main AR render loop is untouched.
import * as THREE from 'three';

const MIN_EDGE = 32;
const MAX_EDGE = 512;

export const HAND_CAMERA_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const HAND_CAMERA_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D cameraTexture;
  varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(cameraTexture, vUv);
  }
`;

/** Aspect-preserving capture dimensions, longer edge fixed at maxEdge. */
export function computeHandCaptureSize(cameraWidth, cameraHeight, maxEdge = 256) {
  const edge = Number.isFinite(maxEdge) && maxEdge >= MIN_EDGE
    ? Math.min(MAX_EDGE, Math.round(maxEdge))
    : 256;
  if (!Number.isFinite(cameraWidth) || !Number.isFinite(cameraHeight) || cameraWidth <= 0 || cameraHeight <= 0) {
    return { width: edge, height: edge };
  }
  const scale = edge / Math.max(cameraWidth, cameraHeight);
  return {
    width: Math.max(1, Math.round(cameraWidth * scale)),
    height: Math.max(1, Math.round(cameraHeight * scale))
  };
}

/** Copies bottom-row-first readPixels data into a top-row-first RGBA buffer. */
export function flipRowsInto(source, target, width, height) {
  const rowBytes = width * 4;
  const expected = rowBytes * height;
  if (source.length < expected || target.length < expected) {
    throw new RangeError('flipRowsInto buffer is smaller than width × height × 4');
  }
  for (let y = 0; y < height; y++) {
    const from = (height - 1 - y) * rowBytes;
    target.set(source.subarray(from, from + rowBytes), y * rowBytes);
  }
}

/**
 * @param {{renderer: THREE.WebGLRenderer, maxEdge?: number}} options
 */
export function createHandCamera({ renderer, maxEdge = 256 }) {
  const scene = new THREE.Scene();
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: { cameraTexture: { value: null } },
    vertexShader: HAND_CAMERA_VERTEX,
    fragmentShader: HAND_CAMERA_FRAGMENT,
    depthTest: false,
    depthWrite: false
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(geometry, material);
  quad.frustumCulled = false;
  scene.add(quad);

  let target = null;
  let raw = null;
  let topLeft = null;
  let width = 0;
  let height = 0;
  let lastError = '';

  function disposeTarget() {
    target?.dispose();
    target = null;
    raw = null;
    topLeft = null;
    width = 0;
    height = 0;
  }

  function ensureTarget(nextWidth, nextHeight) {
    if (target && width === nextWidth && height === nextHeight) return;
    disposeTarget();
    width = nextWidth;
    height = nextHeight;
    target = new THREE.WebGLRenderTarget(width, height, {
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      colorSpace: THREE.NoColorSpace
    });
    raw = new Uint8Array(width * height * 4);
    topLeft = new Uint8ClampedArray(width * height * 4);
  }

  /**
   * Returns `{data,width,height}` with `data` top-row-first RGBA, or null.
   * Must be called from the XR animation-frame callback while `texture` is valid.
   */
  function capture(texture, cameraWidth, cameraHeight) {
    if (!texture || texture.sourceTexture === null) return null;
    const size = computeHandCaptureSize(cameraWidth, cameraHeight, maxEdge);
    ensureTarget(size.width, size.height);

    const previousTarget = renderer.getRenderTarget();
    const previousXREnabled = renderer.xr.enabled;
    material.uniforms.cameraTexture.value = texture;
    try {
      renderer.xr.enabled = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, quadCamera);
      renderer.readRenderTargetPixels(target, 0, 0, width, height, raw);
    } catch (error) {
      lastError = error?.message || String(error);
      return null;
    } finally {
      material.uniforms.cameraTexture.value = null;
      renderer.xr.enabled = previousXREnabled;
      renderer.setRenderTarget(previousTarget);
    }

    try {
      flipRowsInto(raw, topLeft, width, height);
    } catch (error) {
      lastError = error?.message || String(error);
      return null;
    }
    lastError = '';
    return { data: topLeft, width, height };
  }

  function dispose() {
    disposeTarget();
    geometry.dispose();
    material.dispose();
  }

  return {
    capture,
    dispose,
    get width() { return width; },
    get height() { return height; },
    get lastError() { return lastError; }
  };
}
