# Phase 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task (**native build**, chosen by Blake). Stop at each 🔍 checkpoint for a fresh reviewer. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Every v1 screen runs on one iPhone 16 as a home-screen PWA. One human plays Easy bots against the real engine, through a local game session.

**Architecture:**
- The UI talks only to a `GameSession`. Phase 3's `LocalSession` wraps the engine, filters events per seat, runs the bots and the turn timer, and saves a replayable action log.
- Every decision the UI makes lives in pure, tested TypeScript in `src/ui/logic/`. React components only render it.
- The engine gets the approved addendum (A1–A4, A5 only if the speed test needs it) before the board is built.

**Tech stack:** TypeScript strict, Vitest, Vite 8.3.8 (already pinned), plus React and vite-plugin-pwa (approved, §Packages).

**Status:** Approved (Blake, 2026-12-03), with his changes: Playwright MCP on WebKit, `NODE_VERSION=26.13.1`, Q17 = Cloudflare Pages, every §Packages row approved. Q17 later changed to Cloudflare Workers static assets (Blake, 2026-12-03).

**Specs:**
- `docs/specs/phase-3-ui.md` (Approved; Q17 decided: Cloudflare Workers static assets)
- `docs/specs/bots-easy.md` (Approved)
- `docs/specs/rules-engine-phase3-addendum.md` (Approved)
- Rulebook `docs/RULES.md` v1.1 (v1.1: C-171, Blake 2026-12-03). Design `docs/design/` v1.0.

## Global Constraints
- **iPhone 16 only:** 393×852 pt, portrait, home-screen PWA. Show every design check in an iPhone 16 frame. Touch targets ≥ 44 pt.
- **Rules:** never change, add or reinterpret a rule. If a question isn't answered by RULES.md or the three specs, **stop and ask Blake**.
- **Tests:**
  - Titles start with the rule ID (`R-x.x` / `C-xxx`) before the first `: `. Rule IDs also go in code comments.
  - Test files go at the **top level of `test/`**. This plan's answer to phase-3-ui §5: the coverage gate stays non-recursive.
  - UI-logic tests are named `ui-*.test.ts`; session tests `session-*.test.ts`.
- **Test cycle for every task:**
  1. write the failing tests
  2. run them and see them fail for the expected reason
  3. implement
  4. run `npm test` and `npm run typecheck`, both green
  5. commit with the task's exact message
- **Git:**
  - On `main`. No Co-Authored-By line. Never amend, rebase or force-push a pushed commit.
  - Push after each step's last task and at each checkpoint.
- **Packages:** install only what §Packages lists, at the exact versions shown, with `--save-exact`, and only in the task named in its row. Every row is **approved** (Blake, 2026-12-03). Nothing global. Anything not listed needs a new approval.
- **Engine:** `src/engine` imports nothing outside itself. No `Math.random` anywhere in `src/engine`, `src/bots` or `src/session`.
- **Boundaries:**
  - UI reaches the engine only through the session.
  - Bots read only `view(seat)` and `legalMoves(seat)`.
  - `test/boundaries.test.ts` enforces this.
- **Randomness:**
  - The game rng is drawn only by engine calls.
  - Bots use `botSeed`-keyed rngs (bots-easy §5).
  - UI randomness (eliminations don't need any; animation jitter, if any) uses `Math.random` in `src/ui` only and never touches game state.
- **Optional fields** in State, events and saved data are `null`, never `undefined`.
- **Themes:** components use `var(--sp-…)` only. Marble colours are identical in every theme.
- **Dev-only features** (gallery, `#/new` route, open table, autoplay) sit behind `import.meta.env.DEV` and are absent from production builds.
- **Ask first:** before deleting files, running anything outside this folder, downloading fonts, or creating or connecting a hosting account.

## Review Focus
1. **Resume after a crash mid-animation or mid-bot-delay.** Rejoin must rebuild the exact state from seed + actions and reschedule the pending bot or timer. Test in Task 4.1: `session resume: resume with a bot action pending reschedules it and reaches the same state as an uninterrupted run`.
2. **App backgrounded with the timer ON.** iOS freezes timers in a backgrounded PWA. On return, the session must catch up: if the deadline passed, call `timeout` once, not once per missed tick. Test in Task 4.1: `C-163: a clock jump past the deadline calls timeout exactly once`.
3. **Fast taps during the animation queue.** Input is blocked until the queue is empty. A tap that lands while events play must not reach `act`. Test in Task 4.4: `R-6.4.3: taps while the queue is busy are dropped`.
4. **Hidden data leaking into the UI.** The human's `SeatView` and event batches must never carry another seat's hand, `passSent` or `passReceived` with OPEN_HANDS OFF. Test in Task 4.1: `R-5.4: every batch delivered to seat 0 over several rounds of a seeded 3v3 bot game has no other seat's private events and no other hand` (was "in a full seeded bot game"; Blake, 2026-12-05: no full games in tests — CLAUDE.md Testing)
5. **A corrupt or older-version saved game.** A bad `sporbles.savedGame` must not crash start-up. It's discarded and the Rejoin box hidden. Test in Task 0.3: `storage: an unparseable or wrong-version saved game loads as null`.

## Packages (approved by Blake, 2026-12-03; none installed yet)

All are pinned exactly (`--save-exact`). Versions come from `npm view` on 2026-12-03, and each one's peer range accepts the pinned `vite@8.3.8`.

| When | Package | Exact version | Type | Notes |
|---|---|---|---|---|
| Task 0.1 | `react` | **19.3.1** | dependency | |
| Task 0.1 | `react-dom` | **19.3.1** | dependency | peer `react ^19.3.1` |
| Task 0.1 | `@vitejs/plugin-react` | **6.3.1** | dev | peer `vite ^8.0.0`. Its optional peers (React Compiler, Babel, oxc) are **not** installed. |
| Task 0.1 | `@types/react` | **19.3.3** | dev | |
| Task 0.1 | `@types/react-dom` | **19.3.0** | dev | |
| Task 0.4 | `vite-plugin-pwa` | **2.0.0** | dev | peer `vite ^8`. Pulls `workbox-build` and `workbox-window` `^7.4.1` transitively; no separate install. |
| Task 0.4 | `@vite-pwa/assets-generator` | **2.0.0** | dev | Pulls `sharp ^0.35.4`, a native image library with prebuilt binaries, used only by the icon script. If you'd rather avoid a native dependency, skip it and commit the icon sizes by hand from `app-icon-1024.png`. |
| Task 0.5 | Impeccable (Claude Code skill, not npm) | **`skill-v4.13.2`** (commit `179c391`) | project skill copy, **no hooks** | Installed as a copy of `plugin/skills/impeccable/` from commit `179c391` in `.claude/skills/impeccable/`, not as the plugin, so its `hooks.json` (SessionStart, every Edit/Write, Stop) is not installed (Blake, 2026-12-03, after the DESIGN-SPEC §18 review). Each `/impeccable` command still runs its engine binary (`scripts/impeccable context`), which the launcher downloads to `~/.impeccable` and checks against `engine-checksums.txt`. Never use `impeccable login`. The earlier `c3f11b6` was a later commit on main, not the tag. |
| Task 1.1 | Playwright MCP (`@playwright/mcp`) | **0.0.86** | project `.mcp.json`, run via `npx @playwright/mcp@0.0.86 --browser webkit --viewport-size 393x852` | Not a `package.json` dependency. **WebKit**, because iPhones render with WebKit. Downloading the WebKit build is asked first. |

**Not in this plan** (suggested only, need their own approval): Motion, howler.js, `@playwright/test` (1.65.2 today), Anthropic `webapp-testing`.

**Fonts (no package, Q10):** Inter, Oswald, Press Start 2P, Mountains of Christmas, Fredoka and Bangers as `.woff2` files with their licences (OFL; Mountains of Christmas is Apache 2.0), in `src/app/fonts/`. Downloading them is asked for first, in Task 0.4.

## Q17 — HTTPS hosting: Cloudflare Pages vs Netlify

| | Cloudflare Pages (Free) | Netlify (Free, credit-based) |
|---|---|---|
| Private GitHub repo | Yes, via the GitHub app | Yes, via the GitHub app |
| Deploy limit | 500 builds/month, 1 at a time, 20-min timeout | 300 credits/month. A production deploy costs **15 credits** (≈ 20 deploys/month); previews are free. |
| Bandwidth | Not metered for static assets | Metered at 20 credits/GB from the same 300 |
| When the limit is hit | Builds queue or stop for the month; the site stays up | The **project pauses** until the next cycle |
| Preview URLs | Every branch / PR | Every branch / PR (free) |
| Files per site | 20,000 | No relevant limit |
| Tracking | None by default; Web Analytics is opt-in | None by default; analytics is a paid add-on |
| HTTPS and the PWA | Automatic HTTPS on `*.pages.dev`; serves `manifest.webmanifest` and `sw.js` with no config | Automatic HTTPS on `*.netlify.app`; same |

**Change (Blake, 2026-12-03: Workers instead of Pages, dashboard no longer offers Pages).** Hosting is **Cloudflare Workers static assets**, deployed by Workers Builds. The comparison above and the reasoning below are kept as the original decision.

- Settings: connect `<owner>/<private-repo>`, branch `main`. Build command `npm run build` (Workers Builds installs dependencies itself). Deploy command `npx wrangler@4.170.0 deploy` (pinned, Blake, 2026-12-03, R1).
- `wrangler.jsonc`: name `<worker-name>`, `assets.directory` `./dist`, `not_found_handling: "single-page-application"`. No Worker script, so every response is a static asset.
- `public/_headers` still applies: Workers static assets read `_headers` from the assets directory (it is copied into `dist`) and it covers every asset response because there is no Worker script.
- Node: Workers Builds defaults to Node 24 and honours `NODE_VERSION` and `.node-version`; `.node-version` pins `26.13.1`. If a build rejects 26, use the closest supported LTS and note it in `phase-3-iphone-checks.md`.
- Wrangler is pinned in the deploy command (`npx wrangler@4.170.0 deploy`, Blake, 2026-12-03, R1), not in `package.json`, so no package is added. Bump the version there deliberately.
- Sources: [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Workers Builds build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) · [Static assets headers](https://developers.cloudflare.com/workers/static-assets/headers/) · [Single-page applications](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)

**Original decision (Blake, 2026-12-03): Cloudflare Pages.** Why it was recommended: Phase 3 pushes to `main` many times a week. Netlify's ≈ 20 production deploys a month would pause the test site part-way through a build step. Cloudflare's 500 builds and unmetered static bandwidth won't.

**Original Pages setup (superseded by Workers above):**
- Connect the repo. Build command `npm ci && npm run build`, output `dist`.
- Env `NODE_VERSION=26.13.1`, matching Blake's local Node (26.13.1). The Pages v3 build image accepts any Node version via `NODE_VERSION` (and `.node-version`); codenames like `lts/*` aren't supported. If a deploy ever rejects 26, use the closest supported LTS and note it in `phase-3-iphone-checks.md`.
- Add `public/_headers` with `Cache-Control: no-cache` for `/sw.js`.

Sources: [Cloudflare Pages build image](https://developers.cloudflare.com/pages/configuration/build-image/) · [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Netlify credit-based plans](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) · [Netlify: how credits work](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/) · [Netlify pricing](https://netlify.com/pricing)

## Order of work

```
Step 0 Shell ─ 🔍 R1 ─ Step 1 Menu ─ Step 2 Pre-lobby ─ Step 3 Cards
  ─ Block E: Engine addendum A1–A4 + Easy bot ─ 🔍 R2
  ─ Step 4 Board core ─ Step 5 Card play (A5 only if needed) ─ 🔍 R3
  ─ Step 6 Extras ─ Step 7 Endings ─ 🔍 R4 final review
```

**Fresh-reviewer checkpoints (🔍)**
- **What:** a fresh agent on the most capable model, with no build context. Give it the specs, this plan and `git diff <checkpoint-start>..HEAD`.
- **It checks:** spec coverage, rule-ID test titles, boundaries, hidden-info leaks and the Review Focus items.
- **Findings:** fixed in new commits before the next step starts.

---

## Step 0 — Shell

### Task 0.1: Vite + React app skeleton and router
- **Goal:** `npm run dev` serves a React app at 393×852 with an in-app screen-stack router (no react-router). The old "coming soon" `index.html` is replaced by the Vite entry.
- **Files:**
  - Create:
    - `src/app/main.tsx`
    - `src/app/App.tsx`
    - `src/app/router.ts` (pure)
    - `src/app/screens.ts` (ScreenId list `01-main-menu` … `21-leaderboard`, plus `gallery` and `new` in dev)
    - `vite.config.ts`
    - `test/app-router.test.ts`
  - Modify:
    - `index.html`, replaced with a root div and `/src/app/main.tsx`; asks Blake before overwriting the landing page
    - `package.json`: scripts `dev`, `build` = `tsc --noEmit && vite build`, `preview`
    - `tsconfig.json`: `jsx: react-jsx`, `lib: [ES2022, DOM, DOM.Iterable]`, `types: [node, vite/client]`
    - `vitest.config.ts`: keep `test/**/*.test.ts`
- **Interfaces (produces):**
  ```ts
  type Route = { screen: ScreenId; params: Record<string, string> };
  type RouterAction = { type: 'push' | 'replace'; route: Route } | { type: 'back' };
  function routerReduce(stack: Route[], a: RouterAction): Route[]; // never empty; back at root is a no-op
  function routeFromHash(hash: string): Route | null;  // dev only: '#/09-game-board', '#/new?n=6…'
  function hashFromRoute(r: Route): string;
  ```
- **Tests first** (`app-router.test.ts`):
  - `router: push, replace and back`
  - `router: back at the root keeps Main Menu`
  - `router: hash round-trips for every ScreenId`
  - `router: an unknown hash gives null`
- **Done:** tests green; `npm run build` succeeds; `npm run dev` shows a blank Main Menu placeholder.
- **Commit:** `Add Vite React app shell and screen router`

### Task 0.2: Theme system
- **Goal:**
  - `tokens.css` copied once into `src/app/theme/tokens.css`. The bad `--sp-card-face` sentence at ~line 117 becomes a CSS comment.
  - `ThemeProvider` sets `data-theme` on the root and supplies the theme assets CSS can't: deck, board art, icons, celebration words, kill marker.
  - Default theme **Clean**.
- **Files:**
  - Create:
    - `src/app/theme/tokens.css`
    - `src/app/theme/themes.ts` (pure)
    - `src/app/theme/ThemeProvider.tsx`
    - `test/ui-theme.test.ts`
- **Interfaces:**
  ```ts
  type ThemeId = 'none' | 'clean' | 'retro' | 'christmas';
  const THEMES: readonly ThemeId[];          // picker order: none, clean, retro, christmas (Q12)
  const DEFAULT_THEME: ThemeId = 'clean';
  interface ThemeAssets { deck: 'none-clean' | 'retro' | 'christmas'; killMarker: 'gravestone' | 'tombstone' | 'present'; killWord: string | null; startWord: string | null; themeColor: string }
  function themeAssets(t: ThemeId): ThemeAssets;   // retro: 'K.O.!', 'GO!'; christmas: 'NAUGHTY!', 'SLEIGH!'
  function parseTheme(x: unknown): ThemeId;          // anything invalid → DEFAULT_THEME
  ```
- **Tests first:**
  - `theme: default is clean`
  - `theme: parseTheme rejects unknown values`
  - `theme: none and clean share the deck`
  - `theme: kill words and start words per theme`
  - `theme: tokens.css defines every --sp-marble-* once and identically under every data-theme`
  - `theme: tokens.css has no --sp-card-face value that is a sentence`
- **Done:** tests green; switching `data-theme` in dev recolours the placeholder.
- **Commit:** `Add theme tokens and ThemeProvider`

### Task 0.3: Local storage, profile skeleton and saved-game slot
- **Goal:** versioned local-storage access that never throws on bad data.
- **Files:**
  - Create:
    - `src/app/storage.ts`
    - `test/app-storage.test.ts`
- **Interfaces:**
  ```ts
  const KEYS = { profile: 'sporbles.profile', settings: 'sporbles.settings', savedGame: 'sporbles.savedGame' } as const;
  function load<T>(store: Storage, key: string, version: number, parse: (x: unknown) => T | null): T | null;
  function save<T>(store: Storage, key: string, version: number, value: T): void; // writes { version, value }
  ```
- **Tests first** (in-memory `Storage` fake):
  - `storage: round-trip`
  - `storage: an unparseable or wrong-version saved game loads as null` (Review Focus 5)
  - `storage: a parse that returns null loads as null`
- **Commit:** `Add versioned local storage`

### Task 0.4: PWA, icons, iOS meta and fonts
- **Goal:** Installable, offline-capable PWA per phase-3-ui §2.3.
- **Before starting:** install the 0.4 package rows (approved), and ask before downloading the font files.
- **Files:**
  - Create:
    - `src/app/pwa/manifest.ts`, exporting the manifest object used by `vite.config.ts`
    - `src/app/pwa/register.ts` (`registerType: 'prompt'`; updates wait until no game is on screen, Blake 2026-12-03 R1)
    - `pwa-assets.config.ts`
    - `public/` icon set generated from `docs/design/assets/pwa/app-icon-1024.png`
    - `public/apple-touch-icon-180.png` and `public/splash-1179x2556.png`, copied as exported
    - `src/app/fonts/*.woff2` + `LICENSES/`
    - `src/app/fonts/fonts.css`
    - `test/app-pwa.test.ts`
  - Modify:
    - `vite.config.ts`
    - `index.html`: `apple-mobile-web-app-capable`, `viewport-fit=cover`, `apple-touch-startup-image`, runtime `theme-color` meta
    - `docs/design/assets/pwa/README.md`: no longer "not designed yet"
- **Values:**
  - Manifest:
    - `name: 'Sporbles'`, `short_name: 'Sporbles'`
    - `display: 'standalone'`, `orientation: 'portrait'`, `start_url: '/'`
    - `background_color` and `theme_color`: `'#1B2333'`
  - Precache the app shell, fonts, card/board/icon assets and elimination assets.
  - Safe areas: `--sp-safe-top` 59 px and `--sp-safe-bottom` 34 px, via `env(safe-area-inset-*)`.
- **Tests first** (`app-pwa.test.ts`):
  - `pwa: manifest fields match phase-3-ui §2.3`
  - `pwa: every icon in the manifest exists in public/`
  - `pwa: precache globs include woff2, png, svg`
  - `pwa: every font in fonts.css has its woff2 and licence file`
- **Done:** tests green. `npm run build && npm run preview`: Lighthouse-style check in desktop Chrome shows an installable manifest and a service worker; offline reload works.
- **Commit:** `Add PWA manifest, service worker, icons and fonts`

### Task 0.5: Dev gallery skeleton, Impeccable setup, LocalSession skeleton
- **Goal:**
  - `#/gallery` (dev only) lists every screen × state × theme from `INDEX.md`, with an empty frame for each.
  - Impeccable is installed as a skill copy without hooks (approved row), reviewed, and `/impeccable init` + `/impeccable document` are run, seeded from `tokens/`.
  - `LocalSession` exists with `newGame`, `view`, `legalMoves`, `status`, `act`, `subscribe`, `history(seat)`, `seats`. `history` takes a seat and hides other seats' pass picks unless OPEN_HANDS is ON (R1 review, Blake 2026-12-03).
  - `tryResumeLocalSession(deps)` returns the saved game's session, or removes a bad save and returns null (R1 review, Blake 2026-12-03).
  - `preview` and `noMoveReason` are added in Block E and filled in during step 4.
- **Files:**
  - Create:
    - `src/ui/gallery/catalog.ts` (pure: ids from INDEX.md)
    - `src/ui/gallery/Gallery.tsx`
    - `src/session/local/session.ts`
    - `src/session/local/types.ts`
    - `test/session-local.test.ts`
    - `test/ui-gallery.test.ts`
- **Interfaces (produces, used by every later step):**
  ```ts
  type Controller = 'human' | 'bot';
  interface SeatInfo { seat: number; name: string; color: Color; controller: Controller; team: number | null }
  type SessionAction = { kind: 'move'; move: Move } | { kind: 'discard'; cardId: string } | { kind: 'pass'; cardId: string } | { kind: 'timeout' };
  type ActResult = { ok: true; seq: number; events: GameEvent[] } | { ok: false; reason: string };
  interface SavedGame { version: 1; settings: Settings; seed: number; botSeed: number; seats: SeatInfo[]; actions: { seat: number; action: SessionAction }[]; bot: boolean; open: boolean }
  function createLocalSession(init: { settings: Settings; seed: number; botSeed: number; seats: SeatInfo[]; open: boolean }, deps: { clock: Clock; store: Storage }): LocalSession;
  function resumeLocalSession(saved: SavedGame, deps): LocalSession;
  interface Clock { now(): number; setTimeout(fn: () => void, ms: number): number; clearTimeout(id: number): void }
  ```
- **Tests first:**
  - `ui-gallery.test.ts`: `gallery: catalog has every INDEX.md screen and state × 4 themes`.
  - `session-local.test.ts`:
    - `C-161: no undo, act is final`
    - `R-6.4.4: a refused act returns the engine reason and changes nothing (state, log, save)`
    - `session resume: resume from seed + actions gives a deep-equal state and history`
  - `R-6.2.1: history(seat) hides other seats' pass cards unless OPEN_HANDS is ON` (R1 review, Blake 2026-12-03)
  - `storage: a saved game whose actions fail to replay is discarded` (R1 review, Blake 2026-12-03)
    - `session: subscribe gets batches with increasing seq`
- **Commit:** `Add dev gallery skeleton, Impeccable config and LocalSession skeleton`

### Task 0.6: HTTPS deploy and real-iPhone install test (manual)
- **Goal:** Cloudflare Workers static assets (Q17; Blake, 2026-12-03: Workers instead of Pages, dashboard no longer offers Pages) build from `main` with Node 26.13.1, and the app installs on a real iPhone 16.
- **Files:**
  - Create:
    - `public/_headers` (no-cache for `/sw.js`)
    - `.node-version` containing `26.13.1`, so the local and Workers Builds Node versions match
    - `wrangler.jsonc`: name `<worker-name>`, `assets.directory` `./dist`, `not_found_handling: "single-page-application"`
    - `docs/plans/phase-3-iphone-checks.md`: the manual checklist, results filled in with date and iOS version
- **Steps:**
  1. Blake creates the Worker in the Cloudflare dashboard and connects the repo with Workers Builds (build `npm run build`, deploy `npx wrangler@4.170.0 deploy`); I give settings only.
  2. Push.
  3. On the iPhone: Safari → Add to Home Screen.
  4. Check:
     - it opens standalone
     - it's portrait-locked
     - the splash shows
     - safe areas are clear of the notch and the home bar
     - it opens in airplane mode
     - a new deploy auto-updates on next open
- **Done:** every checklist line passes, or a failure is logged and fixed before 🔍 R1. The checklist records the Node version Workers Builds actually used.
- **Commit:** `Add hosting headers and iPhone install checklist`

### 🔍 R1 — Shell review
Fresh reviewer checks: Task 0.1–0.6 vs phase-3-ui §2, PWA values, the dev-only gating (`npm run build` output contains no gallery or `#/new` code), the iPhone checklist results.

---

## Step 1 — Menu (01, 03, 02)

### Task 1.1: Profile (C-170–C-173) and Playwright MCP
- **Goal:**
  - On first open, a Player ID `#NNNN` (4 random digits, the format shown on 03's footer) is created and saved. There's no setup screen.
  - The display name defaults to empty, so the no-name state shows.
  - Playwright MCP is added in `.mcp.json` with `--browser webkit --viewport-size 393x852`. Ask before it downloads the WebKit build. Every screenshot check in this plan uses this WebKit setup.
- **Files:**
  - Create:
    - `src/app/profile.ts` (pure)
    - `test/ui-profile.test.ts`
    - `.mcp.json`
- **Interfaces:**
  ```ts
  interface Profile { playerId: string; name: string }
  function loadOrCreateProfile(store: Storage, rand: () => number): Profile;
  function setName(store: Storage, p: Profile, name: string): Profile;
  ```
- **Tests first:**
  - `C-170: first open creates and saves a #NNNN id; second open keeps it`
  - `C-171: Settings shows only the Player ID line; the name stays on the Main Menu` (pure selector; RULES v1.1)
  - `C-172: a name change is saved and returned`
  - `C-173: two profiles with the same name keep different ids`
  - These come off `DEFERRED`.
- **Commit:** `Add local profile and Player ID (C-170–C-173)`

### Task 1.2: 01 Main Menu, 03 Settings, 02 Join
- **Goal:** the three screens, live, matching every state in all four themes.
  - 01: Rejoin box when a saved game exists; flair from fixtures with a "Sample data" tag (Q8).
  - 03: theme picker (4), default colour, three toggles (Sound and Music save but play nothing and say "(coming soon)", Q9), Player ID footer.
  - 02: any code → "Online games come in a later update. For now, try Play vs AI." (Blake, 2026-12-03, after the critique). The designed error states are gallery-only.
- **Files:**
  - `src/ui/screens/01-main-menu/`, `03-settings/`, `02-join-game/`
  - `src/app/settings.ts` (pure, stored)
  - `src/ui/fixtures/menu.ts`
  - `test/ui-settings.test.ts`
- **Tests first:**
  - `settings: defaults (theme clean, toggles per DESIGN-SPEC 03)`
  - `settings: parse rejects bad values`
  - `Q15: rejoin box visible iff an unfinished saved game exists`
- **Done:**
  - Playwright MCP at 393×852 opens each 01/02/03 gallery state in each theme. Screenshots compared with the PNGs, and differences listed in the commit body.
  - Impeccable `critique` run on each screen.
  - Deployed to Workers, then the real-iPhone checks deferred from Task 0.6 are re-run (icon and name, always-portrait counter-rotation both ways plus typing in the name field sideways, splash, safe areas, status-bar style in Clean and Retro, theme colour, offline launch, auto-update off the game screens) and recorded under "Re-test after Task 1.2" in `docs/plans/phase-3-iphone-checks.md` (Blake, 2026-12-03: deferred because no screen rendered yet).
- **Commit:** `Add Main Menu, Settings and Join screens`

---

## Step 2 — Pre-lobby (04, 08 live; 05, 06, 07 gallery)

### Task 2.1: 04 Play vs AI and 08 Game starting
- **Goal:**
  - 04: mode (FFA adds a 3–8 stepper), colour, difficulty (Easy only; the others show as unavailable). Produces a `PlayVsAiConfig`.
  - 08: counts 3-2-1; Retro and Christmas take 4 s and end on GO! / SLEIGH!. Then it routes to 09, a placeholder until step 4.
  - If a saved game exists, asks before replacing it (Q15).
- **Files:**
  - `src/ui/screens/04-play-vs-ai/`, `08-game-starting/`
  - `src/ui/logic/playVsAi.ts`
  - `test/ui-play-vs-ai.test.ts`
- **Interfaces:**
  ```ts
  interface PlayVsAiConfig { mode: Mode; playerCount: number; color: Color; difficulty: 'easy' }
  function settingsFor(c: PlayVsAiConfig): Settings; // all four lobby settings OFF (phase-3-ui §3.2)
  function countdownSteps(theme: ThemeId): { label: string; ms: number }[];
  ```
- **Tests first:**
  - `R-3.1: modes and their player counts (FFA 3–8, 2v2 = 4, 2v2v2 = 6, 3v3 = 6)`
  - `R-15.5: only easy is selectable`
  - `§0: settingsFor turns all four settings OFF`
  - `countdown: retro and christmas total 4 s and end on GO! / SLEIGH!`
- **Commit:** `Add Play vs AI and Game starting screens`

### Task 2.2: 05, 06, 07 as gallery fixtures
- **Goal:** built and themed, fixture data only. 07's fixtures come from the real `runColorFight` with fixed seeds.
- **Files:**
  - `src/ui/screens/05-lobby-waiting/`, `06-lobby-mode/`, `07-color-card-pick/`
  - `src/ui/fixtures/lobby.ts`
  - `test/ui-lobby-fixtures.test.ts`
- **Tests first:**
  - `C-176: the 07 default fixture equals runColorFight on its seed`
  - `C-177: the result fixture's repick order equals mustRepick`
  - `lobby fixtures: swap-seats fixture is a valid permutation` (no C-169 in the title: C-169 stays deferred and the gate rejects deferred IDs in test titles)
- **Commit:** `Add lobby and colour fight gallery screens`

---

## Step 3 — Cards

### Task 3.1: Card faces, backs and hand states
- **Goal:** a `Card` component for every rank × 8 colours × deck.
  - Hand states: selected, can't play, burn, received.
  - Built from the deck HTML sources in `docs/design/assets/cards/` as CSS/SVG. No PNG slicing unless a face can't be reproduced; ask first.
- **Files:**
  - `src/ui/components/Card/`
  - `src/ui/logic/cardFace.ts`
  - `test/ui-card-face.test.ts`
- **Interfaces:**
  ```ts
  type HandState = 'normal' | 'selected' | 'cantPlay' | 'burn' | 'received';
  function cardFace(card: Card, color: Color, deck: ThemeAssets['deck']): { corner: string; center: string; badge: string | null };
  ```
- **Tests first:**
  - `R-10.9: every rank maps to a face, Joker included`
  - `cards: badges (J ⇄ switch, Joker ★ any, 4 ↩ back, 7 ✂ split) per deck`
- **Done:** the gallery card sheet matches `deck--*.png` in each theme.
- **Commit:** `Add card faces and hand states`

---

## Block E — Engine addendum and Easy bot (before step 4)

Each A-task follows `rules-engine-phase3-addendum.md` exactly: tests first, one commit each, and no rng draws. If a seeded test changes, stop and report it.

### Task E.A1: `turnOrder.previous` = last actor (R-5.3)
- **Files:**
  - Modify:
    - `src/engine/types.ts` (`RoundState.lastActor: number | null`)
    - `setup.ts`, `deck.ts` (`startRound` resets it), `apply.ts`, `turn.ts` (`throwAway` sets it)
    - `tracker.ts` (`TableView.round.lastActor`; previous = `lastActor ?? dealer`)
    - `test/helpers/scenario.ts`, `test/tracker.test.ts`, `test/helpers/simulate.ts`
- **Tests first:**
  - `R-5.3: previous = dealer at round start`
  - `R-5.3: previous = the seat that moved / did nothing with a Joker / discarded / timed out`
  - `R-5.3: a fold doesn't change previous`
  - `R-5.3: a seat that played its last card stays previous`
  - `R-5.3: new round resets to the dealer`
  - `R-5.3: turnOrder on viewFor equals on State`
  - Simulation invariant: lastActor matches the last move/discard this round.
  - The old v1.0 Q4 "previous skips folded" test is updated, with the reason in the commit body.
- **Commit:** `A1: turnOrder.previous is the last seat that played or burned (R-5.3)`

### Task E.A2: `previewMove` (R-6.4.3)
- **Files:**
  - Create:
    - `src/engine/preview.ts`
    - `test/preview.test.ts`
  - Modify:
    - `src/engine/index.ts`
    - `types.ts` (`BoardView`, `MovePreview`)
- **Interfaces:**
  ```ts
  type BoardView = Pick<State, 'settings' | 'board' | 'team' | 'marbles'>;
  function previewMove(view: BoardView, seat: number, move: Move): MovePreview | null;
  ```
- **Tests first:** every row of addendum §6 `preview.test.ts`:
  - `R-6.4.3` match against `applyMove` over 1,000+ seeded positions
  - `R-7.2`, `R-10.6`, `R-7.8 / C-044`, `R-10.7.3`, `C-022`, `R-10.5`, `R-10.1`
  - illegal walk → `null`
  - `R-5.4` hidden-data invariance
  - rng call count unchanged
- **Commit:** `A2: previewMove on a public board view (R-6.4.3)`

### Task E.A3: Private pass events and `eventsFor` (R-6.2.1, C-174)
- **Files:**
  - Modify:
    - `types.ts` (`passSent`, `passReceived`, `RoundState.passTimedOut: boolean[]`)
    - `pass.ts` (emit after `passesResolved`: all `passSent` in seat order, then all `passReceived`)
    - `turn.ts` (`timeout` sets `passTimedOut`)
    - `view.ts` (drop `passTimedOut`; add `eventsFor`)
    - `setup.ts` / `deck.ts` (init and clear)
    - `index.ts`, `test/pass.test.ts`, `test/visibility.test.ts`
- **Interfaces:** `function eventsFor(events: GameEvent[], seat: number | null): GameEvent[];`
- **Tests first:**
  - `R-6.2.1 / R-6.2.2`: from/to/cardId for 2v2, 2v2v2 and 3v3, odd and even rounds (`C-013`)
  - `C-174`: `timeout` flag, including a non-last timed-out pick
  - `R-5.4`: `eventsFor` keeps only own private events; a spectator gets none; order kept
  - `R-5.4: viewFor never shows passTimedOut`
- **Commit:** `A3: private passSent/passReceived events and eventsFor (R-6.2.1, C-174)`

### Task E.A4: `noMoveReason` (R-6.4.1, R-8.1)
- **Files:**
  - Create:
    - `src/engine/reason.ts`
    - `test/no-move-reason.test.ts`
  - Modify:
    - `walk.ts` (private `ignoreBlockers` in `WalkOptions`, not exported from `index.ts`)
    - `index.ts`
    - `test/rule-coverage.test.ts` (add `R-6.4.1`, `R-6.4.3`, `R-8.1` to `REQUIRED_R`)
- **Interfaces:** `function noMoveReason(s: State | SeatView, seat: number): 'blockaded' | 'other' | null;`
- **Tests first:**
  - `R-8.1: stuck behind a Blocker → blockaded`
  - `C-046: home-lock only → other`
  - `R-8.1: Blocker + home lock → blockaded`
  - `R-8.1: Blocker that only prevents a Jack switch → other`
  - `R-6.4.1: null when a move exists, not its turn, or the seat must fold`
  - `R-8.1: listLegalMoves still respects Blockers`
  - `same answer on State and own view; no rng`
- **Commit:** `A4: noMoveReason blockaded vs other (R-6.4.1, R-8.1)`

### Task E.B1: Easy bot (R-15.5)
- **Files:**
  - Create:
    - `src/bots/easy.ts`
    - `test/bots-easy.test.ts`
  - Modify:
    - `test/boundaries.test.ts` (bots import only `src/engine/index.ts` and `src/lobby/colorFight.ts`)
    - `test/rule-coverage.test.ts` (add `R-15.5` to `REQUIRED_R`)
- **Interfaces:** exactly bots-easy §3:
  - `easyDecide(view, seat, legalMoves, rng): BotAction | null`
  - `easyVote(): false`
  - `botSeats(humanSeat, humanColor, n)`
  - `botRng(botSeed, seat, round, turn, phaseCode): Rng` (the `mix` hash: FNV-1a over the five 32-bit ints)
- **Tests first:** every row of bots-easy §7 except C-184 (Task 4.1):
  - `R-15.5` legality fuzz (2,000 positions), full bot games 3–8 in every mode, card-first within 4σ
  - `R-6.4.2`, `R-6.4.1 / C-004`
  - `R-6.3.8 / R-10.1` Joker do-nothing ≈ 1/3
  - `R-6.2.1 / R-6.2.3` pass picks
  - `R-5.4` hidden-data invariance
  - `R-15.4 (Q7)`, `R-2.3` seats and names
  - determinism; the game rng is untouched
- **Commit:** `B1: Easy bot (R-15.5)`

### 🔍 R2 — Engine addendum + bot review
Fresh reviewer checks: A1–A4 + B1 vs both specs. Seeded baselines are unchanged (run the old seeds and compare state hashes before and after). No hidden field is reachable from `previewMove`. `ignoreBlockers` can't be reached from the public API. Bot boundaries.

---

## Step 4 — Board core (09)

### Task 4.1: LocalSession complete (bots, delay, timer, save, C-184)
- **Files:**
  - Modify:
    - `src/session/local/session.ts`
  - Create:
    - `src/session/local/botDriver.ts`
    - `src/session/local/timer.ts`
    - `test/session-bots.test.ts`
    - `test/session-timer.test.ts`
- **Values:**
  - Bot delays:
    - `BOT_DELAY_MS = 800`, or `min(800, timer/4)` with the timer ON
    - pass picks at `800 + 250 × botIndex`
    - collusion votes immediate
  - Events go through `eventsFor(…, humanSeat)`; open table delivers per acting seat.
  - Save after every accepted action.
  - `bot: true` when any seat is a bot.
  - `preview` → `previewMove`, `noMoveReason` → engine.
- **Tests first:**
  - `C-184: a Play vs AI game saves and finishes with bot: true; dev games (open table, autoplay, #/new) are never recorded` (C-184 leaves `DEFERRED`)
  - `R-15.5: bots act only after the queue-idle signal + delay` (fake clock)
  - `C-163: timer at 0 calls timeout once`
  - `C-163: a clock jump past the deadline calls timeout exactly once` (Review Focus 2)
  - `C-174: pass-phase timer`
  - `session timer (TURN_TIMER OFF): timer OFF never times out`
  - `session resume: resume with a bot action pending reschedules it and reaches the same state as an uninterrupted run` (Review Focus 1)
  - `R-5.4: every batch delivered to seat 0 over several rounds of a seeded 3v3 bot game has no other seat's private events and no other hand` (Review Focus 4; was a full game (Blake, 2026-12-05: no full games in tests — CLAUDE.md Testing))
  - `C-187: chat never changes state or the action log`
- **Notes from 🔍 R1 (Blake, 2026-12-03, R1):**
  - **Session → app layering:** `src/session/local` imports `src/app/storage` (allowed in `test/boundaries.test.ts`). That points the wrong way (session sits below app). Move the versioned storage helpers to a neutral module, or inject `save`/`load` through `SessionDeps`, and narrow the allowlist.
  - **Dev games are never recorded** (Blake, 2026-12-03, R1 item 9): open table, autoplay and any game started from `#/new` never count on the leaderboard, whatever their seats. Play vs AI games keep `bot: true` (C-184). The saved game needs a way to tell dev games apart (they are dev-build only); choose the field in this task and test it.
- **Commit:** `Complete LocalSession: bots, timer, save and bot-game flag`

### Task 4.2: Board geometry, seat rotation and dev new-game route
- **Files:**
  - `src/ui/logic/boardGeometry.ts`, reading `docs/design/assets/board/board-geometry-3-to-8.json`, copied to `src/ui/assets/`
  - `src/ui/logic/newGameRoute.ts`
  - `test/ui-board-geometry.test.ts`
  - `test/ui-new-game-route.test.ts`
- **Interfaces:**
  ```ts
  function spacePoint(n: number, index: number, viewerSeat: number): { x: number; y: number };
  function basePoint(n, seat, slot: 0|1|2|3, viewerSeat);
  function homePoint(n, seat, slot: HomeSlot, viewerSeat);
  function parseNewGame(query: string): { settings: Settings; seed: number; open: boolean } | { error: string };
  ```
- **Tests first:**
  - `R-2.1 / R-2.2: geometry has every space for n = 3–8 and matches engine board lengths`
  - `R-5.3 / DESIGN-SPEC §6.D: the viewer seat is at the bottom for every n`
  - `base slots TL → TR → BL → BR`
  - `newGame route: #/new?n=6&mode=3v3&timer=30&homeLock=1&seed=42&open=1 parses; bad combinations give an error`
- **Commit:** `Add board geometry and dev new-game route`

### Task 4.3: Turn bar, Starting next and hand-box logic
- **Files:**
  - `src/ui/logic/turnBar.ts`
  - `test/ui-turn-bar.test.ts`
- **Tests first:**
  - `R-5.3: turn bar shows turnOrder(view) and the D coin from round.dealer`
  - `R-5.3: Starting next = nextRoundLeader(view)`
  - `R-5.4: hand box shows only the human's cards unless OPEN_HANDS`
  - `hand title "[Name] is playing" on others' turns`
- **Commit:** `Add turn bar and hand box logic`

### Task 4.4: Event queue
- **Files:**
  - `src/ui/logic/eventQueue.ts`
  - `test/ui-event-queue.test.ts`
- **Interfaces:**
  ```ts
  createEventQueue(play: (e) => Promise<void>): { push(batch); skipCurrent(); busy(): boolean; onIdle(fn) }
  ```
- **Tests first:**
  - `queue: plays events in engine order across batches`
  - `queue: skip ends the current animation only`
  - `R-6.4.3: taps while the queue is busy are dropped` (Review Focus 3)
  - `queue: onIdle fires once per drain` (this drives the bot delay)
- **Commit:** `Add animation event queue`

### Task 4.5: 09 Game board screen, open table and autoplay
- **Goal:**
  - Board, marbles, turn bar, centre card, hand box, trail, timer pill and bar, and leave-confirm (keeps the save, Q15).
  - Easy bot seats; marbles fly straight for now (the 7's per-spot walk comes in step 5).
  - Dev open table (`open=1`): the board rotates to the acting seat.
  - Dev autoplay: all seats are bots.
- **Files:**
  - `src/ui/screens/09-game-board/`
  - `src/ui/components/{Board,Marble,TurnBar,HandBox,Modal}/`
  - `src/ui/dev/autoplay.ts`
  - `test/ui-autoplay.test.ts`
- **Tests first:**
  - `R-15.5: autoplay through LocalSession and the event queue (no React) runs 50 seeded games for 120 actions each for n = 3–8, 2v2, 2v2v2 and 3v3, and each §0 setting combination via the new-game route, with no refusal, stall or timeout` (was "finishes 50 seeded games" (Blake, 2026-12-05: no full games in tests — CLAUDE.md Testing); playing on to a result is covered by the simulation matrix's near-end runs)
- **Done:** Playwright MCP covers every 09 state × theme against the PNGs; a live Play vs AI game advances with bots.
- **Commit:** `Add Game board screen with Easy bot seats`

---

## Step 5 — Card play (10–14)

**Notes from Step 4 (Blake, 2026-12-04):**
- Build the Retro and Christmas **new-round centre banners** from the 09 `new-round` frames ("ROUND 2 / GET READY" pixel banner; "Round 2 / Unwrap your cards" gift tag) with the `roundStart` animation, alongside the strip Step 4 already shows.
- Bots keep playing behind modals (Leave-confirm, chat, game info): accepted.

### Task 5.1: Move index and tap state machine (C-160, C-162, C-180, C-181)
- **Files:**
  - `src/ui/logic/moveIndex.ts`
  - `src/ui/logic/tapMachine.ts`
  - `test/ui-tap.test.ts`
- **Interfaces:**
  ```ts
  type TapState = { kind: 'idle' } | { kind: 'card'; cardId } | { kind: 'marble'; cardId; marbleId } | { kind: 'confirmKill'; cardId; marbleId; move: Move };
  type TapEvent = { kind: 'card' | 'marble' | 'target' | 'cancel' | 'doNothing'; id?: string; target?: TargetKey };
  function tap(state: TapState, ev: TapEvent, index: MoveIndex): { state: TapState; play: Move | null };
  ```
- **Tests first:**
  - `R-6.4.4: only cards in legalMoves are tappable`
  - `R-6.4.3: card → marble → targets from previewMove.to`
  - `C-180: a non-kill target plays at once`
  - `C-181: the first tap on a kill target marks it, the second plays it, elsewhere or ⓧ unmarks`
  - `C-160: change card or marble, or cancel, before a space is tapped` (C-160, C-180 and C-181 leave `DEFERRED`)
  - `C-162: A/K show Start + +1/+13; J +11 + switch rings; Joker Start spots + Do nothing pill; labels never name players`
  - `C-044 / C-052 / R-7.8: Home and Keep going both light`
- **Commit:** `Add move index and tap state machine (C-160, C-162, C-180, C-181)`

### Task 5.2: 10 Card choices and crowded picker
- **Files:**
  - `src/ui/screens/10-card-choices/`
  - `src/ui/logic/crowdedPicker.ts`
  - `test/ui-crowded.test.ts`
- **Tests first:**
  - `DESIGN-SPEC §14.2: marbles or targets within 3 spaces get callouts`
  - `R-6.4.4: the crowded picker never offers an option not in legalMoves` (fuzz over seeded positions)
- **Commit:** `Add Card choices screen and crowded picker`

### Task 5.3: 7 picker, speed measurement, A5 only if needed
- **Files:**
  - `src/ui/logic/sevenPicker.ts`
  - `src/ui/screens/11-seven-split/`
  - `test/ui-seven-picker.test.ts`
  - `src/ui/dev/sevenBench.ts`
- **Interfaces:**
  ```ts
  function nextParts(legal: Move[], cardId: string, partsSoFar: SplitPart[]): NextPart[]; // prefix filter (default)
  ```
- **Tests first:**
  - `R-10.7.1–R-10.7.9 / C-080–C-094: chips and gold home rows equal the prefix-filtered splits`
  - `C-092: at most 3 parts, one per marble`
  - `R-10.7.3: kill steps flagged from previewMove`
- **Measure (addendum Q7):**
  - In the dev build, on the real iPhone via the Q17 host.
  - Use the worst-case 7 from a seeded 1,000-game simulation, median of 5 runs.
  - Record the result in the addendum's A5 section.
  - **If ≥ 50 ms:** add Task E.A5 (`sevenNextParts`, addendum §3 A5, tests per addendum §6 `seven-next.test.ts`, commit `A5: sevenNextParts helper (R-10.7)`), and switch `nextParts` to it.
  - **Otherwise:** mark A5 "not needed" in the addendum, in a spec commit `Record 7-picker speed result (A5 not needed)`.
- **Commit:** `Add Seven split picker`

### Task 5.4: 12 Kills & home, gravestones, 7 walk animation
- **Files:**
  - `src/ui/logic/killMarkers.ts`
  - `src/ui/screens/12-kills-and-home/`
  - `test/ui-kill-markers.test.ts`
- **Tests first:**
  - `C-185: a marker per kill in the victim's colour; outside the track when attackerOnSpace, on the space otherwise; cleared when the next player plays a card` (C-185 leaves `DEFERRED`)
  - `R-15.2: a 7 with two kills shows two markers`
  - `base slot fill order TL → TR → BL → BR`
  - `enterHome bubble "Got a marble home! n / 4 🏠"`
- **Values:**
  - fly-back 0.9 s (Q11)
  - 7 walks 140 ms per spot; other cards fly straight
  - Retro "K.O.!", Christmas "NAUGHTY!", plus "DOUBLE" for a two-kill 7
- **Commit:** `Add kills, kill markers and home effects`

### Task 5.5: 13 Discard & fold
- **Files:**
  - `src/ui/screens/13-discard-and-fold/`
  - `src/ui/logic/burn.ts`
  - `test/ui-burn.test.ts`
- **Tests first:**
  - `R-6.4.1 / C-004: status discard → every card burnable`
  - `R-8.1 (Q14): title "🧱 BLOCKADED 🧱" iff noMoveReason is blockaded, else "Pick a card to burn 🔥"`
  - `R-6.3: fold is never a button; a fold event for the human → "Try again next round"; others' folds only in Moves`
  - `C-175: a timeout with a Joker still burns`
- **Commit:** `Add burn and fold screens`

### Task 5.6: 14 Pass phase
- **Files:**
  - `src/ui/screens/14-pass-phase/`
  - `src/ui/logic/passPhase.ts`
  - `test/ui-pass.test.ts`
- **Tests first:**
  - `R-6.2.1: tap → "Pass [card] to [Name]" → act(pass) → "Dealing and trading"`
  - `R-6.2.1: received card shown in the sender's colour with "Passed you a K" from passReceived`
  - `C-174: "Time's up · your 9 was passed to Jo" from passSent.timeout, human only`
  - `R-6.2.6: no pass phase in FFA`
- **Commit:** `Add Pass phase screen`

### 🔍 R3 — Card play review
Fresh reviewer checks: steps 4–5 vs phase-3-ui §5–§6 and the Review Focus tests. Plays live Play vs AI turns in each mode on the iPhone viewport, capped at about 30 turns per mode — no full games (Blake, 2026-12-04: Easy bots make full games run too long). Since 2026-12-05 no test plays a full game either: games reaching a result are covered by near-end scenario runs in the simulation matrix and the Easy-bot tests. Confirms only legal moves are ever offered (R-6.4.4), plus the A5 decision record.

---

## Step 6 — Extras (18, 16, 15, 17)

### Task 6.1: 18 Eliminations
- **Files:**
  - `src/ui/screens/18-eliminations/` (6 animations from the HTML sources)
  - `src/ui/logic/eliminationTiming.ts`
  - `test/ui-elimination-timing.test.ts`
- **Tests first:**
  - `R-15.1: type 1–6 → Lightning, TNT, Fireball, Anvil, Blade, Vortex`
  - `DESIGN-SPEC §14.5: length × (1 − 0.2 × progress(view))`
  - `C-179: the second elimination of one 7 is cut to about 2 s with no wind-up`
  - `C-178: ends exactly like a kill`
  - `Reduce Motion: fades only, ~300 ms`
- **Note (Blake, 2026-12-05):** an elimination on a 7 plays mid-walk, at the kill's point in `sevenWalkPlan` (the hook is marked in `GameBoard.tsx`), not after the walk (DESIGN-SPEC §14.4, phase-3-ui §6).
- **Commit:** `Add elimination animations`

### Task 6.2: 16 Game info and Moves log
- **Files:**
  - `src/ui/logic/movesLog.ts`
  - `src/ui/screens/16-game-info/`
  - `test/ui-moves-log.test.ts`
- **Tests first:**
  - `R-15.3: Kills and Deaths tabs from state.stats, with medals for 1st–3rd`
  - `moves log: KILL, ELIMINATION, BURN 🔥 tags; folds of others listed`
  - `R-5.4: Hands tab only when OPEN_HANDS`
- **Commit:** `Add Game info and Moves log`

### Task 6.3: 15 Chat and 17 Collusion
- **Files:**
  - `src/ui/screens/15-chat/`, `17-collusion/`
  - `src/session/local/collusionDriver.ts`
  - `test/session-collusion.test.ts`
- **Tests first:**
  - `C-187: chat log keeps the last 5; bots never chat; no state change`
  - `C-182: 🚨 greys out once the human has started a vote this round`
  - `R-15.4 (Q7): bots vote no at once; settle fails early (C-183)`
  - `C-183: passed state only in the gallery`
- **Check (Blake, 2026-12-05):** a long custom chat message wraps into the space kept above the bubbles and never touches the turn bar (WebKit with `?insets` + `npm run check:layout`, and the iPhone check list). That space is reserved for wrapped messages: leave the layout as is.
- **Commit:** `Add Chat and Collusion vote`

---

## Step 7 — Endings (20, 19, 21)

### Task 7.1: 20 Game over, 19 Connection (gallery), 21 Leaderboard (fixtures)
- **Files:**
  - `src/ui/screens/20-game-over/`, `19-connection/`, `21-leaderboard/`
  - `src/ui/logic/gameOver.ts`
  - `test/ui-game-over.test.ts`
- **Tests first:**
  - `R-12.1: team win view for every teammate`
  - `R-12.2: FFA winner and everyone-else view`
  - `R-12.5 / C-184: a finished bot game is not recorded; the saved game is cleared and Rejoin hidden`
  - `Q8: leaderboard shows the "Sample data" tag`
- **Commit:** `Add Game over, Connection and Leaderboard screens`

### Task 7.2: Acceptance pass
- **Steps:**
  1. Autoplay: 1,000+ seeded games across every mode and count, with zero crashes.
  2. Playwright MCP regression over the whole gallery × 4 themes, with differences listed for Blake to accept.
  3. Real-iPhone checklist (phase-3-ui §8): install, full game, background and return, close and Rejoin, offline launch.
  4. `rule-coverage`: `DEFERRED` holds exactly **C-164, C-166, C-168, C-169**.
  5. Update `docs/plans/phase-3-iphone-checks.md` with the final results.
- **Commit:** `Phase 3 acceptance pass`

### 🔍 R4 — Final review
Fresh reviewer, most capable model, over the whole Phase 3 diff. Checks:
- the phase-3-ui §9 acceptance criteria 1–10
- bots-easy §8 and addendum §7
- that no unapproved package was added
- that dev-only code is absent from the production bundle

Findings are fixed in new commits. Then push.

---

## Self-review notes
- **Spec coverage:** phase-3-ui §1–§9 map to steps 0–7. bots-easy §3–§7 map to E.B1 and 4.1 (delay, C-184). Addendum A1–A4 map to E.A1–A4, and A5 is conditional in 5.3. Q17 is answered by the comparison above.
- **Types:** `SeatInfo`, `SessionAction`, `SavedGame`, `BoardView`, `MovePreview`, `NextPart` and `TapState` are defined once, and later tasks use the same names.
