# Detailed Comparison: ARBoardGame (AR Chess Prototype) vs. 3miz Platform

This document compares our current repository (`ARBoardGame`, an AR Chess prototype on `main`) against **3miz** (`3miz_platform/3miz-platform-zip`) across code architecture, tech stack, UI/UX, themes, 3D assets, pieces, input, audio, and protocol readiness.

> **Baseline note:** Sections 3–4 document the original `main` prototype baseline prior to P0–P4 compatibility commits on branch `3miz-platform-compatible`.

---

## 1. High-Level Summary Matrix

| Dimension | ARBoardGame (Current Prototype) | 3miz Platform & Games | Compatibility Gap / Opportunity |
|---|---|---|---|
| **Purpose** | Single-device local pass-and-play AR Chess prototype (Android WebXR + Meta Quest 3) | Full multiplayer board-game platform + 23 repo games (plus Chess & backgammon built bundles referenced in `KNOWN_ISSUES.md` `S2`/`S16` and `HeroCarousel.tsx:28`, with no source in the snapshot) | **High synergy:** Confirm ownership with 3miz — AR Chess can either upgrade 3miz's existing built Chess client/bundle *or* serve as the shared WebXR AR blueprint for 3miz board games |
| **Languages** | Vanilla ES Modules (`.js`) + JSDoc, Node ESM tests (`.mjs`) | TypeScript across platform, SDKs, web app, and games (`@3miz/*`) | Pure JS modules work directly or can stay ESM while adding a thin TypeScript/bundle wrapper if packaged for 3miz |
| **Build & Dependencies** | Zero build step (`importmap`), vendored `three@0.186.1`, `chess.js@1.4.0`, `@mediapipe/tasks-vision@1.2.3` in `lib/` | Vite + pnpm/npm workspaces; **5 games already use `three@0.186.1`** + `gsap` + `@3miz/game-ui` + `@3miz/game-client` | **Exact Three.js version match (`0.186.1`)!** No engine mismatch |
| **Rules Architecture** | `js/core/game.js` — pure JS, zero DOM/Three/XR deps, serializes FEN/PGN, emits typed events, 88+ tests pass | `server/rules.ts` pure deterministic rules shared between server (`GameDef`) and client previews | **Very clean match:** `core/game.js` is already headless and deterministic |
| **Rendering** | Three.js WebGL (`alpha: true`) + WebXR (`immersive-ar`, `hit-test`, `anchors`, `dom-overlay`) + on-demand `PCFShadowMap` | PixiJS 8 (most games) or Three.js `0.186.1` (`ludo`, `snakes-ladders`, `brass`, `china-town`, `splendor`) in an `<iframe>` | `alpha: true` + meter-scale `boardRoot` + WebXR session layer are unique to us and reusable for 3miz |
| **UI / UX & Theme** | English-only LTR, `system-ui`, generic white pills (`#fff`), dark `#101014` landing, cyan AR accents (`#00e5ff`/`#7be8ff`), cream/brown/forest dialogs (`#f5ecd0`/`#5a381c`/`#254f39`) | Bilingual `fa` (RTL, Persian digits) + `en` (LTR), `IRANYekanX`/`Vazirmatn`, warm paper (`#fffcf4`/`#f4f1e9`) & deep aubergine (`#120d1a`/`#1a1523`/`#2a2140`), brand violet `#6c3df0`, solid pop shadows, unified sheets & `Coach` | **Largest UI/UX gap:** Our HUD, typography, icons, dialogs, landing card, and color tokens do not match 3miz yet |
| **Platform Integration** | Standalone `index.html`, URL query flags (`?debug=1`, `?hands=1`, etc.), no networking | `<iframe>` Contract 43 (`postMessage` `{ m3: 1 }`), Contract 40 server, `manifest.json` + `game.json` bundle | Needs `HostLink` adapter (`init`, `state`, `cmd`, `end_ui`), `manifest.json`/`game.json`, and `xr-spatial-tracking` iframe permission |

---

## 2. Code, Architecture & Stack Comparison

### 2.1 Module Layout & Data Flow
- **Our Project (`js/`):**
  - `js/main.js` — composition root wiring `core/`, `xr/`, `view/`, `ui/`, `input/`, `debug/`.
  - `js/core/game.js` & `squares.js` — pure chess state (`chess.js`), stable piece IDs (`white-p-e2`), `legalTargetsFrom()`, `tryMove()`, `serialize()`, `undo()`.
  - `js/xr/` — `xr-compat.js` (Android Chrome projection-layer workaround), `support.js`, `session.js`, `placement.js`, `gestures.js`, `manipulation.js`, `platform.js`, `quest-controllers.js`, `quest-panel.js`, `hand-camera.js`.
  - `js/view/` — `board.js`, `board-scene.js`, `board-view.js`, `pieces.js`, `model-loader.js`, `animations.js`, `move-hints.js`, `interaction.js`.
  - `js/ui/` — `hud.js`, `promotion.js`, `game-dialog.js`, `sound-effects.js`, `hand-indicator.js`.
  - `js/input/` — `hand-gesture.js`, `hand-detector.js`, `hand-mode.js`.
- **3miz Reference Game (`contrib/catan`, `contrib/ludo`):**
  - `server/` — `rules.ts` (pure), `game.ts` (`GameDef`), `anim.ts` (scene grouping), `bot.ts`, `main.ts`.
  - `client-src/src/` — `main.ts`, `director.ts`, `world.ts` (Three.js scene in `ludo`/`snakes-ladders`), `style.css`, `i18n.ts`, `types.ts`.
  - Uses `@3miz/game-ui` (`core`, `hud`, `fx`, `layout`, `dev`, `audit`, `offline`) and `@3miz/game-client`.
- **Comparison:**
  - Our one-way data flow (`touch/hand -> intent -> core/game.js -> events -> view/* & ui/*`) mirrors 3miz's `cmd -> server/rules -> state/events -> Director -> world & Hud`.
  - **Missing in our repo:** A `HostLink` abstraction separating "local hot-seat engine" from "3miz iframe `postMessage` host (`state` / `cmd` / `ack` / `init` / `end_actions`)", and a deterministic `Director` queue for replayed/remote moves.
  - **Missing in 3miz:** `apps/web/src/pages/TablePage.tsx:798-799` and `contracts/43-game-client-sdk.md` currently render `<iframe sandbox="allow-scripts allow-same-origin" allow="autoplay; fullscreen" />` without `gamepad`, `xr-spatial-tracking` (needed for WebXR inside an iframe), or `camera` (needed for `?hands=1`).

### 2.2 Testing & Quality Gates
- **Ours:** `npm test` runs `node --test tests/*.test.mjs` — **88+ passing unit/integration tests** covering rules/perft, squares, pieces, GLB loading, gestures, manipulation, interaction, Quest workflow, sound effects, stability, and M8 hand tracking/pointer/gaze.
- **3miz:** `node --test --import tsx`, `python3 tools/contract-test/contract_test.py` (JSON Schema + JCS + probe oracle), `npm run check:icons`, and headless Playwright `tools/ui-audit` across phone portrait (`347×553`), phone landscape (`640×280`), tablet, and desktop in `fa` and `en`.
- **Gap:** We have no automated RTL/Persian UI layout check or viewport matrix check (`347×553`, `640×280`); local schema validation for draft `manifest.json`/`game.json` is added in P4.

---

## 3. UI / UX Comparison

| UI Element | ARBoardGame (`index.html`, `css/style.css`, `js/ui/*`) | 3miz (`apps/web` & `@3miz/game-ui` / `ludo`) | What Changes Without Changing Logic |
|---|---|---|---|
| **Language & Direction** | English-only, hardcoded strings (`main.js`, `hud.js`, `game-dialog.js`, `support.js`), LTR only | Bilingual `fa` (RTL, Persian numerals `۰۱۲۳۴۵۶۷۸۹`, natural Persian copy) + `en` (LTR), driven by `init.locale` & `init.dir` | Extract all UI strings into `i18n.js` (`L(fa, en)` + `num()`); flip HUD anchors for `rtl`/`ltr` |
| **Typography** | `system-ui, sans-serif`; uppercase `letter-spacing: .06em–.09em` on `#turn-indicator` & `#hand-chip` | `IRANYekanX` (licensed) / `Vazirmatn` (OFL fallback), weights `360 / 520 / 700` max, `letter-spacing: 0` (critical for Persian ligatures!), `line-height: 1.55–1.8` | Bundle `Vazirmatn` (open-source) with `IRANYekanX` first in stack; remove `text-transform: uppercase` and `letter-spacing` when Persian is active |
| **Color Palette (UI)** | Dark landing `#101014` / `#181a22`; pure `#fff` floating pill buttons (`#controls button`); cyan `#7be8ff` subtitles; cream `#f5ecd0` + `#5a381c` dialogs | No pure white/black. **Platform:** warm paper `#fffcf4`/`#f4f1e9`, ink `#1b1229`, brand violet `#6c3df0`, dark aubergine `#120d1a`/`#1a1523`. **Game HUD:** `--paper: #fff6e4` or `--lu-paper: #2a2140`, `--ink: #0c2c43` / `#120c1a`, `--gold: #f4c24f` / `#ffc23d`, `--danger: #ef5a3c` | Adopt CSS custom property tokens (`--m3-ink`, `--m3-paper`, `--m3-accent`, `--m3-gold`, `--m3-danger`, `--m3-pop`) and `applyTheme()` override support |
| **Button & Panel Style** | Flat white rounded pills (`border-radius: 999px`, `border: 0`, no press depth); square-ish `8px` modals | Circular tool buttons (`38–42px`, `3px` ink border + inner gold ring + `--pop: 0 4px 0 var(--ink)` press-down), or aubergine lacquer plates; sticky-footer modal sheets | Restyle `#controls`, `#turn-indicator`, `#promotion-dialog`, `#game-dialog`, `#landing` with 3miz ink borders, pop-shadow press physics, and clean SVG icons |
| **Top / Turn Status** | `#turn-indicator` pill (`white to move`) + separate `#status` box (`White to move - check.`) — slightly redundant | Single clear player plaque/prompt with seat color, breathing dots when opponent acts, check alert, and timer bar | Unify turn badge + status strip into a compact 3miz-styled top prompt/plaque that doesn't crowd `347×553` phones |
| **End-of-Game & Resign** | `#game-dialog` modal (`New game` / `Dismiss`) | Unified result sheet (`hostReady({ endUi: true })`) showing winner, summary, and platform actions (`rematch`, `replay`, `buy`, `back`) | Keep `game-dialog.js` state machine; adapt its markup/slots so it works standalone *and* hosts 3miz `end_actions` |
| **Rules / Settings / Coach** | None in-game (`URL_OPTIONS.md` flags only; Edit/Play/Reset/Zoom/Debug/Anchor buttons on screen) | Standard tool column/bar: **Rulebook**, **Settings** (sound, fast animations, reduced effects, language/theme), **Fullscreen**, **Leave table**, plus first-game **Coach** tips | Move secondary buttons (`Debug`, `Anchor`, `Sound mute`, `Board scale`, `Rules/Help`) into a clean Settings/Tools drawer so the AR viewport stays uncluttered |
| **Pre-AR Landing Screen** | `#landing` dark card explaining WebXR support and Edit gestures | Branded 3miz splash (4 turning tiles or game emblem) + clean warm paper/aubergine card with `START AR` CTA and fallback guidance (or 3D non-AR fallback view!) | Restyle `#landing` to 3miz's design tokens and offer bilingual guidance |
| **Accessibility** | Basic `aria-*` and `focus-visible` outline (`#008ca8`), `beforexrselect` on dialogs | Strict `user-select: none`, `touch-action: manipulation`, ≥4.5:1 contrast, no color-only cues, `prefers-reduced-motion` | Keep our `aria-*` + `beforexrselect`, add `user-select: none` on HUD, `reduced-motion` support, and shape/icon pairing |

---

## 4. Themes, Pieces & 3D World Comparison

### 4.1 Board & Squares
- **Ours (`js/view/board.js` & `tools/generate-chess-set.py`):**
  - Procedural board: dark brown frame (`#4a2f1a` / `#5a381c`), gold inner trim (`#c9a46a`), **dark green (`#3f7d3a`) and cream (`#f5ecd0`)** tournament squares, algebraic labels (`a–h`, `1–8`).
  - Shipped GLB (`assets/models/chess-set.glb`): named nodes (`board`, `pawn`, `rook`, `knight`, `bishop`, `queen`, `king`), 0.40 m playing area (0.05 m squares), normalized pivots.
- **3miz (`art-directory/`, `contrib/ludo`, `contrib/azul`, `contrib/catan`):**
  - Avoids green felt/casino associations (our chess board is tournament wood/green, which is fine, though warm walnut `#8a5f38`/`#b98a55` + ivory `#f3e6c8` or Azul-inspired ceramic themes fit 3miz's warm aesthetic even better).
  - Supports **themeable worlds / skin packs** (`applyTheme()` for HUD + material/texture palettes for the board & pieces).
- **Compatibility Upgrade:**
  - Parameterize board/piece materials and colors into a **Theme Registry** (e.g., `classic-tournament` preserving current `#3f7d3a`/`#f5ecd0`, `3miz-walnut` matching `ludo`'s `#b98a55`/`#f3e6c8`/`#2a1c22`, `aubergine-royal` matching 3miz dark mode `#2a2140`/`#ffc23d`, and `azul-ceramic` matching `#1b8fb0`/`#fff6e4`). All share the exact same `board.js` / `pieces.js` / `chess-set.glb` geometry!

### 4.2 Pieces & Visual Cues
- **Ours (`js/view/pieces.js` & `js/view/move-hints.js`):**
  - White pieces `#fff2d6` (`roughness: 0.38`) with `#171717` BackSide outline; Black pieces `#24242c` (`roughness: 0.32`) with `#f2f2e8` BackSide outline.
  - Note: 3miz `contrib/AGENTS.md` and `aesthetic-principles.md` explicitly praise cartoon/ink outlines for readability over busy backgrounds (which we already have!) and soft contact shadows (our `ShadowMaterial` catcher + directional shadow map).
  - Hints: cyan selected square (`#00d8ff`), mint circle empty targets (`#35f0c2`), red ring captures (`#ff4b55`), orange/amber last-move highlights (`#ffc857` / `#ff7a45`), pulsing red check ring.
- **3miz Rules to Check:**
  - **No color-only meaning:** Our empty targets (filled circle) vs capture targets (hollow ring) vs check pulse (large pulsing ring) vs selected tile (filled square) ALREADY distinguish by **shape + color**!
  - **No pure black/white outlines:** Shift `#171717` / `#f2f2e8` outlines slightly warmer (`#1b1229` ink / `#f5efe1` warm ivory) so they align with 3miz's no-pure-black/white rule.

### 4.3 Audio & Feedback
- **Ours (`js/ui/sound-effects.js`):** Web Audio API synthesizer (`select`, `move`, `capture`, `check`, `game-over`), zero external assets — matches 3miz's CSP and bundle-size philosophy (`packages/ts/game-ui/src/core/audio.ts` also synthesizes sounds via Web Audio!).
- **Gap:** We have no user mute toggle, no `sound` setting persistence, and no `audio { duck: true }` handling for 3miz voice calls.

---

## 5. Summary of Strengths We Should Preserve

1. **Pure headless `core/game.js`:** Already passes 88+ tests and matches 3miz's strict separation of rules from rendering.
2. **Same Three.js version (`0.186.1`):** Directly compatible with 3miz's 3D games (`ludo`, `snakes-ladders`, `brass`, `china-town`, `splendor`).
3. **Mobile AR performance hygiene:** Pooled `InstancedMesh` hints, on-demand shadow map updates, GLB budget (`CS-33` compressed initial transfer <= 3 MiB; raw `assets/models/chess-set.glb` is `535,308` bytes, `lib/fonts` is `384K`, `lib/three` is `7.8M`, and optional `lib/mediapipe` is `23M` — lazy-loaded only when hand tracking is enabled), `xr-compat.js` workaround, and Meta Quest 3 controller workflow.
4. **Local zero-network assets:** Self-contained `lib/` and Web Audio synthesis fit 3miz's strict `connect-src 'self'` CSP and offline-play model (`CS-36`).
