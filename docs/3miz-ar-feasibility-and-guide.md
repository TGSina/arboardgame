# Turning Any 3miz Board Game into Augmented Reality (AR) — Feasibility & Blueprint

This guide explains **how easily** existing 3miz board games (`games/*` and `contrib/*`) can gain an Augmented Reality mode, and the exact technical steps required.

---

## 1. Why AR Integration Is Surprisingly Straightforward on 3miz

Two architectural properties in both repos make AR a natural fit rather than a rewrite:

1. **Strict Rules / Rendering Separation:** Every 3miz game already separates pure deterministic rules (`server/rules.ts` + `Director` state stream) from rendering (`world.ts` / Pixi stage + HTML HUD). Replacing or augmenting the renderer with a WebXR AR view does **not** touch game rules, matchmaking, ratings, chat, voice, or replays.
2. **Exact Three.js Version Alignment:** Five 3miz games (`contrib/ludo`, `contrib/snakes-ladders`, `contrib/brass`, `contrib/china-town`, `contrib/splendor`) already use **`three@0.186.1`** — the exact same version used in `ARBoardGame`!

---

## 2. Ease & Effort by Game Tier

### Tier 1 — Easiest (Already Built on Three.js `0.186.1`)
**Games:** `contrib/ludo` (منچ), `contrib/snakes-ladders` (مار و پله), `contrib/brass` (`src3d`), `contrib/china-town`, `contrib/splendor`

These games **already have** 3D boards, 3D pieces, dice/token animations, contact shadows, raycasted picking, and an HTML overlay HUD. Converting one of these to AR takes roughly **1–3 days per game** once a shared `@3miz/ar-shell` helper exists:
- **What already works:** All 3D geometry, piece animations, GSAP timelines, `Director`, and HTML HUD.
- **What changes:**
  1. Remove the opaque studio backdrop/desk mesh when AR mode is active and initialize `WebGLRenderer({ alpha: true })` with `renderer.xr.enabled = true`.
  2. Parent the game's board/world root under an AR `boardRoot` scaled from game units (e.g. `ludo`'s `S = 10` units) to real-world meters (`~0.40–0.50 m`).
  3. Plug in our `xr-compat.js`, `xr/session.js`, `xr/placement.js`, `xr/gestures.js`, and `xr/manipulation.js` (tap-to-place reticle, Edit mode drag/twist/pinch, Meta Quest controllers).
  4. Route touch/XR `select` rays onto the board's local plane instead of assuming a fixed orbit camera.

### Tier 2 — Medium Effort (2D Spatial Board Games on PixiJS 8)
**Games:** `contrib/azul`, `contrib/catan`, `contrib/monopoly`, `contrib/risk`, `contrib/ticket-to-ride`, `contrib/seven-wonders-duel`, `contrib/citadels`

These games render a 2D board + tokens/tiles/roads/houses in PixiJS 8. Two AR paths exist:
- **Fast AR Path (2.5D Tabletop, ~3–5 days):** Keep the game's board texture rendered onto a 3D Three.js wooden slab (via `CanvasTexture`), and place simple 3D/extruded/GLB tokens (hex tiles, settlements, trains, Azul tiles) on top at the exact board coordinates already computed in the game's layout!
- **Full 3D AR Path (~1–2 weeks):** Author GLB meshes for board pieces (like `tools/generate-chess-set.py`) and mirror the `Director` scene animations in Three.js while keeping `@3miz/game-ui`'s HTML HUD intact.

### Tier 3 — Special UX Consideration (Card, Bluff & Hidden-Hand Games)
**Games:** `contrib/coup-royale`, `contrib/loveletter`, `contrib/explosive-kittens`, `contrib/flip7`, `contrib/one-left`, `contrib/bohnanza`, `contrib/dead-mans-draw`, `contrib/monopoly-deal`, `contrib/codenames`

Technically, placing a 3D tabletop + fanned cards in AR is easy. The **challenge is privacy (fog of war)**:
- On a **single local phone (pass-and-play)**, AR reveals the board/cards in physical space, so secret cards must stay hidden behind a "tap to peek" privacy shield.
- On **multiplayer 3miz (each player on their own phone/Quest)**, AR shines: the shared table, discard piles, coins, and other players' seat tokens sit in the center of the physical room/table in 3D AR, while **each player's private hand stays pinned to the bottom of their own phone screen** in the HTML `dom-overlay` HUD!

---

## 3. What Needs to Be Built Once (Shared Infrastructure)

To make adding AR to *any* 3miz game repeatable (plug-and-play) rather than custom per game:

1. **Extract a Shared `@3miz/ar-shell` Package (from `ARBoardGame/js/xr/*`):**
   - `xr-compat.js` (Android Chrome projection-layer workaround)
   - `support.js` (ARCore / WebXR / Quest detection + graceful 3D fallback)
   - `session.js` (WebXR loop, `dom-overlay`, hit-test, anchors, Quest controllers, on-demand shadows)
   - `placement.js` (reticle, ghost footprint sized dynamically to the game's board `width × depth` in meters)
   - `manipulation.js` + `gestures.js` (Play vs Edit mode: 1-finger drag, 2-finger pan/twist/pinch, scale clamp)
2. **Iframe Permissions-Policy Update in 3miz (`apps/web` + `contracts/43-game-client-sdk.md`):**
   - Add `xr-spatial-tracking` (and optional `camera`) to `<iframe allow="autoplay; fullscreen; gamepad; xr-spatial-tracking">`.
   - **Important browser caveat:** Some mobile browsers limit WebXR `dom-overlay` inside cross-origin iframes; therefore support either:
     - Direct in-iframe WebXR when permitted, **or**
     - A clean "Launch AR View" handoff (opening the game's AR entry URL in a top-level tab/window with a short-lived view token or postMessage channel back to the host tab).
3. **Standard AR HUD Chrome (`dom-overlay`):**
   - Every AR game needs 4 standard controls inside the WebXR DOM overlay: **Play / Edit board**, **Re-place**, **Reset transform**, and **Exit AR** — styled with `@3miz/game-ui` tokens so they match the rest of 3miz.
4. **Performance & Bundle Budgets (Shared by Both Projects):**
   - Initial compressed transfer **≤ 3 MiB** (`CS-33`), draw calls **< 60**, triangles **< 150k**, sustained **≥ 30 fps** (aim 60 fps) on mid-range Android phones (Galaxy A56), on-demand shadow updates, and pooled highlight/hint meshes (`InstancedMesh`).
5. **World-to-Meter Coordinate Convention:**
   - Standardize every AR-capable 3miz game board on `Y = up`, board centered at `(0, 0, 0)` on the `XZ` plane, footprint `~0.35–0.55 m` at scale `1.0`, so `placement.js` and `manipulation.js` work identically across Chess, Ludo, Snakes & Ladders, Catan, and Azul.
