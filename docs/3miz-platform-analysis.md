# 3miz (سه‌میز) Platform — Complete Technical & Product Analysis

> **Source analyzed:** `3miz_platform/3miz-platform-zip/` (verified byte-for-byte identical to `3miz-platform-tar-gz` outside ignored/meta files).
> **Note on `.bundle`:** A Git `.bundle` archive packages Git commit history, branches, and tags into one file. Since the full working tree, contracts, schemas, art guides, and all games are already present in the extracted archive, a `.bundle` is **not required** for integration or compatibility work (it is only useful if commit history or `git blame` is needed later).

---

## 1. Platform Overview

**3miz (سه‌میز)** is a Persian-first (`fa` RTL default, `en` LTR secondary) online multiplayer board-game platform built as a monorepo. It is designed around Iranian mobile-first UX conventions (referencing Cafe Bazaar, Digikala, and Snapp), self-hosted infrastructure (including fonts, maps, captcha, and media relays), and strict contract-driven boundaries.

### 1.1 Monorepo Structure

| Path | Responsibility | Tech Stack |
|---|---|---|
| `services/platformd` | Modular monolith covering core platform services (identity, catalog, tables, rating, ledger, store, tournaments, moderation) | TypeScript (demo stack per `Q1`/`ADR-0001`; production target is Go) |
| `services/agentd` | Background/scheduled stats, schedules, and player risk jobs | TypeScript |
| `realtime/gateway` | Dual Socket.IO ingress (`/t/in`) and egress (`/t/out`) gateways bridging clients to NATS | TypeScript, Socket.IO |
| `realtime/orchestrator` | Game server registry, table placement, leases (`tbl_owner`), failover | TypeScript |
| `realtime/hub` | Realtime social hub (`/rt`) for table/party chat, presence, notifications | TypeScript / Go target |
| `realtime/deployer` | Reconciles desired game container instances and provisions NATS streams/KV | TypeScript |
| `apps/web` | Main player web app, landing, game pages, table lobby, shop, admin | Vite + React + Mantine (`theme.ts`, `styles.css`, `icons.ts`) |
| `sdk/game-server-ts` | Server SDK implementing Contract 40 (`runGameServer`, deterministic RNG, snapshots/deltas) | TypeScript, NATS JetStream |
| `sdk/game-client` | Host/iframe postMessage SDK implementing Contract 43 (`connectHost`, cosmetics, end actions, voice) | TypeScript |
| `packages/ts/common` | Shared strict JSON (`parseStrict`), JCS hashing, ZIP/compat utilities | TypeScript |
| `packages/ts/game-ui` | Reusable game UI kit (`core`, `layout`, `fx`, `hud`, `audit`, `dev`, `offline`) | TypeScript, PixiJS 8, GSAP, HTML/CSS |
| `contracts/` | Normative Markdown specs (`00`–`60`), OpenAPI, JSON Schemas, fixtures, conformance oracle | Python (`contract_test.py`), JSON Schema 2020-12 |
| `art-directory/` | Aesthetic principles, technical handbook, neuroscience/visual-appeal guides, per-game lessons | Markdown |
| `games/` | Built-in platform games (`games/ludo`) | TypeScript |
| `contrib/` | Game implementations (22 directories, including playable clients, servers, packs, tests, audits) | TypeScript, PixiJS 8 / Three.js `0.186.1` / GSAP |
| `templates/game-bundle` | Starter template (`tictactoe`) for creating and packaging new games (`tools/gamezip/zip.mjs`) | TypeScript, Vite |
| `infra/` | Docker Compose, NATS JetStream bootstrap, Envoy edge, observability | Docker, NATS, Postgres, Valkey, MinIO, ClickHouse, Meilisearch, LiveKit |

---

## 2. System Architecture & Modules (M01–M23)

3miz separates concerns into **6 planes**:
1. **Platform Plane (REST/HTTPS):** `M01` Identity/Auth (password-first + guests + SMS OTP), `M02` Profiles/Social (friends, block/mute), `M03` Moderation & global communication switches (`Q25`), `M04` Catalog & Search (Meilisearch + Persian/Finglish aliases), `M05` Tables/Parties (lobby, invites, modes), `M06` Matchmaking, `M07` Rating, `M11` Economy Ledger (integer coins, Zarinpal adapter), `M12` Store/Entitlements (SKUs, cosmetics, content packs), `M14` Notifications, `M16` Business/Cafés (Neshan maps), `M17` Tournaments, `M20` Admin Console, `M23` Game Content & Version Registry.
2. **Realtime Social Plane (WSS `/rt`):** `M13` Chat/DMs + `M14` live notifications/presence via NATS core.
3. **Game Plane (Dual Socket.IO `/t/in` & `/t/out`):** `M08` Table Gateway + `M09` Game Orchestrator + NATS JetStream (`TBL_IN_<game>`, `TBL_OUT_<game>`, KV `tbl_owner`, `tbl_ckpt`, `tbl_snap`). Game servers are **deterministic** and enforce fog-of-war by publishing per-view streams.
4. **Game Realtime/Lossy Plane (WebRTC Data Channels):** Optional contract (`contracts/42-realtime-webrtc-games.md`) for tick-based games.
5. **Voice Plane (WebRTC via LiveKit + TURN):** `M15` Audio conference integrated at the table page; games never touch the microphone directly (`voice` / `voice_join` go through the host page).
6. **Data Plane (NATS `EVT`):** `M10` History/Replays (PostgreSQL + MinIO) and `M18` Stats/Analytics (ClickHouse).

### Key Game Integration Contracts
- **Contract 30 (`30-game-manifest.md`):** Declares `game_id`, `version`, `players`, `observers`, `bots`, `fog_of_war`, `deterministic`, `modes`, `options`, `cosmetic_slots`, `stats`, `achievements`, `client`, `server`.
- **Contract 31 (`31-customization-and-content-packs.md`):**
  - **Customization (شخصی‌سازی):** Tunable house-rule fields (`int`, `bool`, `enum`, `int_list`, `map`, `string`) validated statically by platform JSON Schema and authoritatively by the game (`validate_customization`).
  - **Content Packs:** Immutable versioned ZIPs (`pack.json`, `data.json` for server rules, `client/` assets for visuals/themes/shaders/audio, `preview/`).
- **Contract 36 (`36-game-bundles.md`):** Single ZIP bundle (`game.json`, `manifest.json`, `server/**`, `client/**`, optional `packs/**`, `docs/**`) deployed to `https://g.3miz.ir/<game_id>/<version>/`. Supports `art` (`banner`, `hero`, `phone`, `focus`, `shots`, `short`) and `page` metadata (`categories`, `story`, `rules`, `faq`, `meters`).
- **Contract 40 (`40-game-server.md`):** Server container protocol over NATS (`create_table`, deterministic state + RNG, checkpoints, snapshots/deltas, per-view redaction, `epoch`/`seq`).
- **Contract 43 (`43-game-client-sdk.md`):** Sandboxed `<iframe>` (`sandbox="allow-scripts allow-same-origin"`, strict CSP `default-src 'self'`, `img-src 'self' data: blob:`) communicating with the host page strictly via `{ m3: 1, type, ... }` `postMessage`:
  - **Host → Game:** `init`, `state`, `view_changed`, `ack`, `participants`, `resize`, `visibility`, `audio` (`duck`), `voice`, `end_actions`.
  - **Game → Host:** `loaded`, `ready` (`{ shows_end, end_ui }`), `end_shown`, `end_action`, `out`, `cmd`, `toast`, `voice_join`, `leave`, `request_fullscreen`, `haptic`, `share_moment`, `open_profile`, `telemetry`, `ad_slot`, `seat_anchors`, `play_sticker`.
  - Also defines `?showcase=1` (lightweight live spectator embed on the home page) and `?offline=1` (client-side bot play + service worker cache).

---

## 3. Complete Inventory of Games in 3miz

3miz contains **1 built-in game** (`games/ludo`), **1 starter template** (`templates/game-bundle` — Tic-Tac-Toe / دوز), and **22 games under `contrib/`** (21 with `manifest.json`/`game.json`, plus `six-nimmt` which is an early WIP folder without manifest files). Notice that `apps/web/src/components/HeroCarousel.tsx:28` includes a flagship slide for **`chess` (`شطرنج`)**, and `KNOWN_ISSUES.md:29` (`S2`) and `:42` (`S16`) confirm that **Chess already exists in 3miz as a built bundle** whose source is simply absent from this snapshot repository (alongside backgammon and an older Ludo bundle).

| Folder | Game ID | Ver | Title (FA / EN) | Players | Categories | Brand Color | Packs / Themes | Client Render Stack |
|---|---|---|---|---|---|---|---|---|
| `games/ludo` | `ludo` | 1.1.0 | — (built-in) | 2–4 | — | — | — | `@3miz/game-client` + Vite |
| `contrib/azul` | `azul` | 1.10.1 | آزول / Azul | 2–4 | `family`, `strategy` | `#1b8fb0` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/bohnanza` | `bohnanza` | 1.1.4 | بوهنانزا / Bohnanza | 2–7 | `family`, `strategy`, `classic` | `#3a6fd0` | `big-farm` | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/brass` | `brass` | 2.2.2 | برس: بیرمنگام / Brass: Birmingham | 2–4 | `strategy`, `classic` | `#3a2a1c` | — | PixiJS 8 + **Three.js `0.186.1`** (`src3d`) + GSAP |
| `contrib/catan` | `catan` | 3.2.1 | کاتان / Catan | 3–6 | `classic`, `strategy`, `family` | `#2f8f4e` | `five-six` | PixiJS 8 + GSAP + `@3miz/game-ui` (reference game) |
| `contrib/china-town` | `china-town` | 0.1.3 | محله چینی‌ها / Chinatown | 3–5 | `strategy`, `family` | `#2a1630` | — | PixiJS 8 + **Three.js `0.186.1`** + GSAP |
| `contrib/citadels` | `citadels` | 0.2.2 | قلعه‌ها (سیتادلز) / Citadels | 2–8 | `strategy`, `family`, `classic` | `#c99a3e` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/codenames` | `codenames` | 0.2.2 | کدنیمز / Codenames | 4–10 | `family`, `classic` | `#2d2a33` | — | HTML/CSS + GSAP |
| `contrib/coup-royale` | `coup-royale` | 2.1.1 | کودتا / Coup | 2–6 | `bluff`, `quick` | `#c9a227` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/dead-mans-draw` | `dead-mans-draw` | 1.3.1 | قرعه‌ی مرد مُرده / Dead Man's Draw | 2–4 | `family`, `quick` | `#183340` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/explosive-kittens` | `explosive-kittens` | 2.0.1 | گوربا بمبی / Explosive Kittens | 2–5 | `family`, `bluff`, `quick` | `#e8694a` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/flip7` | `flip7` | 1.3.1 | هفت چرخ / Flip 7 | 2–8 | `family`, `quick` | `#26346b` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/loveletter` | `loveletter` | 1.11.1 | دلنامه / Love Letter | 2–6 | `family`, `bluff`, `quick` | `#b3263a` | `midnight-court` | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/ludo` | `ludo` | 2.0.2 | منچ / Ludo | 2–4 | `family`, `quick` | `#ee4f4b` | — | **Three.js `0.186.1`** + GSAP + `@3miz/game-ui` |
| `contrib/monopoly` | `monopoly` | 1.12.1 | مونوپولی / Monopoly | 2–6 | `classic`, `family` | `#e8862a` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/monopoly-deal` | `monopoly-deal` | 1.3.3 | مونوپولی: سوپرفست / Monopoly: Deal | 2–10 | `family`, `strategy`, `quick` | `#1d4fa0` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/one-left` | `one-left` | 1.2.1 | تک برگ / One Card | 2–10 | `family`, `quick`, `classic` | `#2c2560` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/risk` | `risk` | 1.7.1 | ریسک: سلطه جهانی / Risk: Global Dominion | 2–6 | — | `#1f7a9c` | — | Custom canvas / JS bundle |
| `contrib/seven-wonders-duel` | `seven-wonders-duel` | 1.1.2 | عجایب هفتگانه: دوئل / 7 Wonders Duel | 2 | `strategy`, `classic` | `#2a77c4` | — | PixiJS 8 + GSAP + `@3miz/game-ui` |
| `contrib/six-nimmt` | *(WIP)* | — | — | — | — | — | — | Early WIP (`client-src`, `art-src`) |
| `contrib/snakes-ladders` | `snakes-ladders` | 1.2.2 | مار و پله / Snakes & Ladders | 2–4 | `family`, `quick` | `#4f8a78` | — | **Three.js `0.186.1`** + GSAP + `@3miz/game-ui` |
| `contrib/splendor` | `splendor` | 2.2.1 | اسپلندور / Splendor | 2–4 | `strategy`, `family`, `classic` | `#1d5c63` | `cities` | PixiJS 8 + **Three.js `0.186.1`** + GSAP |
| `contrib/ticket-to-ride` | `ticket-to-ride` | 1.8.1 | تیکت تو راید / Ticket to Ride | 2–5 | `family`, `strategy` | `#ff8c42` | `default-art` | Custom TS client |

---

## 4. Themes, Visual Design System & UX Rules

3miz has **two visual layers**: the **platform shell (`apps/web`)** and the **in-game HUD + world (`@3miz/game-ui` + `art-directory/`)**.

### 4.1 Platform Shell (`apps/web/src/theme.ts`, `styles.css`, `docs/design/site-ui.md`)
- **No pure white, no pure black:**
  - **Light mode (warm paper):** `--page-bg: #f4f1e9`, `--surface: #fffcf4`, `--surface-2: #fbf8ef`, `--hairline: #e9e4d8`, `--line: #dbd5c7`, `--ink: #1b1229` (purple-black) down to `--ink-4: #898094`.
  - **Dark mode (deep aubergine):** `--page-bg: #120d1a`, `--surface: #1a1523`, `--surface-2: #201a2a`, `--hairline: #2a2334`, `--line: #383042`, `--ink: #f5efe1` (warm ivory) down to `--ink-4: #887f8a`.
- **Brand & semantic colors:**
  - Brand violet: `#6c3df0` (`--brand-ink: #5a2bd4` light, `--brand: #8f6ef5` dark). One filled primary CTA per view; everything else outlined or plain.
  - Semantic: `--live: #00a049`, `--gold: #e3a104`, `--danger: #d33b3b`, `steel` (technical/bot buttons), `call` (`#22b350` voice green).
- **Typography:** `IRANYekanX` (proprietary fontiran license) with bundled `Vazirmatn` fallback. Strictly **4 weights**: `--w-text: 360`, `--w-label: 520`, `--w-title: 700`, `--w-display: 700` (nothing heavier than 700). Line heights 1.5–1.8 so Persian descenders/dots never clip.
- **Icons (`apps/web/src/icons.ts`):** Tabler icons (stroke `1.75`), outline when idle / filled when active, strictly enforced **"one icon, one meaning"** via `npm run check:icons`. Never use meeple icons.
- **Mobile-first ergonomics:** 5-button bottom tab bar below `62em`, 64 px compact header at tables, zero gradients/glows on site chrome.

### 4.2 In-Game UI Kit & Art Direction (`@3miz/game-ui`, `art-directory/aesthetic-principles.md`, `contrib/AGENTS.md`)
- **Three core questions:** Every screen, animation, and HUD state must instantly answer: *(1) What happened? (2) What is happening now? (3) What can I do next?*
- **Warm, playful, non-gambling tone:** Sunny afternoon / cozy tabletop mood. Explicitly forbids casino/gambling aesthetics (green poker felt, casino chips, roulette, Vegas neon).
- **Material & shape language (two complementary styles across games):**
  - **Default `@3miz/game-ui` (Azul-derived storybook style):** `--paper: #fff6e4`, `--paper-2: #fdeccf`, `--ink: #0c2c43`, `--accent: #13a3c4`, `--gold: #f4c24f`, `--danger: #ef5a3c`, `--good: #3f8a52`, `--bg: #0b4566`, `3px solid var(--ink)` borders, solid offset pop shadow `--pop: 0 4px 0 var(--ink)`, circular icon tool buttons (`--btn: 42px` / `38px` mobile) with gold inner outline ring, rounded pill prompts, bottom sheets with sticky footers.
  - **Aubergine Lacquer 3D Tabletop style (`contrib/ludo`, `contrib/snakes-ladders`):** Dark aubergine plates (`--lu-paper: #2a2140`, `--lu-ink: #120c1a`, `--lu-cream: #f6ecdc`, `--lu-amber: #ffc23d`), warm wooden board (`#b98a55` / `#8a5f38`) with `#f3e6c8` cells, turned 3D pawns with soft contact blob shadows, and player seat colors driving active highlights/rims.
- **Themes & Skin Packs (`applyTheme()`, `midnight-court`, etc.):**
  - A theme is treated as a complete *world* (setting, single light source, material language, motion personality, celebration), not just a color swap.
  - Games apply runtime CSS tokens via `applyTheme()` and load optional pack assets (`theme.json`, shaders, textures) from `init.packs`.
  - **Color discipline:** Pieces/tokens/rims wear the **owner's seat color** (or team/side color), never color alone (always paired with shape, icon, or label for color-blindness accessibility).
- **Phone portrait first:** Tested down to real iframe sizes (`~347×553` portrait, `~640×280` landscape), non-selectable text (`user-select: none`), safe-area insets (`env(safe-area-inset-*)`), RTL + Persian digits when `locale === "fa"`, `Director` scene grouping so fast replays/reconnects snap cleanly, and `hostReady({ endUi: true })` so the game's own result sheet integrates `rematch`, `replay`, `new_game`, `buy`, and `back`.

---

## 5. Snapshot Contract 43 Wire Reality & Recent Changelog (`v11.31`–`v11.38`)

### 5.1 Wire Details Observed in `TablePage.tsx` & `sdk/game-client/src/iframe.ts`
Where the actual snapshot code diverges from or clarifies the Contract 43 markdown prose:
- **Iframe URL (`apps/web/src/pages/TablePage.tsx:453`):** Passes `?host=<origin>&locale=<locale>`.
- **`init` payload (`TablePage.tsx:560-562`):** Sends `packs: []`, `theme: { accent: "#6c3df0" }`, `sound: true`, and `server_offset_ms: offset`.
- **Commands (`TablePage.tsx:602`, `iframe.ts:87`):** Reads `m.cmd_type` (NOT `m.type`, which carries `"cmd"`).
- **Command reply (`TablePage.tsx:604`, `iframe.ts:80`):** Emits `cmd_sent`. `cmd_failed` is **never emitted** by `TablePage.tsx` in this snapshot, though `iframe.ts:80` listens for it defensively.
- **Iframe permissions (`TablePage.tsx:798-799`):** Renders `<iframe sandbox="allow-scripts allow-same-origin" allow="autoplay; fullscreen" />` — currently missing `gamepad`, `xr-spatial-tracking`, and `camera`.
- **Voice (`TablePage.tsx:490-516, 565, 638, 650`):** Implements `voice` (host → game) and `voice_join` (game → host).
- **Stickers / anchors (`TablePage.tsx:605, 610`):** Handles `seat_anchors` and `play_sticker`.

### 5.2 Notable Platform Changelog Milestones (`v11.31`–`v11.38`)
- **`v11.31` (2026-11-09):** Replaced rial/toman wallets with whole **3miz coins** (welcome gift **45 coins**; legacy `price_irr` still read during transition).
- **`v11.32` (2026-11-10):** Lobby rules and reading gate display `modes[].description` rule-by-rule.
- **`v11.36` (2026-11-15):** Rebuilt Auth (`AuthShell`), `/games` grid, GamePage, and Home; enforced strict **4 font weights** max `700` on those pages.
- **`v11.37` (2026-11-22):** Unified 4-option turn-time selector, automatic activation of owned/free packs when a mode requires one, and `voice`/`voice_join` host events.
- **`v11.38` (2026-11-22):** Added `sdk/game-client/src/reveal.ts` (`installReveal()`) so images fade in only once decoded ("no torn pictures").

---

## 6. Live `https://3miz.ir/` vs. Local Snapshot (2026-12-29)

> **Verification method note:** Direct HTTP requests (`curl`) to `https://3miz.ir/` were blocked/empty inside this sandbox environment, so live comparison relied strictly on **indexed web-search snippets** (`search_web`, `domain: "3miz.ir"` / `site:3miz.ir`) — NOT live DOM, header, network, or bundle inspection.

| Area | Local Snapshot (`docs_pre/3miz_platform/3miz-platform-zip/`) | Live `https://3miz.ir/` (Search Snippets) | Status |
|---|---|---|---|
| **Site live status** | `KNOWN_ISSUES.md` `S3` (2026-10-26) said `3miz.ir` was not live yet | `3miz.ir` is live and indexed | Changed since snapshot |
| **Positioning & PWA** | Browser-based Persian-first multiplayer board games, no VPN/install, PWA | Confirmed in snippets (free core play, Iranian servers, add-to-home-screen PWA) | Confirmed live |
| **Store path & coins** | Store page at `/store` (file is `Shop.tsx`, not `/shop`); `v11.31` coins + 45 welcome coins | `/store` ("فروشگاه"), 3miz coins for skins/packs/expansions/frames/banners/stickers, host-owns-expansion shares table | Store/coins confirmed; exact `45` welcome amount only verified in local `CHANGELOG.md` |
| **Content origin & contact** | `g.3miz.ir`, `hello@3miz.ir`, `@semiz_ir` | `g.3miz.ir` (e.g., Coup Royale), `hello@3miz.ir`, `@semiz_ir` | Confirmed live |
| **Catalog games** | 21 manifest games in `contrib/` + built-in `ludo` + built Chess/backgammon bundles | Catan, Ticket to Ride, Splendor, Azul, Coup, Risk, Monopoly, Ludo/Mench, Snakes & Ladders, One Card, Explosive Kittens, Love Letter, Flip 7 | Confirmed for those titles |
| **Unverified live** | `Privacy.tsx` (`90 days` account records, `2 years` taste records, voice metadata only), `/cafes`, `/offline/*`, `citadels`, `codenames`, `seven-wonders-duel`, `china-town`, `brass`, Chess bundle | `/privacy` exists, but exact retention wording, `/cafes`, `/offline/*`, WebXR/AR, those 5 titles, and `/games/chess` were not surfaced in search snippets | Inconclusive via search snippets — verify directly in a browser or with the 3miz team |
