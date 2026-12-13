# MediaPipe hand test assets

These files are vendored so the M8.1 hand test runs entirely on-device with no
CDN or network dependency.

| File | Source | License |
| --- | --- | --- |
| `tasks-vision/vision_bundle.mjs` | `@mediapipe/tasks-vision` 1.2.3 (npm) | Apache-2.0 |
| `tasks-vision/wasm/vision_wasm_internal.js` | `@mediapipe/tasks-vision` 1.2.3 (npm) | Apache-2.0 |
| `tasks-vision/wasm/vision_wasm_internal.wasm` | `@mediapipe/tasks-vision` 1.2.3 (npm) | Apache-2.0 |
| `hand_landmarker.task` | <https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task> | Apache-2.0 |
| `LICENSE` | <https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE> | Apache-2.0 |

The model card for the hand landmarker bundle licenses the weights under the
Apache License, Version 2.0.

SHA-256 checksums of the committed binaries:

```text
fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1  hand_landmarker.task
225bc06c0f51a9cf31fea0e9e0b0243e9e01fb5ef332cc1a7fa6656dbdfdaabf  tasks-vision/wasm/vision_wasm_internal.wasm
fb0c02c296f44ce0cc324ba16bd646d8773eb4a7847db4019cc4d0430db7a9b5  tasks-vision/vision_bundle.mjs
```

`npm run vendor` refreshes the npm-sourced files but leaves the committed model
and this notice untouched.
