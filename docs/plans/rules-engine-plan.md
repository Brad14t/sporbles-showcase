# Rules Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (**native** execution, chosen by the project owner), stopping at each **Review checkpoint** below. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Phase 2 Tock rules engine: a pure TypeScript core that enforces `docs/RULES.md` v0.9, including per-seat views with hidden information. No multiplayer framework; that's chosen in a Phase 4 spec.

**Architecture:**
- `src/engine/` holds pure, deterministic functions over a JSON-serialisable `State`. Randomness comes in through an `Rng` argument.
- `viewFor(state, seat)` produces what one seat may see. Phase 4 will wrap the core in whichever multiplayer framework its spec picks.
- Tests live in `test/`, one file per spec §6 row. Each test name starts with its rule ID.

**Tech Stack:** Node 26, npm, TypeScript 7.0.2, Vitest 5.1.0 (+ Vite 8.3.8 peer). No runtime dependencies.

**Spec:** `docs/specs/rules-engine.md` (approved; no framework in Phase 2). **Rulebook:** `docs/RULES.md` v0.9.

## Global Constraints
- Each test title starts with a rule ID, e.g. `C-042: …` or `R-2.2: …`. Code comments cite IDs where a rule is applied.
- Test-first: every task writes its failing tests before the code.
- TypeScript `strict: true` and `noUncheckedIndexedAccess: true`, with zero type errors.
- `src/engine/**` has no package imports (only relative imports) and never calls `Math.random`. All randomness goes through `Rng`.
- `State` is plain JSON: no classes, Maps or functions. Core functions never mutate their input; they return new state.
- Seat 1 = index 0. Starter = `18s`. Home Entry = `(18s−2) mod 18n`. All track maths is `mod 18n`.
- Same-colour rules are checked by marble **owner**. Colours aren't stored.
- No packages beyond the Task 1 list.
- One commit per task, then push. No Co-Authored-By lines. Never amend or force-push.
- Done check for every task: `npm test` and `npm run typecheck` both pass.

## Review Focus
1. **Wraparound at track index 0** (Seat 1's arm): moves, 4s and 7s that cross 0 must work for every n. Owned by Task 5 (test `R-2.2: forward and backward moves wrap across index 0 for n=3..8`).
2. **Bad or stale moves** (card not in hand, wrong seat, folded seat, pass-phase move, game over) must be rejected with no state change. Owned by Task 14 (test `R-6.4.4: applyMove rejects off-turn, unknown-card, folded-seat and post-game moves unchanged`).
3. **7-split blow-up on a crowded board:** listing moves must stay fast with no duplicates. Owned by Task 10 (test `R-10.7.2: crowded 8-player board lists 7 splits in <300 ms with no duplicate moves`).
4. **Duplicate cards across 2 decks** (two A♠): card IDs stay unique and are conserved through reshuffles. Owned by Task 4 (test `R-5.2: card ids stay unique and the total stays 54×decks across 3 reshuffles`).
5. **Deck order or hidden cards leaking through a view:** a stray field (`drawPile`, `foldedPile`, another hand, `turn.last` of a pass) must not carry a hidden card ID. Owned by Task 16 (test `R-5.4: no hidden card id appears anywhere in viewFor output`).

---

## Steps for every task
- [ ] Write the task's "Tests first" tests.
- [ ] Run them. They must fail for the expected reason (missing function or wrong result), not because of a typo.
- [ ] Implement the "Produces" signatures and nothing beyond them.
- [ ] Run `npm test` and `npm run typecheck`. Both must pass with no skipped tests.
- [ ] Commit with the task's message and push.

## Review checkpoints
After the tasks below, stop and get a **fresh reviewer**: a new agent with no context from the build, given this plan, the spec, RULES.md and `git diff <checkpoint-base>..HEAD`. Its job is to check the rules logic against the rule IDs and look for missing cases.
- Fix the findings it confirms, in a new commit, before the next task starts.
- Report the review result to the project owner at each checkpoint.

| Checkpoint | After task | Diff range | Focus |
|---|---|---|---|
| A: track movement | 5 | Tasks 1–5 | `walk` counting, Blockers, wraparound, kill reporting |
| B: the 7 | 10 | Tasks 6–10 | Split search, walls, kills between parts, performance |
| C: control | 12 | Tasks 11–12 | Home entry, `HOME_LOCK`, control changes mid-7, teammate starts |
| D: turn flow | 14 | Tasks 13–14 | Pass routing, auto-fold vs discard, timeouts, round end |

A final whole-branch review follows Task 18.

## Progress
- [ ] 1 Scaffold
- [ ] 2 Board
- [ ] 3 Types, RNG, setup
- [ ] 4 Deck and deal
- [ ] 5 Track walking
- [ ] **Checkpoint A review**
- [ ] 6 Starts and Joker
- [ ] 7 Forward cards
- [ ] 8 Four
- [ ] 9 Jack
- [ ] 10 Seven
- [ ] **Checkpoint B review**
- [ ] 11 Home
- [ ] 12 Control
- [ ] **Checkpoint C review**
- [ ] 13 Pass
- [ ] 14 Turn flow
- [ ] **Checkpoint D review**
- [ ] 15 Win
- [ ] 16 viewFor
- [ ] 17 Simulation
- [ ] 18 Coverage gate
- [ ] **Final whole-branch review**

---

## File map
| File | Responsibility | Task |
|---|---|---|
| `package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore` | Toolchain | 1 |
| `src/engine/board.ts` | `createBoard`, hole roles | 2 |
| `src/engine/types.ts` | All shared types | 3 (extended later) |
| `src/engine/rng.ts` | `Rng`, `createSeededRng`, `shuffle` | 3 |
| `src/engine/setup.ts` | Mode validation, teams, `setupGame` | 3 |
| `src/engine/deck.ts` | Deck creation, `startRound` (rotate, reshuffle, deal) | 4 |
| `src/engine/query.ts` | `marbleAt`, `isBlocker`, `marbleById` | 5 |
| `src/engine/walk.ts` | Path tracing on track and home lane | 5, 11 |
| `src/engine/control.ts` | `controllableMarbles`, `canStartOwner` | 5 (own only), 12 |
| `src/engine/legal.ts` | `listLegalMoves` | 6–12 |
| `src/engine/apply.ts` | `applyMove` | 6–15 |
| `src/engine/pass.ts` | `passTarget`, `submitPass`, `resolvePasses` | 13 |
| `src/engine/turn.ts` | `turnStatus`, `beginTurn`, `discard`, `timeout` | 14 |
| `src/engine/win.ts` | `checkWin` | 15 |
| `src/engine/view.ts` | `viewFor` | 16 |
| `src/engine/index.ts` | Public exports | 16 |
| `test/helpers/scenario.ts` | Scenario builder | 5 |
| `test/*.test.ts` | Names from spec §6 | per task |

---

### Task 1: Project scaffold
**Goal:** An empty TypeScript project where `npm test` and `npm run typecheck` run.
**Install, needs your approval first.** All versions are exact (`--save-exact`):

| Package | Version | Kind | Released | Why |
|---|---|---|---|---|
| `typescript` | 7.0.2 | dev | 2026-07-08 | Current stable (native compiler) |
| `vitest` | 5.1.0 | dev | 2026-11-02 | Test runner |
| `vite` | 8.3.8 | dev | 2026-11-11 | Required peer of Vitest 5 |
| `@types/node` | 26.6.6 | dev | 2026-10-28 | Node 26 types (tests read files) |

```bash
npm install --save-dev --save-exact typescript@7.0.2 vitest@5.1.0 vite@8.3.8 @types/node@26.6.6
```
**Files:**
- `package.json`: `"private": true`, `"type": "module"`, `"engines": {"node": ">=22.12"}`. Scripts:
  - `test`: `vitest run`
  - `test:watch`: `vitest`
  - `typecheck`: `tsc --noEmit`
- `tsconfig.json`: target ES2022, module ESNext, moduleResolution Bundler, `strict`, `noUncheckedIndexedAccess`, `noEmit`, `skipLibCheck`, `types: ["node"]`, include `src`, `test`.
- `vitest.config.ts`: `test.include: ['test/**/*.test.ts']`.
- `.gitignore`: add `node_modules/`.
- `test/smoke.test.ts`.

**Tests first:** `toolchain: vitest runs a TypeScript test`, which asserts `expect(1 + 1).toBe(2)`. It's a placeholder, deleted in Task 2.
**Done check:**
- `npm test` shows 1 passing test.
- `npm run typecheck` exits 0.
- `npm ls --depth=0` shows exactly the 4 packages, all under `devDependencies`. `dependencies` is absent.

**Commit:** `Add TypeScript and Vitest scaffold`

### Task 2: Board generation
**Goal:** `createBoard(n)` for n = 3–8 (spec §5).
**Files:** create `src/engine/board.ts` and `test/board.test.ts`; delete `test/smoke.test.ts`.
**Produces:**
```ts
type HoleRole = 'column-in' | 'end-row' | 'column-out' | 'junction';
interface Board { n: number; trackLength: number; starter: number[]; homeEntry: number[]; roles: { index: number; seat: number; role: HoleRole }[] }
function createBoard(n: number): Board            // throws RangeError unless 3 ≤ n ≤ 8
function trackIndex(board: Board, i: number): number  // ((i % L) + L) % L
```
**Tests first:**
- `R-2.1: track length is 18n for n=3..8` (54, 72, 90, 108, 126, 144)
- `R-2.2: seat s starter is 18s and home entry is 18s−2 mod 18n`. Seat 0's home entry is `18n−2`.
- `R-2.2: home entry is 18n−2 spaces forward from own starter`
- `R-2.1: each seat has 6 column-in, 5 end-row, 6 column-out, 1 junction`. The end row is `18s−4…18s`, with the home entry in the middle and the starter last.
- `R-2.1: createBoard rejects n<3 and n>8`

**Done check:** global. **Commit:** `Add board generation (R-2.1, R-2.2)`

### Task 3: Core types, RNG and setup
**Goal:** `setupGame` creates a valid round-0 state: marbles in base and a random dealer. The first deal comes in Task 4.
**Files:** create `src/engine/types.ts`, `src/engine/rng.ts`, `src/engine/setup.ts`, `test/setup.test.ts`, `test/rng.test.ts`.
**Produces (`types.ts`)**, used by every later task:
```ts
type Mode = 'FFA' | '2v2' | '2v2v2' | '3v3';
interface Settings { playerCount: number; mode: Mode; teammateControl: boolean; homeLock: boolean; openHands: boolean; turnTimerSeconds: number | null }
type Location = { kind: 'base' } | { kind: 'track'; index: number } | { kind: 'home'; slot: 1 | 2 | 3 | 4 };
interface Marble { id: string; owner: number; loc: Location }          // id = `m${seat}-${k}`, k 0..3
type Rank = 'A'|'2'|'3'|'4'|'5'|'6'|'7'|'8'|'9'|'10'|'J'|'Q'|'K'|'JOKER';
interface Card { id: string; rank: Rank; suit: 'S'|'H'|'D'|'C'|null; deck: number } // id = `${deck}-${rank}${suit ?? ''}` (+ `-1`/`-2` for jokers)
type Phase = 'pass' | 'play' | 'over';
interface RoundState { number: number; dealer: number; leader: number; handSize: 4 | 5; folded: boolean[]; passes: (string | null)[] }
interface State { settings: Settings; board: Board; team: (number | null)[]; marbles: Marble[]; drawPile: Card[]; hands: Card[][]; played: Card[]; foldedPile: Card[]; phase: Phase; round: RoundState; turn: { seat: number; number: number; last: ResolvedMove | null }; result: Winner | null }
type Winner = { kind: 'seat'; seat: number } | { kind: 'team'; team: number; seats: number[] };
type Result = { ok: true; state: State; events: GameEvent[] } | { ok: false; reason: string };
type GameEvent = { type: 'kill'; marbleId: string } | { type: 'enterHome'; marbleId: string } | { type: 'fold'; seat: number } | { type: 'reshuffle' } | { type: 'roundStart'; number: number };
// Move and ResolvedMove are added in Task 6
```
**Produces (`rng.ts`, `setup.ts`):**
```ts
interface Rng { next(): number }                 // [0,1)
function createSeededRng(seed: number): Rng      // mulberry32
function shuffle<T>(items: readonly T[], rng: Rng): T[]   // Fisher–Yates, returns a copy
const MODES_BY_COUNT: Record<number, Mode[]>     // R-3.1
function teamsFor(mode: Mode, n: number): (number | null)[]   // R-3.2, team ids 0..k−1
function setupGame(settings: Settings, rng: Rng): State       // throws on an invalid count/mode
```
**Tests first:**
- `R-3.1: allowed modes per player count`. 3/5/7/8 → FFA only. 4 → 2v2. 6 → 2v2v2, 3v3, FFA. Anything else throws.
- `R-3.2: 2v2 teams seats 0&2 / 1&3; 2v2v2 0&3,1&4,2&5; 3v3 0,2,4 / 1,3,5; FFA all null`
- `R-4.1: all 4n marbles start in base`
- `R-4.2: first dealer comes from rng`. Seeds map to different dealers, and the same seed gives the same dealer.
- `R-4.3: leader is dealer+1 mod n`
- `rng: same seed gives same sequence; shuffle keeps every item`

**Commit:** `Add core types, seeded RNG and game setup (R-3.1, R-3.2, R-4.x)`

### Task 4: Deck, deal and reshuffle
**Goal:** `startRound` rotates the dealer, reshuffles when needed and deals.
**Files:** create `src/engine/deck.ts`, `test/deal.test.ts`; modify `setup.ts`, so that `setupGame` ends by calling `startRound`.
**Produces:**
```ts
function decksFor(n: number): 1 | 2                 // R-5.1: 3,4,6 → 1; 5,7,8 → 2
function createDeck(decks: number): Card[]          // 54 per deck
function startRound(state: State, rng: Rng): Result // round.number++, rotate dealer (not on round 1), leader = dealer+1,
                                                    // reshuffle all piles if drawPile < 4n, deal 5 right after a reshuffle else 4,
                                                    // phase = team mode ? 'pass' : 'play', turn.seat = leader, folded all false
```
**Tests first:**
- `R-5.1: hand pattern per deck cycle matches the table for n=3..8`. Run startRound repeatedly, emptying hands into `played`, and record the hand sizes until the second reshuffle. Expect 3 → 5-4-4-4, 4 → 5-4-4, 5 → 5-4-4-4-4, 6 → 5-4, 7 → 5-4-4, 8 → 5-4-4.
- `R-5.1: decks per player count`
- `R-5.2 / C-167: reshuffle takes in played, folded and leftover cards and restarts at 5`
- `R-5.2: card ids stay unique and the total stays 54×decks across 3 reshuffles` (Review Focus 4)
- `R-5.3: dealer moves one seat clockwise each round; leader is dealer's left`
- `R-6.2.6: FFA rounds start in play phase; team modes start in pass phase`

**Commit:** `Add deck, dealing and reshuffle (R-5.1–R-5.3, C-167)`

### Task 5: Scenario builder, queries and track walking
**Goal:** A tracing primitive for track movement (no home lane yet), plus the test scenario builder.
**Files:** create `test/helpers/scenario.ts`, `test/scenario.test.ts`, `src/engine/query.ts`, `src/engine/walk.ts`, `src/engine/control.ts`, `test/forward.test.ts` (the movement part).
**Produces:**
```ts
// test helper
function scenario(spec: {
  n: number; mode?: Mode; settings?: Partial<Settings>;
  marbles?: Record<number, Array<'base' | number | 'H1' | 'H2' | 'H3' | 'H4'>>;  // up to 4 per seat, rest in base
  hands?: Record<number, string[]>;          // ranks, e.g. ['A','7','JOKER']
  turn?: number; phase?: Phase; seed?: number;
}): State
// query.ts
function marbleById(s: State, id: string): Marble
function marbleAt(s: State, trackIndex: number): Marble | undefined
function isBlocker(s: State, m: Marble): boolean          // R-8.1/8.2: on own starter, however it got there
// walk.ts
type WalkMode = 'normal' | 'seven';
type Walk = { ok: true; end: Location; passed: string[]; landedOn: string | null } | { ok: false; reason: string };
function walk(s: State, marbleId: string, steps: number, dir: 'fwd' | 'back', mode: WalkMode): Walk
// control.ts (own marbles only until Task 12)
function controllableMarbles(s: State, seat: number): Marble[]
```
Walk rules for this task:
- Count from the next space (R-7.2).
- Passing or landing on any Blocker is illegal (R-7.5, R-8.1).
- Landing on the moving player's own marble is illegal (R-7.6).
- `seven` mode: passing or landing on a same-owner marble is illegal (R-10.7.4).
- Only a marble on the track can walk.

**Tests first:**
- `scenario: places marbles and hands by seat`
- `R-7.2: a move of N ends exactly N spaces away`
- `C-040: passing a non-Blocker marble is allowed`
- `C-043: passing or landing on any Blocker, own included, is illegal` (forward and back)
- `C-042: landing on own marble is illegal`
- `C-041: landing on an opponent reports landedOn`
- `R-8.6: a marble on another player's starter is not a Blocker`
- `C-048: passing another player's home entry stays on the track`
- `C-049: landing exactly on own home entry stays on the track`
- `C-050: lapping onto own empty starter makes it a Blocker`, via `isBlocker`
- `R-2.2: forward and backward moves wrap across index 0 for n=3..8` (Review Focus 1)

**Commit:** `Add scenario builder and track walking (R-7.x, R-8.1, R-8.2, R-8.6)`
**⏸ Checkpoint A:** fresh-reviewer review of Tasks 1–5 before Task 6.

### Task 6: Move model, starts and the Joker
**Goal:** `listLegalMoves` and `applyMove` exist. A, K and Joker can start a marble, and the Joker can do nothing. Own marbles only.
**Files:** modify `types.ts`; create `src/engine/legal.ts`, `src/engine/apply.ts`, `test/starting.test.ts`, `test/cards.test.ts`.
**Produces:**
```ts
type Move =
  | { type: 'start'; cardId: string; marbleId: string }
  | { type: 'forward'; cardId: string; marbleId: string; steps: number; goHome?: boolean }
  | { type: 'back4'; cardId: string; marbleId: string }
  | { type: 'switch'; cardId: string; marbleId: string; targetId: string }
  | { type: 'split7'; cardId: string; parts: { marbleId: string; steps: number; goHome?: boolean }[] }
  | { type: 'jokerNothing'; cardId: string };
interface ResolvedMove { seat: number; move: Move; kills: string[] }
function listLegalMoves(s: State, seat: number): Move[]     // one entry per card id × option
function applyMove(s: State, seat: number, move: Move): Result
// apply: reject unless the move deep-equals an entry of listLegalMoves (R-6.4.4); card hand → played;
// resolve the move; set turn.last. Turn advancing is added in Task 14, the win check in Task 15.
```
**Tests first:**
- `C-020: starter on an empty own spot places a Blocker`
- `C-021: own marble on spot makes start illegal`
- `C-022: an opponent on your spot is killed by starting`
- `R-10.1: Joker offers start and do-nothing (FFA: own marbles only)`
- `R-10.1: do-nothing moves the Joker to played and nothing else`
- `R-10.2: Ace offers start` and `R-10.3: King offers start` (the forward options come in Task 7)
- `R-6.4.4: applyMove rejects a move not in listLegalMoves`

**Commit:** `Add move model, starting and Joker (R-8.7, R-10.1–10.3, C-020–C-022)`

### Task 7: Forward cards
**Goal:** A 1 (Ace), 2, 3, 5, 6, 8, 9, 10, J 11, Q 12 and K 13 move forward on the track and kill what they land on.
**Files:** modify `legal.ts`, `apply.ts`, `test/forward.test.ts`, `test/cards.test.ts`.
**Tests first:**
- `R-10.8: 2,3,5,6,8,9,10 move forward by face value`
- `R-10.2: Ace forward 1`, `R-10.3: King forward 13`, `R-10.4: Queen forward 12`, `R-10.5: Jack forward 11`
- `R-7.3: a card's full value must be used`
- `C-041: landing on an opponent or teammate kills it`. The killed marble goes to `base` (R-7.7) and the event is emitted.
- `C-021: with own marble on spot, A/K are still offered as 1/13`
- `C-051: if the only legal move kills a teammate, it is the only move offered`
- `R-6.4.2: listLegalMoves never offers a pass when any move exists`

**Commit:** `Add forward cards (R-10.2–10.5, R-10.8, C-041, C-051)`

### Task 8: The Four
**Files:** modify `legal.ts`, `apply.ts`; create `test/four.test.ts`.
**Tests first:**
- `C-060: 4 on own Blocker moves it back 4`
- `C-061: 4 crossing own home entry stays on track`
- `C-062: 4 onto own empty starter makes a Blocker`
- `C-063: 4 never offered for marbles in base or home` (the "into home" case is checked again in Task 11)
- `C-064: 4 passing or landing on any Blocker is illegal`
- `C-065: 4 landing on opponent or teammate kills only that marble`
- `C-066: 4 landing on own marble is illegal`
- `C-067: if a 4 behind a Blocker is the only legal move, it is the only move offered`
- `C-068: HOME_LOCK ON, 4 may cross own home entry`

**Commit:** `Add the Four (R-10.6, C-060–C-068)`

### Task 9: The Jack switch
**Files:** modify `legal.ts`, `apply.ts`; create `test/jack.test.ts`.
**Rule:** the source is a controllable marble on the track. The target is any other track marble, but not a Blocker the player doesn't control (R-8.5). A switch kills nothing and ignores Blockers between the two marbles.
**Tests first:**
- `C-100: Jack offers both 11 and switch`
- `C-101: switch with any allowed track marble`
- `C-102: switch your own Blocker`
- `C-103: switching an opponent's Blocker is illegal`
- `C-104: base and home marbles cannot be switched`
- `C-105: switch two of your own marbles`
- `C-106: no switch and no 11 means the Jack offers no move`
- `C-107: a switch onto your starter leaves the other marble unprotected`, and `R-8.2: a switch onto its own starter makes a Blocker`

**Commit:** `Add Jack switch (R-10.5, R-8.5, C-100–C-107)`

### Task 10: The Seven
**Goal:** Ordered splits across 1–3 marbles, each part ≥1, at most one part per marble, all 7 used, applied one part at a time.
**Files:** modify `legal.ts`, `apply.ts`; create `test/seven.test.ts`.
**Algorithm** (choice left open by the spec):
- Depth-first search over ordered parts.
- At each depth, pick an unused controllable marble and a step count from 1 to the remaining count.
- `walk(…, 'seven')` runs on the state *after* the earlier parts, so kills open up spaces (R-10.7.7).
- Emit a split only when the remaining count reaches exactly 0.
- Dedupe moves by deep equality.

**Tests first:**
- `C-080: a 7 kills every opponent or teammate it passes or lands on`
- `C-081: a 7 part cannot pass a same-owner marble (wall)`
- `C-082: a 7 part cannot pass a Blocker`
- `C-083: no way to use all 7 means no 7 move`
- `C-084: part 1 kills, part 2 moves through the emptied space`
- `C-085: no split uses 4 marbles`
- `C-092: no split has two parts on one marble`
- `R-10.7.2: crowded 8-player board lists 7 splits in <300 ms with no duplicate moves` (Review Focus 3)
- C-086, C-089 (home) come in Task 11. C-088, C-090, C-091 (teammates) come in Task 12. C-087 and C-093 (win) come in Task 15.

**Commit:** `Add the Seven (R-10.7, C-080–C-085, C-092)`
**⏸ Checkpoint B:** fresh-reviewer review of Tasks 6–10 before Task 11.

### Task 11: Home lane and HOME_LOCK
**Goal:** Forward moves and 7 parts can enter home, and marbles in home move deeper. The `goHome` choice is offered where it applies.
**Files:** modify `walk.ts`, `legal.ts`, `apply.ts`; create `test/home.test.ts`; add cases to `forward.test.ts`, `seven.test.ts`, `four.test.ts`, `app.test.ts`.
**Rule:**
- A forward walk that reaches its own home entry with k > 0 steps left can go to H(k) when k ≤ 4 and no home marble is passed or landed on (C-052).
- With `HOME_LOCK` OFF, the move is listed twice: `goHome: true` and `goHome: false`. A move that would overshoot only continues along the track.
- With `HOME_LOCK` ON, only the home option exists, and an overshoot is illegal.
- The home entry is decided by position only (R-7.9).

**Tests first:**
- `C-044: exact fit, HOME_LOCK OFF, offers go-in and keep-going`
- `C-052: fit means any empty home space, not only the deepest`
- `C-045: overshoot with HOME_LOCK OFF keeps going around`
- `C-046: overshoot with HOME_LOCK ON is illegal`
- `C-047: cannot pass a marble in own home`
- `R-11.1 / R-11.5: H1..H4 are entry+1..+4; moving deeper needs an exact count`
- `R-11.2 / R-11.4: home marbles are never moved back, switched or killed`
- `R-7.9: a marble behind its home entry after a 4 can enter home next turn`
- `C-063: a 4 never enters home`
- `C-086: 7 parts move home marbles without passing each other`
- `C-089: a 7 part overshooting home keeps going (OFF) or is illegal (ON)`
- `C-162: A, K, J, Joker, 7 splits and the home fit are each listed as separate options` (in `app.test.ts`)

**Commit:** `Add home lane and HOME_LOCK (R-7.8, R-7.9, R-11.x, C-044–C-047, C-052, C-055, C-056)`

### Task 12: Control and teammates
**Goal:** Full `controllableMarbles` and teammate starting.
**Files:** modify `control.ts`, `legal.ts`, `apply.ts`; create `test/control.test.ts`, `test/late-game.test.ts`; add cases to `starting.test.ts` and `seven.test.ts`.
**Produces:**
```ts
function allHome(s: State, seat: number): boolean                  // R-9.5
function controllableMarbles(s: State, seat: number): Marble[]     // own + teammates' when TEAMMATE_CONTROL or allHome (R-9.1, R-9.3, R-9.4)
function canStartOwner(s: State, seat: number, rank: Rank, owner: number): boolean   // R-9.2, C-023–C-025
```
In a split, control is re-evaluated after each part (R-10.7.8).

**Tests first:**
- `R-9.6: FFA controls only own marbles`
- `R-9.1: control ON includes teammates`
- `C-023: Joker starts a teammate (control OFF)`
- `C-024: A/K cannot start a teammate (control OFF, not all home)`
- `C-025: A/K/Joker start a teammate (control ON or all home)`
- `C-026: a teammate start goes to the teammate's spot; illegal if the teammate's own marble is there; anything else is killed`
- `C-088: after a part brings your last marble home (control OFF), the rest may move a teammate`
- `C-090: a 7 on a teammate's marble kills your marble it passes`
- `C-091: a 7 on a teammate's marble is walled by that teammate's other marbles`
- `C-053: a normal card (and a 4) moving a teammate's marble onto your marble kills it`
- `C-054: a normal card (and a 4) moving a teammate's marble onto another of that teammate's marbles is illegal`
- `C-140: 4th marble home mid-round, from then on you play on teammates`
- `C-141: 3v3 all home, either teammate`
- `C-142: 3v3 two finished, both play on the last teammate`
- `C-143: all home, control OFF, A/K starts a teammate's marble`
- `C-144: a teammate switches your Blocker only with control ON or all home`

**Commit:** `Add teammate control (R-9.x, C-023–C-026, C-053, C-054, C-088, C-090, C-091, C-140–C-144)`
**⏸ Checkpoint C:** fresh-reviewer review of Tasks 11–12 before Task 13.

### Task 13: Pass phase
**Files:** create `src/engine/pass.ts`, `test/pass.test.ts`.
**Produces:**
```ts
function passTarget(s: State, seat: number): number                  // R-6.2.2; 3v3 odd round → next teammate clockwise, even → counter-clockwise (C-013)
function submitPass(s: State, seat: number, cardId: string): Result  // records the hidden pick; may change it until all have locked in
function resolvePasses(s: State): Result                             // requires all picks; moves the cards together; phase → 'play'
```
**Tests first:**
- `R-6.2.2: 2v2 and 2v2v2 partners swap`
- `R-6.2.2 / C-013: 3v3 direction follows the game round number, unaffected by reshuffles`
- `R-6.2.1: no card moves until every seat has picked`
- `R-6.2.3: passing your only starter is allowed`
- `R-6.2.4: a seat with all marbles home still passes and receives`
- `R-6.2.5: there is a pass phase every round in team modes`
- `R-6.2.6: submitPass is rejected in FFA`

**Commit:** `Add pass phase (R-6.2, C-013)`

### Task 14: Turn flow: fold, discard, timeout, round end
**Files:** create `src/engine/turn.ts`, `test/pass-fold.test.ts`, `test/round.test.ts`; modify `apply.ts` so a successful move calls `advanceTurn`; add cases to `app.test.ts`.
**Produces:**
```ts
function turnStatus(s: State, seat: number): 'play' | 'discard' | 'fold'   // spec §4 rule
function beginTurn(s: State, rng: Rng): Result   // from turn.seat: skip folded or empty seats, auto-fold (never a player action), next round when all hands are empty
function advanceTurn(s: State, rng: Rng): Result // seat+1, then beginTurn
function discard(s: State, seat: number, cardId: string): Result           // only when turnStatus is 'discard'
function timeout(s: State, seat: number, rng: Rng): Result                 // play phase: random discard even with a Joker (C-163, C-175); pass phase: random pass (C-174)
```
`applyMove` gains an `rng` parameter: `applyMove(s, seat, move, rng)`. Update earlier call sites and tests in this task.

**Tests first:**
- C-001 … C-012, one test each, wording from the RULES.md rows. For example: `C-003: a home marble that can move deeper means no fold`; `C-005: passing away your only starter, then folding if nothing comes back`; `C-012: holding a Joker never folds or discards`.
- `R-6.3.1: fold is applied at the start of the seat's turn and the hand goes to foldedPile`
- `R-6.3.7: folded seats are skipped; teammates play on`
- `R-6.5 / C-009: the round ends when every hand is empty or folded, then the next round is dealt`
- `C-163 / C-165: timeout discards a random card` (seeded)
- `C-174: a pass-phase timeout passes a random card`
- `C-175: a timeout discards even when a Joker is held`
- `R-6.4.4: applyMove rejects off-turn, unknown-card, folded-seat and post-game moves unchanged` (Review Focus 2; the post-game part is asserted again in Task 15)

**Commit:** `Add turn flow, fold, discard and timeout (R-6.3, R-6.4, R-6.5, C-001–C-012, C-163, C-165, C-174, C-175)`
**⏸ Checkpoint D:** fresh-reviewer review of Tasks 13–14 before Task 15.

### Task 15: Win check
**Files:** create `src/engine/win.ts`, `test/win.test.ts`; modify `apply.ts`, which calls `checkWin` after the whole card resolves, then sets `result` and `phase = 'over'`. Add cases to `seven.test.ts` and `late-game.test.ts`.
**Produces:** `function checkWin(s: State): Winner | null`
**Tests first:**
- `R-12.2 / C-145: FFA, the first seat with all 4 home wins and the game is over`
- `R-12.1 / C-146: a team wins only when every teammate is all home; no further moves`
- `R-12.3 / C-087: a winning 7 counts only when all 7 are used`
- `C-093: a split that finishes the last marble with count left over and no legal remainder is not offered; other splits are`
- `R-6.4.4: no move, discard or timeout is accepted after the game is over`

**Commit:** `Add win check (R-12.1–R-12.3, C-087, C-093, C-145, C-146)`

### Task 16: viewFor and the public API
**Files:** create `src/engine/view.ts`, `src/engine/index.ts`, `test/visibility.test.ts`, `test/integration.test.ts`, `test/boundary.test.ts`; add C-161 to `app.test.ts`.
**Produces:**
```ts
interface SeatView extends Omit<State, 'drawPile' | 'hands' | 'foldedPile' | 'round'> {
  drawCount: number; hands: (Card[] | { count: number })[]; foldedCount: number;
  round: Omit<RoundState, 'passes'> & { passLocked: boolean[]; myPass: string | null };
}
function viewFor(s: State, seat: number | null): SeatView   // null = spectator: no hands unless OPEN_HANDS. Returns a fresh copy, never shares references with s
// index.ts exports: newGame, listLegalMoves, applyMove, pass, (not setupGame/startRound/submitPass/resolvePasses: internal steps)
// turnStatus, beginTurn, discard, timeout, checkWin, viewFor, createSeededRng, and the types. No undo.
```
**Tests first:**
- `R-5.4: other hands hidden with OPEN_HANDS OFF; all hands shown with ON`
- `R-5.4: played cards visible to all; folded cards show only a count`
- `R-6.2.1: pass picks show only locked or not, except your own`
- `R-5.4: draw pile order is never in any view; only drawCount is`
- `R-5.4: no hidden card id appears anywhere in viewFor output` (Review Focus 5). Serialise the view and search it for every hidden card ID.
- `integration: a seeded 2v2 game played only through index.ts goes pass → play → round 2, and every seat's view hides the others' hands`
- `C-161: index.ts exports no undo, and a resolved move cannot be re-applied`
- `boundary: src/engine has only relative imports and no Math.random`

**Commit:** `Add viewFor and public engine API (R-5.4, C-161)`

### Task 17: Invariant simulation
**Files:** create `test/simulation.test.ts`, `test/helpers/bot.ts`.
**Produces:**
```ts
function progressScore(s: State, seat: number): number
// Sum over the seat's controllable marbles: base = 0; track = 1 + steps travelled from own starter (0..18n−2);
// home slot k = 18n + k. Higher = closer to finished.
function botStep(s: State, seat: number, rng: Rng): { kind: 'move'; move: Move } | { kind: 'discard'; cardId: string } | { kind: 'pass'; cardId: string } | { kind: 'timeout' }
```
**Bot policy:**
- About 2% of turns are a timeout, when `turnTimerSeconds` is set.
- Otherwise, with probability **0.7**, the bot picks uniformly among the **progress moves**. A progress move is a legal move after which `progressScore` for the seat is higher: it starts, advances or enters home.
- With probability 0.3, or when no progress move exists, it picks uniformly among all legal moves.
- Pass and discard picks are uniform random.
**Matrix:**
- The 8 valid (n, mode) pairs × 16 combos of the 4 settings × 8 seeds = **1,024 games**.
- **Changed Blake, 2026-12-05: no full games in tests — CLAUDE.md Testing):** each case is now an opening run capped at 150 turns plus a near-end scenario run played on to its result (≤ 3,000 steps), both checked after every step. The 5,000-turn full-game cap below is historical.
- Each game is capped at **5,000 turns**. Hitting the cap fails, and the failure message includes the seed and config.
- At the end, the test reports the **longest game in turns**, with its seed and config, plus the median, via `console.log` in the test summary.

**Checks after every step:**
- 4 marbles per seat
- total cards = 54 × decks
- no two marbles share a location
- a marble in home never leaves home
- every applied move was in `listLegalMoves`
- every game ends with a `result`

**Tests first:** `bot: progressScore rises for a start, a forward move and a home entry, and falls for a kill-free back 4`, and `bot: with a fixed seed, about 70% of 1,000 choices are progress moves when both kinds exist`.
**Done check:** global. The simulation takes under 120 s locally; report the time and the longest game.
**Commit:** `Add invariant simulation (spec §6, 5,000-turn cap)`

### Task 18: Rule-coverage gate
**Files:** create `test/rule-coverage.test.ts`.
**Tests first:**
- `coverage: every C-id in docs/RULES.md has a test title starting with it, or is in DEFERRED`.
  - `DEFERRED = ['C-160','C-164','C-166','C-168','C-169','C-170','C-171','C-172','C-173']`.
  - Parse RULES.md for `C-\d{3}` (92 ids). Scan `test/**/*.test.ts` for titles. A title can cover several IDs, e.g. `R-6.5 / C-009:`.
- `coverage: DEFERRED ids have no engine test (keeps the list honest)`

**Done check:**
- `npm test` and `npm run typecheck` pass with zero failures.
- Check the spec §7 acceptance list item by item and record it in the commit message body.

**Commit:** `Add rule-coverage gate; Phase 2 acceptance`

---

## Self-review against the spec (done)
- Spec §1–§5 → Tasks 2–16. §6 test files all appear: board, setup, deal, visibility, pass, round, cards, home, control, win, the 8 §13 files and simulation. §7 criteria 1–6 → Tasks 16–18.
- Every one of the 92 C-ids is assigned. The deferred list matches spec §6.
- Type names are consistent: `State`, `Move`, `Result`, `Rng`, `walk`, `controllableMarbles`, `viewFor`, `SeatView`. The `applyMove` signature change (adding `rng`) is called out explicitly in Task 14.
- No task references boardgame.io. The multiplayer framework is chosen in a Phase 4 spec.
