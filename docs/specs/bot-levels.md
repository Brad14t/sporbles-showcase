# Spec: Medium, Hard and Impossible bots (Phase 5, item 4)

**Status:** Approved 2026-12-10 (Blake; decisions in §8). Arena fixes (§2.2, §2.3, §6.2) Approved 2026-12-11.
**Rulebook:** `docs/RULES.md` v1.6 (R-5.4, R-6.2, R-6.4.2, R-7.6, R-10.1, R-10.7, R-12.5, R-15.4, R-15.5, C-051, C-183, C-184)
**Builds on:** `docs/specs/bots-easy.md`, `docs/specs/online-bots.md` (§3.4 keeps a place for `botLevel`; §10 Q12), `docs/plans/online-bots-cpu.md` (743 µs baseline).

## 1. Scope
- **In:** the three levels in R-15.5, offline (Play vs AI) and online (Room DO); how each is chosen; hidden info; CPU; proof of strength; a fresh review of the online-bots code (the 4 lost Step 1 review items, `later.md`).
- **Out:** bot chat; a bot playing for a disconnected person (C-164); any rule change. R-15.5 already names the four levels and says Impossible sees every hand and the deck order on purpose.
- Every level keeps Easy's contract: pure and synchronous, returns a `BotAction` from `legalMoves` or its own hand, never discards while a move exists (R-6.4.2), never folds (the engine does, R-6.3.7), never draws from the game rng (bots-easy §5).

## 2. How each level plays

One shared **score** of a position for a seat (used by Medium, Hard and Impossible's leaves). Team modes score the team (own + teammates − best opponent team); FFA scores self − the strongest opponent in full − each other opponent at half weight, so any opponent kill counts and the leader's counts most (Blake, 2026-12-10).
- Progress: marbles home (big), marbles in home lane, distance left to Home Entry, marbles out of base.
- Safety: own marbles on a Blocker spot (safe, R-8.1) vs on the track within 1–13 spaces ahead of an opponent marble.
- Win (R-12.1, R-12.2) = +∞; the other side winning = −∞.

### 2.1 Medium — "simple strategy" (R-15.5)
- **Move:** one ply. Score every legal move on the board after it; pick the best. Ties → keep the more valuable card (order to keep: Joker, 7, 4, J, A, K, then highest face first to spend); last tie → `botRng`.
- Fixed priorities fall out of the score, in this order: win > enter home > kill an opponent (the leader first) > start a marble > move furthest-back marble out of danger > advance.
- **7 splits:** scored like any move; the list can be long, so Medium caps at the first 200 splits per 7 in list order (§4).
- **Joker:** "do nothing" only when no start scores higher (R-10.1).
- **Discard (R-6.4.1):** burns the least useful card (lowest face that isn't A/K/4/7/J/Joker).
- **Pass (R-6.2.1):** if the partner has marbles in base (public board) and Medium holds 2+ starters, pass a starter; else pass its lowest plain card. Never its only starter while its own marbles are in base.
- **2v2 teamwork:** never kills a teammate unless forced (C-051); with `TEAMMATE_CONTROL` ON or all home (R-9.3), teammate marbles score like its own.

### 2.2 Hard — "short look-ahead search" (R-15.5)
Medium's score plus three things Medium lacks:
- **Own-hand plan (2 own turns):** for each candidate move, also play its best follow-up from the rest of its own hand on the resulting board. It prefers move pairs (e.g. 4 back now, then the home run next turn).
- **Threat model from public cards:** for each seat that plays before its next turn, the chance it holds a card that kills each of Hard's marbles. Chances come from card counting: the deck(s) minus its own hand minus played/discarded cards shown in the view, spread over the hidden hand counts. Expected losses are subtracted.
- **Pruning:** at most 12 candidate moves per turn (Medium's top 12) and 12 follow-ups each.
- **Danger counted once (Approved 2026-12-11):** wherever the threat model applies (the plan's worth and its follow-ups, the pass's keep side), Hard drops the shared score's danger term for its own marbles; the threat model's expected loss replaces it. Medium's top-12 pruning still uses Medium's score.
- **Pass:** scores each card by "what the partner can do with it on the current board" + "what I lose by giving it"; uses the threat model, not the partner's hand.
- **2v2:** treats killing an opponent who threatens the partner's lead marble as worth extra; avoids leaving the partner's Starter Spot blocked by its own marble.

### 2.3 Impossible — "deep search, sees every hand and the deck order" (R-15.5)
- Reads the full `State`: every hand and the draw pile order (allowed by R-15.5, on purpose).
- **No label or hint about this anywhere in the app** (Blake, 2026-12-10): no line under the picker, no tooltip, no Game info note. The level name is the only thing shown.
- **Search:** each seat's real hand is known, so it searches the real turns ahead: alpha-beta with the team score in team modes (opponents minimise), best-reply max-n in FFA (each opponent picks what is best for itself). Depth: iterative deepening up to the end of the current round, stopped by a node cap (§4). Leaves use Hard's score without the threat model (no guessing needed). **Approved 2026-12-10; confirmed by `bots:arena` run 2 (2026-12-11).** To reach depth inside the node cap (§4): plies past the first move only search Medium's top 12 root moves (`IMPOSSIBLE_TOP`), and the last ply is scored with `boardAfter` (the same board `applyMove` makes) instead of `applyMove`. A move outside Medium's top 12 can't be chosen once depth 2 finishes, except Hard's top pick (below).
- **Free-for-All (Approved 2026-12-11, after the first arena run):** each opponent plays only its single best reply (the move best for itself by its own one-ply score), so the search reaches Impossible's own next turn. At a leaf, every opponent due before Impossible's next turn that the line did not search gets an **exact kill check** with its real hand: each of Impossible's marbles one of those hands can send to base loses its full worth. This replaces the shared score's danger term for Impossible's own marbles there (Blake, 2026-12-11). **A line that ends the round** (or a leaf that plays the round's last card) keeps the normal shared score with its danger term, not the exact kill check, because the next round is dealt fresh (Blake, 2026-12-11).
- **Hard's top pick is always searched (Approved 2026-12-11):** Hard's best move (from Impossible's own seat view) must be among the searched root moves; any positions spent finding it count inside the 2,000 cap (Blake, 2026-12-11). The cap stays 2,000. *Found while building (2026-12-11):* this already holds, so nothing extra is searched. Hard's candidates are Medium's top 12 (§2.2), and Impossible searches Medium's top 12 with one card per rank, which covers every distinct board of Hard's. A test guards it on every stored play position (Hard's pick was searched on all 144 that search past one ply).
- **Not read:** other seats' pending pass picks (they depend on when a person taps, which would break "same seed + position → same choice"), and the game rng (future eliminations and reshuffles). Elimination rolls don't change the board (R-15.1), so it ignores them; the search stops at a reshuffle.
- **Pass:** knows the partner's hand, so it passes the card that most helps the partner's next turns.

### 2.4 Collusion (R-15.4, C-183) and FFA fairness
- Voting is unchanged at every level: online, bots never start or cast a vote; offline, `easyVote` stays "no".
- **No bot colludes.** Bots never share information or coordinate. In FFA every bot plays for itself and treats every opponent alike, person or bot; "kill the leader" means the leader by progress, never "the person".
- Each Impossible bot reads the same full state but optimises its own result, so two Impossible bots don't team up.

## 3. Hidden info

| Level | Reads | Never reads |
|---|---|---|
| Easy | own hand, board | everything else (unchanged) |
| Medium | own hand, board, public counts | other hands (even with `OPEN_HANDS` ON, Q2), draw pile, folded cards |
| Hard | Medium + played/discarded cards (R-5.4, public) | other hands (Q2), draw pile, folded cards |
| Impossible | full `State`: all hands, draw pile order, folded cards | pending pass picks of others, game rng |

- **Never on a phone (online):** the Room runs every level; only the chosen action leaves, through the same `core.apply` → per-seat `batch` path as today (online-bots §4.6). No search tree, score or "why" text is ever sent or logged.
- **Offline:** Play vs AI already holds the whole `State` on the one phone; Impossible reads it there. Nothing is sent anywhere.
- **Code boundary:** Medium and Hard take `(SeatView, seat, legalMoves, rng)` like Easy. Only Impossible's entry takes `State`, and the boundaries test checks that `medium.ts` and `hard.ts` never import it.
- **Engine need:** a look-ahead must move marbles on a pretend board. Medium/Hard need a read-only, rng-free "board after this move" on a `SeatView` (today `resolveBoard`, not exported). Impossible uses `applyMove` on a copy of `State` with a throwaway rng. See Q1.

## 4. CPU

- **Determinism first:** every limit is a node count, never a clock, so the same seed + position always gives the same choice on any device (bots-easy §8.4).
- **Budget per bot decision (Room DO, Workers Metrics CPU time, against Easy's 743 µs):**

| Level | Node cap (positions scored) | Target p50 | Must stay under (any warm decision) |
|---|---|---|---|
| Easy | — | 0.74 ms (measured) | — |
| Medium | ~200 + 7 splits capped at 200 | ≤ 3 ms (~4×) | 50 ms |
| Hard | 12 × 12 + threat model | ≤ 20 ms | 100 ms |
| Impossible | 2,000 (the approved spec said 20,000, which can't fit in 200 ms with `applyMove`; cap 2,000 with top-12 depth and `boardAfter` leaves approved 2026-12-10, confirmed by `bots:arena` run 2 on 2026-12-11; plan Task 5.3) | ≤ 80 ms | **200 ms** (the existing alarm flag) |

- **Cold first call (Approved 2026-12-11, Blake):** the ceilings above are for warm decisions. A cold first call (fresh process, JIT warm-up) has one ceiling for every level: **200 ms**.
- 200 ms is the existing flag in `online-bots-cpu.md`: above it a bot move starts to stretch the 1,200 ms pace. The 30 s Paid limit is never close.
- **How measured:**
  1. **Local, opt-in:** `npm run bots:bench` (a script, not in `npm test`) times each level's decide call on ~50 stored seeded positions, worst cases included (8 seats, 7 in hand, many marbles on the track). It prints p50/p99/max and the ratio to Easy. Node caps get tuned here before any deploy.
  2. **Live:** after release, Blake plays one bot game per level on devices; Workers Metrics → CPU time for that window is read against 743 µs, and `wrangler tail` checks 0 `exceededCpu`. Results go in `docs/plans/bot-levels-cpu.md`. No bench Worker, no Claude runs against production (as before).
- **Offline (iPhone):** same node caps. The decision runs after the animation queue empties, inside the 800 ms delay, so a block of a few hundred ms isn't seen. Plan step: a dev-only timing line on device; Impossible must stay under 300 ms on iPhone 16.

## 5. Where players choose the level (approved 2026-12-10; frames in `docs/design/CHANGES-patch-2.md` §7)

| Screen | Change |
|---|---|
| **04 Play vs AI (offline)** | One **"Bot level"** segmented row (Easy · Medium · Hard · Impossible) for all bots, replacing the four rows with "Coming soon". The phone remembers the last pick. No extra line under any level. Frame: `04-play-vs-ai/play-vs-ai--bot-level--*`. |
| **05 Lobby · Waiting (host)** | **One level per bot.** Each bot row reads "🤖 Name · <level> · ✕". The host taps the level chip to cycle **Easy → Medium → Hard → Impossible → Easy**. A new bot starts on **Easy** ("Add a bot 🤖 · Easy" unchanged). Changes only in the Waiting stage. Frame: `05-lobby-waiting/lobby-waiting--bot-levels--*`. |
| **05 Lobby · Waiting (others)** | The same row shows the level as plain text (no chip, no ✕). |
| **09 Board / 16 Game info** | Unchanged for now; a bot's level isn't shown in game (could be added later with its own design). |
| **20 Game over** | Unchanged ("Bot games don't count…"). Rematch keeps each bot's level (online-bots §4.7). |

**Level names per theme (Blake, 2026-12-10):**

| Theme | Easy | Medium | Hard | Impossible |
|---|---|---|---|---|
| No theme, Clean | Easy | Medium | Hard | Impossible |
| Retro | EASY | MEDIUM | HARD | IMPOSSIBLE |
| Christmas | Elf | Reindeer | Santa | Krampus |

**Protocol:** `BotLevel` grows to `'easy' | 'medium' | 'hard' | 'impossible'`. The level moves from the lobby (`LobbyState.botLevel`, one for all) onto each bot seat (`seat.botLevel`, default `'easy'`). One host-only message `setBotLevel { botId, level }`; the Room refuses it outside Waiting, from a non-host, or for a seat that isn't a bot. The game keeps `botLevels: Record<seat, BotLevel>`; `botDecision` picks by the seat's level. Offline, Play vs AI passes its one level to every bot seat. A phone that doesn't know a level shows the bot row with no level.

**Rulebook gate (needs Blake, not changed here):** R-15.5 says "All bots in a game use one difficulty", for Play vs AI and for online games. One level per bot online is a change to R-15.5 (v1.7). The online per-bot tasks wait until Blake approves the new wording; see plan task 0. Offline (one level for all bots) already matches R-15.5.

## 6. Proving strength and testing

**Rule (Blake, 2026-12-07):** automated tests, reviews and Claude's own checks never play full games.

### 6.1 `npm test` (test-first, shortest setups; titles cite rule IDs)
| Rule | Test | Setup |
|---|---|---|
| R-15.5 | Each level returns an action from `legalMoves` or its own hand, as §3.1 of bots-easy says | ~200 stored seeded positions, no play-out |
| R-6.4.2 | No level discards while a move exists | stored positions |
| R-12.1/R-12.2 | Medium, Hard, Impossible take a winning move when one exists | scenario: 1 marble from home, 3 cards |
| R-7.6 | Medium prefers a kill of the leader over a plain advance | scenario, 2 cards |
| C-051 | No level kills a teammate when another move exists; does so when forced | 2v2 scenario |
| R-10.1 | Medium starts with a Joker when it can; "do nothing" only when nothing scores higher | scenario |
| R-6.2.1 | Pass picks follow §2.1–2.3 (Medium starter rule; Impossible uses partner hand) | 2v2 at round-1 pass |
| — | Hard plays the 4-back-then-home pair Medium misses | scenario, 2 own turns |
| — | Hard avoids a square the threat model marks likely-killed | scenario, counted deck |
| — | Impossible finds a 2-turn win Hard can't see (needs a hidden hand) | scenario, full State |
| R-5.4 | Medium/Hard: same action whatever other hands, draw pile, folded cards (`OPEN_HANDS` ON and OFF) | stored positions |
| R-5.4 | Impossible: same action whatever the other seats' pending pass picks | 2v2 pass scenario |
| R-5.4 (online) | No sent message carries a bot hand, pick, `botSeed`, score or search data, per level | online-bots test setups, ≤ 3 actions |
| Determinism | Same seed + position → same action; node caps hit → still the same action | stored positions |
| CPU guard | Node counts stay within §4 caps on the worst stored position (counts, not ms) | worst positions |
| Lobby | `setBotLevel` host-only, Waiting only, bot seats only; new bot = Easy; cycle order Easy→Medium→Hard→Impossible→Easy; rematch keeps each bot's level | lobby reducer |

### 6.2 Strength: opt-in arena, outside `npm test`
- `npm run bots:arena` (script in `scripts/`, never imported by tests): seeded games of level L+1 against level L, seats rotated, a turn cap per game. Pairings: 4-seat FFA (1 of L+1 vs 3 of L) and 2v2 (team L+1 vs team L); 200 games each.
- **Pass (Approved 2026-12-11):** FFA, L+1 wins ≥ 1.6 × the fair share for the seat count (1 / seats: 32% at 5 seats, the default, since R-3.1 gives 4 players only 2v2); 2v2, ≥ 65% (fair 50%); both with the 95% interval above the fair share. (Was a flat 40% FFA bar.) Prints a table; results go in `docs/plans/bot-levels-strength.md`.
- Because it plays full games, **Blake runs it** (Q8). Claude never runs it.
- Plus Blake's device games: one per level, "does it feel stronger?".

### 6.3 Review of the online-bots code
The plan starts with a review of `src/server/room/bots.ts`, `Room.botFallback`, the lobby's bot parts and `LocalSession.runBot`, replacing the 4 lost Step 1 items. Findings go in `later.md` or get fixed in this item.

## 7. Code shape (for the plan)
- `src/bots/score.ts` (shared score), `medium.ts`, `hard.ts`, `impossible.ts`; `decide(level, …)` dispatch. `easy.ts` unchanged.
- `src/server/room/bots.ts`: `botDecision` picks by the seat's level (`g.botLevels[seat]`). `LocalSession.runBot` uses Play vs AI's one level.
- `protocol.ts`, `lobby.ts`: wider `BotLevel`, level per bot seat, `setBotLevel { botId, level }`.

## 8. Decisions (Blake, 2026-12-10)

| # | Question | Decision |
|---|---|---|
| Q1 | Engine addendum: a read-only, rng-free "board after this move" for `SeatView` (from `resolveBoard`)? | **Yes** (as recommended): its own addendum spec, small and pure. Impossible uses `applyMove` on a copy with a throwaway rng. |
| Q2 | May Medium/Hard read other hands when `OPEN_HANDS` is ON? | **No.** Checked 2026-12-10: `OPEN_HANDS` is a RULES §0 setting, but in this app it is a **dev-only flag**, not something players can turn on. Play vs AI always sets it OFF (`src/ui/logic/playVsAi.ts` `settingsFor`); the server refuses it in production (`src/server/room/game.ts` `startGame`, `room.ts`), and the live lobby hides the row outside dev builds (`LobbyMode.tsx`). It can be ON only through the dev route `#/new?openHands=1` or a dev server. So **no level reads other hands beyond its own rules**: Easy, Medium and Hard never; Impossible reads every hand anyway (R-15.5). |
| Q3 | May Hard count cards from the played/discarded pile? | **Yes** (as recommended): public (R-5.4); only what the view shows now. |
| Q4 | Impossible: read others' pending pass picks? Read the game rng? | **No to both** (as recommended). |
| Q5 | In FFA, may bots favour each other or target the person? | **No** (as recommended): every opponent alike; no collusion. |
| Q6 | CPU budget: p50 3 / 20 / 80 ms, ceiling 50 / 100 / 200 ms, node caps not clocks? | **Yes** (as recommended); tune with `bots:bench`. |
| Q7 | How is the level chosen? | **Changed by Blake:** online, **one level per bot**, cycled by the host's tap on the bot's level chip, Waiting stage only, new bots on Easy, others see plain text. Offline, one "Bot level" row for all bots, remembered on the phone (§5). Online per-bot needs an R-15.5 change first (§5 gate). |
| Q8 | Who runs `bots:arena`; bars 40% FFA / 65% 2v2? | **Blake runs it** (as recommended); bars as stated. |
| Q9 | Impossible depth "to round end, 20,000 nodes"? | **Yes** (as recommended). **Cap now 2,000** (the spec said 20,000; it can't fit in 200 ms), with depth past the first move limited to Medium's top 12 and the last ply scored with `boardAfter`. Approved 2026-12-10; confirmed by `bots:arena` run 2, 2026-12-11 (plan Task 5.3; see §2.3, §4). |
| Q10 | Theme words for levels? | **Blake:** No theme and Clean "Easy / Medium / Hard / Impossible"; Retro "EASY / MEDIUM / HARD / IMPOSSIBLE"; Christmas "Elf / Reindeer / Santa / Krampus" (§5). |
| — | Impossible's sight shown in the app? | **No** label or hint anywhere (§2.3). |
| Q11 | After the first arena run (Hard v Medium FFA 30% / 2v2 63%; Impossible v Hard FFA 16% / 2v2 93%): fixes? | **Approved 2026-12-11 (Blake):** Hard drops its own danger term where the threat model applies (§2.2). Impossible FFA: single best reply per opponent, exact kill check with unsearched real hands replacing its own danger term at leaves, Hard's top pick always searched and counted in the 2,000 cap (§2.3). FFA bar 1.6 × fair share; 2v2 stays 65% (§6.2). |
