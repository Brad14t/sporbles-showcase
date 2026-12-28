# Spec: Phase 3 — App and UI (local)

**Status:** Approved (Blake, 2026-12-03). Q17 decided: Cloudflare Workers static assets (Blake, 2026-12-03: Workers instead of Pages, dashboard no longer offers Pages).
**Rulebook:** `docs/RULES.md` v1.1 · **Engine:** `docs/specs/rules-engine.md`, `docs/specs/rules-engine-v1.0.md`
**Design:** `docs/design/` v1.0 (`DESIGN-SPEC.md`, `INDEX.md`, `flows.md`, `tokens/`, `screens/`, `assets/`)
**Stack:** React + Vite, TypeScript strict, Vitest. New packages are listed in §7 and need approval before installing.

---

## 1. Purpose and scope

Phase 3 builds every v1 screen and runs it on one iPhone 16 (393×852 pt, portrait, home-screen PWA) against the real engine. A **local game session** stands in for the server.

**One human per phone.** Every other seat is an **Easy bot** (random legal moves, R-15.5; Q1). **Play vs AI (04)** is the live path into a game. A dev-only **open table** mode lets one tester play every seat (§3.3).

**Out of scope (Phase 4):**
- networking and the server
- real lobbies, join codes and SMS invites
- reconnect
- leaderboard storage
- a server-issued Player ID

**Also out:**
- the players' guide (not designed)
- Medium, Hard and Impossible bots (B1)
- themes beyond the four exported

### Per screen (from `INDEX.md`)

| ID | Screen | Phase 3 | Notes |
|---|---|---|---|
| 01 | Main Menu | **Live** | Name, Create, Join link, Play vs AI, Leaderboard, Settings. Create opens the waiting room with fixture data. The Rejoin box is live for the local saved game. Flair (fire/poop) uses fixture data (Q8). |
| 02 | Join a game | **Live, local** | Any code shows that online games are coming, with "For now, try Play vs AI" (no server; Blake, 2026-12-03, replacing "No game with that code"). The four designed error states: gallery only. |
| 03 | Settings | **Live** | Theme (No theme, Clean, Retro, Christmas; Q12), default colour, the three toggles, Player ID footer. Sound and Music save their setting but play no audio, and their descriptions end "(coming soon)" (Q9; Blake, 2026-12-03). |
| 04 | Play vs AI | **Live: the way into a game** | Mode (FFA adds the 3–8 stepper), colour, difficulty. Only **Easy** is selectable. Medium, Hard and Impossible show as unavailable. |
| 05 | Lobby · waiting | **Gallery / fixtures** | Built and themed, including host seat swap (C-169). No live data until Phase 4. |
| 06 | Lobby · mode & settings | **Gallery / fixtures** | Mode choice (R-3.1), the 4 lobby settings, seating diagram, colour conflict. |
| 07 | Colour fight | **Gallery / fixtures** | Fixtures come from the real `runColorFight`, so the draws shown are genuine. |
| 08 | Game starting | **Live** | After Play vs AI. 3-2-1; Retro and Christmas take 4 s and end on GO! / SLEIGH!. |
| 09 | Game board | **Live** | 3–8 players, every board state, timer, leave-confirm. |
| 10 | Card choices | **Live** | A/K, J, Joker (including do nothing), home choice, crowded picker. |
| 11 | Seven split | **Live** | Number chips, parts in order. |
| 12 | Kills & home | **Live** | Confirm-kill, fly-back, kill markers, home, all home. |
| 13 | Discard & fold | **Live** | Burn, BLOCKADED, automatic fold. |
| 14 | Pass phase | **Live** | Team modes, timeout (C-174). |
| 15 | Chat | **Live, local** | The human sends; bubbles show over the board. Bots don't chat. No game effect (C-187). |
| 16 | Game info | **Live** | Kills/Deaths from `state.stats`, Moves log from the session, Open hands. |
| 17 | Collusion vote | **Live, local** | The human can start and vote; bots vote no (Q7), so a live vote can't pass. The passed state is shown in the gallery. |
| 18 | Eliminations | **Live** | 6 animations from the HTML sources. |
| 19 | Connection | **Gallery only** | No network in Phase 3. |
| 20 | Game over | **Live** | FFA, team win, everyone-else. |
| 21 | Leaderboard | **Fixture data** | Layout built, with a "Sample data" tag (Q8). Storage is Phase 4. |

**Live** = reachable through the normal app flow. **Gallery / fixtures** = built and themed, but shown only with fixture data: from the dev gallery (§2.4), or on screens that are reachable but have no live data yet.

---

## 2. App shell

### 2.1 Layout of the code
```
src/engine/      unchanged rules engine (imported only through src/engine/index.ts)
src/lobby/       colour fight (exists)
src/session/     collusion (exists) + local/ — the local game session (§3)
src/bots/        easy.ts — the Easy bot (docs/specs/bots-easy.md, Q1)
src/app/         main.tsx, App, router, ThemeProvider, storage, PWA registration, fonts/
src/ui/screens/  one folder per screen ID (01-main-menu …), one component per screen
src/ui/components/  shared pieces: Board, Marble, Card, HandBox, TurnBar, Modal, Bubble …
src/ui/logic/    pure TypeScript, no React: move index, tap state machine, 7 picker, crowded picker,
                 event queue, Moves-log text, gravestone lifecycle. Tested with Vitest.
src/ui/fixtures/ fixture data for the gallery, Playwright and the fixture-only screens
```
- **Boundaries:**
  - `src/engine` imports nothing from `src/app`, `src/ui`, `src/session` or `src/bots`.
  - UI code reaches the engine only through the session (§3).
  - Bots read only `view(seat)` and `legalMoves(seat)`.
  - `test/boundaries.test.ts` grows to enforce all of this.

### 2.2 Routing
- A small in-app router: a screen stack in React state (`push`, `replace`, `back`). No `react-router`. A standalone PWA has no browser back button, so every screen carries its own back control, as designed.
- **Modals** (chat, game info, collusion, leave-confirm, join) sit over the current screen, and the board keeps running behind them (`flows.md`).
- The URL hash mirrors the screen in dev builds only (`#/09-game-board`), so Playwright can deep-link.
- **Start-up:** open → load the saved profile (Player ID created on first open, C-170; Q13) → Main Menu. A saved unfinished local game shows the Rejoin box (§3.5).
- **Crash screen** (R1 review; **approved as built**, Blake 2026-12-03): an error boundary around the screens shows "Something went wrong · Your game is saved" with **Back to Main Menu** (a reload), never a blank app. Built in `src/app/ErrorBoundary.tsx` with theme tokens only; it is listed in `docs/design/INDEX.md` under "Screens to add / gaps" for the design conversation to theme in all four themes.

### 2.3 PWA (vite-plugin-pwa)
- **Manifest:** name "Sporbles", short name "Sporbles", `display: standalone`, `orientation: portrait`, `start_url: /`, background and theme colour navy `#1B2333`. That matches the icon and splash, which are the same for every theme (`INDEX.md` note 4).
- **Icons:** `assets/pwa/app-icon-1024.png` is the master. `@vite-pwa/assets-generator` makes the icon set. Use `apple-touch-icon-180.png` and `splash-1179x2556.png` (`apple-touch-startup-image`) as exported.
- **Service worker:** `registerType: 'prompt'`. **App updates wait until no game is on screen** (Blake, 2026-12-03, R1): a downloaded update is applied (which reloads the page) only while the top screen is not a game screen (09–18); during a game it waits and is applied on leaving it, or on the next launch (`src/app/pwa/updateGate.ts`). There is no update prompt. Precache the app shell, fonts, card/board/icon assets and elimination assets, so a whole local game works offline.
- **Always portrait** (Blake, 2026-12-03, R1): iOS ignores the manifest's `orientation` and gives web apps no orientation lock. So when the phone is turned sideways, the app counter-rotates itself (`src/app/orientation.ts`, `portraitGuard.ts`) and keeps its portrait layout and size, with its top and bottom safe areas taken from the side the phone's top and bottom are on. Known limits, checked at the Task 1.2 re-test: the iOS status bar, the keyboard and system sheets still turn with the phone, so typing (the name field) while sideways shows a sideways keyboard. Players who want no rotation at all can also use Control Center's Portrait Orientation Lock.
- **iOS:**
  - `apple-mobile-web-app-capable` and `viewport-fit=cover`
  - safe areas from tokens (`safe-top` 59 px, `safe-bottom` 34 px) via `env(safe-area-inset-*)`
  - a runtime `<meta name="theme-color">` that follows the player's theme
- **Real-iPhone install test before any screen is built** (DESIGN-SPEC §18). It needs HTTPS hosting (Q17).
- Housekeeping: `assets/pwa/README.md` still says the icons are "not designed yet". Update it when the shell lands.

### 2.4 Theme system (from `tokens/`)
- Copy `docs/design/tokens/tokens.css` into `src/app/theme/` as the single source. The root element gets `data-theme="none|clean|retro|christmas"`. Components use only `var(--sp-…)`, never hard-coded colours (DESIGN-SPEC §6.A).
- **Picker and default:** the Settings theme picker offers all four (Q12). The default is **Clean** (DESIGN-SPEC §6.A), and the choice is saved in local storage.
- **Theme assets:** `ThemeProvider` supplies the per-theme assets that CSS can't:
  - card deck (No theme and Clean share one)
  - board art and icons
  - celebration words ("K.O.!", "NAUGHTY!")
  - kill marker (gravestone, pixel tombstone, present)
- **Marble colours never change with the theme** (`--sp-marble-*`).
- **Token bug to work around:** `tokens.css` line ~117 sets `--sp-card-face` to a sentence, not a value. Treat it as a comment when copying.
- **Dev gallery** (`#/gallery`, dev builds only): every screen × state × theme from `INDEX.md`, rendered from fixtures. Playwright screenshots it, and it's what gets compared with the design frames.

---

## 3. Local session

### 3.1 One interface, two implementations
The UI talks only to a `GameSession`. Phase 3 ships `LocalSession`. Phase 4 adds a networked one with the same shape.

```ts
interface GameSession {
  view(seat: number): SeatView;                          // engine viewFor
  legalMoves(seat: number): Move[];                      // engine listLegalMoves (only for the seat to act)
  status(seat: number): TurnStatus;                      // engine turnStatus
  noMoveReason(seat: number): NoMoveReason | null;       // engine addendum (Q5/Q14): 'blockaded' | 'other'
  preview(seat: number, move: Move): MovePreview;        // engine addendum (Q5): path, end spots, kills
  act(seat: number, action: SessionAction): ActResult;   // move | discard | pass | timeout
  subscribe(fn: (batch: { seq: number; events: GameEvent[] }) => void): () => void;
  history(seat: number): MoveLogEntry[];                 // for the Moves log; other seats' pass picks hidden unless OPEN_HANDS (R-6.2.1, R-5.4)
  seats(): SeatInfo[];                                   // name, colour, controller ('human' | 'bot'), team
}
```
- `act` calls the matching engine function (`applyMove`, `discard`, `pass`, `timeout`) with the session's `Rng`. A refused action returns the engine's reason. The UI only offers legal actions anyway (R-6.4.4).
- **Seat colours live in the session.** The engine stores none (rules-engine spec §3).
- **Events are filtered per seat before they reach the UI** (`eventsFor(seat)`). The pass sender (Q5) goes only to the receiving seat.
- **`history(seat)` is filtered the same way** (R1 review, Blake 2026-12-03): another seat's pass pick has `cardId: null` unless `OPEN_HANDS` is ON. The UI imports engine types (`Move`, `SeatView`, …) from `src/session/local/types.ts`, never from `src/engine`.

### 3.2 Starting a game
Play vs AI (04) → `newGame(settings, rng)` → 08 countdown → 09.
- **Seats:** the human is Seat 1 and sits at the bottom. Bots fill every other seat, including the human's teammates in team modes (DESIGN-SPEC §14.8).
- **Colours:** the human picks theirs on 04. Bots take the unused colours in `COLORS` order, so there's never a colour conflict.
- **Names:** bots get fixed names from a short list in the bot spec.
- **Settings:** Play vs AI games use the default lobby settings (all four OFF, §0), because screen 04 has no settings.
- **Seed:** from `crypto.getRandomValues`, stored with the game.
- **Dev builds only:** a new-game route sets the mode, player count, all four settings, the seed and open table (`#/new?n=6&mode=3v3&timer=30&homeLock=1&seed=42&open=1`). This is how every setting combination is tested.

### 3.3 Seats: one human, the rest bots
- **The board is always shown from the human's seat:** their hand, their seat at the bottom (DESIGN-SPEC §6.D).
- **Bot seats** act after a short delay (~0.8 s) so their moves can be watched. They pass in the pass phase the same way. They use only `view(seat)` and `legalMoves(seat)` (`src/bots/easy.ts`).
- **Hidden information (R-5.4):** the human sees only their own hand, unless `OPEN_HANDS` is ON.
- **Dev-only "open table" mode** (`open=1`): every seat is played by the person holding the phone. The board rotates to whichever seat must act, and there's no cover between seats, so every hand is visible. It's for testing only and never in production builds.

### 3.4 Turn timer
- The engine has no clock. `LocalSession` runs it: `TURN_TIMER` seconds per turn and per pass pick, from an injectable clock so tests don't wait.
- At 0 the session calls `timeout(state, seat, rng)` (C-163, C-174, C-175).
- **Bots** act well inside the limit, so in practice only the human times out.
- With Play vs AI defaults the timer is OFF. It's tested through the dev new-game route.
- Phase 4 decides what happens when someone is offline (C-164, C-165).

### 3.5 Saving and resuming (local stand-in for C-166)
- After every accepted action, save `{ version, settings, seed, seats, actions[] }` to local storage. Resume **replays** the actions through the engine from the seed. The engine and the Easy bot are deterministic given the seed, so this rebuilds the exact state, rng position included.
- **Bot randomness:** bots draw from a separate seeded rng that is also stored. Bot choices never draw from the game's rng.
- No engine state format is stored, so the "stats migration for saved games" Phase 4 note doesn't apply here.
- **A bad save is discarded** (R1 review, Blake 2026-12-03): a saved game that is missing, unparseable, the wrong version, badly shaped, or no longer replays through the engine is removed at start-up and the Rejoin box stays hidden (`tryResumeLocalSession`).
- **Rejoin box:** shows on 01 while a saved game is unfinished. "Leave game" keeps the game for Rejoin. It disappears when the game ends. Starting a new game asks before replacing a saved one (Q15).
- **Action log:** it also feeds the Moves log (16), and it makes bug reports reproducible: seed + actions.

### 3.6 Using the modules outside the engine
- **Colour fight (07):** in Phase 3 it's fixture-only, with fixtures generated by `runColorFight`. It goes live with real lobbies in Phase 4.
- **Collusion (17):** `newCollusion`, then `onRound(round.number)`, `startVote`, `castVote` and `settle(now)`, driven by the session clock. The human can start a vote once per round and votes. Bots vote **no** straight away (Q7), so `settle` ends it early. With one human, a live vote can't pass; the passed state is in the gallery.

---

## 4. Build order

Each step ends with its screens running on the iPhone viewport and checked against the listed frames in all four themes. This follows the order in DESIGN-SPEC §18: Main Menu → Pre-Lobby → Cards → Board → Leaderboard.

**Before step 4:** two short specs, each approved:
- `docs/specs/bots-easy.md` (Q1)
- the engine addendum (Q2, Q5 with the no-move reason, Q6 if the measurement needs it)

| # | Step | Screens / parts | Design files |
|---|---|---|---|
| 0 | **Shell** | Vite React app, PWA, ThemeProvider, router, fonts, dev gallery, `LocalSession` skeleton; HTTPS deploy (Q17) and real-iPhone install test | `assets/pwa/`, `tokens/` |
| 1 | **Menu** | 01 Main Menu, 03 Settings, 02 Join | `screens/01-main-menu/`, `03-settings/`, `02-join-game/` |
| 2 | **Pre-lobby** | 04 Play vs AI and 08 Game starting (live); 05 Waiting, 06 Mode & settings, 07 Colour fight (gallery / fixtures) | `screens/04-play-vs-ai/`, `08-game-starting/`, `05-lobby-waiting/`, `06-lobby-mode/`, `07-color-card-pick/` |
| 3 | **Cards** | Card faces and backs for every rank × 8 colours; hand states (selected, can't play, burn, received) | `assets/cards/` |
| 4 | **Board core** | 09 Game board for 3–8 players (board from `board-geometry-3-to-8.json`), turn bar, centre card, hand box, trail, timer, leave-confirm; Easy bot seats; dev open table | `screens/09-game-board/`, `assets/board/` |
| 5 | **Playing cards** | 10 Card choices, 11 Seven split, 12 Kills & home, 13 Discard & fold, 14 Pass phase | `screens/10-card-choices/` … `14-pass-phase/` |
| 6 | **Extras** | 18 Eliminations, 16 Game info, 15 Chat, 17 Collusion | `screens/18-eliminations/`, `16-game-info/`, `15-chat/`, `17-collusion/` |
| 7 | **Endings** | 20 Game over, 19 Connection (gallery), 21 Leaderboard (fixtures) | `screens/20-game-over/`, `19-connection/`, `21-leaderboard/` |

---

## 5. Interaction rules mapped to RULES.md

All of this is pure logic in `src/ui/logic/`, built test-first from `legalMoves`, `preview` and `noMoveReason`. The UI never decides legality itself.

| Behaviour | Rule | How |
|---|---|---|
| Only cards with a legal move can be tapped | R-6.4.4 | Card IDs present in `legalMoves(seat)` |
| Tap card → tap marble → targets light | R-6.4.3 | Marbles = those the card's moves can move; targets = `preview(move).end` for each |
| Tapping a non-kill target plays at once | C-180 | `act(move)` |
| First tap on a kill target marks "confirm kill?"; a second tap on it plays; tapping elsewhere or ⓧ unmarks | C-181 | A target is a kill when `preview(move).kills` is non-empty |
| Change card or marble, or cancel with ⓧ, until a space is tapped | C-160 | Tap state machine |
| A played move is final; no undo | C-161 | No undo in the UI or the session |
| Each use of a card is its own target, labelled with the action only | C-162 | A/K: "Start" + "+1"/"+13". J: "+11" + "switch" rings. Joker: "Start" spots + **Do nothing** pill (R-10.1, DESIGN-SPEC §20). Labels never name players. |
| Home choice | C-044, C-052, R-7.8 | Both the `goHome: true` and `goHome: false` moves light: "Home" and "Keep going" |
| 7 picker | R-10.7.1–10.7.9, C-080–C-094 | Pick a marble → every space it would pass or land on shows a small step number beside the spot (not on it), counting what's left of the 7 (Blake, 2026-12-05). Spots it can land on light and can be tapped; spaces it only passes get a faint dashed ring and can't be tapped. Every marble the marble would kill on the way gets the red kill ring and a red number (R-10.7.3), not only the last spot. When the marble could also go home, the chip panel picks instead of board taps (Blake, 2026-12-04); the path still shows, with the landing spots drawn as solid rings, stronger than the pass-only spaces. Kill steps show a red box, home steps a gold house row. The remaining steps carry to the next marble, up to 3 parts. Options come from the legal splits that match the parts so far (Q6). |
| Crowded picker | DESIGN-SPEC §14.2 | Movable marbles or target spots within 3 spaces → callout copies. UI only; never offers anything not in `legalMoves`. |
| Burn | R-6.4.1, C-004 | `status = 'discard'` → the ember effect. Title from `noMoveReason`: `blockaded` → "🧱 BLOCKADED 🧱", `other` → "Pick a card to burn 🔥" (DESIGN-SPEC §6.F; Q14). |
| Fold | R-6.3, C-001–C-012 | Never a button. A `fold` event for the human's seat → "Try again next round" plus the flip/dissolve animation. Others' folds appear only in Moves. |
| Pass phase | R-6.2, C-005, C-013, C-174 | Tap a card → "Pass [card] to [Name]" → `act(pass)` → "Dealing and trading". The received card shows in the sender's colour, with a bubble "Passed you a K" (sender from Q5). On timeout: "Time's up · your 9 was passed to Jo", shown only to the human. |
| Turn timer | §0 `TURN_TIMER`, C-163 | Countdown in the current pill plus a draining bar on the hand box. At 0 a random card burns. |
| Turn bar · Starting next | R-5.3 | `turnOrder(view)` (previous = the last seat that played or burned, Q2) and `nextRoundLeader(view)`, with the D coin from `round.dealer` |
| Open hands | R-5.4, §0 `OPEN_HANDS` | The 🃏 Hands button and modal appear only when ON |
| Collusion | R-15.4, C-182, C-183 | 🚨 greys out once the human has used it this round; bots vote no (Q7) |
| Leave | DESIGN-SPEC §6.F Menu | "Leave game?" → Main Menu. The saved game stays, so the Rejoin box shows (Q15). |

**Coverage gate:**
- **Come off `DEFERRED` with these UI-logic tests** (test titles start with the ID): C-160, C-180, C-181, C-185, C-187, and C-170–C-173 (Player ID created on first open, profile, display name).
- **Stay deferred until Phase 4:** C-164, C-166, C-168 and C-169. C-169 is built in the gallery but has no live path yet.
- **C-184** (bot games don't count) gets a session test: bot games are flagged `bot: true`.
- Test files must sit at the top level of `test/`, or the gate's scan must recurse. The plan decides which.

---

## 6. Animations and events

- **One queue.** Each `act`, including a bot's, returns its events in engine order. The UI plays them one after another (`flows.md`: animations play in the order the engine sends the events) and blocks input until the queue is empty.
- **Skipping:** a tap skips the current animation (DESIGN-SPEC §6.F).
- **Reduce Motion:** fades only, about 300 ms each; messages still show.

| Engine event | Animation (DESIGN-SPEC) |
|---|---|
| `kill`, `eliminated: false` | The victim flies back to base in an arc lasting **0.9 s** (Q11) and takes the first free base slot, TL → TR → BL → BR. Bubble "[Name] · Killed [Name]'s marble 💀"; KILL tag in Moves. Retro shows "K.O.!", Christmas "NAUGHTY!", and a 7 that kills two adds "DOUBLE". |
| `kill`, `eliminated: true` | Elimination by `eliminationType`: 1 Lightning, 2 TNT, 3 Fireball, 4 Anvil, 5 Blade, 6 Vortex. Timing from `screens/18-eliminations/*.html`; length × `(1 − 0.2 × progress(view))` (§14.5). The second elimination of one 7 is cut to about 2 s, wind-up dropped. It ends exactly like a kill. Black ELIMINATION tag. |
| `kill` → kill marker | A gravestone (the theme's marker) in the victim's colour. `attackerOnSpace: true` → just outside the track beside `index`; `false` → on the space. Cleared when the next player plays a card (C-185, §14.1). |
| `enterHome` | A burst in the player's colour, 🏠 floats up, bubble "Got a marble home! n / 4 🏠", 5 s. When all 4 are home, the marbles bounce. |
| `fold` | Human seat only: the cards flip face-down over 2 s, then dissolve over 1 s (§14.3). |
| `discard` (`timeout` true/false) | Burn effect; BURN 🔥 tag in Moves. |
| `pass`, `passesResolved` | Hand title "Dealing and trading", then the received card in the sender's colour. |
| `reshuffle`, `roundStart` | Strip "Round N · Dealing · [dot] [Name] starts"; cards deal in one by one. |
| `state.result` set | Game over (20): winner / team win / everyone-else view. |

- **Moving marbles:** a 7 moves spot by spot at 140 ms per spot (about 1 s for a full 7). Every other card flies straight to its destination (§14.4).
- **Kills during a 7's walk** (Blake, 2026-12-05): each victim's kill plays the moment the walking marble reaches that victim's space, not after the walk ends: the fly-back to base, the kill marker, the bubble and the theme's word start there. The walk pauses briefly (0.45 s) for each kill, then goes on while the victim flies back. Later parts of a split the same, at their own steps. A 7 that kills two shows the first kill's bubble at the first kill, then "Killed 2 marbles with a 7" (and "DOUBLE") at the second. Eliminations on a 7 (Blake, 2026-12-05): Anvil and Blade strike mid-walk from 1 space short; ranged ones (Lightning, TNT, Fireball, Vortex) fire from where that marble started, before it moves. Each elimination keeps its own bubble and comic word ("Zapped Pip ⚡"); the summary bubble and K.O. / NAUGHTY / DOUBLE count plain kills only. §14.5's speed-up applies to the effect only; a 7's 2nd elimination starts where its wind-up ends (C-179). Other cards that eliminate walk 140 ms a space too (§6.F). Reduce Motion: no walk, so the kills play as for other cards.
- **Trail:** the spaces the latest move passed, dimmed in the mover's colour, when "Highlight last move" is ON. Cleared on the next move.
- **Sound:** none in Phase 3 (Q9).

---

## 7. Tools and when to install them

Nothing is installed by this spec. Each install is asked for first and is project-scoped only (CLAUDE.md, DESIGN-SPEC §18).

| When | Tool | Status |
|---|---|---|
| Step 0, shell | `react`, `react-dom`, `@vitejs/plugin-react`, `@types/react`, `@types/react-dom` | Needs approval. React is the chosen stack; the exact packages and versions are not. |
| Step 0, shell | `vite-plugin-pwa` + `@vite-pwa/assets-generator` | Approved in DESIGN-SPEC §18 |
| Step 0, shell | Fonts: Inter, Oswald, Press Start 2P, Mountains of Christmas, Fredoka, Bangers (OFL, except Mountains of Christmas: Apache 2.0) | Decided (Q10): `.woff2` files with their licences, committed under `src/app/fonts/`. No packages. |
| Step 0, shell | HTTPS hosting for real-iPhone tests | Decided (Q17): Cloudflare Workers static assets via Workers Builds (`wrangler.jsonc`). No package; connected by Blake in plan Task 0.6. |
| Before the first screen | Impeccable (`pbakaus/impeccable`): `/impeccable init`, `/impeccable document`, seeded from our tokens | Approved in §18. Review its files and its design hook before enabling. |
| Every screen, once it runs | Impeccable `critique` / `audit`, then `polish` / `harden` per area | Approved in §18 |
| First screen in the browser | Playwright MCP (`microsoft/playwright-mcp`), as a project-scoped MCP server | Approved in §18 |
| Board animations, if CSS gets awkward | Motion | Suggested only (§18) |
| Sound and music | howler.js | Suggested only (§18); Q9 |
| Scripted screen tests in CI | `@playwright/test` or Anthropic's `webapp-testing` skill | Suggested only (§18) |

---

## 8. Testing

- **Vitest, test-first**, for everything in `src/ui/logic/`, `src/session/local/` and `src/bots/`. Test titles start with the rule ID where there is one.
  - **UI logic:**
    - move index and tap state machine (C-160, C-162, C-180, C-181)
    - 7 picker (C-080–C-094, via legal splits)
    - the crowded picker never offers an illegal option
    - gravestone lifecycle (C-185)
    - event queue order
    - Moves-log text
  - **`LocalSession`:**
    - a seeded replay rebuilds identical state
    - refused actions change nothing
    - the timer calls `timeout`
    - per-seat event filtering, including the pass sender
    - chat never touches game state (C-187)
    - bot games are flagged (C-184)
  - **Easy bot:** it only plays moves from `legalMoves`, and it never reads another seat's hand.
- **No React component unit tests** (they would need jsdom and Testing Library, which means more packages). Screens are checked with Playwright instead.
- **Playwright MCP**, iPhone 16 viewport 393×852:
  - open each gallery state in each theme and compare it with the matching PNG in `docs/design/screens/`
  - click through the live flow: Main Menu → Play vs AI → Game starting → game → Game over, for each mode and player count
  - re-run after every change as a regression pass
- **Simulated games:** a dev-only autoplay runs open-table games where every seat is an Easy bot. They go through `LocalSession` and the UI event queue at 3–8 players, across the dev new-game settings. It catches UI crashes on rare events (reshuffle, triple kill, fold chains). Tests run it for a capped number of actions, never to the end (Blake, 2026-12-05: no full games in tests — CLAUDE.md Testing); reaching a result is tested from near-end scenario positions.
- **Real iPhone** (DESIGN-SPEC §9 manual), via HTTPS hosting (Q17):
  - install, and play a full Play vs AI game
  - background the app and come back
  - close and reopen (Rejoin restores the game)
  - launch offline
- Engine tests and the simulation stay green. `npm test` and `npm run typecheck` run before every commit.

---

## 9. Acceptance criteria

1. **Screens:** every **Live** screen in §1 is reachable through the app flow. Every state in `INDEX.md` renders in the dev gallery in all four themes, including the fixture-only screens 05, 06, 07, 19 and 21.
2. **Design match:** Playwright screenshots match the design frames for layout, hit areas and copy at 393×852 in all four themes. Any differences are listed and accepted by Blake.
3. **Full games:** a Play vs AI game plays to Game over on one phone for every mode and player count (3–8 FFA, 2v2, 2v2v2, 3v3) with Easy bots. Every setting combination runs to Game over through the dev new-game route (autoplay). Only legal moves are ever offered (R-6.4.4).
4. **Interaction:** tap-to-play, confirm-kill, the 7 picker, home choice, burn (with the engine's no-move reason), automatic fold and the pass phase behave as in §5, with tests named by rule ID.
5. **Animations:** engine events animate in engine order. Eliminations, markers and home effects follow §6. Reduce Motion is respected.
6. **Hidden hands:** the human never sees a bot's hand unless `OPEN_HANDS` is ON. Open table exists only in dev builds.
7. **Resume:** closing and reopening the app mid-game resumes the same game via Rejoin, from the seed and the action log.
8. **PWA:** it installs from Safari's Add to Home Screen, runs standalone in portrait, opens offline and respects safe areas. Touch targets are at least 44 pt.
9. **Themes:** themes come only from tokens and theme assets. Marble colours are the same in every theme.
10. **Limits:** no network code beyond the static hosting deploy. No packages beyond those approved. `npm test` and `npm run typecheck` pass. The engine is unchanged except for the approved addendum (Q2, Q5 with the no-move reason, Q6).

---

## 10. Resolved questions

All decided by Blake, 2026-12-03.

| # | Question | Decision |
|---|---|---|
| Q1 | Pull bot spec B1's **Easy** bot (random legal moves, R-15.5) into Phase 3? | **Yes, Easy only**, via a short `docs/specs/bots-easy.md`. It plays from `view` + `legalMoves`. Medium, Hard and Impossible stay in B1. Bot games are flagged so Phase 4 never records them (R-12.5, C-184). |
| Q2 | Turn bar "previous" should show the last player who moved (`docs/plans/rules-v1.0-tasks.md`, Phase 3 note). | **`turnOrder.previous` becomes the seat that last played or burned a card this round, falling back to the dealer at round start.** Engine addendum with tests, before step 4. |
| Q3 | Hot-seat "Pass the phone to [name]" cover? | **Rejected.** Phase 3 is one human per phone; every other seat is an Easy bot. A dev-only open table (no cover) covers testing every seat (§3.3). |
| Q4 | "Add a player on this phone" in the local lobby? | **Rejected.** Screens 05, 06 and 07 are gallery / fixture-only in Phase 3. Play vs AI (04) is the live path into a game. |
| Q5 | The UI needs a **move preview** (path, end spot, kills) and the **pass sender**. The public engine API has neither. | **One engine addendum:** `previewMove(view, seat, move)` working on a `SeatView`; pass-sender info delivered only to the receiving seat; and the **no-move reason** (Q14). Tested like E1–E5. |
| Q6 | 7 picker speed with thousands of legal splits. | **Measure first (step 5):** the worst-case 7 from a seeded simulation, target < 50 ms on iPhone. If slower, add an engine helper listing the next legal parts (in the Q5 addendum). |
| Q7 | Collusion vote with one human per phone. | **The human can start and vote; bots vote no.** So a live vote can't pass; the passed state is shown in the gallery. |
| Q8 | Leaderboard (21) and Main Menu flair without storage. | **Fixture data, with a small "Sample data" tag in Phase 3.** Finished local games aren't recorded. |
| Q9 | Sound effects and Music settings with no audio library approved. | **The toggles save; no audio in Phase 3.** Suggest howler.js with its own spec when sounds are designed. |
| Q10 | Fonts offline: `@fontsource/*` packages or committed `.woff2` files? | **Committed `.woff2` files (OFL, licences included); no new packages.** |
| Q11 | Kill fly-back length: 0.9 s (DESIGN-SPEC §6.F) or about 0.6 s (`tokens.json`)? | **0.9 s.** DESIGN-SPEC wins over a token note. |
| Q12 | Which themes does the player's picker offer? | **No theme, Clean, Retro and Christmas.** Clean is the default. Classic, Midnight and Casino (DESIGN-SPEC §6.A) come later with their own specs. |
| Q13 | Player ID: created by the app (R-3.4) or by the server (DESIGN-SPEC)? | **Phase 3 creates a random `#NNNN` locally and saves it (C-170).** Phase 4 makes it unique on the server. |
| Q14 | BLOCKADED vs plain burn title. | **Replaced by a no-move reason from the engine:** `blockaded` (a Blocker is in the way) vs `other`. It's added to the Q5 engine addendum. The UI shows BLOCKADED only for `blockaded`. |
| Q15 | "Leave game" on a local game: keep it for Rejoin, or end it? | **Keep it for Rejoin** (DESIGN-SPEC §6.F). Starting a new game asks before replacing a saved one. |
| Q16 | Per-screen specs (CLAUDE.md asks for a spec before building any element). | **This spec covers every Phase 3 screen.** Short addenda only where a question needs one (Q1 bots-easy; Q2/Q5/Q6/Q14 engine). Then one implementation plan per build step in §4. |
| Q17 | Hosting for real-iPhone testing over HTTPS (Safari needs HTTPS to install a PWA and run its service worker). | **Cloudflare Workers static assets** (Blake, 2026-12-03: Workers instead of Pages, dashboard no longer offers Pages). Workers Builds connected to the private repo: build `npm run build`, deploy `npx wrangler@4.170.0 deploy` (wrangler pinned, Blake, 2026-12-03, R1), config in `wrangler.jsonc` (`assets.directory` `./dist`, single-page-app not-found handling), Node pinned by `.node-version` / `NODE_VERSION=26.13.1`. Originally decided as **Cloudflare Pages** over Netlify (`docs/plans/phase-3-plan.md` §Q17: 500 builds/month and unmetered static bandwidth vs Netlify's ≈ 20 production deploys/month). |
