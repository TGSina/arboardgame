# Platform & Browser Capability Matrix

Living reference for every target platform/mode of **ARBoardGame (AR Chess)**. Whenever a new feature is designed or changed (input, rendering, XR, audio, UI, 3miz host), check every column here and implement each platform's own appropriate workflow cleanly.

Status legend:
- **Can support:** ✅ Yes · ⚠️ Partial / Experimental / With caveat · ❌ No
- **Implemented:** ✅ Done · 🟦 Partial / In progress · ⬜ Not started · — Not applicable
- **Hardware tested:** ✅ Verified · 🧪 Pending test · — Not available yet

> **Detection module:** `js/xr/platform.js` (`detectPlatformProfile()` + backward-compatible `detectQuestPlatform()`).

---

## 1. Target Platforms (Priority Order)

1. **`android-chrome-ar` (Primary):** Android phones running Chrome with WebXR ARCore (`immersive-ar`).
2. **`quest-browser` (Secondary):** Meta Quest 3 (and Quest family) running Meta Quest Browser (`OculusBrowser` / `Quest`).
3. **`stereo-vr-box` (Phone Headset Mode):** Smartphone placed inside an inexpensive passive VR Box headset — Stereo AR view (side-by-side) controlled **hands-free** via Gaze dwell and/or camera hand gestures (no touch needed).
4. **`android-non-chrome`:** Firefox / Samsung / other Android browsers without `immersive-ar` WebXR.
5. **`ios-safari`:** iOS Safari & iOS browsers (no native WebXR `immersive-ar`).
6. **`desktop`:** Desktop Chrome / Edge / Firefox / Safari (mouse + keyboard, 3D tabletop mode).

---

## 2. Feature Matrix

| Feature | `android-chrome-ar` (Primary) | `quest-browser` (Secondary) | `stereo-vr-box` (Phone Mode) | `android-non-chrome` | `ios-safari` | `desktop` |
|---|---|---|---|---|---|---|
| **WebXR `immersive-ar` + hit-test + anchors** | Can: ✅ · Impl: ✅ · Tested: ✅ (A56 Chrome 159 / Android 17) | Can: ✅ · Impl: ✅ (with fallback reticle) · Tested: 🧪 | Can: ⚠️ (monoscopic WebXR or `getUserMedia` + SBS stereo) · Impl: ⬜ · Tested: — | Can: ❌ · Impl: — · Tested: — | Can: ❌ · Impl: — · Tested: — | Can: ❌ (emulator only) · Impl: — · Tested: — |
| **DOM overlay HTML HUD** | Can: ✅ · Impl: ✅ · Tested: ✅ (status-bar overlap fix added) | Can: ❌ (uses 3D `quest-panel.js`) · Impl: ✅ (3D panel) · Tested: 🧪 | Can: ⚠️ (must be rendered per-eye / 3D HUD inside SBS view) · Impl: ⬜ · Tested: — | Can: ✅ (flat 3D view) · Impl: ✅ (P3) · Tested: 🧪 | Can: ✅ (flat 3D view) · Impl: ✅ (P3) · Tested: 🧪 | Can: ✅ (flat 3D view) · Impl: ✅ (P3) · Tested: 🧪 |
| **Touch / Mouse chess & board manipulation** | Can: ✅ · Impl: ✅ (Play/Edit, drag, pan, twist, pinch) · Tested: ✅ | Can: ✅ (controllers instead of touch) · Impl: ✅ · Tested: 🧪 | Can: ❌ (phone inaccessible inside headset) · Impl: — · Tested: — | Can: ✅ (on 3D view) · Impl: ✅ (P3) · Tested: 🧪 | Can: ✅ (on 3D view) · Impl: ✅ (P3) · Tested: 🧪 | Can: ✅ (mouse/orbit) · Impl: ✅ (P3) · Tested: 🧪 |
| **Hand tracking & gesture gameplay (M8)** | Can: ⚠️ (`camera-access` + local MediaPipe CPU/GPU) · Impl: ✅ (M8.1–M8.3 + 3D cursor + toggle) · Tested: 🧪 (M8.1 ✅ A56; M8.2/8.3 🧪) | Can: ✅ (native WebXR `hand-tracking` / `XRHand`, 25 joints, 3D depth) · Impl: ✅ (`quest-hands.js` + toggle) · Tested: 🧪 | Can: ⚠️ (`getUserMedia` camera + MediaPipe on non-WebXR) · Impl: ⬜ · Tested: — | Can: ⚠️ (`getUserMedia` + MediaPipe over 3D view) · Impl: ⬜ · Tested: — | Can: ⚠️ (`getUserMedia` + MediaPipe; Safari perf/thermal caution) · Impl: ⬜ · Tested: — | Can: ⚠️ (webcam + MediaPipe) · Impl: ⬜ · Tested: — |
| **3D foreground hand cursor / occlusion mitigation** | Can: ✅ (3D fingertip orb + drop line + dwell ring + lifted piece disc) · Impl: ✅ (`hand-cursor.js`) · Tested: 🧪 | Can: ✅ (native 3D depth-tested `XRHand` joints + ray) · Impl: ✅ (`quest-hands.js`) · Tested: 🧪 | Can: ✅ (3D cursor works in both eyes) · Impl: ⬜ · Tested: — | Can: ✅ (if hand tracking added) · Impl: ⬜ · Tested: — | Can: ✅ (if hand tracking added) · Impl: ⬜ · Tested: — | Can: ✅ (if hand tracking added) · Impl: ⬜ · Tested: — |
| **Gaze-reticle dwell selection (hands-free)** | Can: ✅ (`?gaze=1` / Settings toggle) · Impl: ✅ (`gaze-mode.js`) · Tested: 🧪 | Can: ✅ (head-center ray + 0.8 s dwell) · Impl: ✅ (`gaze-mode.js`) · Tested: 🧪 | Can: ✅ (primary input for VR Box!) · Impl: 🟦 (core dwell engine ready; SBS view pending) · Tested: — | Can: ✅ (with DeviceOrientation in P3/stereo) · Impl: ⬜ · Tested: — | Can: ✅ (with iOS motion permission + P3) · Impl: ⬜ · Tested: — | Can: ⚠️ (optional pointer/center dwell) · Impl: ⬜ · Tested: — |
| **Side-by-side Stereo AR view (`?stereo=1`)** | Can: ⚠️ (requires non-XR `getUserMedia` + `StereoCamera` + `DeviceOrientation` since phone WebXR is monoscopic) · Impl: ⬜ · Tested: — | Can: — (native stereo in headset) · Impl: — · Tested: — | Can: ✅ (core goal of mode) · Impl: ⬜ · Tested: — | Can: ✅ (`getUserMedia` + `StereoCamera` + `DeviceOrientation`) · Impl: ⬜ · Tested: — | Can: ⚠️ (`getUserMedia` + `DeviceOrientationEvent.requestPermission()`) · Impl: ⬜ · Tested: — | Can: — (not needed) · Impl: — · Tested: — |
| **Non-AR 3D Tabletop fallback + `?showcase=1` (P3)** | Can: ✅ (`?mode=3d` / `?showcase=1`) · Impl: ✅ (P3) · Tested: 🧪 | Can: ✅ (`?mode=3d`) · Impl: ✅ (P3) · Tested: 🧪 | Can: — · Impl: — · Tested: — | Can: ✅ (default mode) · Impl: ✅ (P3) · Tested: 🧪 | Can: ✅ (default mode) · Impl: ✅ (P3) · Tested: 🧪 | Can: ✅ (default mode) · Impl: ✅ (P3) · Tested: 🧪 |
| **Bilingual i18n (`fa` RTL / `en` LTR) & 3miz Themes (P0–P2)** | Can: ✅ · Impl: ✅ · Tested: ✅ (A56 Persian RTL screenshots) | Can: ✅ (canvas panel) · Impl: ✅ · Tested: 🧪 | Can: ✅ (3D world UI needed for stereo) · Impl: ⬜ · Tested: — | Can: ✅ · Impl: ✅ (landing/sheets) · Tested: 🧪 | Can: ✅ · Impl: ✅ (landing/sheets) · Tested: — | Can: ✅ · Impl: ✅ (landing/sheets) · Tested: 🧪 |
| **Synthesized Web Audio (mute + duck)** | Can: ✅ · Impl: ✅ · Tested: ✅ (A56) | Can: ✅ · Impl: ✅ · Tested: 🧪 | Can: ✅ · Impl: ✅ · Tested: — | Can: ✅ · Impl: ✅ · Tested: 🧪 | Can: ⚠️ (needs user gesture unlock) · Impl: ✅ · Tested: — | Can: ✅ · Impl: ✅ · Tested: 🧪 |
| **3miz HostLink (`Contract 43`) & online play (P4–P5)** | Can: ⚠️ (iframe needs `xr-spatial-tracking` + optional tab handoff for `dom-overlay`) · Impl: 🟦 (dormant P4 `host-link.js` + draft descriptors) · Tested: 🧪 | Can: ⚠️ (iframe needs `xr-spatial-tracking` or tab handoff) · Impl: 🟦 (dormant P4) · Tested: 🧪 | Can: ⚠️ (top-level tab recommended) · Impl: ⬜ (P5) · Tested: — | Can: ✅ (3D view in iframe) · Impl: 🟦 (dormant P4) · Tested: 🧪 | Can: ✅ (3D view in iframe) · Impl: 🟦 (dormant P4) · Tested: 🧪 | Can: ✅ (3D view in iframe) · Impl: 🟦 (dormant P4) · Tested: 🧪 |

---

## 3. Real-Hand Occlusion Note (Why Hands Looked "Behind" the Board)

In mobile WebXR (`immersive-ar` on Android Chrome), the browser composites the entire WebGL 3D scene **on top of** the raw camera video feed without per-pixel hand depth occlusion. Even when the user's hand is physically closer to the phone than the placed board:
- Raw camera hand pixels always appear **under** the board.
- The 2D screen-space skeleton canvas (`#hand-layer`) renders above the board.

**Our multi-platform mitigation:**
1. **`android-chrome-ar`:** Add `js/view/hand-cursor.js` — a **3D foreground interaction cursor** (floating fingertip orb, vertical drop line to the board surface, circular dwell progress ring on the hovered square, and lifted-piece grab disc while moving a piece) rendered with `depthTest: false` / high `renderOrder` so the user clearly sees their pointer **above and in front of** the board and pieces without expensive ML segmentation. Soften the 2D skeleton stroke weight when playing so the board stays readable.
2. **`quest-browser`:** Request native WebXR `hand-tracking` (`XRHand`) and render 25 batched 3D hand-joint spheres + pinch ray + cursor with real hardware 3D depth testing against the board and pieces (zero MediaPipe overhead).
3. **Future option (if FPS budget allows later):** Evaluate WebXR `depth-sensing` or low-res hand segmentation mask only on higher-tier devices.

---

## 4. Testing Availability & Verification Log

| Platform | Tester Access | Last Tested | Version / Device | Notes |
|---|---|---|---|---|
| `android-chrome-ar` | Regular (primary) | 2026-12-29 | Samsung Galaxy A56, Android 17, Chrome `159.0.8154.112` | M0–M7.1 ✅, M8.1 ✅. `camera-access`, `plane-detection`, `anchors`, `hit-test`, `dom-overlay` all granted. Caught & fixed `shd` shadow-storm bug (`1716 → 3383`), top status-bar overlap, and `·` vs `۰` separator ambiguity. |
| `quest-browser` | Occasional | — | Meta Quest 3 | Controllers implemented; native `XRHand` (`quest-hands.js`) added in M8 — pending headset verification. |
| `stereo-vr-box` | Regular (on A56) | — | Galaxy A56 + passive VR Box | Gaze dwell engine (`gaze-mode.js`) ready; side-by-side stereo camera + `getUserMedia` backdrop queued after M8. |
| `android-non-chrome` | Regular (on A56) | — | Firefox Android | P3 3D tabletop fallback implemented; pending browser test. |
| `desktop` | Regular | — | Linux / Desktop browsers | Node test suite passes; P3 3D tabletop fallback implemented, pending browser test. |
| `ios-safari` | Occasional (borrow device later) | — | iOS Safari | P3 3D tabletop fallback implemented; pending device test. |
