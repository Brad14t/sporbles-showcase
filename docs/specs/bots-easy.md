# Spec: Easy bot (Phase 3)

**Status:** Approved (Blake, 2026-12-03)
**Rulebook:** `docs/RULES.md` v1.0 (R-15.5, R-12.5, C-184) · **Parent:** `docs/specs/phase-3-ui.md` §3, §10 Q1, Q7
**Engine:** `docs/specs/rules-engine.md`, `rules-engine-v1.0.md` · public API only (`src/engine/index.ts`)

## 1. Purpose and scope

Every seat except the human's is an **Easy bot**: "random legal moves" (R-15.5). It must follow every rule and only ever make legal moves.

**In:** moves, discard (burn), pass-phase pick, Joker "do nothing", collusion vote, bot colours and names, the bot rng, the bot-game flag (C-184), the delay before acting.
**Out:** Medium, Hard and Impossible (B1). Chat (bots never chat, phase-3-ui §1 screen 15). Timeouts (a bot never runs out the clock).

**No rule changes.** The bot decides nothing the engine doesn't already allow.

## 2. Inputs and boundaries

- The bot sees only `view(seat)` (a `SeatView`) and `legalMoves(seat)` (`Move[]`), plus its rng (§5). It never receives `State`.
- It reads only its own hand (`view.hands[seat]`, a `Card[]`), even when `OPEN_HANDS` is ON and other hands are visible (R-5.4). Nothing in its choice depends on another seat's hand, `drawCount` or `foldedCount`.
- `src/bots/easy.ts` is pure and synchronous: no timers, no React, no session. The session (§6) calls it and owns the delay.
- **Imports:** `src/engine/index.ts` (types and `createSeededRng` only) and `COLORS` from `src/lobby/colorFight.ts`. Nothing else from `src/`. `test/boundaries.test.ts` enforces this.

## 3. Functions (`src/bots/easy.ts`)

```ts
type BotAction =
  | { kind: 'move'; move: Move }      // a Move taken from legalMoves, unchanged
  | { kind: 'discard'; cardId: string }
  | { kind: 'pass'; cardId: string };

function easyDecide(view: SeatView, seat: number, legalMoves: Move[], rng: Rng): BotAction | null;
function easyVote(): false;                                            // collusion (R-15.4, Q7)
function botSeats(humanSeat: number, humanColor: Color, n: number): { seat: number; name: string; color: Color }[];
```

### 3.1 What decision is due (read from the view)
| View | Decision |
|---|---|
| `phase === 'pass'` and `round.myPass === null` and own hand non-empty | **pass** |
| `phase === 'play'`, `turn.seat === seat`, `legalMoves` non-empty | **move** |
| `phase === 'play'`, `turn.seat === seat`, `legalMoves` empty | **discard** |
| anything else (not its turn, game over, already passed) | `null` |

Folding is never a bot decision: the engine folds a seat automatically in `beginTurn` (R-6.3.7). So a seat that is asked to act with no legal move is always in the discard case (R-6.4.1, C-004).

### 3.2 Move (R-15.5, R-6.4.2)
1. Group `legalMoves` by `cardId`, keeping first-appearance order.
2. Pick a **card** uniformly from those groups.
3. Pick a **move** uniformly from that card's moves.
4. Return that exact `Move` object's value (deep-equal to an entry of `legalMoves`).

- Card first, so a 7 with thousands of splits doesn't crowd out every other card (Q1).
- **Joker "do nothing"** (R-10.1, R-6.3.8) is one of the Joker's moves and is picked like any other: a Joker with 2 starts and do-nothing does nothing 1 time in 3 (Q2).
- No preference for kills, home or safety. Kills are not confirmed twice: C-181 is a UI tap rule and bots don't tap.
- **Forced play (R-6.4.2):** a bot never discards while `legalMoves` is non-empty.

### 3.3 Discard (R-6.4.1, C-004)
A card picked uniformly from its own hand. Any card, the Joker included (it can't be held here anyway, R-6.3.8).

### 3.4 Pass pick (R-6.2.1, R-6.2.3)
A card picked uniformly from its own hand. One pick per pass phase; the bot never changes it.

### 3.5 Collusion vote (R-15.4, Q7)
- Bots always vote **no**, as soon as a vote opens. No rng.
- Bots never start a vote.
- With one human, a vote can't pass (phase-3-ui §3.6).

### 3.6 Colours and names (R-2.3)
- The human is engine seat 0 ("Seat 1"), at the bottom (phase-3-ui §3.2).
- Bots fill seats 1 … n−1 in order. Each takes the next colour in `COLORS` order that is not the human's. So there's never a colour conflict and no colour fight.
- Names, by bot index (seat 1 gets the first): **Pip, Dot, Ziggy, Bingo, Rusty, Clank, Nova** (7 names = the most bots, n = 8). Fixed, not random (Q3).

## 4. Bot-game flag (C-184, R-12.5)
- A game is a **bot game** when any seat's controller is `'bot'`. Every Play vs AI game is one.
- The saved game (`phase-3-ui` §3.5) and the game result both carry `bot: true`. `seats()` reports each seat's controller.
- Phase 3 records no results anyway (Q8). Phase 4 must skip any result with `bot: true` for the leaderboard and player stats.
- Dev open-table games have no bot seats, so `bot: false`; they're dev-only and never recorded either.

## 5. Randomness

- Bots **never** draw from the game's rng. The engine stream depends only on accepted actions (rules-engine-v1.0 §4).
- The game stores a separate **`botSeed`** (from `crypto.getRandomValues`), next to the game seed.
- Each decision gets a fresh rng: `createSeededRng(mix(botSeed, seat, round.number, turn.number, phaseCode))`, where `mix` is a small fixed integer hash in `easy.ts` and `phaseCode` is 0 for pass, 1 for play.
  - That key is unique per decision (one actor per play turn; one pick per seat per pass phase).
  - So a bot's choice depends only on the position, never on timing, on how many decisions came before, or on the human's speed in the pass phase.
  - Resume replays the saved actions (bot actions included), so no bot rng state needs saving beyond `botSeed`.
- `randomInt` isn't exported from the engine index, so `easy.ts` uses `Math.floor(rng.next() * k)` (the same mapping).

## 6. Delay before acting (in `LocalSession`, not the bot)
- `BOT_DELAY_MS = 800` (phase-3-ui §3.3), from the session's injectable clock. Tests use 0.
- **Play phase:** the delay starts once the animation queue is empty and it's the bot's turn. The bot then decides from a fresh `view` and `legalMoves`.
- **Pass phase:** each bot picks at `800 ms + 250 ms × (its order among bots)`, so the "locked in" marks appear one by one (Q4).
- **Collusion:** bots vote at once (no delay), so `settle` ends the vote early (phase-3-ui §3.6).
- If `TURN_TIMER` is ON, the delay is `min(BOT_DELAY_MS, timer / 4)`, so a bot never times out.
- If the game ends or the screen leaves the game, pending bot timers are cancelled. Rejoin reschedules them.

## 7. Test plan

New file `test/bots-easy.test.ts` (top level, so the coverage gate sees it). Titles start with the rule ID.

| Rule | Test |
|---|---|
| **R-15.5** | Over 2,000 seeded positions (scenario helper + simulation states), `easyDecide` returns a move deep-equal to an entry of `legalMoves`, or `null` / discard / pass exactly as §3.1 says. |
| **R-15.5** | Full seeded games, every seat an Easy bot, 3–8 players and every mode, through the engine API only: all reach `result` with no refused action. |
| **R-15.5** | Card-first choice: with a stub hand (one 7 with many splits + two other cards), each card is chosen about 1/3 of the time over 9,000 seeded calls (within 4σ). |
| **R-6.4.2** | Never `discard` while `legalMoves` is non-empty. |
| **R-6.4.1 / C-004** | Empty `legalMoves` on its turn → `discard` with a card from its own hand. |
| **R-6.3.8 / R-10.1** | A Joker whose moves are 2 starts + do-nothing: a stub rng reaches `jokerNothing`; over many seeds, about 1/3 of Joker picks. |
| **R-6.2.1 / R-6.2.3** | Pass phase → a card from its own hand; `null` once `myPass` is set; `null` in FFA (no pass phase). |
| **R-5.4** | Same own hand, board and rng, but different other hands (OPEN_HANDS ON), `drawCount` and `foldedCount` → identical action. |
| **R-15.4 (Q7)** | `easyVote()` is `false`; a session vote with one human + bots fails early (C-183). |
| **R-2.3** | `botSeats` for every human colour × n = 3–8: colours distinct, none equal to the human's, `COLORS` order; names fixed by seat. |
| Determinism | Same `botSeed` + same position → same action, whatever the call order. A different `seat` or `turn.number` changes the key. The game rng's call count is unchanged by any bot call. |
| **C-184** | (Lands with `LocalSession`, step 4.) A Play vs AI game is saved with `bot: true`, and its finished result carries `bot: true`. |
| Boundaries | `src/bots/` imports only what §2 allows. |

**Coverage gate (`test/rule-coverage.test.ts`):**
- Add **R-15.5** to `REQUIRED_R`.
- Remove **C-184** from `DEFERRED` when its session test lands.
- The C-id count is unchanged.

## 8. Acceptance criteria
1. Every §7 row passes. `npm test` and `npm run typecheck` (strict) are green before each commit.
2. A bot only ever submits actions taken from `legalMoves` or its own hand; the engine refuses none of them in the full-game runs.
3. Bot choices never read another seat's hidden data and never draw from the game rng.
4. Same seed + `botSeed` → the same game, so resume and bug reports reproduce exactly.
5. No new packages. `src/bots/` has no timers, React or session code.

## 9. Resolved questions

All decided by Blake, 2026-12-03. The proposed defaults were accepted.

| # | Question | Decision (Blake, 2026-12-03) |
|---|---|---|
| Q1 | "Random legal move": uniform over every listed move, or card first, then move? Uniform over the list makes a 7 (often hundreds of splits) win nearly every time it's held. | **Card first, then a move of that card.** Closer to how a casual player picks. |
| Q2 | Should Joker "do nothing" be skipped when the Joker has another move? | **No, it's just another option** (1 in k of the Joker's moves). It's legal, and Easy is random. |
| Q3 | Bot names: the list above, or names tied to colour (e.g. "Lime Bot")? Any 🤖 marker next to bot names? | **The fixed list (Pip, Dot, Ziggy, Bingo, Rusty, Clank, Nova), no marker.** Play vs AI already says everyone else is a bot. |
| Q4 | Pass phase: all bots lock in together, or staggered? | **Staggered, 800 ms + 250 ms per bot.** |
| Q5 | Bot delay when `TURN_TIMER` is ON (dev route only in Phase 3). | **`min(800 ms, timer ÷ 4)`.** |
| Q6 | Bot rng: one stream saved with the game, or a fresh rng per decision keyed by position (§5)? | **Keyed per decision from one saved `botSeed`.** Timing-proof and nothing extra to save. |
