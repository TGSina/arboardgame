import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHandCaptureSize, flipRowsInto } from '../js/xr/hand-camera.js';

test('capture size preserves aspect and fits the long edge budget', () => {
  assert.deepEqual(computeHandCaptureSize(1920, 1080, 256), { width: 256, height: 144 });
  assert.deepEqual(computeHandCaptureSize(1080, 1920, 256), { width: 144, height: 256 });
  assert.deepEqual(computeHandCaptureSize(640, 480, 256), { width: 256, height: 192 });
});

test('invalid dimensions and edges fall back safely', () => {
  assert.deepEqual(computeHandCaptureSize(0, 1080, 256), { width: 256, height: 256 });
  assert.deepEqual(computeHandCaptureSize(NaN, 1080, 256), { width: 256, height: 256 });
  assert.deepEqual(computeHandCaptureSize(640, 480, Infinity), { width: 256, height: 192 });
  assert.deepEqual(computeHandCaptureSize(640, 480, 0), { width: 256, height: 192 });
});

test('readback rows are flipped into top-left-origin order', () => {
  const source = Uint8Array.from([
    1, 1, 1, 1, // bottom row of the framebuffer
    2, 2, 2, 2, // top row of the framebuffer
    3, 3, 3, 3
  ]);
  const target = new Uint8ClampedArray(12);
  flipRowsInto(source, target, 1, 3);
  assert.deepEqual([...target], [3, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1]);
});

test('flip refuses buffers that are too small', () => {
  assert.throws(() => flipRowsInto(new Uint8Array(4), new Uint8ClampedArray(8), 2, 2), RangeError);
});
