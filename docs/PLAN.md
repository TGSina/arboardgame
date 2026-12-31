# ARBoardGame → 3miz Platform Compatibilization & Development Plan

Living plan on branch `3miz-platform-compatible` (branched from `main` commit `5463bb5`).
Status legend: ⬜ not started · 🟦 in progress · 🧪 testing · ✅ stable (gate passed)

> **Core rule:** Keep all existing chess rules (`js/core/game.js`), WebXR tracking/placement/manipulation (`js/xr/*`), Quest 3 workflow, and 3D rendering logic intact. Adapt **UI/UX, theming, i18n, audio/settings controls, and host-protocol boundaries** so AR Chess fits 3miz seamlessly — both standalone and embedded inside 3miz.

---

## 0. Working Rules

1. **Zero logic regression:** `npm test` (123 tests passing as of 2026-12-31) must remain green after every milestone, with new tests added for theme tokens, i18n, settings, and host adapter behavior.
2. **Pure rules stay pure:** `js/core/game.js` and `js/core/squares.js` remain free of DOM, Three.js, and WebXR imports.
3. **No mandatory build step in standalone mode:** Continue supporting direct ES modules in `index.html` while keeping a clean entry/bundle structure compatible with `templates/game-bundle` (`game.json`, `manifest.json`, Vite/rollup packager if deployed to 3miz).
4. **3miz Design Fidelity:**
   - Warm paper (`#fffcf4`/`#f4f1e9`) and deep aubergine (`#120d1a`/`#1a1523`/`#2a2140`) surfaces; no pure `#000`/`#fff`.
   - Font stack: `IRANYekanX` (when hosted on 3miz with license) falling back to bundled open-source `Vazirmatn` (SIL OFL) and `system-ui`; max weight `700`; `letter-spacing: 0` in Persian RTL.
   - Solid ink outlines (`--line`), offset pop shadows (`--pop`), Tabler-style consistent SVG icons (one icon = one meaning).
   - Phone portrait first (`347×553` iframe stage and mobile WebXR DOM overlay), then phone landscape (`640×280`), tablet, and desktop/Quest.

---

## 1. Platform Compatibilization Milestones (New)

### P0: Theme System, Typography & Design Tokens ✅
*(Confirmed OK on Galaxy A56 Chrome 159, 2026-12-31)*
**Goal:** Align visual language (colors, fonts, borders, shadows, buttons, dialogs) with 3miz without altering any AR or chess behavior.
**Work:**
- Vendor open-source `Vazirmatn` (`woff2`) into `lib/fonts/` (and hook `IRANYekanX` CSS font-face for 3miz deployment without shipping proprietary font files outside 3miz's licensed origin).
- CSS tokens live in `css/style.css` (custom properties `--page-bg`, `--surface`, `--plate`, `--paper`, `--ink`, `--accent`, `--gold`, `--danger`, `--good`, `--line`, `--pop`) with `applyTheme(themeObj)` in `js/theme/themes.js` matching `@3miz/game-ui/hud`. *(Note: no separate `css/tokens-3miz.css` file was created.)*
- Restyle `#landing`, `#controls`, `#turn-indicator`, `#status`, `#promotion-dialog`, `#game-dialog`, and `#hand-chip` using 3miz ink outlines, pop-shadow press feedback, and non-pure-black/white surfaces.
- Add 3D board & piece **Theme Presets** (`js/view/themes.js` + `?theme=` URL flag):
  - `3miz-walnut` (default 3miz look: warm walnut/ivory `#b98a55` / `#f3e6c8` + `#1b1229` ink outlines)
  - `aubergine` (deep aubergine `#2a2140` / `#ffc23d` accent matching `contrib/ludo`)
  - `classic` (preserves original `#3f7d3a` / `#f5ecd0` tournament board)
**Exit:** Visual parity with 3miz UI tokens on light/dark/AR overlay; zero gameplay or WebXR change; unit tests for `applyTheme` and 3D theme presets pass.

### P1: Bilingual i18n (`fa` RTL / `en` LTR) & Persian Numerals ✅
*(Confirmed OK on Galaxy A56 Chrome 159, 2026-12-31)*
**Goal:** Make every UI string, dialog, status message, and fallback screen bilingual (`fa` + `en`) with automatic RTL/LTR layout.
**Work:**
- Create `js/ui/i18n.js` modeled on `@3miz/game-ui/core` (`setLocale`, `L(fa, en)`, `num()` for Persian digits `۰–۹`, `dir` switching on `<html>`).
- Support `?locale=fa|en` (default `en` or `fa` selectable) and `init.locale` / `init.dir` from 3miz host.
- Translate all strings in `index.html`, `js/main.js`, `js/ui/hud.js`, `js/ui/game-dialog.js`, `js/ui/promotion.js`, `js/xr/support.js`, `js/xr/quest-panel.js`, and `js/input/hand-mode.js`.
- Make HUD corner placement (`#top`, `#controls`) RTL-aware (`inset-inline-start` / `inset-inline-end` or consistent corner rules like `contrib/ludo`).
- Enforce `letter-spacing: 0` and `text-transform: none` in RTL so Persian characters never break.
**Exit:** Switching `?locale=fa` and `?locale=en` renders natural Persian and English across all HUD states and dialogs without text clipping at `347×553` and `360px` widths.

### P2: 3miz HUD Ergonomics, Settings/Rules Sheets & Audio Controls ✅
*(Confirmed OK on Galaxy A56 Chrome 159, 2026-12-31; internal `M8` / `(Gaze dwell)` user-facing labels removed)*
**Goal:** Declutter the AR HUD to match 3miz's tool-bar + bottom-sheet UX while keeping Play/Edit/Re-place fast to reach.
**Work:**
- Replace generic text buttons with crisp Tabler-compatible inline SVG icons (respecting 3miz's one-icon-one-meaning rule) and a compact tool cluster: **Rules (book)**, **Settings (gear)**, **Sound toggle**, **Edit/Play board mode**, **Re-place**.
- Move diagnostic controls (`Debug`, `Anchor`, `Theme selector`, `Language toggle`, `Hand mode / activator / status panel`, `Gaze`, `Stereo AR`) into a **Settings sheet** (sticky footer, `beforexrselect` safe) while keeping `Debug` accessible via `?debug=1`. Board resize/reset stays in the in-game Edit mode controls (not duplicated inside Settings).
- Add a **Rules sheet** (concise Persian/English Chess rules + AR placement/gesture guide).
- Add persistent local `Settings` (`sound`, `reducedMotion`, `theme`, `locale`) and update `js/ui/sound-effects.js` to respect `muted` and `duck` (for 3miz voice calls).
- Add an optional **First-Time Coach** (`Coach`) tip sequence for AR placement and move selection.
- Update `#game-dialog` to support `end_ui` style slots (winner summary + New game / Rematch / Replay / Back to games).
**Exit:** Clean unobstructed AR viewport on phones; Settings/Rules sheets never leak taps (`beforexrselect`); sound mute & preferences persist and pass unit tests.

### P3: Non-AR 3D Tabletop Fallback & 3miz `?showcase=1` Support ✅
*(Confirmed on mobile Chrome & desktop Firefox, 2026-12-31; warm radial showcase backdrop added)*
**Goal:** Eliminate the dead-end fallback when WebXR is unavailable (desktops, iOS Safari, unsupported browsers, or 3miz homepage live preview) by rendering the exact same 3D board and pieces on a standard interactive 3D camera stage.
**Work:**
- Add a lightweight **3D Tabletop Camera mode** (`js/xr/tabletop-fallback.js`) that activates when `immersive-ar` is unsupported or `?mode=3d` is passed — using the exact same `boardScene`, `boardView`, `MoveHints`, `MoveAnimator`, and `core/game.js`.
- Add `?showcase=1` support (Contract 43 CS-35): hides interactive controls/HUD, caps at 1× DPR and ≤ 30 fps, centers the 3D board for 3miz's homepage live-game embed.
- Keep `START AR` prominent whenever WebXR `immersive-ar` IS supported, with seamless fallback to 3D Tabletop mode on non-AR devices.
**Exit:** Chess is playable on every device (AR on supported Android/Quest, 3D Tabletop on desktop/unsupported browsers) and works inside `?showcase=1` embeds.

### P4: 3miz Host Protocol Adapter (`Contract 43`) & Bundle Metadata (`Contracts 30 & 36`) 🟦
*(Client-side dormant `js/net/host-link.js` and schema-validated draft `manifest.json` / `game.json` implemented; packaging ZIP + `TablePage.tsx` iframe `allow` + Chess `game_id` ownership await 3miz team sign-off)*
**Goal:** Allow AR Chess to run inside 3miz's `<iframe>` host (`https://g.3miz.ir/chess/...`) or offline runner (`CS-36`) via a clean `HostLink` transport boundary.
**Work:**
- Create `js/net/host-link.js` implementing Contract 43 (`{ m3: 1, ... }` `postMessage`):
  - Handshake: `loaded` → `init` (`locale`, `dir`, `theme`, `sound`, `reduced_motion`, `me.seat`, `participants`, `packs`) → `ready ({ shows_end: true, end_ui: true })`.
  - Input/State: routes `tryMove` / `resign` through `host.cmd()` when embedded, and applies remote `state` snapshots/deltas to `core/game.js` + `MoveAnimator` (keeping local hot-seat mode when running standalone without `?host=`).
  - Host events: `audio { duck }`, `visibility`, `resize`, `end_actions` / `end_action`, `leave`, `haptic`, `toast`.
- Add `manifest.json` and `game.json` descriptors (Contract 30 & 36) plus a packaging script (`tools/build-3miz-bundle.mjs`) that outputs a compliant ZIP bundle. Local interactive test harness added at `tools/mock-3miz-host.html`.
- Document the two small 3miz host-side updates required for in-iframe WebXR:
  1. Add `xr-spatial-tracking` (and optional `camera`) to `<iframe allow="autoplay; fullscreen; gamepad; xr-spatial-tracking">` in `apps/web/src/pages/TablePage.tsx` and Contract 43 `CS-11`.
  2. Provide an optional "Open in AR" top-level window/tab handoff if a mobile browser restricts `dom-overlay` inside cross-origin iframes.
**Exit:** Verified `postMessage` handshake + move sync against a local mock 3miz host harness and valid bundle ZIP structure.

### P5: 3miz Authoritative Chess Server & Multiplayer (`Contract 40`) ⬜
**Goal:** Connect AR Chess to a deterministic 3miz `GameDef` server so players can play rated/unrated online chess, with clocks, spectators, replays, and bots inside 3miz — in either 3D or AR view.
**Work:**
- Implement `server/rules.ts` & `server/game.ts` using `@3miz/game-server-sdk` (`GameDef`, deterministic state using `chess.js`, chess clocks, draw offers, resignation, per-view state).
- Implement `server/bot.ts` (`easy` / `basic` / `hard` levels for 3miz offline & bot tables).
- Connect `js/net/host-link.js` to authoritative server states (`view`, `seq`, `ack`, `cmd_failed`) and `Director`-style backlog snapping on reconnect/replay.
- Add Contract 60 conformance & determinism tests (same seed + inputs = identical JCS hash).
**Exit:** Full online match, reconnect/replay, bot match, and AR visualization working end-to-end against 3miz devkit/platform stack.

---

## 2. Remaining Milestones Migrated from `docs_pre/PLAN.md`

The following items from the original `docs_pre/PLAN.md` (M3–M7.1 hardware verification gates, M8 hand-gesture completion, and M9 online multiplayer) are preserved here at the end of the compatibilization plan:

> **Execution priority (2026-12-29):** Finish **M8** (hand gesture gameplay + UI toggle + Quest 3 `XRHand` + gaze fallback) first, then resume **P3–P5** platform compatibilization milestones.
> **Multi-platform tracking:** See [PLATFORM_MATRIX.md](./PLATFORM_MATRIX.md) for per-platform capabilities, implementation status, and device test results.

### Legacy Gates Status (from M3–M7.1 & M8.1) ✅
- ✅ **M3/M4 phone gate (2026-12-28):** Passed — scholar's mate, both castles, en passant, promotion, pinned piece hints, draw/checkmate/resign dialogs, and FPS/draw-call metrics confirmed.
- ✅ **M5 phone gate (2026-12-28):** Passed — Edit mode drag/twist/pinch clamping and surface manipulation confirmed.
- ✅ **M6 phone gate (2026-12-28):** Passed — `chess-set.glb` shading, scale, and triangle/draw-call budget confirmed.
- ✅ **M7/M7.1 thermal & stability gate (2026-12-29):** Passed — ~7-min continuous game with `hands=1` & `debug=1` on Galaxy A56 (Android 17, Chrome `159.0.8154.112`): battery `68% → 65%`, mild warmth, `heap` flat at `11MB`, anchor rock solid (`board world` steady within ~1 cm). Identified & fixed **shadow-map storm bug** (`shd 1716 → 3383` caused by ARCore anchor jitter on `matrixWorld`), top status-bar overlap, and `·` vs `۰` separator ambiguity.
- ✅ **M8.1 phone gate (2026-12-29):** Passed — `camera-access` granted natively alongside `plane-detection`, `anchors`, `hit-test`, `dom-overlay`. All gestures (`fist`, `open palm`, `victory`, `pinch`, left/right hand) detected accurately with aligned skeleton. Key UX gap noted: real hand pixels sit behind the virtual board (no depth occlusion); addressed in M8.2/M8.3 with 3D foreground cursor + drop line + piece-grab indicator (and native 3D `XRHand` on Quest 3).

### M8.2 / M8.3: Hand-Gesture Chess Selection, Quest 3 `XRHand`, Gaze & Stereo AR 🧪
*(Updated 2026-12-31 after A56 Chrome 159 feedback: separated `pinch` vs `index` activators in Settings with dedicated CV matchers (`matchPinch` / `matchIndexPoint`), toggleable hand status panel in Settings, mandatory 3D selected-piece highlight + lifted pinch piece preview + audio cues, strict pinch cancel-on-early-release, legal-only index dwell, and overhauled Stereo AR to landscape-only with virtual-surface gaze placement + clickable touch/3D gaze controls — pending device re-test)*
- **Pure pointer engine (`js/input/hand-pointer.js`) & gesture matchers (`js/input/hand-gesture.js`):** Adaptive smoothing, square hysteresis, separate `matchPinch` (aspect-aware 2D, fist-safe) and `matchIndexPoint` (3D straightness + thumb-independent) matchers, `800 ms` dwell activation, and `450 ms` post-activation cooldown.
- **3D selection & cursor visuals (`js/view/board-view.js`, `js/view/hand-cursor.js`):** Always-on glowing 3D selected-piece overlay + slight lift, translucent dragged piece preview following pinch (green on legal targets, coral on illegal squares), fingertip orb, vertical drop line, and dwell progress ring.
- **Android Chrome (`js/input/hand-mode.js`):** In-game **Hand toggle button** (`#btn-hand`) + **Settings** controls for `handMode`, `handActivator` (`pinch` or `index`), and `handDebugChip` (live skeleton + chip). Pinch requires holding closed to a legal target (early/illegal/off-board release cancels selection); index dwells only on legal own pieces and legal targets.
- **Meta Quest 3 (`js/xr/quest-hands.js`):** Optional WebXR `hand-tracking` (`XRHand`, 25 batched 3D joint spheres/hand) following the same `pinch` vs `index` activator setting, drag preview, and cancel-on-early-release semantics.
- **Gaze-reticle dwell & Stereo AR (`js/input/gaze-mode.js`, `js/xr/stereo-ar.js`):** Gaze & Stereo AR toggles live inside **Settings**. Stereo AR is **landscape-only** (rotate prompt in portrait), starts in gaze **placing** phase on a virtual tabletop plane (`1.8 s` steady hold to place), exposes both fixed top-center touch controls (`z-index: 20` outside `#stereo-bg`) and a 3D gaze-dwell toolbar (**Re-place / Recenter / Exit**).

### M9: Online Multiplayer & 3miz Backend Finalization ⬜
*(Moved from `docs_pre/PLAN.md` M9 — now unified with P4/P5 above)*
- Integrate `game.serialize()` / event stream with 3miz's `net/transport` (`HostLink` + Socket.IO/NATS via `apps/web`), server-authoritative validation, reconnect via FEN/PGN/snapshots, and per-player local AR board placement synchronized over the shared table state.

---

## 3. Safe Standalone Work vs. Blocked on 3miz Team (2026-12-29)
**Safe to implement & test directly in this repo (no 3miz team confirmation needed):**
- Selected-piece name readout (DOM `#selected-piece` + Quest 3D panel + bilingual piece labels) and hand/pinch/index/Quest selection hardening + diagnostic telemetry.
- P2 leftovers: missing Persian gesture labels, `isolate()` / `cleanName()`, Persian separator cleanup, theme-safe sticky sheet footer gradient, partial/kebab-case `applyTheme()`, persisted first-time Coach tips, dormant `end_ui` result slots in `#game-dialog`, and doc sync.
- P3: `js/xr/tabletop-fallback.js` non-AR 3D tabletop mode (`?mode=3d` or auto when `immersive-ar` is unsupported) + `?showcase=1` (`CS-35`).
- P4 (client-side dormant only): `js/net/host-link.js` (`?host=<origin>` gated), local mock host tests, draft `manifest.json` + `game.json` validated locally against snapshot JSON Schemas (placeholder `game_id` & URLs).

**Wait for 3miz teammates / developers before implementing:**
- Existing built Chess bundle / `game_id` ownership (`S2` / `S16`) and whether AR Chess replaces or ships alongside it.
- Production Contract 43 details after `v11.38` (`cmd_failed` emission, `voice` payloads, `end_actions` offers, `reveal.ts`).
- Host-side edits in 3miz `apps/web/src/pages/TablePage.tsx` (`<iframe allow="... gamepad xr-spatial-tracking camera">` and optional top-level AR tab handoff).
- Production `g.3miz.ir` packaging/CSP, `kind: "source" | "image"`, `IRANYekanX` licensing, and `lib/mediapipe` (23M) lazy-hosting vs `CS-33` 3 MiB transfer budget.
- Monetization/SKUs, catalog store art & marketing copy, social/voice backend hooks, `OFFLINE_GAMES` / `live_display.board_games` enrollment.
- P5 authoritative multiplayer server (`server/*`) and Contract 60 conformance against the real 3miz stack.
