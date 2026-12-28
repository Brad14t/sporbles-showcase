# Spec: Rules Engine (Phase 2)

**Status:** Approved
**Rulebook:** `docs/RULES.md` v0.9
**Stack:** TypeScript and Vitest (Vite installed only as Vitest's required peer). React and Vite come in Phase 3. The multiplayer framework is chosen in a Phase 4 spec.

---

## 1. Purpose

The rules engine is the part of Tock that knows the rules. It:

- Holds the full state of a game: board, marbles, cards, round and turn.
- Lists every legal move for the player whose turn it is, and nothing else (R-6.4.4).
- Applies a chosen move: moves marbles, kills, enters home, then advances the turn.
- Runs the round flow: deal → pass → play → round end → next deal, or game end (§6).
- Decides fold and discard automatically (§6.3, §6.4).
- Detects the win (§12).
- Gives each player a view of the game with other players' private cards hidden (R-5.4).

It's built as plain, deterministic TypeScript functions with no package imports:

- Randomness is passed in, so tests are seeded and repeatable.
- `viewFor(state, seat)` produces what one seat is allowed to see.
- Phase 4 wraps the engine in a multiplayer framework, chosen in its own spec. Nothing in Phase 2 depends on that choice.

## 2. Scope

**In scope**
- Every rule in RULES.md §0–§12 that affects game logic.
- All four lobby settings as engine inputs: `TEAMMATE_CONTROL`, `HOME_LOCK`, `OPEN_HANDS`, `TURN_TIMER`.
- What a turn-timer timeout does (C-163, C-165, C-174, C-175). The clock itself isn't the engine's job.
- Hidden information: hands, hidden pass picks, face-down folded cards.
- Engine-level parts of the §13 conditionals (see §6 for the list).

**Out of scope**
| Area | Covered later in | IDs |
|---|---|---|
| UI, animation, pick → preview → Confirm flow | Phase 3 | R-6.4.3, C-160 |
| On-screen tracker layout | Phase 3 | R-5.3 (display) |
| Multiplayer framework, server, turn clock | Phase 4 spec | n/a |
| Networking, disconnect wait, rejoin | Phase 3/4 | C-164, C-166 |
| Lobby screens, seat rearranging, colour picking | Phase 3/4 | R-2.3, R-3.3, C-169 |
| Player identity and profile | Phase 3/4 | R-3.4, C-170–173 |
| Leaderboard | Its own spec | R-12.4, R-12.5, C-168 |
| Board art and pixel coordinates | Phase 3 | R-2.4 files |

## 3. Game state

| Area | Tracks |
|---|---|
| **Settings** | player count (3–8), mode (`FFA`, `2v2`, `2v2v2`, `3v3`) validated against R-3.1, `TEAMMATE_CONTROL`, `HOME_LOCK`, `OPEN_HANDS`, `TURN_TIMER` (seconds or off) |
| **Seats** | seat index 0…n−1 (Seat 1 = index 0), team (R-3.2; none in FFA). No player IDs: the engine works by seat only, and Phase 4 maps players to seats |
| **Board** | track length `18n`; per seat: Starter Spot index, Home Entry index (see §5) |
| **Marbles** | 4 per seat. Each has an ID, an owner seat and a location: `base`, `track(i)` or `home(1–4)`. "Blocker" is worked out from the location, not stored (R-8.1, R-8.2) |
| **Cards** | each card has a unique ID, a rank, a suit and a deck number. Piles: draw pile, one hand per seat, played pile (face up, discards included), folded pile (face down) |
| **Round** | round number, dealer, leader, hand size this round (5 or 4), hidden pass picks, which seats have folded |
| **Turn** | current seat, turn number, last resolved move and its kills (for the log and replays) |
| **Result** | winning seat or team, or none yet |

Colours are unique per player (R-2.3), so the "same colour" wall in R-10.7.4 is checked by **owner**. The engine doesn't store colours.

**Phases, randomness and visibility**
- State is plain JSON with no classes or functions, so any Phase 4 framework can store and send it.
- Phases:
  - `pass`: team modes only. Every player picks at once, and picks stay hidden (R-6.2.1).
  - `play`: normal turns.
  - `over`: the game has ended.
- An `Rng` argument handles shuffles, the first dealer and the timeout's random card. No seed or RNG state is stored in the game state, and it's seeded in tests.
- `viewFor(state, seat)` hides other players' hands unless `OPEN_HANDS` is ON. Folded cards and other players' pass picks are always hidden.
- The draw pile order and the RNG seed are never visible to any client. A client sees only how many cards are in the draw pile.
- The win check runs after each resolved card and moves the game to `over`.
- The engine has no undo. A resolved move is final (C-161).

## 4. Core functions

**Public API** (`src/engine/index.ts`). Every call that changes the game returns `{ ok, state, events }` or `{ ok: false, reason }` and leaves the input untouched; a refused call draws no randomness.

| Function | What it does |
|---|---|
| `newGame(settings, rng)` | Sets up (all marbles in base, random first dealer, leader on the dealer's left, R-4.1–4.3), deals round 1 (R-5.1) and settles the first turn, so a leader with nothing to do has already folded (R-6.3.1) |
| `pass(state, seat, cardId, rng)` | Records a hidden pass pick, changeable until all lock in (R-6.2.1, R-6.2.3). The last pick delivers every card at once (R-6.2.2) and settles the first turn of play |
| `listLegalMoves(state, seat)` | Lists every distinct legal option (start, forward, back 4, switch, 7 split, Joker do-nothing), with the home "go in / keep going" choice as separate options (C-162) |
| `applyMove(state, seat, move, rng)` | Applies a move only if `listLegalMoves` would offer it (R-6.4.4). Resolves kills and home entry, runs the win check after the whole card (R-12.3), then passes the turn on, folding, skipping and re-dealing as needed |
| `turnStatus(state, seat)` | Returns `play`, `discard` or `fold` (see the rule below) |
| `discard(state, seat, cardId, rng)` | Throws away a chosen card face up. Only allowed when `turnStatus` says `discard` |
| `timeout(state, seat, rng)` | Only with `TURN_TIMER` ON. Play phase: discards a random card, even a Joker (C-163, C-175). Pass phase: passes a random card (C-174) |
| `beginTurn(state, rng)` | Settles whose turn it is: skips folded or empty seats, folds automatically, deals the next round when every hand is empty (R-6.3.1, R-6.5). The calls above already run it |
| `checkWin(state)` | Returns the winning seat or team, or none (R-12.1, R-12.2) |
| `viewFor(state, seat)` | Returns a copy of the state as that seat (or a spectator) may see it: own hand, other hands as counts unless `OPEN_HANDS`, draw and folded piles as counts, own pass pick only (R-5.4) |
| `createSeededRng(seed)` | A deterministic random source; the same seed and the same accepted calls give the same game |

**Internal steps**, not exported so the first-turn fold check can't be skipped: `createBoard(n)` (§5), `setupGame`, `startRound` (reshuffle and deal, R-5.1–R-5.3), `submitPass`, `resolvePasses`.

**Fold/discard rule, worked out from one move list (R-6.3.2, R-6.4.1):**
- There's at least one legal move → `play`. A Joker always has one: do nothing (R-6.3.8).
- No legal move, and a controllable marble is on the track → `discard`.
- No legal move, and no controllable marble on the track → `fold`.

**Fold is never a player action.** The engine applies it automatically at the start of the seat's turn (R-6.3.1), moves the hand to the folded pile face down, and skips the seat for the rest of the round (R-6.3.7). There is no `fold` move for clients to send.

A Jack switch needs a controllable marble on the track, so with nothing on the track the only possible moves are home moves, starts or the Joker. That makes this the same as the three fold conditions in R-6.3.2.

**Move shapes:** `start`, `forward`, `back4`, `switch`, `split7` (1–3 parts in order, at most one part per marble), `jokerNothing`. Forward moves and 7 parts carry a `goHome` flag when there's a choice.

## 5. Board generation (R-2.1, R-2.2)

The same rules build every board from 3 to 8 players.

| Item | Formula, for seat index s (0…n−1) |
|---|---|
| Track | indices `0 … 18n−1`, clockwise |
| Starter Spot | `18s` |
| Home Entry | `(18s − 2) mod 18n` |
| Home lane | H1–H4 off the Home Entry. Home Entry + 1 = H1 … + 4 = H4 (R-11.5) |
| Base | 4 holes per seat |

**Arm layout.** Each seat owns 18 track holes. Going clockwise (all indices mod 18n, so Seat 1's leading column wraps to the end of the track):

| Track index | Role |
|---|---|
| `18s − 10 … 18s − 5` | 6-hole column (leading into this arm) |
| `18s − 4 … 18s` | 5-hole end row: Home Entry (`18s−2`) in the middle, Starter Spot (`18s`) at the corner |
| `18s + 1 … 18s + 6` | 6-hole column |
| `18s + 7` | junction to the next arm |

6 + 5 + 6 + 1 = 18 holes. The engine tags each hole with its role so Phase 3 can draw any player count without the `board_3p.*` files. The engine itself only uses the indices.

**Derived tables, generated and tested rather than typed in:**
- **Teams:** come from R-3.2.
- **Hand sizes:** deal 5 right after a reshuffle and 4 otherwise. Reshuffle when fewer than `n × next hand size` cards are left. A test checks this reproduces the R-5.1 table for every n. For example, 7 players with 2 decks (108 cards) deal 35 + 28 + 28 = 91, leaving 17. That isn't enough for another 28, so the deck is reshuffled.

## 6. Test plan

- Rules logic is written **test-first**. Each test name starts with its rule ID, e.g. `C-042: landing on your own marble is illegal`.
- A **scenario builder** sets up a test: it places marbles, hands and settings by seat, so each case reads like its RULES.md row.
- The plan is **one test (or more) per C-xxx**. A row that depends on a setting gets a test for each value.

### Conditionals, by RULES.md §13 section

| §13 section | Test file | IDs |
|---|---|---|
| A. Pass & fold | `pass-fold.test.ts` | C-001 – C-013 |
| B. Starting | `starting.test.ts` | C-020 – C-026 |
| C. Forward movement | `forward.test.ts`, `home.test.ts` | C-040 – C-056 |
| D. Four | `four.test.ts` | C-060 – C-068 |
| E. Seven | `seven.test.ts` | C-080 – C-094 |
| F. Jack | `jack.test.ts` | C-100 – C-107 |
| G. Late game & control | `late-game.test.ts` | C-140 – C-146 |
| H. App (engine part) | `app.test.ts` | C-161 (no undo), C-162 (each choice is its own option), C-163 and C-165 (timeout = random discard), C-167 (reshuffle), C-174 (pass-phase timeout), C-175 (timeout with a Joker) |
| H. App (deferred) | none | C-160, C-164, C-166, C-168 – C-173. Marked "Phase 3/4" in a checklist test so every ID is accounted for |

### Rules without their own C-id

| Test file | Rules |
|---|---|
| `board.test.ts` | R-2.1, R-2.2 for n = 3–8; arm roles |
| `setup.test.ts` | R-3.1 modes allowed per player count, R-3.2 teams, R-4.1–4.3 |
| `deal.test.ts` | R-5.1 table, R-5.2 reshuffle takes in every pile, R-5.3 dealer rotation and leader |
| `visibility.test.ts` | R-5.4 with `OPEN_HANDS` OFF and ON; hidden pass picks; folded cards; draw pile order and RNG seed never in any client view |
| `pass.test.ts` | R-6.2.1–6.2.6, including 3v3 odd and even rounds |
| `round.test.ts` | R-6.3.7 fold skips the seat, R-6.5 round end |
| `cards.test.ts` | §10.1–10.9, one test per card |
| `home.test.ts` | R-7.8, R-7.9, R-11.1–11.5 |
| `control.test.ts` | R-9.1–9.6 |
| `win.test.ts` | R-12.1–12.3 |

### Invariant simulation (`simulation.test.ts`)

Bots play seeded games across every player count, mode and setting combination. About 70% of the time they pick a move that makes progress (starts, advances or enters home), and a random legal move otherwise. The test reports the longest game in turns. After every move the test checks:

- every seat still has exactly 4 marbles
- the total card count never changes
- no space holds more than one marble
- no marble ever leaves home
- every move played was in `listLegalMoves`
- every game ends within 5,000 turns. Hitting the cap fails the test

## 7. Acceptance criteria

Phase 2 is done when:

1. Every engine-scope C-xxx and R-rule in §6 has a passing test, and every other C-id is explicitly marked deferred.
2. Boards and hand sizes are correct for 3–8 players, and all modes and all four settings are covered.
3. The simulation runs 1,000+ seeded games with zero invariant failures.
4. A seeded game played only through the public engine API reaches a later round in a test, and `viewFor` hides other players' hands unless `OPEN_HANDS` is ON.
5. TypeScript runs in strict mode with no type errors.
6. There's no UI or network code, and no packages beyond the approved stack.
7. Any later rule question goes through you first and is added to RULES.md before it's built.

## 8. Resolved questions

All defaults were accepted. Decisions that affect gameplay are now conditionals in RULES.md v0.6. The other two are engine choices recorded here only.

| # | Question | Decision | Recorded as |
|---|---|---|---|
| Q1 | How do seat numbers map to engine indices? | Seat 1 = index 0, so Seat 1's Starter Spot is track 0 | This spec (engine only) |
| Q2 | With `HOME_LOCK` ON, can a backward 4 cross your own Home Entry? | Yes. `HOME_LOCK` limits forward moves only | C-068 |
| Q3 | What counts as a fit into home? | Ending on any empty home space without passing a home marble | C-052 |
| Q4 | Last marble home part-way through a 7, and the rest has no legal marble to move | That split is illegal; other splits may still be legal | C-093 |
| Q5 | Does `TURN_TIMER` apply during the pass phase? | Yes. A random card is passed | C-174 |
| Q6 | Timeout while holding a Joker? | A random card is still discarded | C-175, R-6.3.8 |
| Q7 | Where does a started teammate marble go? | The teammate's own Starter Spot, with the R-8.7 rules | C-026 |
| Q8 | Build boards without the `board_3p.*` files? | Yes, from §2 alone | This spec (engine only) |
| Q9 | 3v3 pass parity and reshuffles | Counts from round 1 of the game; reshuffles don't reset it | C-013 |
