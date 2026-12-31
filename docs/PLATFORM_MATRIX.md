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
| **Hand tracking & gesture gameplay (M8)** | Can: ⚠️ (`camera-access` + local MediaPipe CPU; `handgpu=1` slower on A56) · Impl: ✅ (separate `pinch` vs `index` in Settings, `matchPinch` / `matchIndexPoint`, drag preview, cancel-on-release, toggleable status panel) · Tested: 🧪 (re-test pending) | Can: ✅ (native WebXR `hand-tracking` / `XRHand`, 25 joints, 3D depth) · Impl: ✅ (`quest-hands.js` + activator/toggle) · Tested: 🧪 | Can: ⚠️ (`getUserMedia` camera + MediaPipe on non-WebXR) · Impl: ⬜ · Tested: — | Can: ⚠️ (`getUserMedia` + MediaPipe over 3D view) · Impl: ⬜ · Tested: — | Can: ⚠️ (`getUserMedia` + MediaPipe; Safari perf/thermal caution) · Impl: ⬜ · Tested: — | Can: ⚠️ (webcam + MediaPipe) · Impl: ⬜ · Tested: — |
| **3D foreground hand cursor / occlusion mitigation** | Can: ✅ (3D fingertip orb + drop line + dwell ring + always-on piece highlight + dragged 3D piece preview) · Impl: ✅ (`hand-cursor.js`, `board-view.js`) · Tested: 🧪 | Can: ✅ (native 3D depth-tested `XRHand` joints + ray + dragged 3D piece preview) · Impl: ✅ (`quest-hands.js`) · Tested: 🧪 | Can: ✅ (3D cursor & piece highlight work in both eyes) · Impl: ✅ (`hand-cursor.js`, `board-view.js`) · Tested: 🧪 | Can: ✅ (if hand tracking added) · Impl: ⬜ · Tested: — | Can: ✅ (if hand tracking added) · Impl: ⬜ · Tested: — | Can: ✅ (if hand tracking added) · Impl: ⬜ · Tested: — |
| **Gaze-reticle dwell selection (hands-free)** | Can: ✅ (`?gaze=1` / Settings toggle) · Impl: ✅ (`gaze-mode.js`) · Tested: ✅ (A56 Chrome) | Can: ✅ (head-center ray + 0.8 s dwell) · Impl: ✅ (`gaze-mode.js`) · Tested: 🧪 | Can: ✅ (primary input: gaze placement + gaze play + 3D toolbar) · Impl: ✅ (`stereo-ar.js` + `gaze-mode.js`) · Tested: 🧪 | Can: ✅ (with DeviceOrientation in stereo mode) · Impl: ✅ (`stereo-ar.js` + `gaze-mode.js`) · Tested: 🧪 | Can: ✅ (with iOS motion permission) · Impl: ✅ (`stereo-ar.js` + `requestPermission`) · Tested: — | Can: ⚠️ (optional pointer/center dwell) · Impl: ✅ (`gaze-mode.js`) · Tested: 🧪 |
| **Side-by-side Stereo AR view (`?stereo=1` / Settings)** | Can: ✅ (landscape-only non-WebXR `getUserMedia` + `StereoCamera` + `DeviceOrientation` + virtual-plane gaze placement) · Impl: ✅ (`js/xr/stereo-ar.js`) · Tested: 🧪 | Can: — (native stereo in headset) · Impl: — · Tested: — | Can: ✅ (landscape-only core mode + 3D gaze Re-place/Recenter/Exit) · Impl: ✅ (`js/xr/stereo-ar.js`, `?ipd=`) · Tested: 🧪 | Can: ✅ (landscape-only `getUserMedia` + `StereoCamera` + `DeviceOrientation`) · Impl: ✅ (`js/xr/stereo-ar.js`) · Tested: 🧪 | Can: ⚠️ (`getUserMedia` + `DeviceOrientationEvent.requestPermission()`) · Impl: ✅ (`js/xr/stereo-ar.js`) · Tested: — | Can: — (landscape drag-look preview works via Settings or `?stereo=1`) · Impl: ✅ (`js/xr/stereo-ar.js`) · Tested: — |
| **Non-AR 3D Tabletop fallback + `?showcase=1` (P3)** | Can: ✅ (`?mode=3d` / `?showcase=1`) · Impl: ✅ (P3) · Tested: ✅ (mobile Chrome `?mode=3d` & `?showcase=1`) | Can: ✅ (`?mode=3d`) · Impl: ✅ (P3) · Tested: 🧪 | Can: — · Impl: — · Tested: — | Can: ✅ (default mode) · Impl: ✅ (P3) · Tested: 🧪 | Can: ✅ (default mode) · Impl: ✅ (P3) · Tested: — | Can: ✅ (default mode) · Impl: ✅ (P3) · Tested: ✅ (desktop Firefox `?mode=3d` & `?showcase=1`) |
| **Bilingual i18n (`fa` RTL / `en` LTR) & 3miz Themes (P0–P2)** | Can: ✅ · Impl: ✅ · Tested: ✅ (A56 Persian RTL screenshots) | Can: ✅ (canvas panel) · Impl: ✅ · Tested: 🧪 | Can: ✅ (3D toolbar & placement prompt) · Impl: ✅ (`stereo-ar.js`) · Tested: 🧪 | Can: ✅ · Impl: ✅ (landing/sheets) · Tested: 🧪 | Can: ✅ · Impl: ✅ (landing/sheets) · Tested: — | Can: ✅ · Impl: ✅ (landing/sheets) · Tested: 🧪 |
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
| `android-chrome-ar` | Regular (primary) | 2026-12-31 | Samsung Galaxy A56, Android 17, Chrome `159.0.8154.112` | P0–P2 ✅, M0–M7.1 ✅, M8.1 ✅, gaze dwell ✅, `?mode=3d` ✅, `?showcase=1` ✅. `handgpu=1` confirmed **slower than default CPU**. Updated with separate `pinch`/`index` Settings activator + `matchPinch`/`matchIndexPoint` + 3D piece highlight/drag preview + cancel-on-release + landscape-only Stereo AR gaze placement — 🧪 pending re-test. |
| `quest-browser` | Occasional | — | Meta Quest 3 | Controllers implemented; native `XRHand` (`quest-hands.js`) updated with activator & drag preview — pending headset verification. |
| `stereo-vr-box` | Regular (on A56) | — | Galaxy A56 + passive VR Box | Landscape-only non-WebXR Camera + `StereoCamera` + `DeviceOrientation` + virtual-plane gaze placement + clickable touch & 3D gaze Re-place/Recenter/Exit (`js/xr/stereo-ar.js`) — 🧪 pending VR Box re-test. |
| `android-non-chrome` | Regular (on A56) | — | Firefox Android | P3 3D tabletop fallback + Stereo AR implemented; pending Firefox Android test. |
| `desktop` | Regular | 2026-12-31 | Linux / Desktop Firefox | Node suite **126/126** passes; `?mode=3d` ✅ and `?showcase=1` ✅ verified on desktop Firefox. |
| `ios-safari` | Occasional (borrow device later) | — | iOS Safari | P3 3D tabletop fallback implemented; pending device test. |
