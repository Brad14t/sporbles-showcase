# Online Bots Implementation Plan — People and Easy bots in one online game

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task (native build). Stop at each ⛔ checkpoint for Blake and each 🔍 checkpoint for a fresh reviewer on **Opus**. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the host adds Easy bots to an online lobby, and the Room plays their turns, pass picks and colour moves on the server, with every phone seeing them as normal players marked 🤖.

**Spec:** `docs/specs/online-bots.md` (✅ Approved, Blake, 2026-12-09; Q1–Q12 as recommended; Q11: on Workers Paid). **Rules:** `docs/RULES.md` v1.6 (R-2.3, R-3.3, R-5.4, R-6.2.1, R-12.5, R-15.4, R-15.5, C-163, C-164, C-169, C-176, C-183, C-184, C-190). **Design:** DESIGN-SPEC §6.E "Bots in the lobby", Game rules "With a bot seated", Fight "Bots never fight"; §6.F "Bots in the turn bar", Game over "Game with bots"; §6.D Game info (16); §16 / §16b "Online bots copy" (all added 2026-12-09). **Builds on:** `src/bots/easy.ts` (unchanged), `src/server/room/timer.ts`, `jobs.ts`, `rematch.ts`, `collusionRoom.ts`.

**Architecture:**
- A bot is a lobby seat with a `bot:N` ID: in `seats` and `players`, never in `joinOrder`. The lobby reducer owns add/remove, names, colours, the people minimum and the locked leaderboard switch.
- At start, bot seats get `controller: 'bot'`; `meta.bot` is true, so `buildResult` already writes no record. `botSeed` lives only in `StoredGame`.
- A new pure module `src/server/room/bots.ts` turns due decisions into `botAct` jobs (same keys and cap as the turn timer) and turns one job into a `SessionAction` with `listLegalMoves` + `easyDecide`. The Room runs it through `core.apply`, the same path as a person's move.

**Status:** ✅ **Approved** (Blake, 2026-12-09) with two changes: Christmas button copy confirmed as "Add an elf 🤖"; no temporary `bench-worker` Worker — the CPU check reads bot-move CPU time from `wrangler tail` or Workers Metrics on the real deploy (Task 3.2).

## Global Constraints
- **Rules:** never change, add or reinterpret a rule. Anything the spec or RULES.md v1.6 doesn't answer → stop and ask Blake.
- **No games in tests** (CLAUDE.md). Hand-made lobby states, seeded scenario positions and the scenario builder only; a fake clock; at most 3 bot actions per test. Nothing plays a game, including reviewers, the visual check and the live CPU check (which reads `wrangler tail` / Workers Metrics on the real deploy).
- **Test names** start with `bots` plus the rule or spec ID (`bots R-3.3: …`, `bots Q2: …`, `bots §4.1: …`), as in spec §9.
- **Test cycle per task:** write the failing tests → run them and see each fail for the right reason → implement → `npm test` and `npm run typecheck` both green → one commit with the task's message (no Co-Authored-By line) → push at each checkpoint, wait for Workers Builds and confirm with `npx wrangler deployments list`.
- **Boundaries:** no edit under `src/engine/` or `src/bots/`. `src/bots/` still imports only the engine and `COLORS` (boundaries test). `src/server/room/bots.ts` is pure (no `cloudflare:*`, no clock reads, no storage).
- **Secrets (R-5.4, spec §4.6):** a bot's hand, its pass pick before the reveal and `botSeed` appear in no `batch`, `snapshot`, history, lobby view or log line in production settings. The only new field phones see is `bot: boolean` on seats.
- **Values:** `BOT_DELAY_MS = 1_200`; pass stagger `250` ms per bot by bot-seat order; with `TURN_TIMER` on the delay is `min(1_200, timerMs / 4)`; bot IDs `bot:1` … `bot:7`; names from `BOT_NAMES` in the order added, first unused; one `botLevel`, only `'easy'` accepted.
- **Packages:** none added. No `wrangler deploy` of the main Worker by hand.
- **Copy:** exact strings from DESIGN-SPEC (plain), §16 (Retro) and §16b (Christmas).

## Review Focus
1. **A game in progress during the deploy.** Its `StoredGame` has no `botSeed` and no bot seats. Expected: it loads and plays on with no `botAct` jobs and no error. → test in Task 1.3.
2. **Host taps ✕ or Add a bot at the moment Start runs** (fight or starting phase). Expected: refused, seats and colours unchanged, the fight list unchanged. → test in Task 1.1.
3. **Every person offline, bots due.** Expected: bots keep taking their own due turns until a person is next, then the game waits (C-164); the 30-minute abandon still fires (C-190); no bot job loops or reschedules itself while nothing is due. → test in Task 1.5.
4. **A rematch where only one person comes back.** Expected: it can't start, because R-15.5 needs at least 2 people; the bots alone never start one. → test in Task 1.3.
5. **An older cached phone build in a lobby with bots.** Its lobby view has no idea of `bot`. Expected: the server still sends a valid `LobbyView` that old builds accept (bot rows look like players), and an old build can't send `addBot`. → test in Task 1.2.

## Order of work

| Step | Tasks | Checkpoint |
|---|---|---|
| 1 Server | 1.1 lobby reducer · 1.2 Room messages and identity · 1.3 start, results, rematch · 1.4 `bots.ts` jobs and decisions · 1.5 Room runs `botAct` · 1.6 collusion and hidden data | **🔍 R1** |
| 2 Phone | 2.1 Waiting stage · 2.2 Mode stage and colours · 2.3 in game and Game over · 2.4 visual check 393×852, four themes | **🔍 R2** |
| 3 Release | 3.1 local integration · 3.2 deploy and CPU check on live · 3.3 device checklist | **⛔ C3** Blake ticks the device checks |

---

## Step 1 — Server (test-first)

### Task 1.1: Lobby reducer — add, remove, names, colours, minimum (R-3.3, R-2.3, R-15.5, R-12.5, spec §3)
**Files:** `src/server/room/lobby.ts`, `src/shared/protocol.ts` (types only), `test/server-lobby-bots.test.ts`
**Produces:**
- `LobbyState.botLevel: BotLevel` (`type BotLevel = 'easy'`, default `'easy'`); `LobbyState.bots: string[]` (bot IDs in the order added).
- `isBotId(id: string): boolean` — `/^bot:[1-7]$/`.
- `addBot(l, by): LobbyResult` — host only, Waiting stage only, < `MAX_PLAYERS` seats; next free `bot:N`, first unused `BOT_NAMES` name, first unused colour in `COLORS` order; takes the next seat; not added to `joinOrder`.
- `removeBot(l, by, id): LobbyResult` — host only, Waiting stage only; later seats move up one, as in `leave`.
- `peopleCount(l): number`; `canStart(l): boolean` adds `peopleCount(l) >= 2`.
- `setColor`: if the colour is held only by a bot, that bot moves to the person's old colour, or the first unused one.
- `countsOf(l)` is false while any bot is seated; the stored `rules.countsOnLeaderboard` is not overwritten, so removing the last bot restores the host's choice.
- `LobbyError` gains `'full' | 'notWaiting' | 'notBot' | 'fewPeople'` (reuse existing codes where they already exist).
- [ ] Tests:
  - `bots R-3.3: Add a bot takes the next seat, a free name and the first unused colour`
  - `bots R-3.3: Remove a bot moves later seats up; teams follow (R-3.2)`
  - `bots R-3.3: only the host can add or remove; refused at 8 seats`
  - `bots Review 2: add and remove are refused once the fight or starting phase has begun`
  - `bots R-3.1: adding or removing clears a mode that no longer fits and returns to Waiting`
  - `bots C-169: a bot seat swaps like any seat`
  - `bots R-2.3 C-176: a person picks a bot's colour → the bot moves to a free colour; the fight list has no bots`
  - `bots R-15.5 Q5: start is refused with 1 person + bots, allowed with 2 people`
  - `bots Q10: a person can't join while bots and people fill 8 seats`
  - `bots R-12.5 Q1: the switch reads off while a bot is seated and returns to the host's choice when the last bot leaves`
  - `bots Q8: a removed bot's name is free again; seven bots get seven different names`
- **Commit:** `bots R-3.3 R-2.3: add and remove bots in the lobby reducer`

### Task 1.2: Room messages, identity guard, host (R-3.3, Q6, spec §3.2)
**Files:** `src/shared/protocol.ts`, `src/server/room/room.ts`, `src/server/room/presence.ts`, `test/server-room-bots.test.ts`
**Consumes:** `addBot`, `removeBot`, `isBotId` (1.1).
**Produces:**
- `ClientMsg` gains `{ t: 'lobby.addBot' }` and `{ t: 'lobby.removeBot'; id: string }`.
- `LobbyView` seats gain `bot: boolean`; `LobbyView.botLevel: 'easy' | null` (null with no bots). Bots always `online: true`, never `offline`.
- `hello`, `join` and socket bind refuse any `bot:` ID.
- Host hand-off and the last-person check read `joinOrder` only; a lobby with no people closes as an empty one does.
- [ ] Tests:
  - `bots §3.2: a bot: ID can't say hello, join or bind a socket`
  - `bots R-3.3 Q6: the host leaves → host passes to the next person, never a bot`
  - `bots Q6: the last person leaves a lobby of bots → it closes`
  - `bots §3.2: every LobbyView marks bots and shows them online`
  - `bots Review 5: the LobbyView still matches the old shape plus the new optional fields; an unknown message from an old build is refused cleanly`
- **Commit:** `bots R-3.3 Q6: Room messages for bots; bots never host or bind`

### Task 1.3: Start, results and rematch (R-12.5, C-184, R-15.5, spec §4.7, §5)
**Files:** `src/server/room/game.ts`, `src/server/room/rematch.ts`, `src/server/room/results.ts`, `test/server-game-bots.test.ts`
**Consumes:** `LobbyState.bots`, `botLevel` (1.1).
**Produces:**
- `startGame`: bot seats get `controller: 'bot'`; `meta.bot = true` when any seat is a bot; `StoredGame.botSeed?: number` from `deps.random` (missing = no bots).
- `RoomGame.botSeats(): number[]` helper (or a plain `botSeatsOf(g)`); `RoomGame.botLevel`.
- `RematchSpec` keeps bot IDs, seats, names, colours, `botLevel`; the countdown waits only for people; start needs 2 people back.
- [ ] Tests:
  - `bots R-12.5 C-184: a near-end scenario with one bot seat finishes and writes no record`
  - `bots §4.6: botSeed is stored but in no snapshot, batch or lobby view`
  - `bots Review 1: a StoredGame saved before this change loads, has no bot seats and schedules nothing`
  - `bots §4.7: the rematch spec keeps bots, seats, names, colours, level and the locked switch`
  - `bots Q17a: the rematch countdown doesn't wait for bots`
  - `bots Review 4 R-15.5: a rematch with one person back can't start`
- **Commit:** `bots R-12.5 C-184: bot seats at start, no record, rematch keeps bots`

### Task 1.4: `bots.ts` — due decisions to `botAct` jobs and moves (R-15.5, R-6.2.1, spec §4.1–§4.2)
**Files:** `src/server/room/bots.ts` (new), `src/server/room/jobs.ts`, `test/server-bots.test.ts`
**Consumes:** `Due` (`src/session/local/timer`), `timerCap`, `easyDecide`, `botRng`, `listLegalMoves`, `viewFor`.
**Produces:**
- `Job` gains `{ kind: 'botAct'; key: string; seat: number }`.
- `export const BOT_DELAY_MS = 1_200; export const BOT_PASS_STAGGER_MS = 250;`
- `botDelay(turnMs: number | null): number` — `turnMs === null ? 1_200 : Math.min(1_200, turnMs / 4)`.
- `botJobs(due: readonly Due[], events: readonly GameEvent[], botSeats: readonly number[], queued: readonly Scheduled[], turnMs: number | null, now: number): Scheduled[]` — one `botAct` per due bot key not already queued, at `dueAt + timerCap(events) + botDelay(turnMs) + 250 × (pass phase ? index among due bot seats : 0)`.
- `botDecision(state: GameState, seat: number, botSeed: number): SessionAction | null` — `viewFor` → `listLegalMoves(view, seat)` → `easyDecide(view, seat, moves, botRng(botSeed, seat, round, turn, phaseCode))`; null when nothing is due for that seat.
- [ ] Tests (seeded scenario positions, no play):
  - `bots §4.2: a due bot turn gets one botAct at dueAt + cap + 1,200`
  - `bots §4.2 TURN_TIMER: botDelay(null) and botDelay(10_000) are 1,200 (timer ÷ 4 = 2,500); botDelay(4_000) is 1,000` (online timers start at `TIMER_MIN_S` = 10 s, so the ÷ 4 case is only reached by the pure function)
  - `bots R-6.2.1: pass picks are staggered 250 ms by bot-seat order`
  - `bots §4.1: a key already queued is not queued twice; a person's key never gets a botAct`
  - `bots R-15.5: botDecision returns a move that is in listLegalMoves (play turn, 7 split, pass pick)`
  - `bots §4.1: the same seed and position give the same decision`
- **Commit:** `bots R-15.5: botAct jobs and decisions (pure)`

### Task 1.5: The Room runs `botAct` (R-15.5, C-163, C-164, C-190, spec §4.1, §4.5)
**Files:** `src/server/room/room.ts`, `src/server/room/timer.ts`, `test/server-room-botact.test.ts`
**Consumes:** `botJobs`, `botDecision`, `Job` `botAct` (1.4); `botSeed`, `botSeatsOf` (1.3).
- After every accepted action, and on every wake and load, the Room calls `botJobs` and schedules what it returns (self-healing).
- `botAct`: if the key is no longer due, do nothing; else `core.apply(seat, botDecision(...))` and broadcast as for a person. If the engine refuses, log the key (no hand) and run the C-163 random discard path.
- `shouldTimeOut` is false for bot seats while their `botAct` is queued; the timer job stays as a safety net.
- [ ] Tests (3-seat FFA, 2 people + 1 bot, fake clock, ≤ 3 actions):
  - `bots §4.1: the alarm applies the bot's move and every person gets their batch`
  - `bots §4.1: a repeated or late botAct does nothing`
  - `bots §4.1: drop the job, reload the room → the job comes back`
  - `bots C-163: an engine refusal discards a random card and the game moves on`
  - `bots C-164: a disconnected person's turn waits; the bot before it still plays`
  - `bots Review 3: with every person offline the bots play their due turns and nothing is queued while nothing is due`
  - `bots C-190: no person online for 30 min → abandoned, even with bots`
  - `bots TURN_TIMER: a bot never times out`
- **Commit:** `bots R-15.5: the Room plays bot turns through the alarm`

### Task 1.6: Collusion and the hidden-data check (R-15.4, C-183, R-5.4, spec §4.3, §4.6, §7)
**Files:** `src/server/room/collusionRoom.ts`, `src/server/room/room.ts`, `test/server-collusion-bots.test.ts`, `test/server-bots-secrets.test.ts`
- The `players` list passed to `startCollusion` / `voteCollusion` / `expireCollusion` / `shownOpen` is people only; bots can be in `accused`.
- [ ] Tests:
  - `bots R-15.4 C-183: with 2 people + 2 bots, 2 yes votes pass; 1 yes doesn't`
  - `bots R-15.4: a bot can be accused; a bot never starts or casts a vote`
  - `bots R-5.4: no message to any socket carries a bot's hand, its pass pick before the reveal, or botSeed` (every sent message in the Task 1.5 setup and a 2v2 pass-phase setup, 2 people + 2 bots)
  - `bots R-5.4: dev OPEN_HANDS shows a bot's hand like any hand`
- **Commit:** `bots R-15.4 C-183: only people vote; bot secrets never leave the Room`

### 🔍 R1 — Server review
- [ ] Push; confirm the deploy. Fresh reviewer on **Opus** (`superpowers:requesting-code-review`), given the spec, RULES.md v1.6 and this plan: Step 1 diff against spec §3–§7 line by line; every path into `core.apply` for a bot; at-least-once and self-healing; no bot data in any outgoing message; Review Focus 1–5 each have a passing test; no edit under `src/engine/` or `src/bots/`. Fix confirmed findings in new commits; report to Blake.

---

## Step 2 — Phone

### Task 2.1: Waiting stage (DESIGN-SPEC §6.E "Bots in the lobby", §16, §16b)
**Files:** `src/ui/screens/copy.ts`, `src/ui/screens/05-lobby-waiting/*`, `src/session/online/*` (send `lobby.addBot` / `lobby.removeBot`), `src/ui/gallery/*` (bot states), `test/ui-lobby-bots.test.ts`
**Consumes:** `LobbyView` `bot`, `botLevel`; the two messages (1.2).
- [ ] Tests: `bots §6.E: the host sees Add a bot 🤖 with Easy under fewer than 8 seats, none at 8`, `bots §6.E: bot rows show 🤖 and never ⌛; ✕ only for the host, ≥ 44 pt`, `bots Q5: Start disabled with "Invite at least one more person." under it`, `bots C-169: bot rows swap`, `bots §16 §16b: Retro "ADD BOT" / Christmas "Add an elf 🤖"`.
- **Commit:** `bots §6.E: Add a bot and bot rows in the Waiting stage`

### Task 2.2: Mode stage, colour picker and fight (DESIGN-SPEC §6.E Game rules, Fight)
**Files:** `src/ui/screens/06-lobby-mode/*`, `src/ui/screens/07-color-card-pick/*`, `src/ui/screens/copy.ts`, `test/ui-mode-bots.test.ts`
- [ ] Tests: `bots Q1: with a bot the leaderboard row is off, greyed, untappable, with "Games with bots don't count on the leaderboard."` (Christmas "Nice list"), `bots R-2.3: a colour held only by a bot shows as free`, `bots C-176: the fight never lists a bot`.
- **Commit:** `bots R-12.5 R-2.3: locked leaderboard row and free bot colours`

### Task 2.3: In game, Game starting, Game over, Game info, Collusion (DESIGN-SPEC §6.F, §6.D)
**Files:** `src/ui/screens/09-game-board/*`, `08-game-starting/*`, `16-game-info/GameInfo.tsx`, `17-collusion/*`, `20-game-over/GameOver.tsx`, `test/ui-game-bots.test.ts`
- [ ] Tests: `bots §6.F: a bot's turn-bar pill shows 🤖 and never ⌛`, `bots §6.F: "[Name] is playing" while a bot plays`, `bots C-184: Game starting shows "Not counted on the leaderboard" and Game over shows the bots line with bots seated`, `bots §6.D: Game info shows "🤖 Easy bots: Pip, Dot" in seat order, nothing without bots`, `bots R-15.4: the accuse list includes bots; the vote panel lists people only`.
- **Commit:** `bots §6.F: bots in the turn bar, Game over and Game info`

### Task 2.4: Visual check at 393×852, four themes
**Files:** `docs/plans/online-bots-visual.md` (results + screenshot list; screenshots stay in the scratchpad, not committed)
- [ ] `npm run dev`; viewport 393×852. Reach each state through the dev gallery / seeded fixtures only (no games played). In **No theme, Clean, Retro, Christmas**: Waiting as host (2 people + 2 bots, Add a bot visible) and as guest; Waiting at 8 seats (no Add a bot); Start disabled with the line (1 person + 2 bots); Mode stage with the locked row; colour picker with a bot's colour free; board turn bar with a bot as current; Game over with the bots line; Game info with the bot line. 4 themes × 9 states = 36 screenshots.
- [ ] Check each: nothing clipped or overflowing, no horizontal scroll, ✕ and Add a bot ≥ 44 pt, long bot + person names truncate with 🤖 still visible, text readable on each theme background, copy exactly as DESIGN-SPEC. Run `npm run check:layout`. Run `/impeccable critique` on the Waiting stage with bots.
- [ ] Fix anything found in a separate commit before writing the results.
- **Commit:** `bots: visual check at 393×852 in four themes`

### 🔍 R2 — Phone review
- [ ] Push; confirm the deploy. Fresh reviewer on **Opus**, given the spec, DESIGN-SPEC additions and the 36 screenshots: Step 2 diff against DESIGN-SPEC §6.D/E/F, §16, §16b line by line; copy exact in all four themes; guests can't add or remove bots; nothing reveals a bot's hand. Fix and report.

---

## Step 3 — Release

### Task 3.1: Local integration (capped, no full game)
**Files:** `scripts/integration/bots.itest.ts` (new), `docs/plans/phase-4-integration.md` (new "Online bots" section)
- [ ] `wrangler dev`; two scripted clients (`scripts/integration/client.ts`) create and join a lobby; host adds 2 bots, removes 1, adds 1; picks a mode; starts. Stop after **3 bot actions**: each bot action arrives as a normal batch on both clients 1.2–2.5 s after the turn came due; no message contains a bot hand or `botSeed`. Then both clients leave.
- **Commit:** `bots: local integration`

### Task 3.2: Deploy and bot-move CPU time on live
**Files:** `docs/plans/online-bots-cpu.md` (no bench Worker, Blake 2026-12-09)
- [ ] Push; wait for Workers Builds; confirm with `npx wrangler deployments list`; report the version.
- [ ] **Live Room:** run `wrangler tail --format json` on the production Worker while `bots.itest.ts` runs once against production (2 scripted clients, 1 bot, stopped after 3 bot actions; bot games write no record). Record each `botAct` alarm's `cpuTime` and outcome.
- [ ] **Workers Metrics:** after release, read the Room Durable Object's CPU time for the same window in Workers Metrics (dashboard or GraphQL Analytics API) as a cross-check of the tail numbers. No temporary Worker is deployed.
- [ ] Pass: every outcome `ok`, no `exceededCpu`. Report p50 / max. If any `botAct` is over **200 ms**, flag it to Blake (it would stretch the 1,200 ms pace); no change without asking.
- **Commit:** `bots: CPU time of a bot move on live`

### Task 3.3: Device checklist
**Files:** `docs/plans/online-bots-device-checks.md`
- [ ] Write the checklist for Blake (one row each, tick box, notes column). These may use real games (CLAUDE.md allows manual device play):
  1. App updates on each iPhone (close and reopen the home-screen app; new version shown).
  2. Host: Add a bot 🤖 with "Easy"; the bot gets a name, 🤖 and a free colour; a second phone sees it live.
  3. Host removes the bot with ✕; seats move up; guest has no ✕.
  4. Fill to 8 seats with bots: Add a bot disappears; a third phone trying to join is told the game is full.
  5. One person + bots: Start disabled with "Invite at least one more person."
  6. Pick a bot's colour: the bot moves to another colour; no fight with a bot.
  7. Mode stage: "Counts on leaderboard" off and greyed with the bots line; remove the bots → back to the host's setting.
  8. 2v2 with 2 people + 2 bots: swap seats so a bot is your partner; pass phase: bots pass, picks stay hidden until everyone locks in.
  9. Bot turns: about a second after animations end on both phones; pill shows 🤖; never ⌛.
  10. Put one phone in airplane mode on its turn: the game waits on that person; bots before it still play.
  11. Collusion vote with 2 people + 2 bots: both people vote yes → passes; a bot can be accused.
  12. Game info shows "🤖 Easy bots: …"; Game over shows "Bot games don't count on the leaderboard"; the Leaderboard doesn't change.
  13. Rematch keeps the bots, seats and colours.
  14. Host leaves the lobby: the other person becomes host, never a bot.
  15. Repeat rows 2, 5 and 7 in Retro ("ADD BOT") and Christmas ("Add an elf 🤖", "Nice list").
- **Commit:** `bots: device checklist`

### ⛔ C3 — Blake
- [ ] Blake ticks the device checks and agrees online bots are done.
