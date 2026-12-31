# URL Options

Query options are case-sensitive. Add them after the page name with `?`, and join multiple options with `&`.

## Main app (`index.html`)

| Option | Effect |
| --- | --- |
| `debug=1` | Starts the debug HUD and debug visual layers (including `sel[...]:` hand/Quest selection telemetry). The Debug button can toggle them while the app is running. Enables the debug-only `fen` loader. |
| `selectionDebug=1` | Highlights selected squares in yellow and logs the tapped square and its occupant. Also starts the debug HUD/layers and enables `fen`. |
| `fen=<position>` | Loads a chess position in FEN notation for testing end conditions and board positions. It is read only when `debug=1` or `selectionDebug=1` is also present. Invalid FEN is logged and the standard starting position is used. Encode spaces and reserved URL characters. |
| `xrlayers=1` | A/B test for the WebXR projection-layers path. It disables the Android Chrome compatibility workaround that otherwise removes projection-layer APIs when available. Use the default (omit this option) for the workaround path. |
| `models=procedural` | Keeps the procedural chess pieces and board instead of loading `assets/models/chess-set.glb`. Omit it to use the local GLB, with automatic procedural fallback if loading fails. |
| `theme=walnut\|aubergine\|classic` | Selects the initial board, piece, and HUD theme (`walnut` default, `aubergine` dark-violet & gold, or `classic` green & cream). |
| `locale=fa\|en` | Selects the interface language and direction (`fa` Persian RTL with Persian numerals, or `en` English LTR). Overrides the saved toggle preference. |
| `aa=0` | Disables WebGL antialiasing on the main app renderer for performance testing. Default is on. |
| `shadow=0\|512\|1024` | Sets directional shadow map resolution (`512` or `1024`) or disables shadows (`0`). Default is `1024` with on-demand updates. |
| `xrscale=<0.5..1>` | Sets the WebXR framebuffer scale factor (clamped to `0.5`–`1.0`) for performance tuning. Default is `1`. |
| `outlines=0` | Hides the piece outline meshes to cut piece draw calls and triangles in half. Default is on. |
| `quest=1\|0` | Forces Meta Quest controller + 3D helper workflow on (`1`) or off (`0`). Auto-detected by default on Quest Browser (`OculusBrowser` / `Quest` user agents); Android phones remain unchanged. |
| `hands=1\|0` | Pre-enables (`1`) or disables (`0`) hand-gesture interaction on start. Also toggleable via the in-game **Hand** toolbar button or **Settings** sheet, where you choose the single activator (**Pinch** or **Index**) and can toggle the **Hand gesture status panel** (live skeleton + status chip). On Android Chrome, requests optional `camera-access` for on-device MediaPipe tracking; on Meta Quest 3, enables native WebXR `hand-tracking` (`XRHand`). Camera frames stay on the device. |
| `handgpu=1` | Asks MediaPipe for its GPU delegate instead of the default CPU delegate. On Galaxy A56 (Android 17, Chrome 159), GPU proved **slower than default CPU**; keep CPU as the default. |
| `gaze=1\|0` | Pre-enables (`1`) or disables (`0`) hands-free **Gaze selection** (screen-center reticle, 0.8 s hold). Also toggleable in the **Settings** sheet and enabled automatically inside Stereo AR mode. |
| `stereo=1` | Requests non-WebXR **Camera + Side-by-Side Stereo AR** mode (landscape-only, `getUserMedia` + `StereoCamera` + `DeviceOrientation` + virtual tabletop gaze placement + 3D gaze toolbar). Also toggleable from the in-game **Settings** sheet and the landing screen button on mobile devices. |
| `ipd=<0.04..0.08>` | Tunes eye separation (meters) for Stereo AR mode. Default is `0.064`. |
| `mode=3d` | Launches the non-AR 3D tabletop view directly (also auto-enabled when WebXR `immersive-ar` is unsupported). Drag to orbit, pinch or scroll wheel to zoom, tap squares to play. |
| `showcase=1` | Enables Contract 43 `CS-35` live-preview embed mode: hides all HUD/controls/dialogs, mutes audio, caps pixel ratio at `1×` and rendering at `≤ 30 fps`, and gently orbits the centered 3D board. |
| `host=<origin>` | Dormant unless set. Activates the Contract 43 `{ m3: 1 }` `postMessage` bridge (`js/net/host-link.js`) strictly pinned to `<origin>`. Test locally in a browser via `tools/mock-3miz-host.html`. Standalone play is unchanged when omitted. |

Examples:

```text
index.html?debug=1
index.html?selectionDebug=1
index.html?debug=1&fen=7k%2F5Q2%2F6K1%2F8%2F8%2F8%2F8%2F8%20b%20-%20-%200%201
index.html?debug=1&xrlayers=1
index.html?models=procedural
index.html?aa=0&shadow=512&xrscale=0.8
index.html?hands=1
index.html?hands=1&handgpu=1
```

The FEN example loads a stalemate position. For a different test position, replace its value with URL-encoded FEN.

## AR smoke test (`ar-test.html`)

| Option | Effect |
| --- | --- |
| `overlay=1` | Requests and displays the DOM overlay for this standalone smoke test. It does not configure `index.html`; the main app requests the optional DOM overlay automatically. |
| `aa=1` | Enables WebGL antialiasing for the smoke test renderer. The default is off. |
| `xrlayers=1` | Has the same compatibility-workaround effect as on the main app. |

Example:

```text
ar-test.html?overlay=1&aa=1
```

## Interface controls

Board mode is not a query option. Once the board is placed, use **Edit** to enable one-finger translation and two-finger translation, scale, and rotation; use **Play** to return to chess taps and pinch-to-scale. **Reset transform** restores the board's placement-relative position, facing, and scale without changing the AR anchor.

## Hand control (`?hands=1` or in-game Settings)

When hand control is enabled, choose either **Pinch** or **Index** in the in-game **Settings** sheet (they no longer compete simultaneously). **Pinch** uses a fist-safe aspect-aware 2D matcher, shows a lifted 3D piece preview while dragging, moves when released on a legal square, and cancels selection if released early or illegally. **Index** uses a 3D/aspect-aware straightness matcher and dwells (~0.8 s) only on legal own pieces and legal target squares. The live gesture status chip & skeleton panel can be toggled independently inside **Settings**. If the browser does not grant `camera-access`, the status chip reports it and the normal game continues unchanged. The optional `handgpu=1` flag changes only the MediaPipe delegate.

