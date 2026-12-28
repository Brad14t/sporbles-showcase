# Bot Levels Implementation Plan — Medium, Hard and Impossible, offline and online

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native build) task by task. Stop at each ⛔ checkpoint for Blake and each 🔍 checkpoint for a **fresh Opus subagent** review (no context from the build session; it gets the spec, this plan and the diff since the last checkpoint). Steps use checkbox (`- [ ]`) syntax. Each task names the model to build it with.

**Goal:** three stronger bot levels (R-15.5) that play by every rule, pick by node counts (never a clock), keep hidden information where it belongs, and can be chosen on 04 Play vs AI (one level for all bots) and per bot in the online lobby.

**Spec:** `docs/specs/bot-levels.md` (✅ Approved, Blake, 2026-12-10; §8 decisions). **Rules:** `docs/RULES.md` v1.7 (R-5.4, R-6.2, R-6.3.7, R-6.4.1, R-6.4.2, R-7.6, R-8.1, R-9.3, R-10.1, R-10.7, R-12.1, R-12.2, R-12.5, R-15.1, R-15.4, R-15.5, C-051, C-164, C-183, C-184). **Design:** `docs/design/CHANGES-patch-2.md` §7 (04 `bot-level`, 05 `bot-levels`, four themes). **Builds on:** `src/bots/easy.ts` (unchanged), `src/server/room/bots.ts`, `src/session/local/session.ts`, `src/engine/apply.ts` (`resolveBoard`), `test/helpers/scenario.ts`, `docs/plans/online-bots-cpu.md` (Easy 743 µs).

## Global Constraints
- **Rules:** never change, add or reinterpret a rule. Anything the spec or RULES.md doesn't answer → stop and ask Blake.
- **No games in tests, reviews or Claude's checks** (CLAUDE.md). Stored seeded positions, the scenario builder and capped turns only; at most 3 actions per room test. `bots:arena` plays full games, so **only Blake runs it**.
- **Test-first:** write the failing tests → see each fail for the right reason → implement → `npm test` and `npm run typecheck` green → **one commit per task** (task's message, no Co-Authored-By line). Push only at checkpoints; after a push wait for Workers Builds and confirm with `npx wrangler deployments list`.
- **Test names** start with the rule or spec ID, as the spec says (§6.1 "titles cite rule IDs"): `R-6.4.2: …`, `C-051: …`, `bot-levels §2.2: …`. Bot and engine tests use the same form (settled by Blake, 2026-12-10).
- **Determinism:** every limit is a node count; the same seed + position gives the same action. Bots draw only from `botRng`, never the game rng.
- **Boundaries:** `medium.ts` and `hard.ts` take `(SeatView, seat, legalMoves, rng)` and never import `State` (boundaries test). Only `impossible.ts` takes `State`. `src/bots/` imports only the engine and `COLORS`. `src/server/room/bots.ts` stays pure.
- **Secrets (R-5.4):** no hand, pick, `botSeed`, score, search tree or "why" text in any message, snapshot, lobby view or log, at any level.
- **No hint about Impossible's sight** anywhere in the app (spec §2.3).
- **Packages:** none added. The `scripts/` tools run with what's installed (Task 6.1 picks how; ask Blake before adding anything).

## Order of work

| Step | Tasks | Model | Checkpoint |
|---|---|---|---|
| 0 Gates | 0.1 R-15.5 wording for per-bot levels ✅ | — (Blake) | **⛔ G0** before Task 7.3 — ✅ passed (v1.7) |
| 1 Review | 1.1 fresh review of the online-bots code · 1.2 fix or file findings | Opus · Sonnet | **🔍 R1** |
| 2 Engine | 2.1 addendum spec `boardAfter` · 2.2 build it | Opus · Opus | **⛔ G2** spec approval between 2.1 and 2.2 |
| 3 Medium | 3.1 stored positions · 3.2 shared score · 3.3 Medium move · 3.4 Medium discard, pass, Joker · 3.5 Medium CPU check | Sonnet · Opus · Opus · Opus · Sonnet | **🔍 R3** |
| 4 Hard | 4.1 threat model · 4.2 own-hand plan and pruning · 4.3 Hard pass and 2v2 · 4.4 Hard CPU check | Opus · Opus · Opus · Sonnet | **🔍 R4** |
| 5 Impossible | 5.1 full-state search · 5.2 Impossible pass · 5.3 Impossible CPU check | Opus · Opus · Sonnet | **🔍 R5** |
| 6 Scripts | 6.1 `bots:bench` · 6.2 `bots:arena` | Sonnet · Sonnet | **⛔ C6** Blake runs both |
| 7 Picker | 7.1 `decide` dispatch + offline level · 7.2 04 picker UI · 7.3 per-bot level online (server) · 7.4 05 level chip UI · 7.5 visual check · 7.6 device checklist | Sonnet · Sonnet · Opus · Sonnet · Sonnet · Sonnet | **🔍 R7** then **⛔ C7** |

---

## Step 0 — Gate

### Task 0.1: R-15.5 wording (Blake) — ✅ done (Blake, 2026-12-10; RULES.md v1.7)
- [x] Approved wording, now in R-15.5: "Offline, all bots in a game use one difficulty. Online, the host sets each bot's difficulty separately in the Waiting stage; new bots start on Easy." **⛔ G0 is passed;** Task 7.3 may proceed in order.

R-15.5 says "All bots in a game use one difficulty" (Play vs AI and online). Blake's per-bot online choice (spec §5, Q7) needs R-15.5 v1.7. Claude drafts the one-line change and the "Changes in 1.7" line **for Blake to approve**; nothing in RULES.md changes before that. Only Task 7.3 onward waits on it; Steps 1–6 and 7.1–7.2 don't.

## Step 1 — Review of the online-bots code (replaces the 4 lost Step 1 items, `later.md`)

### Task 1.1: Fresh review (Opus subagent, no build context)
Files: `src/server/room/bots.ts`, the bot parts of `room.ts` (`botAct` handling, `botFallback`), `lobby.ts` (add/remove, names, colours, `botLevelOf`), `game.ts` (`botSeed`, `botLevel`), `rematch.ts`, `collusionRoom.ts`, `src/session/local/session.ts` (`runBot`), `botDriver.ts`, the 05/06 bot UI, and their tests.
Checks: R-5.4 leaks (scan coverage of every message type), determinism of `botRng` keys, job dedupe and timer-cap math, a stored game without `botSeed`, rematch with one person, all people offline (C-164, C-190), old-build lobby view, and anything that would block per-seat levels (`LobbyState.botLevel` is one value today).
Output: a findings list with file:line and severity, written to the top of `docs/plans/later.md` under "bot-levels review".

### Task 1.2: Fix or file
Each finding: fix it test-first in this task (one commit per fix) when small and inside the online-bots spec, else leave it in `later.md` with a reason. Model: Sonnet for fixes; ask Blake for anything that touches a rule.

**Task 1.1 findings (review 2026-12-10, fresh session with no build context; written here at Blake's request instead of `later.md`).** Severity: High / Medium / Low / Nit. "1.2" = fix test-first in Task 1.2; "later" = move to `later.md` with the reason given.

| # | Sev | Where | Finding | Action |
|---|---|---|---|---|
| F1 | Medium | `src/session/local/session.ts:113-121` (`runBot`) | A refused or null bot choice is dropped: no fallback, no retry. With TURN_TIMER off the Play vs AI game freezes on that bot's turn. The server has a fallback (`room.ts:782` `botFallback`, C-163). Unreachable with Easy (always from `legalMoves`), reachable once Medium+ exist. | **Done in 1.2**: same fallback as the server (timeout if on, else first legal move, else burn/pass the first card). |
| F2 | Medium | `src/server/room/room.ts:320-349` (`alarm`) | One alarm runs up to 100 due jobs back to back. Several bot decisions due together (pass picks 250 ms apart, or a late alarm) run in one invocation. Fine at Easy (743 µs); at Impossible (≤ 200 ms each) one alarm can pass the 200 ms flag (`online-bots-cpu.md`). | **Must fix before Impossible ships** (written into Task 5.3): run at most one `botAct` per alarm and re-arm. |
| F3 | Low | `test/helpers/hiddenScan.ts:19` (`FORBIDDEN_KEYS`) | `botSeed` is not a forbidden key. The value scan catches the seed today, but a key-level guard is cheap. Medium+ will add score / plan data that must never leave the Room (R-5.4). | **Done in 1.2**: `botSeed` added. Keys for scores and search data are added with Steps 3–5. |
| F4 | Low | `src/server/room/room.ts:750`, `game.ts:313` | A stored game with bot seats but no `botSeed` schedules no `botAct`. With TURN_TIMER off those seats never act; with it on they time out every turn. The Review 1 test covers only a game with no bots. `startGame` always writes both together, so only a damaged save can get here. | **Moved to `later.md`** (1.2): not reachable from any build. |
| F5 | Nit | `src/session/local/session.ts:117` vs `src/server/room/bots.ts:41` | Offline, the bot's `legalMoves` come from the full `State`; online, from its `SeatView`. Same result today (engine-seatview-moves), but the two paths should match before Medium/Hard. | **Moved to `later.md`** (1.2, with Task 7.1): the `decide` dispatch takes the view on both paths. |
| F6 | Info | `lobby.ts:22`, `game.ts:251,265`, `rematch.ts:123`, `protocol.ts:89,109`, `bots.ts:37`, `LobbyWaiting.tsx:151` | Blockers for per-bot levels: one `botLevel` per lobby, game, stored game, rematch spec and lobby view. `BotLevel` is only `'easy'`. `botDecision` takes no level. The 05 "Add a bot" label is hard-coded `copy.botLevel` ("Easy"), so a build from before Task 7.4 shows "Easy" for any level. | Neither: already Task 7.3 / 7.4 work. 7.3 keeps the top-level `botLevel` readable for old builds. |

Checked and found sound: `botRng` keys (seat, round, turn, phase; deterministic, seat-distinct); job dedupe (`botAct:<key>`, key includes the seat); timer math (delay ≤ timer ÷ 4, pass stagger ≤ 750 ms with ≤ 4 bots, `turnEnd` waits while a `botAct` is queued); rematch with one person back (cancelled at 30 s, tested); every person offline (bots play due turns, abandoned at 30 min, C-164/C-190, tested); old-build lobby view (Review 5 test); R-5.4 scan (every outgoing message, every server random value is a secret, bot hands only as counts, bot pass picks shown with no card).

### 🔍 R1 — fresh Opus subagent checks the fixes and the filed items.

## Step 2 — Engine look-ahead addendum

### Task 2.1: Addendum spec `docs/specs/engine-board-after.md` (Opus)
One pure, rng-free export: `boardAfter(view: BoardView, seat, move): BoardView | null` built on `resolveBoard` (same null cases as `previewMove`). It returns only the public board after the move: no hand changes, no draw, no turn advance, no elimination rolls (R-15.1). Impossible uses `applyMove` on a cloned `State` with a throwaway rng (no new export). Tests listed in the spec.

### ⛔ G2 — Blake approves the addendum spec.

### Task 2.2: Build `boardAfter` (Opus)
- [x] Tests: matches `applyMove`'s board for ~50 stored moves (kills, home entry, 7 splits, Jack switch, Joker start); returns null where `previewMove` does; never reads hands, draw pile or folded cards (R-5.4); draws no rng.
- [x] Implement in `src/engine/preview.ts`, export from `src/engine/index.ts`.
- Commit: `engine: boardAfter for bot look-ahead (engine-board-after addendum)`

## Step 3 — Medium (spec §2.1)

### Task 3.1: Stored positions (Sonnet)
- [x] `test/fixtures/bot-positions.json`: ~200 seeded positions from short capped runs and the scenario builder (3–8 seats, FFA and team modes, pass phase, 7 in hand, crowded tracks, worst cases flagged). A generator in `scripts/` makes it; tests only read the file.
- Commit: `bots: stored positions for level tests`

### Task 3.2: Shared score `src/bots/score.ts` (Opus)
- [x] Tests: win = +∞, other side's win = −∞ (R-12.1, R-12.2); progress and safety terms move the right way; team modes score the team, FFA self − strongest opponent; Blocker spot counts as safe (R-8.1); team modes score teammates' marbles like the bot's own, whatever `TEAMMATE_CONTROL` is (R-9.3; confirmed by Blake, 2026-12-10).
- Commit: `bots: shared position score (bot-levels §2)`

### Task 3.3: Medium move (Opus)
- [x] Tests: returns a move from `legalMoves` on every stored position (R-15.5); takes a win when one exists (R-12.1/R-12.2); kills the leader over a plain advance (R-7.6); no teammate kill unless forced (C-051); keeps the more valuable card on ties; 7 splits capped at 200; same action for any other hands, draw pile, folded cards (R-5.4, `OPEN_HANDS` ON and OFF); same seed → same action.
- Commit: `bots: Medium move choice (R-15.5, bot-levels §2.1)`

### Task 3.4: Medium discard, pass, Joker (Opus)
- [x] Tests: never discards while a move exists (R-6.4.2); burns the least useful card (R-6.4.1); pass starter rule (R-6.2.1); Joker "do nothing" only when no start scores higher (R-10.1); never votes (R-15.4).
- Commit: `bots: Medium discard, pass and Joker (R-6.4.1, R-6.2.1, R-10.1)`

### Task 3.5: Medium CPU check (Sonnet)
- [x] Node-count guard test on the worst stored positions: ≤ ~200 positions scored + 200 per 7 (spec §4). Counts only, no ms.
- Commit: `bots: Medium node-count guard (bot-levels §4)`

### 🔍 R3 — fresh Opus subagent: rules compliance, hidden-info boundary, determinism, node counts. No games.

## Step 4 — Hard (spec §2.2)

### Task 4.1: Threat model (Opus)
- [x] Tests: card counting from the deck(s) minus own hand minus public played/discarded cards only (R-5.4, Q3); chance each later seat holds a killing card; avoids a square marked likely-killed (scenario with a counted deck).
- Commit: `bots: Hard threat model from public cards (bot-levels §2.2, Q3)`

### Task 4.2: Own-hand plan and pruning (Opus)
- [x] Tests: plays the 4-back-then-home pair Medium misses (2 own turns); top 12 × 12 follow-ups; ties and caps keep determinism; still from `legalMoves`.
- Commit: `bots: Hard two-turn own-hand plan (bot-levels §2.2)`

### Task 4.3: Hard pass and 2v2 (Opus)
- [x] Tests: pass scores partner use + own loss with the threat model, never the partner's hand (R-6.2.1, R-5.4); extra worth for killing a threat to the partner's lead marble; avoids blocking the partner's Starter Spot; no teammate kill unless forced (C-051).
- Commit: `bots: Hard pass and team play (R-6.2.1, C-051)`

### Task 4.4: Hard CPU check (Sonnet)
- [x] Node-count guard: 12 × 12 + threat model on the worst positions. `boundaries.test.ts`: `hard.ts` and `medium.ts` never import `State`.
- [x] **Changed by Blake (2026-12-10):** Hard counts every follow-up it scores, not only the 12 it keeps, under one total cap `HARD_NODE_CAP` = 1,000 positions per decision (first ply + follow-ups; the pass's probes too). Cheap first: every candidate's non-7 follow-ups (one card per rank), then the 7's splits, best candidate first, ≤ 200 each. Expected loss worked out once per board.
- **Measured locally (2026-12-10, best of 5 per stored position, dev laptop, under Vitest):** worst Hard decision **117 ms before** (scen-8FFA-39, 3,631 positions scored, over the 100 ms ceiling) → **~40–50 ms after** (scen-8FFA-23/-31/-39, 1,000 scored; the threat model is most of what is left in 8-seat FFA). Target ≤ 60 ms; ceiling stays 100 ms. `bots:bench` (Task 6.1) confirms.
- Commit: `bots: Hard node-count guard and boundary (bot-levels §3, §4)`

### 🔍 R4 — fresh Opus subagent, as R3 plus the threat model's inputs.

## Step 5 — Impossible (spec §2.3)

### Task 5.1: Full-state search (Opus)
- [x] Tests: finds a 2-turn win Hard can't see (needs a hidden hand); alpha-beta in team modes, best-reply max-n in FFA; iterative deepening to round end, stopped at 20,000 nodes and at a reshuffle; ignores others' pending pass picks and the game rng (Q4: same action whatever they are); two Impossible bots don't team up (Q5).
- Commit: `bots: Impossible search over the full state (R-15.5, bot-levels §2.3)`

### Task 5.2: Impossible pass (Opus)
- [x] Tests: passes the card that most helps the partner's known hand (R-6.2.1); independent of others' pending picks.
- Commit: `bots: Impossible pass with the partner's hand known (R-6.2.1)`

### Task 5.3: Impossible CPU check (Sonnet)
- [x] **Must fix before Impossible ships (F2, review 1.1):** `room.ts` `alarm` (about line 320-349) runs up to 100 due jobs in one invocation, so several Impossible decisions (≤ 200 ms each) can land in one alarm and pass the 200 ms flag (`online-bots-cpu.md`). Run at most one `botAct` per alarm and re-arm; test it with two `botAct` jobs due together. **Done:** the alarm stops after one `botAct` and re-arms for the next due job, which the runtime fires at once. The room test rig's `advance` now re-fires a due alarm the same way.
- [x] Node-count guard on the worst positions; cap hit → still the same action.
- [x] **Changed by Blake (2026-12-10):** the spec's 20,000 positions can't fit in 200 ms with `applyMove` (~60 µs a position, ~7 µs a listed move). `IMPOSSIBLE_NODE_CAP` = **2,000**, sized by measurement. A position is counted for each root move scored, each root move played out, and each move listed at a searched node (all of them, so long 7 lists are paid for). Two choices made to reach depth inside that cap, for R5 to check: (1) plies past the first search only Medium's top 12 root moves (`IMPOSSIBLE_TOP`, as Hard prunes); (2) the last ply is only scored, so it uses `boardAfter` (the same board `applyMove` makes, engine-board-after addendum) instead of `applyMove`. At the cap, 7 of the 10 worst stored positions get past one ply.
- **Measured locally (2026-12-10, dev laptop, every stored position, jiti/Node):** warm (best of 3) p50 **27 ms**, p99 57 ms, max **57 ms**. Cold first call (a fresh process per position, 4 runs each on the 8 slowest) **63–140 ms**, worst **140 ms** (near-8FFA-1). Spec targets: p50 ≤ 80 ms, any decision under 200 ms. Before the leaf change, at 2,000: warm max 144 ms, cold up to 304 ms. `bots:bench` (Task 6.1) confirms.
- Commit: `bots: Impossible node-count guard and one botAct per alarm (bot-levels §4; F2)`

### 🔍 R5 — fresh Opus subagent: search correctness, determinism, State read only in `impossible.ts`, nothing leaves the Room.

## Step 6 — Scripts (opt-in, never in `npm test`)

### Task 6.1: `npm run bots:bench` (Sonnet)
- [x] Built (`scripts/bots-bench.ts`, run with `jiti`, already installed; `--quick` for a 25 s check). Warm = best of 3 per position in one process; cold = first call in a fresh process on the worst positions plus every 20th. Results still to go in `docs/plans/bot-levels-cpu.md` (Blake's run).
- [ ] (original text) `scripts/bots-bench.*`: times each level's decide on the stored positions; prints p50/p99/max and ratio to Easy. bots:bench measures cold first calls as well as warm. Tune caps until targets in spec §4 hold (3 / 20 / 80 ms p50; 50 / 100 / 200 ms max). Claude may run it (no games). Results in `docs/plans/bot-levels-cpu.md`.
- Commit: `scripts: bots:bench (bot-levels §4)`

### Task 6.2: `npm run bots:arena` (Sonnet)
- [x] Built (`scripts/bots-arena.ts`, typechecked, **never run**: Blake said not to run it, `--dry` included). **Needs Blake:** spec §6.2 says "4-seat FFA" but R-3.1 allows only 2v2 at 4 players, so FFA uses 5 seats by default (1 v 4, fair share 20%; `--ffa-seats` takes 3, 5, 6, 7, 8). Bars stay 40% / 65%. Unfinished games (4,000-action cap) count as a loss for L+1 and are shown in a column.
- [ ] (original text) `scripts/bots-arena.*`: seeded L+1 vs L games, seats rotated, turn cap; 4-seat FFA and 2v2, 200 games each; prints win rates with 95% intervals against 40% / 65%. Claude writes it and checks it with a 1-game, 5-turn dry run flag only; **Blake runs the real thing.**
- Commit: `scripts: bots:arena (bot-levels §6.2)`

### ⛔ C6 — Blake runs `bots:arena`; results in `docs/plans/bot-levels-strength.md`. A level that misses its bar goes back to its step.
- [x] Passed 2026-12-11: arena run 2, every pairing meets its bar (`bot-levels-strength.md`).

## Step 7 — Picker UI

### Task 7.1: `decide` dispatch and offline level (Sonnet)
- [x] Built 2026-12-11: `decide(level, state, seat, rng)` in `src/bots/decide.ts` (moves from the SeatView on every level, F5; only Impossible gets the State); `SessionInit`/`SavedGame.botLevel` (missing or unknown = Easy); `botLevelSlot` remembers the last pick; `defaultConfig`/`configFromGame` carry it. The 04 row still offers Easy only until Task 7.2.
- [ ] (original text) `decide(level, …)` in `src/bots/`; `LocalSession.runBot` uses Play vs AI's level; Play vs AI config stores the level and the phone remembers the last pick; saved games keep it.
- Commit: `bots: level dispatch and offline level (bot-levels §5)`

### Task 7.2: 04 "Bot level" row (Sonnet)
- [x] Built 2026-12-11. Segmented row per the 04 `bot-level` frames, theme names from spec §5, no "Coming soon", no hint under Impossible; gallery state `bot-level` in four themes; move the state into INDEX.md's 04 row.
- Commit: `ui: 04 Bot level row (bot-levels §5; design CHANGES-patch-2 §7)`

### Task 7.3: Per-bot level online, server (Opus) — **waits for ⛔ G0**
- [x] Built 2026-12-11: `BOT_LEVELS`/`nextBotLevel` in `protocol.ts`; `LobbyState.botLevels` by bot ID, `LobbySeat.botLevel` (bot seats only, public); `lobby.setBotLevel { botId, level }` (host, Waiting, seated bot); `RoomGame.botLevels` by seat, `levelOfSeat` (old saves = Easy); rematch spec carries each bot seat's level; `botDecision(…, level)` goes through `decide`. The top-level `LobbyView.botLevel` stays for old builds (first bot's level). Tests: `test/server-bot-levels.test.ts`.
- [ ] (original text) Tests: `BotLevel` four values; level on each bot seat, new bot = Easy; `setBotLevel { botId, level }` host-only, Waiting only, bot seats only; cycle order; rematch keeps each level; old stored lobbies/games default to Easy; `botDecision` picks by seat level; hidden scan per level (R-5.4).
- Commit: `room: one level per bot (R-15.5 v1.7, bot-levels §5)`

### Task 7.4: 05 level chip (Sonnet)
- [x] Built 2026-12-11. Host: chip cycles; others: plain text; one row per player when a bot is seated (No theme, Clean, Retro), stockings with a gold tag (Christmas); gallery state `bot-levels`; move it into INDEX.md's 05 row.
- Commit: `ui: 05 bot level chip (bot-levels §5)`

### Task 7.5: Visual check (Sonnet)
- [x] Done 2026-12-11 (no screenshots kept): `npm run check:layout` OK; WebKit 393×852 over 04 bot-level and 05 bot-levels, four themes: no sideways overflow, no cut text, targets ≥ 44 pt. 05 scrolls with 4 people+bots (Leave lobby below the fold, as the frames note). Original: `npm run check:layout` and a WebKit pass at 393×852 over the new gallery states, four themes (safe areas, overflow, cut text, 44 pt).

### Task 7.6: Device checklist (Sonnet)
- [x] Written 2026-12-11. `docs/plans/bot-levels-device-checks.md`: one game per level on devices (Blake), the 04 pick remembered, host chip cycling and guests' plain text, live CPU read from Workers Metrics / `wrangler tail` (0 `exceededCpu`), Impossible under 300 ms on iPhone 16 (dev timing line).

### 🔍 R7 — fresh Opus subagent over Step 7.
### ⛔ C7 — ✅ done 2026-12-11: pushed, version <deploy-id> live, Blake ticked the device checks.

**Plan complete (2026-12-11), tag `bot-levels-complete`.**
