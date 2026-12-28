# Spec addendum: Rules Engine for Phase 3 UI

**Status:** Approved (Blake, 2026-12-03)
**Rulebook:** `docs/RULES.md` v1.0 · **Base specs:** `docs/specs/rules-engine.md`, `docs/specs/rules-engine-v1.0.md` (everything not changed here still applies)
**Parent:** `docs/specs/phase-3-ui.md` §3.1, §5, §10 Q2, Q5, Q6, Q14

## 1. Purpose and scope

The UI needs five things the public engine API doesn't give it yet.

| # | Addition | Phase-3 question | Rules |
|---|---|---|---|
| A1 | `turnOrder.previous` = the seat that last played or burned this round | Q2 (replaces v1.0 §8 Q4's "previous") | R-5.3 |
| A2 | `previewMove(view, seat, move)`: path, end spot(s), kills | Q5 | R-6.4.3, R-7.x, R-10.x, C-180, C-181 |
| A3 | Pass sender, delivered only to the receiving seat; the passed card, delivered only to the sender (§8 Q5) | Q5 | R-6.2.1, R-6.2.2, R-5.4, C-174 |
| A4 | `noMoveReason(s, seat)`: `'blockaded'` vs `'other'` | Q14 | R-6.4.1, R-8.1, C-004 |
| A5 | `sevenNextParts(...)`: next legal 7 parts — **not needed** (iPhone 16: 11.0 ms < 50 ms, §3 A5) | Q6 | R-10.7.1–R-10.7.9 |

**Out of scope:** bots (`docs/specs/bots-easy.md`), all UI, the session, the leaderboard.
**No rule changes.** Where a rule's reading is needed, it's listed in §8 as a question.

## 2. State and type changes

All shapes stay plain JSON (`null`, never `undefined`).

**A1, `RoundState`:**
```ts
interface RoundState {
  // …unchanged…
  /** The seat that last played a card (a Joker "do nothing" included) or burned one, this round. Null at round start. */
  lastActor: number | null;
}
```
- Set by `applyMove` (every accepted move), `discard` and a play-phase `timeout`. Folds don't set it.
- Reset to `null` by `startRound`. `newGame` sets `null`.
- Public: `viewFor` copies it like the rest of `round`. `TableView.round` gains `lastActor`.
- Test fixtures that build a `State` by hand (the scenario helper) add `lastActor: null`.

**A3, new events:**
```ts
| { type: 'passSent'; seat: number; to: number; cardId: string; timeout: boolean } // seat = sender
| { type: 'passReceived'; seat: number; from: number; cardId: string }             // seat = receiver
```
- Both are emitted by `resolvePasses` right after `passesResolved`: first one `passSent` per seat in seat order, then one `passReceived` per seat in seat order.
- `timeout` is true when that seat's pick was made by `timeout` (C-174). The existing public `{ type: 'pass'; seat; timeout: true }` event is unchanged.
- `cardId` is hidden from every other seat, so these are the first **private** events (§3, A3).

**New types (A2, A4, A5):**
```ts
type NoMoveReason = 'blockaded' | 'other';

interface MovePreview {
  /** One entry per marble that moves, in resolve order (a 7: part order; a J: mover, then target). */
  marbles: { marbleId: string; from: Location; to: Location; path: Location[]; part: number | null }[];
  /** Same fields as KillEvent, without the roll (eliminated / eliminationType). In event order. */
  kills: { marbleId: string; victimSeat: number; attackerMarbleId: string; index: number; attackerOnSpace: boolean; part: number | null }[];
  /** Marbles that end the move in home, in event order. */
  enterHome: string[];
}

interface NextPart { marbleId: string; steps: number; goHome?: boolean; completes: boolean } // completes = sum reaches 7
```
- `path` lists every location the marble steps through, **excluding** `from`, **including** `to` (forward and back walks; the home lane by slot). A start is `[starter spot]`. A switch is `[to]`. `jokerNothing` has no entries.

## 3. Functions

All exported from `src/engine/index.ts`. **None of them draws rng.** None changes the rng stream of any existing call.

| Function | Status | Description |
|---|---|---|
| `turnOrder(s)` | changed (A1) | `previous = round.lastActor ?? round.dealer`. It no longer skips folded or empty seats: it's who actually played last, even if they're now out of cards. `current` and `next` are unchanged (next still skips). Still `null` outside the play phase. |
| `previewMove(view, seat, move)` | new (A2) | Returns `MovePreview`, or `null` if the move can't be resolved on this board. |
| `eventsFor(events, seat)` | new (A3) | Returns the events `seat` may see: drops every `passSent` and `passReceived` whose `seat` isn't `seat`. `seat = null` (spectator) gets none. Everything else passes through. |
| `noMoveReason(s, seat)` | new (A4) | `null` unless it's `seat`'s turn and `turnStatus` is `'discard'`. Then `'blockaded'` or `'other'`. |
| `sevenNextParts(view, seat, cardId, partsSoFar)` | new, conditional (A5) | The parts that can come next in some legal split for that 7, given the parts already chosen. `[]` if `partsSoFar` isn't a prefix of any legal split. |

### A1. Previous seat (R-5.3, Q2)
- Previous = the last seat that played or burned **this round**; at round start (no one yet) it's the dealer (DESIGN-SPEC §6.F).
- If only one seat is still active, previous can equal current. That's shown as is (Q1 below).

### A2. `previewMove` (R-6.4.3, C-180, C-181)
- Takes `State | SeatView`, but reads only **public board fields**: `settings`, `board`, `team`, `marbles`. Its parameter type is a `BoardView = Pick<State, 'settings' | 'board' | 'team' | 'marbles'>`, so reading a hand, the draw pile, passes or folded cards is a **compile error**.
- Doesn't check the card is in the hand or that it's `seat`'s turn: the UI only previews moves from `legalMoves`. It does check the board: a walk that fails (Blocker, own marble, home lock, past H4…) returns `null`.
- Resolves with the same code as `applyMove`'s board step (`resolveBoard`), so a preview's `to`, `kills` and `enterHome` always match what `applyMove` then does, kill fields included (rules-engine-v1.0 §2 E3).
- No elimination info: that's rolled on play (R-15.1) and can't be known in advance.

### A3. Pass sender (R-6.2.1, R-6.2.2)
- `passReceived`: `from` = the seat whose pick went to `seat` (via `passTarget`). `cardId` = the card received.
- `passSent`: `to` = `passTarget(seat)`, `cardId` = the card given, `timeout` as above. It lets the UI show "Time's up · your 9 was passed to Jo" to the sender only (phase-3-ui §5).
- To know which picks timed out, `RoundState` gains a hidden `passTimedOut: boolean[]` beside `passes` (set by `timeout`, cleared with `passes`). `viewFor` drops it like `passes`.
- `LocalSession` (and the Phase 4 server) must run every result's events through `eventsFor(…, seat)` before handing them to that seat. `GameSession.subscribe` delivers filtered batches only (phase-3-ui §3.1).
- Rejoin: neither event is kept in `State`. A local resume replays actions, so it regenerates. (Phase 4 rejoin: the received card simply sits in the hand.)

### A4. `noMoveReason` (R-6.4.1, R-8.1, Q14)
- **`'blockaded'`** when the seat has no legal move, **but would have one if every Blocker could be passed and landed on like an ordinary marble** (DESIGN-SPEC "the only reason is a marble on its own Starter Spot in the way"). Only walks count: a Jack switch that a Blocker prevents is not counted (§8 Q4).
- If a Blocker and HOME_LOCK both stop moves, it's still `'blockaded'` (§8 Q3).
- **`'other'`** otherwise (in practice: HOME_LOCK, an exact home fit, an own-colour 7 wall).
- Implemented as a private `ignoreBlockers` flag on the walk, used only here. `listLegalMoves`, `applyMove` and every other path keep the Blocker rule; the flag is unreachable from the public API.
- Draws no rng. Same answer on a `State` or on the seat's own `SeatView` (it needs the seat's own hand, which its view has).

### A5. `sevenNextParts` (R-10.7, Q6) — **only if the step-5 speed test needs it**
- **Result (Task 5.3, Blake 2026-12-04): not needed.** Worst-case 7 from a seeded 1,000-game Easy-bot simulation (2v2, Teammate control ON — the setting that lets a 7 split over the most marbles; seeds 70001–71000): **6,946 legal splits** (seed 70267, after 103 actions, seat 3). One 7-picker tap (prefix filter + each first marble's options, `src/ui/dev/sevenBench.ts`, dev route `#/seven-bench`) on Blake's iPhone 16, Safari 26.6.1 / iOS 26.6.2, dev build: **median 11.0 ms** of 5 runs (12.0 · 12.0 · 11.0 · 11.0 · 11.0); `listLegalMoves` 7.0 ms. Under the 50 ms threshold, so A5 is not built and the UI keeps the prefix filter (`src/ui/logic/sevenPicker.ts`). Hosting note: the dev build was served from the dev machine on the home network, since the Q17 host serves production builds without dev routes.
- **Trigger:** in step 5, measure the 7 picker on the worst-case 7 from a seeded simulation (most splits). If prefix-filtering `legalMoves` takes **≥ 50 ms on an iPhone 16**, build A5. Otherwise A5 is dropped and this section is marked "not needed".
- Result = exactly the set of `{marbleId, steps, goHome}` that are the next part of some legal split extending `partsSoFar` (same answer as prefix-filtering `listLegalMoves`), with `completes` true when that part brings the total to 7.
- Reads the board only, like A2 (`BoardView`), plus `seat` for control (R-9.x). It doesn't need the hand: every 7 has the same splits.

## 4. Randomness
- **No addition draws rng.** A1 only records a seat; A2, A4 and A5 are read-only; A3 emits an event from data already in hand.
- So every seeded game produces the **same rng stream and the same state** as before, except the new `round.lastActor` and `round.passTimedOut` fields and the extra `passSent` / `passReceived` events. No seeded test needs a new baseline.

## 5. Module boundaries
- New code stays in `src/engine/` (`tracker.ts` for A1; new `preview.ts` for A2 and A5; `pass.ts` and `view.ts` for A3; `turn.ts` or a new `reason.ts` for A4).
- `src/engine` still imports nothing outside itself. `test/boundaries.test.ts` is unchanged.

## 6. Test plan

Files at the top level of `test/` (the coverage gate doesn't recurse). Titles start with the rule ID.

| File | Tests |
|---|---|
| `tracker.test.ts` (extend) | **R-5.3:** round start → previous = dealer. After a move, a Joker do-nothing, a discard and a timeout burn → previous = that seat. A fold doesn't change previous. The seat that played its last card stays previous though it's now empty. New round → back to the dealer. `turnOrder` on `viewFor(s, k)` = on `s`. |
| `preview.test.ts` | **R-6.4.3:** for every move in `listLegalMoves` over 1,000+ seeded positions, `previewMove` `to` / `kills` / `enterHome` match what `applyMove` then does (kill fields equal to the `kill` events minus the roll). **R-7.2:** a forward path counts from the next space and ends at `to`. **R-10.6:** back-4 path goes backwards. **R-7.8 / C-044:** both `goHome` options preview, one into home, one past. **R-10.7.3:** a 7 path per part, with passed kills `attackerOnSpace: false` and the right `part`. **C-022:** a start onto an occupied starter shows the kill. **R-10.5:** a switch moves two marbles, no kills. **R-10.1:** Joker do-nothing → empty preview. Illegal board walk → `null`. **R-5.4:** two states differing only in hidden data (other hands, draw pile, passes, folded cards) give identical previews; a spectator view gives the same preview. Calls draw no rng. |
| `pass.test.ts` (extend) | **R-6.2.1 / R-6.2.2:** after the last pick, one `passReceived` per seat with the right `from` and `cardId`, for 2v2, 2v2v2 and 3v3 in odd and even rounds (C-013). A timeout pick (C-174) also produces them. **R-6.2.1:** one `passSent` per seat with the right `to` and `cardId`, before the `passReceived` events. **C-174:** `passSent.timeout` is true only for timed-out picks, including a timed-out pick that isn't the last one; `viewFor` never shows `passTimedOut`. **R-5.4:** `eventsFor(events, k)` keeps only seat k's `passSent` and `passReceived`; a spectator gets none; every other event is untouched and in order. |
| `no-move-reason.test.ts` | **R-8.1 / R-6.4.1:** a marble stuck behind a Blocker → `'blockaded'`. **C-046 (HOME_LOCK):** marble at its Home Entry, home full, no exact card → `'other'`. Both a Blocker and a home-lock block → `'blockaded'` (Q3). A Blocker that only prevents a Jack switch, with no walk blocked → `'other'` (Q4). A seat with a legal move, not its turn, or one that must fold → `null`. The Blocker rule still holds in `listLegalMoves` afterwards. Same answer on `State` and the seat's own view. No rng. |
| `seven-next.test.ts` (only if A5 is built) | **R-10.7.1–R-10.7.9:** for every prefix of every legal split over seeded positions, `sevenNextParts` equals the prefix-filtered `listLegalMoves`. **R-10.7.2 / C-092:** at most 3 parts, one part per marble. Unknown prefix → `[]`. Plus a timing check on the worst-case seeded 7 (logged, not a pass/fail gate in CI). |
| `simulation-*` (E5 helper, extend) | After every action: `round.lastActor` matches the last move/discard event this round; for every move, `previewMove` before it equals its effect. |

**Coverage gate (`test/rule-coverage.test.ts`):**
- Add **R-6.4.1**, **R-6.4.3** and **R-8.1** to `REQUIRED_R` (R-5.3 and R-6.2.1–6.2.6 are already there).
- `DEFERRED` is unchanged by this addendum. C-180 and C-181 come off with the UI-logic tests (phase-3-ui §5).
- The C-id count is unchanged.

## 7. Acceptance criteria
1. Every row in §6 (A5's only if built) has a passing test. `npm test` and `npm run typecheck` (strict) are green before each commit.
2. Same seed + same calls → the same rng stream and the same state as before this addendum, apart from `round.lastActor`, `round.passTimedOut` and the new `passSent` / `passReceived` events.
3. `previewMove` and `sevenNextParts` take a `BoardView` and can't read hidden fields (checked by the type and by the hidden-data test).
4. A `passReceived` reaches only its receiver, and a `passSent` only its sender, through `eventsFor`.
5. `noMoveReason` is non-null exactly when `turnStatus` is `'discard'` for the seat to act.
6. The Q6 measurement result is written into this spec (A5 built or "not needed").
7. No new packages, no UI code. One commit per addition (A1…A5).

## 8. Resolved questions

All decided by Blake, 2026-12-03. The proposed defaults were accepted, with Q3 and Q4 as worded below.

| # | Question | Decision (Blake, 2026-12-03) |
|---|---|---|
| Q1 | When only one seat is still active, previous can equal current. Show it, or fall back? | **Show it as is.** It's who actually played last. |
| Q2 | Does a timeout burn count as "burned" for previous? | **Yes.** It's shown as a burn (R-6.4.1). |
| Q3 | "Blockaded" when a Blocker **and** HOME_LOCK both stop moves. | **Still `'blockaded'`.** "Blockaded" means a Blocker stops a marble from moving: ignoring Blockers would give a legal move. |
| Q4 | Does a Blocker that stops a Jack switch (not a walk) count as blockaded? | **No.** Jack switches are not counted; only a Blocker stopping a marble from moving (passing / landing) makes it `'blockaded'`. |
| Q5 | The sender of a **timed-out** pass needs "Time's up · your 9 was passed to Jo" (phase-3-ui §5). Should the engine also emit a private `passSent { seat, to, cardId, timeout }` to the sender? | **Yes.** Added under A3 (`passSent`, private to the sender), filtered by `eventsFor` the same way. |
| Q6 | `previewMove` on an illegal board walk: `null` or a reason string? | **`null`.** The UI only previews legal moves; reasons stay in `applyMove`. |
| Q7 | A5 threshold: 50 ms on an iPhone 16, measured how? | **In the dev build on the real phone (Q17 hosting), worst-case 7 from a seeded 1,000-game simulation, median of 5 runs.** |
