# Spec addendum: Legal moves from a SeatView, and validateMove (Q20)

**Status:** Approved (Blake, 2026-12-05). Open questions 1–5 decided (§6).
**Rulebook:** `docs/RULES.md` v1.3 · **Base specs:** `docs/specs/rules-engine.md`, `rules-engine-v1.0.md`, `rules-engine-phase3-addendum.md` (everything not changed here still applies)
**Parent:** `docs/specs/phase-4-online.md` §5.1–§5.3, §10.5, Q20 · **Plan:** `docs/plans/phase-4-plan.md` Task 0.1b · **Evidence:** `docs/plans/phase-4-step0-results.md`

No rule changes. This addendum moves *where* the existing legal-move search runs. It does not change *what* is legal.

---

## 1. Why

Step 0 measured the worst-case 7 (6,946 splits):

| Measure | Now | Limit |
|---|---|---|
| Worker CPU per request (`listLegalMoves` + per-action path + rehydrate) | ~31 ms p50, 75 max | 10 ms (Workers Free) |
| Per-action path, desktop | 14.3 ms, of which `listLegalMoves` for the next actor ≈ 12 ms | 10 ms |
| The 7-holder's batch | 984,513 B | 1 MiB (1,048,576 B) |

Almost all of the cost and size is one thing: the server lists every legal move for the next actor and sends the list. Q20's fallback is that each phone lists its own moves from its own `SeatView`, and the server checks only the one move submitted.

## 2. What changes in the engine

### 2.1 `listLegalMoves` accepts a SeatView
```ts
export function listLegalMoves(s: State | SeatView, seat: number): Move[];
export function turnStatus(s: State | SeatView, seat: number): TurnStatus;
```
- A `State` behaves exactly as today.
- A `SeatView` is widened with the same `withOwnHand` step `noMoveReason` already uses (addendum A4, `src/engine/reason.ts`). Other hands become `[]`, `drawPile` and `foldedPile` become `[]`, and `passes`/`passTimedOut` become empty. `withOwnHand` moves to a shared module so both functions use one copy.
- A view that can't see `seat`'s hand (another seat's view, or a spectator's) gives `[]` from `listLegalMoves`, never a guess. `turnStatus` on such a view throws, because there is no honest answer and callers must not ask.
- **Why this is exact, not an approximation:** the legal-move path (`legal.ts`, `seven.ts`, `control.ts`, `walk.ts`, `query.ts`) reads only `settings`, `board`, `team`, `marbles`, `phase`, `turn`, `result`, `round.folded` and `hands[seat]`. Every one of these is in the seat's own `SeatView` (R-5.4). It never reads another hand, the draw pile, the folded pile or pass picks. A test proves this (§4.2), so any future rule that depends on hidden data fails loudly instead of silently diverging.

### 2.2 `validateMove`
```ts
export function validateMove(s: State, seat: number, requested: unknown):
  | { ok: true; move: Move } // the engine's canonical move, as applyMove will use it
  | { ok: false; reason: string };
```
- A thin public wrapper over the existing `findLegalMove` (`legal.ts`). That function already checks a 7 part by part through `validateSplit` without listing every split, and checks other cards against that one card's moves only.
- Reasons: the engine's existing turn refusals, shared with `discard`/`timeout` (`'the game is over'`, `'not the play phase'`, `"not this seat's turn"`, `'this seat has folded'`), then `'card not in hand'` and `'not a legal move'`. (Built with the existing wording rather than new variants, 2026-12-05.)
- `applyMove` keeps calling `findLegalMove` itself. `validateMove` is for the server to refuse early (before any rng is touched) and to log a reason code (spec §9: code only, never the move).
- `{ ok: true; move }` returns the canonical move, which differs from the plan's `{ ok: true }`. Returning it costs nothing and lets the server log/apply the engine's own object (decided, §6 item 2).

### 2.3 Unchanged
`applyMove`, `discard`, `pass`, `timeout`, `previewMove`, `noMoveReason`, `viewFor`, `eventsFor`, randomness, and every rule.

## 3. Protocol and server changes (Phase 4 spec, applied after approval)

| Where | Today | After Q20 |
|---|---|---|
| §5.3 `batch` / `snapshot` | `legalMoves` for the seat to act | **removed**. The phone runs `listLegalMoves(view, mySeat)` on the `view` it was sent. |
| §5.3 `status` | `turnStatus(state, seat)` on the server | still sent by the server: `turnStatus` stops at the first legal move (`hasLegalMove`), so it is cheap. The phone may also compute it from its view; the server's value wins if they differ (logged as a client bug). |
| Server, each accepted action | `listLegalMoves` for the next actor | not called. `validateMove` on the submitted move only. |
| §5.4 `NetworkSession.legalMoves(seat)` | cached from the batch | computed locally from the cached view, memoised per `seq`. |
| Bots online | none (Phase 4 has no online bots) | unchanged |
| Phase 3 `LocalSession` | `listLegalMoves(state, …)` | unchanged (it holds the full state). |

### 3.1 How hidden information stays hidden
- **Nothing new leaves the server.** The phone gets only its `viewFor(state, seat)`, exactly as before. Removing `legalMoves` *reduces* what is sent.
- The phone's move list is built from data the phone already has: the public board plus its own hand (R-5.4, R-6.2.1). It can't reveal anything the view doesn't.
- A list sent by the server could itself leak hidden facts, e.g. whether a teammate can play. A list built on the phone can't, because it never saw those facts.
- The hidden-info scan in every room test (spec §10.2) keeps running unchanged. It also gains one assertion: no outgoing message has a `legalMoves` field.
- The server never trusts the phone's list: every submitted move goes through `validateMove`/`applyMove` on the full `State` (R-6.4.4). A modified or out-of-date phone can only get refusals.

### 3.2 How the server's CPU and message size drop
- **CPU:** the per-action path loses the ~12 ms `listLegalMoves` call. What remains is `applyMove` (with `findLegalMove`), `viewFor`/`eventsFor` per seat, `turnStatus` for the next actor and the JSON stringify. Desktop estimate: ~2 ms in the worst case. The Worker figure must be measured (§4.4), not assumed.
- **Message size:** the worst batch goes from 984,513 B to roughly the size of a view plus events. Estimate: under 16 KB at 8 players. The 1 MiB risk (plan Review Focus 1) goes away.
- **Phone cost:** none new. Phase 3 already runs `listLegalMoves` on the phone for every local game (and the 7 picker on top of it, 35.7 ms desktop in the Phase 3 bench). The phone also no longer parses a ~1 MB batch.

## 4. Test plan (no full games)

States come from `scenario()` (`test/helpers/scenario.ts`), `nearEnd()` (`test/helpers/shortRuns.ts`) and the Step 0 fixture `test/fixtures/worst-seven.json`. Nothing replays a whole game. File: `test/engine-seatview-moves.test.ts` (top level of `test/`, for the coverage gate). Titles start with the rule ID.

### 4.1 Agreement: view list = state list
For each state below, and for the seat to act, `listLegalMoves(viewFor(s, seat), seat)` deep-equals `listLegalMoves(s, seat)` (same moves, same order):
- `R-8.7`: starts with A/K/Joker, including a start that kills (C-022) and a blocked own Starter Spot (C-021).
- `R-7.3`/`C-044`: forward moves with two home-fit options.
- `R-10.6`: back 4.
- `R-10.5`/`R-8.5`: Jack switch with a Blocker that the seat can and can't pick.
- `R-10.1`: Joker "do nothing".
- `R-10.7`: 7 splits with kills along the way, and the **worst-case-7 fixture (6,946 splits)**.
- Teammate control ON in a team mode (R-3.2, controlling a teammate's marbles); HOME_LOCK ON; OPEN_HANDS ON and OFF.
- Not the seat's turn, a folded seat, the pass phase, a finished game → both give `[]`.
- `turnStatus(view, seat)` equals `turnStatus(state, seat)` for play / discard / fold states (R-6.3.2, R-6.4.1).

### 4.2 Hidden data can't matter
- `R-5.4`: for a scenario state, scramble every hidden part of the `State` (other hands, draw pile order and contents, folded pile, other seats' pass picks). `listLegalMoves(view, seat)` and `listLegalMoves(state, seat)` are both unchanged. This test fails if any rule ever starts reading hidden data.
- `R-5.4`: another seat's view, and a spectator's view (`viewFor(s, null)`), give `[]`.

### 4.3 `validateMove`
- `R-6.4.4`: every move in `listLegalMoves(s, seat)` is `ok`, and `move` deep-equals it. For the worst-case 7, all 6,946 are checked; it must still be fast.
- `R-6.4.4`: refused, with the listed reason: a card not in hand, a card of another seat, not your turn, a folded seat, the pass phase, a finished game, an extra field, a forward with the wrong step count, a 7 whose parts total 6 or 8 (R-10.7.1), a 7 with a part that isn't legal at its point in the split, a switch onto a Blocker the seat doesn't control (R-8.5).
- `R-6.4.4` agreement, seeded: from 5 scenario states, 200 seeded mutations of listed moves each (change one field). `validateMove(...).ok` is true exactly when the mutation is still in `listLegalMoves`.
- `C-163`: a refused `validateMove` draws no rng and changes nothing.

### 4.4 Re-measure (Task 0.1b's last step)
- The bench (`scripts/bench-worker/bench.ts`) drops `listLegalMoves` from `perActionMs` and adds `validateMove` of the 7 actually played, plus the phone's `listLegalMoves(view, seat)` timed separately as the phone-side reference.
- Desktop numbers via `BENCH_LOCAL=1`, then the guarded `bench-worker` Worker again (deployed, measured with `wrangler tail`, deleted), **only after Blake OKs the redeploy**.
- Results appended to `docs/plans/phase-4-step0-results.md`.

## 5. Acceptance criteria
1. `listLegalMoves(viewFor(s, seat), seat)` equals `listLegalMoves(s, seat)` on every state in §4.1, the worst-case 7 included. `turnStatus` agrees too.
2. Scrambling hidden data never changes either list (§4.2).
3. `validateMove` accepts exactly the listed moves, gives the reasons in §2.2, and draws no rng.
4. `listLegalMoves(State)`, `applyMove` and every existing engine test are unchanged and green; no rule changed.
5. Worker CPU per action at the worst-case 7: **p99 < 10 ms**. The worst-case batch is **under 64 KB**. If CPU is still over → stop and tell Blake (Workers Paid, Q2).
6. Phase 4 spec §5.3, §5.4 and §10.5 item 10 updated as in §3 ("engine unchanged" → "changed only by this addendum").
7. `npm test` and `npm run typecheck` green; no new packages.

## 6. Decided questions (Blake, 2026-12-05)
1. **API shape:** one `listLegalMoves(State | SeatView, …)`, the same pattern as `noMoveReason`.
2. **`validateMove` result:** `{ ok: true; move }` with the engine's canonical copy.
3. **`status` source:** the server keeps sending `status`.
4. **Re-bench on Workers:** yes. Redeploy the guarded `bench-worker`, measure, then delete it.
5. **Version skew:** nothing special. The refusal shows as today, and the protocol version check (spec §7.6) forces the update.
