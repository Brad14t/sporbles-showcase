# Tasks from RULES.md v1.0 (design alignment)

**Source:** `docs/RULES.md` v1.0, which follows `docs/design/DESIGN-SPEC.md` §19 (approved 2026-12-03).
**Process (CLAUDE.md):** write a spec addendum first, `docs/specs/rules-engine-v1.0.md`. Get approval, then plan and build test-first, with one commit per task.

## 0. Do this first: keep the test suite green
- [ ] **Coverage gate.** `test/rule-coverage.test.ts` parses every C-id, so the new IDs will fail it until each one has a test or is listed as deferred.
  - Engine-tested: C-178, C-179, C-186.
  - Add to `DEFERRED`:
    - C-176, C-177 (lobby, Phase 4)
    - C-180, C-181 (UI, Phase 3)
    - C-182, C-183 (session layer)
    - C-184 (leaderboard)
    - C-185 (UI)
    - C-187 (chat)
- [ ] **C-160 and C-161 wording changed.**
  - C-160 stays deferred.
  - The C-161 test ("no undo, a resolved move is final") still applies. Check that its title still matches.

## 1. Engine (`src/engine/`, pure and seeded, same rules as Phase 2)
- [x] **E1. Elimination roll (R-15.1, C-178, C-179)**
  - `eliminationChance(state) = 0.25 + 0.41 × min(1, totalHome ÷ (2n))`, with a 0.66 maximum.
  - Inside `applyMove`, each kill draws from `rng`. On a hit, it draws an elimination type from 1 to 6.
  - Positions don't change: an elimination ends the same way as a kill.
  - Tests: the formula table for n = 3, 4, 6 and 8; the cap; a seeded hit and miss; a 7 with 2 kills rolls twice at one chance; the same seed gives the same result.
  - ✅ **Decided (Blake, 2026-12-03):** for a 7, the chance is worked out **once, when the card is played**, before any part resolves. Each kill gets its own roll at that chance (C-179).
- [x] **E2. Kills, eliminations and deaths per seat (R-15.3, C-186)**
  - Add `state.stats[seat] = { kills, eliminations, deaths }`, updated in `applyMove`.
  - It's public in `viewFor`, so it survives a rejoin.
- [x] **E3. Richer kill events for the UI**
  - The `kill` event gains: attacker seat, victim marble, the track index where it died, whether the attacker ended on that space (this decides where the gravestone goes, C-185), the 7 part index, and `eliminated` with `eliminationType`.
  - Events stay in part order.
- [x] **E4. UI helpers (read-only)**
  - `progress(state)`: `min(1, totalHome ÷ 2n)`. Used for the elimination chance and the speed-up (DESIGN-SPEC §14.5).
  - `turnOrder(state)`: previous · current · next.
  - `nextRoundLeader(state)`: who starts the next round, for the "Starting next" pill.
- [x] **E5. Simulation**
  - Add these invariants:
    - an elimination never changes where marbles end up compared to a kill
    - total kills equals total deaths
    - the elimination rate stays close to the chance over many games

## 2. Pure modules, outside the engine (can be built now, wired up in Phase 4)
- [x] **L1. Color fight (R-2.3, C-176, C-177)**, in `src/lobby/colorFight.ts`.
  - Its own seeded deck of number cards 2–10. Ties draw again.
  - With 3 or more players on one color, the highest keeps it and the rest pick in draw order.
  - The result is a list of players who must pick a new color.
- [x] **S1. Collusion vote (R-15.4, C-182, C-183)**, in `src/session/collusion.ts`.
  - Tracks one vote per player per round, the accused players and a 20 s deadline (time passed in as an input).
  - It passes only when yes votes are more than half of all players.
  - It has no access to game state.

## 3. Needs its own spec first
- [ ] **B1. Play vs AI (R-15.5, C-184)**, in `src/bots/`.
  - Easy, Medium and Hard bots work from `viewFor`, so they can't cheat.
  - The Impossible bot takes the full `State`.
  - ⚑ DESIGN-SPEC §14.8 says Hard uses "boardgame.io's look-ahead bot". boardgame.io isn't in the stack, so Hard needs our own search.
- [ ] **LB1. Leaderboard (R-12.4, R-12.5)**
  - Data: wins (each winning teammate gets one), kills, eliminations, deaths.
  - Bot games and abandoned games are excluded.
  - Storage is chosen with Phase 4.

## Phase 4 (multiplayer spec)
- [ ] **Stats migration for saved games.** A `State` saved before v1.0 has no `stats` (R-15.3), and `applyMove` would crash on it. The Phase 4 spec must decide how to handle it (e.g. fill zeros on load) once saving exists. (From the E1–E3 checkpoint review, 2026-12-03.)

- [ ] **Never send hidden data to clients.** The Phase 3 local save holds the seed, `botSeed` and every seat's actions (including pass picks); with a deterministic engine the seed alone reveals every hand and the draw order. That's acceptable on one phone against bots, but the networked session must keep the seed, `botSeed` and other seats' actions on the server and send each client only its `view(seat)`, `history(seat)` and filtered events. (From the Phase 3 🔍 R1 review, Blake, 2026-12-03, R1.)
- [ ] **Turn deadline on rejoin.** The Phase 3 saved game stores no turn deadline, so a force-quit and Rejoin restarts the current player's timer. The Phase 4 spec must decide whether the server keeps the real deadline across disconnects (C-164, C-165). (From the Phase 3 🔍 R1 review, Blake, 2026-12-03, R1.)

- [ ] **The server owns the turn timer.** Online, the deadline is set and enforced by the server, not by each phone. Phase 3 starts a player's countdown when their phone's animations finish (Blake, 2026-12-04); the Phase 4 spec must decide how that works when phones finish animating at different times (e.g. a fixed allowance for animations, the acting player's phone, or the slowest phone). (From the Phase 3 Step 4 review, Blake, 2026-12-04.)

## 4. UI only (Phase 3, no engine change)
- Tap-to-play, the kill double-tap (C-180, C-181), "burn" wording, gravestones (C-185), the turn bar, chat (C-187), elimination animations, and the crowded-marble callouts.
- [ ] **Phase 3 note:** turn bar 'previous' should show the last player who moved; revisit turnOrder. Today `turnOrder` (E4) returns the nearest active seat counter-clockwise, so a seat that just played its last card is skipped. (From the v1.0 final review, 2026-12-03.)

## ✅ Flags resolved (Blake, 2026-12-03)
1. **First turn follows R-4.3.** The player clockwise from the dealer goes first. DESIGN-SPEC line 505 is corrected in the same session.
2. **No boardgame.io.** DESIGN-SPEC §4, §5, §7 and §9 are marked superseded by the engine spec. The §1 stack and the §14.8 Hard bot are corrected too.
