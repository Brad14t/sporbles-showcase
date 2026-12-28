# Rules Engine v1.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task (native build, chosen by Blake). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add elimination rolls, per-seat kill stats, richer kill events and turn-bar helpers to the engine, plus two pure modules outside it: the color fight and the collusion vote.

**Architecture:** The engine changes stay inside `applyMove`. `resolveBoard` stays rng-free and describes the kills. `applyMove` then rolls once per kill at a chance worked out once per card, and updates `state.stats`. Read-only helpers live in `src/engine/elimination.ts` and `src/engine/tracker.ts`. The color fight (`src/lobby/`) and collusion vote (`src/session/`) never import game state.

**Tech Stack:** TypeScript (strict) and Vitest, as pinned in `package.json`. No new packages.

**Spec:** `docs/specs/rules-engine-v1.0.md` (approved). Base spec: `docs/specs/rules-engine.md`. Rulebook: `docs/RULES.md` v1.0.

## Global Constraints
- No new packages, no UI code, no network code (spec §7.7).
- Every commit is green first: run `npm test` and `npm run typecheck` before each commit, and both must pass.
- Commits go on `main` with the exact message given in the task. No Co-Authored-By line. Never amend a pushed commit.
- Test titles start with their rule ID (`C-xxx` / `R-x.x`) before the first `: `. New test files go at the top level of `test/`, because the coverage gate doesn't recurse.
- Optional fields in State and events are `null`, never `undefined` (spec §2).
- New rng draws happen **only** inside `applyMove`, in the order given in spec §4. `resolveBoard`, `listLegalMoves`, `turnStatus` and the helpers draw nothing.
- Hit when `rng.next() < chance` (strictly less than). Type = `randomInt(rng, 6) + 1`, drawn only on a hit.
- `chance = 0.25 + 0.41 × min(1, totalHome ÷ (2n))`, from the state **before** the move (C-179).
- `src/lobby/colorFight.ts` imports only `../engine/rng`. `src/session/collusion.ts` imports nothing from `src/`. `src/engine/` never imports either.
- If a rule question comes up that the spec doesn't answer, stop and ask Blake. Don't decide it in code.

## Review Focus
1. **A kill on the winning move.** `applyMove` returns early when `checkWin` finds a winner. The roll and the stats must happen before that return. Test: E2 Step 1, `R-15.3: a winning 7 that kills still rolls and counts`.
2. **A roll exactly equal to the chance** must miss (strict `<`). Test: E1 Step 1, `C-178: a roll equal to the chance misses`.
3. **JSON round-trip.** `stats` and every kill-event field survive `JSON.parse(JSON.stringify(...))` unchanged, with no `undefined`. Tests: E2 and E3.
4. **Color fight with all 8 players on one color.** It must still settle, with 7 repickers and 7 colors left. Test: L1, `C-177: eight players on one color`.
5. **Bad lobby or vote input** (duplicate player IDs, an unknown color, a voter not in the game, a second vote by the same player) is refused or throws, and never corrupts state. Tests: L1 and S1.

---

## Seeded tests expected to change in E1

No existing test pins a seeded value **after a kill**, so no expected values should need a new baseline. What does change:

| Test | Why it changes | Expected result |
|---|---|---|
| `simulation-1of8` … `simulation-8of8` | The bot shares the game's rng, so every game plays differently after its first kill. The turn counts in the `SIM` report change. | Still passes (invariants, and every game ends under the cap) |
| `integration.test.ts` (seed 2026) | Any kill before round 2 shifts the stream | Still passes (its assertions are structural) |
| `seven.test.ts` (module-level `createSeededRng(1)` shared across tests) | The kill tests draw more numbers | Still passes (no assertion reads a drawn value) |
| `forward.test.ts:166`, `four.test.ts:64`, `seven.test.ts:39-41, 206` | Kill events gain fields (a shape change, not a seed change) | Unchanged, because `boardEvents` now projects kills to `{ type, marbleId }` |
| `starting.test.ts:38, 56` | Same shape change, but these tests read `r.events` directly | Edited to `boardEvents(r.events)` |

If any test in this table fails after E1 for another reason, **stop and report it**. Don't quietly re-baseline it. The E1 commit message lists the edited files.

---

### Task E1: Elimination roll (R-15.1, C-178, C-179)

**Files:**
- Create: `src/engine/elimination.ts`, `test/helpers/rng.ts`, `test/elimination.test.ts`
- Modify: `src/engine/types.ts` (kill event), `src/engine/apply.ts` (`resolveBoard` return type, `applyMove`), `test/helpers/events.ts`, `test/starting.test.ts:38,56`, `test/rule-coverage.test.ts`, `docs/plans/rules-v1.0-tasks.md` (tick E1)

**Interfaces:**
- Produces, in `types.ts`:
  ```ts
  export type EliminationType = 1 | 2 | 3 | 4 | 5 | 6;
  export interface KillEvent { type: 'kill'; marbleId: string; eliminated: boolean; eliminationType: EliminationType | null } // E3 adds fields
  // GameEvent: replace the old kill member with KillEvent
  ```
- Produces, in `elimination.ts`:
  - `progress(s: Pick<State, 'settings' | 'marbles'>): number`
  - `eliminationChance(s: Pick<State, 'settings' | 'marbles'>): number`
  - `rollKill(rng: Rng, chance: number): { eliminated: boolean; eliminationType: EliminationType | null }` (internal, not exported from `index.ts`)
- Produces, in `apply.ts`: `resolveBoard(s, move)` now returns `events: BoardEvent[]`, where `BoardEvent = { type: 'kill'; marbleId: string } | Extract<GameEvent, { type: 'enterHome' }>`. Its kills carry no roll, and `test/helpers/bot.ts` still only reads `.state`.
- Produces, in `test/helpers/rng.ts`: `scriptedRng(values: number[]): Rng & { calls: number }`. It returns the values in order and throws `scriptedRng: no values left` when they run out.
- Produces, in `test/helpers/events.ts`: `boardEvents(events): { type: 'kill' | 'enterHome'; marbleId: string }[]`. Kill events are projected to `{ type, marbleId }`.

- [ ] **Step 1: Write the failing tests** in `test/elimination.test.ts`. Write the helpers first (`scriptedRng`, `boardEvents` projection). In each `applyMove` scenario, seat 1 holds `'JOKER'` so the next turn settles without drawing rng.

```ts
it('R-15.1: chance = 25% + 41% × min(1, totalHome ÷ 2n), capped at 66%', () => {
  // [n, marbles in home, expected]
  for (const [n, home, want] of [[3,0,0.25],[3,3,0.455],[3,6,0.66],[4,1,0.30125],[4,8,0.66],[4,10,0.66],
                                 [6,6,0.455],[6,12,0.66],[8,4,0.3525],[8,16,0.66]] as const) {
    const s = /* scenario n: fill H1–H4 of seat 0, then seat 1, … until `home` marbles are home */;
    expect(eliminationChance(s)).toBeCloseTo(want, 10);
    expect(progress(s)).toBeCloseTo(Math.min(1, home / (2 * n)), 10);
  }
});
it('C-178: a hit eliminates and picks type randomInt(6)+1; the marbles end exactly as for a kill', () => {
  // n=4: m0-0 at 3 plays '5', lands on m1-0 at 8. Script [0.1, 0.5] → hit, type 4.
  // Same move with script [0.99] → eliminated false, eliminationType null.
  // Both: r.state.marbles equal; m1-0 in base, m0-0 at 8; rng.calls 2 and 1.
});
it('C-178: a roll equal to the chance misses', () => { /* script [0.25] at 0 home → eliminated false */ });
it('C-178: a move with no kill draws no rng', () => { /* scriptedRng([]) with a plain forward move → ok */ });
it('C-179: a 7 with three kills rolls once per kill at one chance', () => {
  // C-080 board: n=4, {0:[3],1:[5],2:[7],3:[10]}, hands {0:['7'],1:['JOKER']}, split m0-0:7.
  // Script [0.1, 0.5, 0.9, 0.2, 0.99] → kills m1-0 hit type 4, m2-0 miss, m3-0 hit type 6; calls 5.
});
it('C-179: the chance is worked out before any part, so a part that brings a marble home does not raise it', () => {
  // n=4, {0:[68,10,'H4'], 1:[12]}: chance before = 0.30125; after part 1 it would be 0.3525.
  // Parts [{m0-0,3,goHome:true},{m0-1,4}]: part 1 → H1, part 2 passes m1-0 at 12.
  // Script [0.33] → eliminated false (0.33 ≥ 0.30125). Recomputing would have hit.
});
it('C-178: the same seed gives the same events and state', () => { /* apply the C-080 move twice with createSeededRng(9); toEqual */ });
```

- [ ] **Step 2: Run** `npx vitest run test/elimination.test.ts`. Expected: FAIL (`elimination.ts` not found).

- [ ] **Step 3: Implement** `elimination.ts`. Then in `applyMove`, add `const chance = eliminationChance(s)` before `resolveBoard`, and map the board events in order, replacing each kill with `{ ...e, ...rollKill(rng, chance) }`. Leave `turn.last.kills` and the win check / `advanceTurn` order unchanged. Edit `starting.test.ts:38,56` to `expect(boardEvents(r.events)).toContainEqual(...)`.

- [ ] **Step 4: Update the coverage gate.** Remove `'C-178', 'C-179'` from `PENDING_ENGINE` and add `'R-15.1'` to `REQUIRED_R`.

- [ ] **Step 5: Run** `npm test` and `npm run typecheck`. Expected: all pass. Check every row of the seeded-tests table above.

- [ ] **Step 6: Tick E1** in `docs/plans/rules-v1.0-tasks.md`, then commit:
```bash
git add src/engine test docs/plans/rules-v1.0-tasks.md
git commit -m "E1: elimination roll on every kill (R-15.1, C-178, C-179)" -m "Kill events gain eliminated/eliminationType. boardEvents projects kills; starting.test.ts reads boardEvents. No seeded expected values changed."
```

---

### Task E2: Kills, eliminations and deaths per seat (R-15.3, C-186)

**Files:**
- Create: `src/engine/stats.ts`, `test/stats.test.ts`
- Modify: `src/engine/types.ts` (`SeatStats`, `State.stats`), `src/engine/setup.ts` (`setupGame` sets zeros, so `scenario` inherits them), `src/engine/apply.ts`, `test/rule-coverage.test.ts`, `docs/plans/rules-v1.0-tasks.md`

**Interfaces:**
- Consumes: E1's `KillEvent` (`marbleId`, `eliminated`).
- Produces: `export interface SeatStats { kills: number; eliminations: number; deaths: number }` and `State.stats: SeatStats[]` (index = seat).
- Produces: `countKills(stats: readonly SeatStats[], attackerSeat: number, kills: readonly { victimSeat: number; eliminated: boolean }[]): SeatStats[]`. It returns a new array and never mutates.

- [ ] **Step 1: Write the failing tests** in `test/stats.test.ts`:
```ts
it('R-15.3: every seat starts at 0 kills, 0 eliminations, 0 deaths', () => { /* newGame n=3..8 */ });
it('R-15.3: a kill adds a kill to the seat that played and a death to the victim’s owner', () => { /* miss script; stats[0].kills 1, stats[1].deaths 1, all else 0 */ });
it('C-186: an elimination counts as a kill, an elimination and a death', () => { /* hit script → {1,1,0} / {0,0,1} */ });
it('C-186: a 7 that kills twice adds two kills', () => {});
it('R-15.3: own-team kills count (Q3): a 7 moving a teammate’s marble over your own marble', () => {
  // n=4, teammateControl ON, {0:[12], 2:[10]}, hands {0:['7'],1:['JOKER']}, part m2-0:7 passes m0-0 at 12.
  // stats[0] = {kills:1, eliminations:0, deaths:1}; stats[2] unchanged.
});
it('R-15.3: a winning 7 that kills still rolls and counts', () => { /* last marble home in part 1, part 2 kills; phase 'over', stats updated, kill event has eliminated */ });
it('R-15.3: stats are public in every view and survive JSON', () => {
  // viewFor(s, seat) and viewFor(s, null) carry stats equal to s.stats; JSON round-trip toEqual.
});
```

- [ ] **Step 2: Run** `npx vitest run test/stats.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** Add `stats` to `State`, and make `setupGame` set zeros. In `applyMove`, after the rolls and **before** `checkWin`, set `stats: countKills(s.stats, seat, rolled kills mapped to { victimSeat: marbleById(s, id).owner, eliminated })`.

- [ ] **Step 4: Update the coverage gate.** Remove `'C-186'`, which empties `PENDING_ENGINE`. Delete the constant, its `it(...)` test and its doc comment. Drop `&& !PENDING_ENGINE.includes(id)` and "or PENDING_ENGINE" from the first test. Add `'R-15.3'` to `REQUIRED_R`.

- [ ] **Step 5: Run** `npm test` and `npm run typecheck`. Expected: all pass.

- [ ] **Step 6: Tick E2**, then commit with `git commit -m "E2: kills, eliminations and deaths per seat (R-15.3, C-186)"`.

---

### Task E3: Richer kill events (R-15.2 data, spec §2)

**Files:**
- Create: `test/kill-events.test.ts`
- Modify: `src/engine/types.ts` (`KillEvent`), `src/engine/apply.ts` (`stepEvents`, `resolveBoard`, `applyMove`), `docs/plans/rules-v1.0-tasks.md`

**Interfaces:**
- Produces, as the final shape (spec §2):
  ```ts
  export interface KillEvent {
    type: 'kill'; marbleId: string; victimSeat: number; attackerSeat: number; attackerMarbleId: string;
    index: number; attackerOnSpace: boolean; part: number | null;
    eliminated: boolean; eliminationType: EliminationType | null;
  }
  ```
- `BoardEvent`'s kill becomes `Omit<KillEvent, 'attackerSeat' | 'eliminated' | 'eliminationType'>`, and `applyMove` adds the three missing fields.
- `stepEvents(before, after, marbleId, kills, part: number | null)` does the following. `index` = the victim's track index in `before`. `attackerOnSpace` = the attacker's location in `after` is that same track index. `part` = the loop index for `split7` and `null` otherwise.
- E2's `countKills` call now reads `victimSeat` from the event directly.

- [ ] **Step 1: Write the failing tests** in `test/kill-events.test.ts`. Use exact `toEqual` objects and a miss script unless stated:
```ts
it('R-15.2: a forward landing kill carries every field', () => {
  // n=4, {0:[3],1:[8]}, '5': {type:'kill', marbleId:'m1-0', victimSeat:1, attackerSeat:0, attackerMarbleId:'m0-0',
  //  index:8, attackerOnSpace:true, part:null, eliminated:false, eliminationType:null}
});
it('R-15.2: a start kill is on the Starter Spot with the attacker on it', () => { /* m1-0 on 0, 'A' start → index 0, attackerOnSpace true */ });
it('R-15.2: a back-4 kill', () => { /* {0:[12],1:[8]}, '4' → index 8, attackerOnSpace true */ });
it('R-15.2: a 7 marks passed victims attackerOnSpace false and the landed one true, all part 0', () => { /* C-080 board: 5,7 false; 10 true */ });
it('R-15.2: a two-part 7 numbers its parts and keeps part order', () => {
  // {0:[3,20],1:[5],3:[24]}: parts m0-0:3 (passes 5 → part 0, false), m0-1:4 (lands 24 → part 1, true).
});
it('R-15.2: attackerSeat is the seat that played, even when the marble is a teammate’s', () => { /* control ON, attackerMarbleId 'm2-0', attackerSeat 0 */ });
it('R-15.2: within a part, kills come before enterHome', () => { /* boardEvents order */ });
it('R-15.2: kill events survive JSON unchanged', () => {});
```

- [ ] **Step 2: Run** `npx vitest run test/kill-events.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the interfaces above.

- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: all pass. No gate change: R-15.2 isn't in `REQUIRED_R`, per spec §6.

- [ ] **Step 5: Tick E3**, then commit with `git commit -m "E3: kill events carry attacker, victim, place, part and roll (R-15.2)"`.

### ⛳ Checkpoint: fresh review of E1–E3
- [ ] Dispatch one fresh reviewer (`superpowers:requesting-code-review`, most capable model) on the diff from the plan commit to HEAD. Focus:
  1. The **rng order** matches spec §4. There are no draws in `resolveBoard`, listing or helpers. The chance is computed once, before the move. Type is drawn only on a hit.
  2. The **events** have every field, in part order, `null` and not `undefined`.
  3. The **stats** are updated before the win return, and own-team kills count (Q3).
- [ ] Fix any findings with new commits (green first), then `git push origin main`.

---

### Task E4: UI helpers (R-5.3, R-15.1, DESIGN-SPEC §14.5)

**Files:**
- Create: `src/engine/tracker.ts`, `test/tracker.test.ts`
- Modify: `src/engine/index.ts` (export `progress`, `eliminationChance`, `turnOrder`, `nextRoundLeader`, `SeatStats`, `KillEvent`, `EliminationType`), `test/elimination.test.ts` (SeatView case), `docs/plans/rules-v1.0-tasks.md`

**Interfaces:**
- Produces, in `tracker.ts`:
  ```ts
  export interface TableView {
    settings: { playerCount: number }; phase: Phase; result: Winner | null;
    round: { dealer: number; folded: boolean[] }; turn: { seat: number };
    hands: readonly (readonly unknown[] | { count: number })[];
  } // both State and SeatView satisfy this
  export function turnOrder(s: TableView): { previous: number | null; current: number; next: number | null } | null;
  export function nextRoundLeader(s: TableView): number | null;
  ```
- `turnOrder` returns `null` unless `phase === 'play'`. A seat is "active" when it isn't folded and holds at least 1 card. `previous` and `next` are the nearest active seats counter-clockwise and clockwise from `current`, excluding it, or `null` if there are none (Q4).
- `nextRoundLeader` = `(dealer + 2) % n`, or `null` when `phase === 'over'`.

- [ ] **Step 1: Write the failing tests:**
```ts
it('R-5.3: first turn shows the dealer as previous and the next seat clockwise as next', () => { /* n=4 turn 0, all hold cards → {3,0,1} */ });
it('R-5.3: previous and next skip folded seats and seats with no cards', () => { /* fold seat 1, empty seat 3 → {previous:2, current:0, next:2} */ });
it('R-5.3: turnOrder is null outside the play phase', () => { /* phase 'pass' and 'over' */ });
it('R-5.3: the next round is led by the seat two clockwise from the dealer, for n = 3–8', () => {});
it('R-5.3: nextRoundLeader is null once the game is over', () => {});
it('R-5.3: helpers give the same answer on a SeatView as on the State', () => { /* turnOrder, nextRoundLeader on viewFor(s,1) and viewFor(s,null) */ });
// in elimination.test.ts:
it('R-15.1: progress and eliminationChance read the same from viewFor', () => {});
```

- [ ] **Step 2: Run** `npx vitest run test/tracker.test.ts test/elimination.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** `tracker.ts` and the `index.ts` exports. Hand count = `Array.isArray(h) ? h.length : h.count`.

- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: all pass. No gate change.

- [ ] **Step 5: Tick E4**, then commit with `git commit -m "E4: progress, eliminationChance, turnOrder, nextRoundLeader helpers (R-5.3, R-15.1)"`.

---

### Task E5: Simulation invariants (R-15.1, R-15.3, C-178)

**Files:**
- Modify: `test/helpers/simulate.ts`, `test/helpers/sim-matrix.ts`, `test/simulate-checks.test.ts`, `docs/plans/rules-v1.0-tasks.md`

**Interfaces:**
- `GameReport` gains `rolls: number; hits: number; expectedHits: number; variance: number`.
- `checkInvariants(prev, s)` adds these checks:
  - `stats.length === n`
  - every count is a non-negative integer
  - `eliminations ≤ kills` per seat
  - `Σkills === Σdeaths`
- New `checkKillStats(prev: State, next: State, events: GameEvent[]): void`: `next.stats` equals `prev.stats` plus the kill events (attacker +kill and +elimination if eliminated, victim +death).

- [ ] **Step 1: Write the failing tests** in `simulate-checks.test.ts`:
```ts
it('R-15.3: a state whose total kills differ from total deaths is caught', () => { /* expect(...).toThrow(/kills/) */ });
it('R-15.3: an elimination count above the kill count is caught', () => {});
it('R-15.3: stats that do not match the move’s kill events are caught', () => { /* checkKillStats throws */ });
```

- [ ] **Step 2: Run** `npx vitest run test/simulate-checks.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** In `playGame`, for a `move` action:
  - record `c = eliminationChance(s)` before the move
  - after the move, check `r.state.marbles` deep-equals `resolveBoard(s, move).state.marbles` (C-178: an elimination ends exactly like a kill)
  - call `checkKillStats`
  - for each kill event: `rolls++`, `hits += eliminated`, `expectedHits += c`, `variance += c(1−c)`

  In `runShard`, sum these over the shard and assert `Math.abs(hits − expectedHits) ≤ 4 · √variance` with the message `R-15.1: elimination rate`. The shard is seeded, so this is deterministic. Log the totals in the `SIM` report.

- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: all pass, including all 8 shards. Note the shard runtime compared with before. If it more than doubles, report it before committing.

- [ ] **Step 5: Tick E5**, then commit with `git commit -m "E5: simulation checks stats, kill-equivalent eliminations and the elimination rate"`.

---

### Task L1: Color fight (R-2.3, C-176, C-177)

**Files:**
- Create: `src/lobby/colorFight.ts`, `test/color-fight.test.ts`, `test/boundaries.test.ts`
- Modify: `test/rule-coverage.test.ts`, `docs/plans/rules-v1.0-tasks.md`

**Interfaces** (the spec §3 types, verbatim, plus):
- `findConflicts(players: readonly LobbyPlayer[]): { color: Color; playerIds: string[] }[]`. Ordered by `COLORS`, with IDs in input order.
- `runColorFight(players: readonly LobbyPlayer[], rng: Rng): FightResult`. It throws `RangeError` on a duplicate player ID or an unknown color.
- `availableColors(players: readonly LobbyPlayer[], mustRepick: readonly string[]): Color[]` lists the `COLORS` not held by any player outside `mustRepick`. This is how the spec's "keepers" argument is passed: everyone not repicking keeps their color.
- `interface FightDeck { cards: Rank[] }` with `type Rank = Draw['rank']`. `newFightDeck(rng): FightDeck` gives 2–10 × 4 = 36 cards, shuffled with `shuffle`. `drawCard(deck, rng): { rank: Rank; deck: FightDeck }` takes `cards[0]` and starts a fresh `newFightDeck(rng)` when the deck is empty.
- Algorithm (spec §4): for each conflict in `COLORS` order, use a fresh deck. Round 0 deals to every player in input order. While two or more players share the top rank, only they draw again in the same order. Keeper = the top. `mustRepick` = the others in input order.

- [ ] **Step 1: Write the failing tests:**
```ts
it('R-2.3: the eight colors, in rulebook order', () => {});
it('R-2.3: no shared color → no fights and nobody repicks', () => {});
it('C-176: two players share a color → the higher card keeps it, the other repicks', () => { /* keeper's last-round rank > other's */ });
it('C-176: a tie for the top redraws only the tied players', () => {
  // search seeds 1..1000 for the first fight whose rounds[0] has a tied top; expect found,
  // rounds[1] holds exactly the tied ids, in input order.
});
it('C-177: three players share a color → the rest repick in draw order', () => {});
it('C-177: eight players on one color settle with 7 repickers and 7 colors free', () => {});
it('C-177: several shared colors settle in COLORS order', () => {});
it('C-176: the same seed gives the same result', () => {});
it('C-176: drawing a 37th card starts a fresh deck', () => { /* drawCard 37 times; every rank in 2..10 */ });
it('C-176: availableColors excludes colors still held, including the keeper’s', () => {});
it('C-176: duplicate player ids or an unknown color throw RangeError', () => {});
```
In `test/boundaries.test.ts`, read every `.ts` under `src/engine`, `src/lobby` and `src/session` (if it exists), collect `from '…'` specifiers, and check:
```ts
it('spec v1.0 §5: the engine imports nothing from lobby or session', () => {});
it('spec v1.0 §5: the lobby imports only ../engine/rng', () => {});
```

- [ ] **Step 2: Run** `npx vitest run test/color-fight.test.ts test/boundaries.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** `src/lobby/colorFight.ts`.

- [ ] **Step 4: Update the coverage gate.** Remove `'C-176', 'C-177'` and their comment from `DEFERRED`, and add `'R-2.3'` to `REQUIRED_R`.

- [ ] **Step 5: Run** `npm test` and `npm run typecheck`. Expected: all pass.

- [ ] **Step 6: Tick L1**, then commit with `git commit -m "L1: color fight as a pure lobby module (R-2.3, C-176, C-177)"`.

---

### Task S1: Collusion vote (R-15.4, C-182, C-183)

**Files:**
- Create: `src/session/collusion.ts`, `test/collusion.test.ts`
- Modify: `test/boundaries.test.ts`, `test/rule-coverage.test.ts`, `docs/plans/rules-v1.0-tasks.md`

**Interfaces:** spec §3 S1, verbatim. `VOTE_MS = 20_000`. Every function returns `{ ok: true; cs } | { ok: false; reason }`, except `newCollusion()`, which returns `CollusionState`, and `settle`, which returns `{ cs; outcome: 'passed' | 'failed' | null }`. Inputs are never mutated.
- `settle` rules:
  - `yes > players.length / 2` → passed.
  - `yes + (players not yet voted) ≤ players.length / 2` → failed.
  - `now ≥ deadline` → failed.
  - Anything else → `null`.
  - Both passed and failed clear `vote`.

- [ ] **Step 1: Write the failing tests:**
```ts
it('R-15.4: the starter votes yes automatically; any number of players can be accused; the accused can vote', () => {});
it('C-182: a second vote by the same player in the same round is refused', () => {});
it('C-182: after onRound(next round) the same player may start again', () => {});
it('C-182: a start refused because a vote is open does not use up the once-per-round (Q7)', () => {});
it('C-183: 4 players — 2 yes fails, 3 yes passes', () => {});
it('C-183: players who never vote count against; the deadline fails the vote', () => { /* settle at now = deadline */ });
it('C-183: settles early once the result is certain (Q6)', () => { /* 4 players: 3 no → failed before deadline */ });
it('C-183: a vote after the deadline, a second vote, or a voter not in the game is refused', () => {});
it('R-15.4: startVote refuses an empty accused list or an accused player not in the game', () => {});
it('R-15.4: state survives JSON unchanged', () => {});
```
Add to `boundaries.test.ts`: `it('spec v1.0 §5: the session module imports nothing from src', () => {})`.

- [ ] **Step 2: Run** `npx vitest run test/collusion.test.ts test/boundaries.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** `src/session/collusion.ts`.

- [ ] **Step 4: Update the coverage gate.** Remove `'C-182', 'C-183'` and their comment from `DEFERRED`, and add `'R-15.4'` to `REQUIRED_R`. `DEFERRED` should now equal spec §7.2: C-160, C-164, C-166, C-168–C-173, C-180, C-181, C-184, C-185, C-187.

- [ ] **Step 5: Run** `npm test` and `npm run typecheck`. Expected: all pass.

- [ ] **Step 6: Tick S1**, then commit with `git commit -m "S1: collusion vote as a pure session module (R-15.4, C-182, C-183)"`.

### ⛳ Final review: whole branch
- [ ] Dispatch one fresh reviewer (`superpowers:requesting-code-review`, most capable model) on everything from the plan commit to HEAD, against `docs/specs/rules-engine-v1.0.md` §1–§8 and this plan's Review Focus.
- [ ] Fix any findings with new commits (green first), then `git push origin main`.
- [ ] Report to Blake: the commits, the test count, the simulation totals (rolls, hits, expected), and any spec questions that came up.
