# Spec addendum: `boardAfter` for bot look-ahead

**Status:** Approved 2026-12-10 (Blake: Q1 = yes, Q2 = no).
**Rulebook:** `docs/RULES.md` v1.7 (R-5.4, R-6.4.3, R-10.1, R-10.5, R-10.7.7, R-12.1–R-12.3, R-15.1, R-15.5, C-178, C-180) · **Base specs:** `docs/specs/rules-engine.md`, `rules-engine-phase3-addendum.md` (A2 `previewMove`), `engine-seatview-moves.md` (everything not changed here still applies)
**Parent:** `docs/specs/bot-levels.md` §2 (Medium and Hard score boards after a move) · **Plan:** `docs/plans/bot-levels.md` Task 2.1 (this spec), Task 2.2 (build)

No rule changes. This addendum adds one read-only export to the engine. It changes nothing the engine already does.

---

## 1. Why

Medium (one ply) and Hard (two own turns plus a threat model) score the **public board after a move** (bot-levels §2.1, §2.2). Today the only way to get that board is `applyMove`, which needs a full `State` (every hand, the draw pile) and an rng, and also plays the card, draws, advances the turn and rolls eliminations. Medium and Hard must never hold a `State` (boundaries rule, bot-levels plan "Global Constraints"). `previewMove` reads only the public board, but it returns paths and kills, not the board.

`boardAfter` is the board half of `previewMove`: the same code (`resolveBoard`, applyMove's own board step), the same null cases, returning the board instead of the preview.

Impossible needs no new export. It runs `applyMove` on a cloned `State` with a throwaway rng (bot-levels §2.3).

## 2. What is added

### 2.1 `boardAfter`
```ts
/** src/engine/preview.ts, exported from src/engine/index.ts */
export function boardAfter(view: BoardView, seat: number, move: Move): BoardView | null;
```
- **Input:** any `BoardView`. A `SeatView`, a spectator view or a `State` all work, because each has the four `BoardView` fields (`settings`, `board`, `team`, `marbles`).
- **Output:** a new object with **only** the four `BoardView` keys. `marbles` is the result of `resolveBoard(view, move)`, and `settings`, `board` and `team` are the input's. It never copies hands, the draw pile, the played pile, folded cards, passes, turn, round or stats from the input. A caller that gives it a `SeatView` therefore gets no stale hand back that looks like part of the new position.
- **Null:** exactly where `previewMove(view, seat, move)` is null: a switch that fails `switchOk` (R-10.5), or a `resolveBoard` refusal (Blocker, own marble, home lock, past H4, illegal start, illegal 7 part, no such marble). Any other error is thrown, as `previewMove` does.
- **Like `previewMove`, it doesn't check the card or the turn.** Callers pass moves from `legalMoves` (first ply) or from `listLegalMoves` on a view they built (Hard's second own turn). `seat` is used only for the switch check.

### 2.2 What it does not do (R-15.1, R-6.4)
- No hand change, no played pile, no draw, no turn advance, no round end, no fold check, no win check.
- No elimination roll (R-15.1, C-178). A roll only labels a kill and never moves a marble ("the result is the same as a kill"), so the board is the same with or without it.
- No rng: none in its signature, none created inside.
- Doesn't mutate its input. It may share unchanged sub-objects with it (the engine's usual immutable style).

### 2.3 Purity and hidden information (R-5.4)
- It reads only `settings`, `board`, `team` and `marbles`. A test gives it a view whose other keys throw when read (§3, T5).
- Same input → same output, with no clock, global or module state.

### 2.4 Existing behaviour stays the same
- `resolveBoard`, `applyMove`, `previewMove`, `listLegalMoves`, `validateMove` and every other export keep their signatures and results. `apply.ts` is not edited.
- In `preview.ts`, the shared "switch check + `resolveBoard` + null on refusal" step may move into one private helper used by both `previewMove` and `boardAfter`. That is the only edit to existing code, and every existing `preview.test.ts` test must pass unchanged.
- `src/bots/` still imports only `src/engine/index.ts` and `COLORS` (boundaries test unchanged).

## 3. Tests (`test/engine-board-after.test.ts`; names start `R-x.x` / `C-xxx` as usual)
No full games (CLAUDE.md). Positions come from the scenario builder (`test/helpers/scenario.ts`) and short capped seeded runs (`test/helpers/shortRuns.ts`, as `preview.test.ts` already does).

| # | Rule | Test |
|---|---|---|
| T1 | R-6.4.3 | For every legal move in ≥ 50 positions from short capped runs (3–8 seats, FFA and team modes), `boardAfter(view, seat, m).marbles` deep-equals `applyMove(state, seat, m, rng).state.marbles`, and `settings`, `board`, `team` are unchanged. |
| T2 | R-7.6, C-022, R-7.8, R-10.7.7, R-10.5, R-10.1 | Named scenarios: a kill sends the victim to start; a start onto an occupied Starter Spot kills; home entry (both `goHome` options); a 7 split with a kill in an earlier part; a Jack switch; a Joker start; Joker "do nothing" returns the same marbles. Each also matches `applyMove` as in T1. |
| T3 | R-8.1, R-10.5 | `boardAfter` is null exactly where `previewMove` is null, over T1's positions plus illegal moves made on purpose (a walk through a Blocker, a switch with a Blocker the seat doesn't control, an unknown marble id). |
| T4 | R-15.1, C-178 | A kill matches `applyMove` whatever the rng: two rngs, one that always eliminates and one that never does, give the same `marbles`. |
| T5 | R-5.4 | The input's keys other than the four `BoardView` keys throw on read (a Proxy); `boardAfter` still answers. A `SeatView`, a spectator view and the `State` give the same result. The result has exactly four keys. |
| T6 | R-6.4.3 | No rng in the signature (`boardAfter.length === 3`); a deep-frozen input is not changed; the same call twice gives deep-equal results. |
| T7 | R-12.3 | A move that finishes a seat's last marble returns the board with all four home. It does not report the win; the caller checks that (see Q1). |

## 4. Cost
One `resolveBoard` call plus an object of four keys: the same as `previewMove`, without building the preview. Bot node counts (bot-levels §4) count one `boardAfter` call as one node.

## 5. Open questions for Blake
| # | Question | Recommendation |
|---|---|---|
| Q1 | Medium's score needs "is this a win?" (R-12.1, R-12.2) on a `BoardView`. `checkWin(s: State)` reads only `settings`, `team` and `marbles`. Widen its parameter type to `State \| BoardView`? It's a type-only change; results stay the same. | **Yes.** Otherwise the bots would need their own copy of the win rule. |
| Q2 | Should `boardAfter` also return the kills (to save Medium a second `previewMove` call when it checks "kills the leader")? | **No.** Keep it to the board, as the plan says. Medium calls `previewMove` when it needs kills, and the cost is small at ≤ ~200 nodes. |
