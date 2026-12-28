# Spec addendum: Rules Engine v1.0

**Status:** Approved
**Rulebook:** `docs/RULES.md` v1.0 · **Base spec:** `docs/specs/rules-engine.md` (everything not changed here still applies)
**Tasks:** `docs/plans/rules-v1.0-tasks.md` E1–E5, L1, S1

## 1. Purpose and scope

| In | Task | Rules |
|---|---|---|
| Elimination roll on every kill | E1 | R-15.1, C-178, C-179 |
| Kills, eliminations and deaths per seat | E2 | R-15.3, C-186 |
| Richer `kill` event | E3 | R-15.2 (data only), C-185 (data only) |
| Read-only UI helpers | E4 | R-5.3, R-15.1, DESIGN-SPEC §14.5 |
| Simulation invariants | E5 | R-15.1, R-15.3 |
| Color fight, pure module | L1 | R-2.3, C-176, C-177 |
| Collusion vote, pure module | S1 | R-15.4, C-182, C-183 |

**Out of scope:** bots (B1, R-15.5, C-184) and the leaderboard (LB1, R-12.4–12.5), which get their own specs. Also out of scope: all UI (C-180, C-181, C-185 visuals, C-187 chat, animations, the §14.5 speed-up itself) and wiring L1/S1 into a server (Phase 4).

**No rule changes.** The questions RULES.md left open are settled in §8.

## 2. State and type changes

All shapes are plain JSON. Optional fields use `null`, never `undefined`, so a JSON round-trip doesn't change them.

**`State` (engine)**
```ts
export interface SeatStats { kills: number; eliminations: number; deaths: number }
export type EliminationType = 1 | 2 | 3 | 4 | 5 | 6; // DESIGN-SPEC §6.F table: 1 Lightning … 6 Vortex

interface State {
  // …unchanged…
  /** Per seat (index = seat). Public: viewFor shows it to everyone, so it survives a rejoin (R-15.3). */
  stats: SeatStats[];
}
```
- `newGame` sets every seat to `{ kills: 0, eliminations: 0, deaths: 0 }`.
- `SeatView` needs no change, because it already carries every non-hidden State field.

**`kill` event (E3)**, replacing `{ type: 'kill'; marbleId }`:
```ts
| {
    type: 'kill';
    marbleId: string;           // victim
    victimSeat: number;         // owner of the victim
    attackerSeat: number;       // the seat that played the card
    attackerMarbleId: string;   // the marble that moved
    index: number;              // track index where the victim died (its spot before the kill)
    attackerOnSpace: boolean;   // true if the attacker ended on `index` (land / start); false if a 7 passed over it
    part: number | null;        // 0-based 7 part index; null for other cards
    eliminated: boolean;
    eliminationType: EliminationType | null; // null when eliminated is false
  }
```
- Events stay in part order. Within one part they follow walk order (passed marbles first, then the marble landed on), then `enterHome` (as today, R-10.7.7).
- `turn.last` (`ResolvedMove`) doesn't change (§8 Q5).

**L1 / S1 types** are defined in their own modules (§3). They're also JSON-safe: records keyed by player ID, numbers for times, no Maps, Sets or Dates.

## 3. Functions

### Engine (`src/engine/`), exported from `index.ts`
| Function | Status | Description |
|---|---|---|
| `applyMove(s, seat, move, rng)` | changed | After `resolveBoard`, rolls once per kill (§4), updates `stats`, and emits enriched `kill` events. Then runs the win check and `advanceTurn` as before. |
| `newGame(settings, rng)` | changed | Also sets `stats` to zeros. Its rng draws are unchanged. |
| `progress(s)` | new | `min(1, totalHome ÷ (2n))`, where `totalHome` counts every marble in home. |
| `eliminationChance(s)` | new | `0.25 + 0.41 × progress(s)`. The maximum is 0.66 (R-15.1). |
| `turnOrder(s)` | new | `{ previous, current, next }` seats for the turn bar (R-5.3). Previous and next skip folded seats and seats with no cards. On the first turn, previous = dealer (§8 Q4). |
| `nextRoundLeader(s)` | new | `(dealer + 2) mod n`, which is the next dealer's left (R-4.3, R-5.3). `null` when the game is over. |

- The four new helpers are read-only and draw no rng.
- They accept `State | SeatView`, so a client can call them on its own view.
- New files: `src/engine/elimination.ts` (`progress`, `eliminationChance`, `rollKill`, internal: one roll per kill) and `src/engine/tracker.ts` (`turnOrder`, `nextRoundLeader`).
- `resolveBoard`, `listLegalMoves`, `turnStatus`, `discard`, `timeout` and `pass` have the same signatures as before and still draw no extra rng.

### L1: `src/lobby/colorFight.ts`
| Function | Description |
|---|---|
| `COLORS` | `['Red','Orange','Lemon','Lime','Cyan','Royal','Magenta','Brown'] as const` (R-2.3) |
| `findConflicts(players)` | Lists the colors held by 2 or more players, in `COLORS` order, each with its player IDs. |
| `runColorFight(players, rng)` | Settles every conflict (§4). Returns a `FightResult`. |
| `availableColors(players, keepers)` | Lists colors nobody holds after the fight. These are the colors offered for repicks. |

```ts
type Color = typeof COLORS[number];
interface LobbyPlayer { id: string; color: Color }          // id = user ID (R-3.4)
interface Draw { playerId: string; rank: 2|3|4|5|6|7|8|9|10 }
interface Fight { color: Color; rounds: Draw[][]; keeper: string; mustRepick: string[] } // rounds[0] = everyone, later rounds = ties
interface FightResult { fights: Fight[]; mustRepick: string[] }  // all repickers, fights in COLORS order, each in draw order
```

### S1: `src/session/collusion.ts`
A pure reducer. Time is passed in as `now` (ms).

| Function | Description |
|---|---|
| `newCollusion()` | `{ round: 0, startedThisRound: [], vote: null }` |
| `onRound(cs, round)` | Clears `startedThisRound` when `round` changes. An open vote runs on to its deadline. |
| `startVote(cs, { starter, accused, players, now })` | Opens a vote that ends at `now + 20_000`. The starter votes yes. Refused if the starter already started a vote this round (C-182), if a vote is already open (this doesn't use up the starter's once-per-round, §8 Q7), or if `accused` is empty or names a non-player. |
| `castVote(cs, { voter, yes, now })` | One vote per player, final. Refused after the deadline or if the voter isn't in `players`. |
| `settle(cs, now)` | Returns `{ cs, outcome: 'passed' \| 'failed' \| null }`. It passes as soon as `yes > players.length / 2` (C-183). It fails as soon as a pass is no longer possible, or once `now ≥ deadline` (§8 Q6). Otherwise it returns `null`. Once settled, the vote is cleared. |

```ts
interface CollusionVote { starter: string; accused: string[]; players: string[]; deadline: number; votes: Record<string, boolean> }
interface CollusionState { round: number; startedThisRound: string[]; vote: CollusionVote | null }
// every call: { ok: true; cs: CollusionState } | { ok: false; reason: string }
```

## 4. Randomness

The engine's rng stream is fixed by the order of accepted calls. v1.0 adds draws **only inside `applyMove`**, at this point:

1. `findLegalMove` runs. A refused move draws nothing (unchanged).
2. `resolveBoard` runs and draws nothing.
3. **Elimination rolls.** `chance = eliminationChance(stateBeforeMove)` is worked out **once per card** (C-179). For each kill, in event order:
   - `rng.next()` → hit when `< chance` (strictly less than).
   - Only on a hit: `randomInt(rng, 6) + 1` → `eliminationType`.
   - So each kill draws 1 number on a miss and 2 on a hit.
4. `checkWin` runs and draws nothing. Rolls still happen on a winning move, because its kills still play out.
5. `advanceTurn` runs and may reshuffle (unchanged draws, now later in the stream).

- For a non-7 card, the state before the move gives the same chance as the moment of the kill, because nothing reaches home before the kill. So "once per card" matches R-15.1 for every card.
- Moves with no kill draw exactly what they drew before.
- Seeded games **with** kills get a different stream after the first kill, so an existing test that pins a seeded outcome after a kill may need a new baseline. Each such change is listed in the commit message.
- Marble positions never depend on the roll (C-178).

**Color fight (L1)**, using its own `rng` (never the game's):
1. For each conflict, in `COLORS` order, shuffle a fresh deck: ranks 2–10 × 4 suits = 36 cards (§8 Q1).
2. Round 0: deal one card to each player in the conflict, in input order (= draw order, §8 Q2).
3. While more than one player is tied for the highest card, only those players draw again from the same deck, in the same order. If the deck runs out, shuffle a fresh one.
4. Keeper = the highest. `mustRepick` = everyone else, in draw order.

**Collusion (S1):** no randomness.

## 5. Module boundaries

```
src/engine/   ← must not import src/lobby or src/session
src/lobby/colorFight.ts   → may import only src/engine/rng.ts (Rng, shuffle, randomInt)
src/session/collusion.ts  → imports nothing from src/
```
- L1 and S1 never import `State`, `types.ts` or any engine function. They work on player IDs and plain inputs.
- Phase 4 does the wiring: it maps user IDs to seats, passes `round.number` into `onRound`, and runs the fight before `newGame`.
- A test (`test/boundaries.test.ts`) reads the import lines of each module and enforces these rules.

## 6. Test plan

Test files go at the **top level** of `test/`, because the coverage gate doesn't recurse. Titles start with the rule ID.

| File | Tests |
|---|---|
| `elimination.test.ts` | **R-15.1:** formula table for n = 3, 4, 6, 8 at 0 home, mid and at cap; never above 0.66; `progress` matches. **C-178:** stub rng forces a hit → `eliminated: true` with a type from 1–6; forces a miss → `false`/`null`; marbles are identical either way. **C-178:** type = `randomInt(6)+1` mapping. **C-179:** a 7 with 2 kills draws 2 rolls at one chance; a 7 whose part 1 brings a marble home before part 2 kills still uses the pre-move chance. Same seed → same events and state. Refused move and non-kill move → rng call count unchanged. |
| `stats.test.ts` | **R-15.3:** zeros at `newGame`; a kill adds 1 kill to the attacker (the seat that played) and 1 death to the victim's owner, own-team kills included (§8 Q3). **C-186:** an elimination adds kill + elimination + death. A 7 with 2 kills adds 2. `viewFor` shows every seat's stats to every seat and to spectators; JSON round-trip keeps them. |
| `kill-events.test.ts` | **R-15.2 / E3:** all event fields for land, start and 4-back kills (`attackerOnSpace: true`, `part: null`); a 7 passing over a marble (`attackerOnSpace: false`, correct `part`); event order across parts. |
| `tracker.test.ts` | **R-5.3:** `turnOrder` on the first turn (previous = dealer), skipping folded/empty seats; `nextRoundLeader` for n = 3–8 and `null` when over. |
| `color-fight.test.ts` | **R-2.3:** `COLORS`; no conflict → no fights. **C-176:** two players; the higher keeps; a forced tie redraws only the tied players. **C-177:** 3+ players; the rest repick in draw order; several conflicting colors settle in `COLORS` order. Same seed → same result; deck exhaustion reshuffles; `availableColors` excludes keepers and non-conflicting colors. |
| `collusion.test.ts` | **R-15.4:** the starter auto-votes yes; any number of accused; accused may vote. **C-182:** a second start in the same round is refused, and allowed after `onRound`; a start refused because a vote is open doesn't use up the once-per-round. **C-183:** passes only when yes > half of all players (e.g. 4 players: 2 yes fails, 3 yes passes); non-voters count against; settles early once the result is certain; deadline → failed; votes after the deadline refused; one vote per player. |
| `boundaries.test.ts` | Import rules from §5. |
| `simulation-*` via `helpers/simulate.ts` (E5) | Added invariants: **R-15.3** Σkills = Σdeaths and eliminations ≤ kills per seat; stats match a count of `kill` events. **C-178** after every move, `marbles` are equal under a forced-hit and a forced-miss rng. **R-15.1** across the whole run, observed hits are within 4σ of Σ(chance per roll) (deterministic, since it's seeded). |

**Coverage gate (`test/rule-coverage.test.ts`):**
- Remove C-178, C-179 and C-186 from `PENDING_ENGINE` as their tests land. When it's empty, delete `PENDING_ENGINE` and its test.
- Remove C-176 and C-177 (L1) and C-182 and C-183 (S1) from `DEFERRED` as their tests land. The "DEFERRED has no test" check requires this.
- Add R-2.3, R-15.1, R-15.3 and R-15.4 to `REQUIRED_R`.
- The C-id count stays at 104.

## 7. Acceptance criteria
1. Every row in §6 has a passing test. `npm test` and `npm run typecheck` (strict) are green before each commit.
2. `PENDING_ENGINE` is gone. `DEFERRED` holds only C-160, C-164, C-166, C-168–C-173, C-180, C-181, C-184, C-185 and C-187.
3. The same seed and the same calls give identical state and events, and the new draws happen only where §4 says.
4. Simulation: 1,000+ seeded games with zero invariant failures, the new ones included.
5. An elimination never changes marble positions compared with a kill.
6. L1 and S1 pass the boundary test and have no engine-state imports.
7. No new packages, no UI code, no network code. One commit per task (E1…E5, L1, S1).

## 8. Resolved questions

All decided by Blake, 2026-12-03. The proposed defaults were accepted.

| # | Question | Decision (Blake, 2026-12-03) |
|---|---|---|
| Q1 | Color-fight deck: one suit (9 cards, so ties can't happen) or 4 suits? | **36 cards (2–10 × 4 suits).** "Ties draw again" implies duplicates are possible. |
| Q2 | "Pick in draw order" means the order players drew (tapped), or by card from high to low? | **The order they drew.** The caller passes conflict players in tap order. |
| Q3 | C-186 "attacker" when you move a teammate's marble, or kill your own/a teammate's marble (C-053, C-090) | **Attacker = the seat that played the card. Victim = the killed marble's owner. Every kill counts, own-team ones included.** |
| Q4 | `turnOrder`: do previous/next skip folded or out-of-cards seats? | **Yes, both skip them.** On the first turn, previous = dealer (DESIGN-SPEC §6.F). |
| Q5 | Should `turn.last` also keep kill details, so a rejoining player sees the gravestone (C-185)? | **No.** Events only. A rejoin shows no gravestone. |
| Q6 | Collusion: can it end early when the result is already certain, or must it run the full 20 s? | **End early** (pass at majority, fail when a majority is no longer possible). |
| Q7 | Collusion: can two votes be open at once? | **No.** Starting one while another is open is refused, and it doesn't use up the player's once-per-round. |
