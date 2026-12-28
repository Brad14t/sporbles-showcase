# Later (backlog)

Minor items. None block release. Items finished in the Phase 5 backlog sweep (2026-12-10) are removed.

## Deferred, with the Phase 5 item each goes with

- [ ] One-frame flash of the last screen on reopen. Needs a device check and maybe a design change. **With: Phase 5 screens.**
- [x] ~~The 4 minor items from the online-bots Step 1 review were lost and can't be recovered.~~ Closed 2026-12-11: the bot-levels review 1.1 covered that code again.

## Phase 5 polish: bring design patch screens into the build (Blake, 2026-12-15, Regal Task 11)

- [ ] 08 Game starting: show the dimmed board behind the countdown, as every theme's frame does (the 2026-12-03 decision was for before the board existed).
- [ ] 06 colour-fight banner: the two names in "Blake and Jo both have Lime…" are bold in the frames (needs markup, every theme).
- [ ] 09 layout vs frames, every theme: the header and turn bar sit higher in the build, there is a ▶ on the current player, and the hand has a ✕ cancel button in the frames only.
- [ ] 02 Join: the gallery's default fixture shows 3 letters (KQW); the frames show KQWZ with Join enabled. The lobby code is drawn "#KQWZ" in the frames and "KQWZ" in the build (all themes).

## From bot-levels review 1.1 (2026-12-10)

- [ ] F4 (Low): a stored game with bot seats but no `botSeed` schedules no `botAct` (`room.ts:750`, `game.ts:313`). `startGame` writes both together, so only a damaged save gets here. Not reachable from any build.
- [x] ~~F5 (Nit): offline the bot's `legalMoves` come from the full `State` (`session.ts`); online, from its `SeatView` (`bots.ts:41`). Same result today (engine-seatview-moves). **With: bot-levels Task 7.1** (the `decide` dispatch takes the view on both paths).
- [ ] F1 test covers only the timer-off, first-legal-move branch of the offline bot fallback (`test/session-bots.test.ts`). The timeout-first branch (timer on) and the pass-phase `pass` have no test. Found by the 1.2 review.
- [ ] `docs/plans/bot-levels.md` F1 row cites `session.ts:113-121`; `runBot` now runs to line 129 (nit).

## From bot-levels Step 3 (2026-12-10)

- [ ] Positions fixture is 1 MB; trim if the repo gets heavy.
- [x] ~~R3 minor: only 7 splits are capped, so an 8-seat FFA crowded board with hand J J Joker Joker Q scores 250 positions against `mediumNodeCap(0)` = 200 (stored max is 82). Cap non-split moves too, or give "~200" headroom; add that position to the guard.~~ Done 2026-12-11 (device-test T2/T3): one card per rank at the first ply; the position (was 249) is in the Medium guard.
- [x] ~~R3 minor: nothing checked that `medium.ts`, `score.ts`, `hard.ts` never import `State`.~~ Added in 4.4; Task 5.1 adds that only `impossible.ts` imports `State`.
- [ ] R3 minor: the EPS tie in `bestMove` isn't transitive, so the choice can depend on move order (deterministic, cosmetic).

## From bot-levels Step 5 (2026-12-10)

- [ ] Task 5.2: the test "passes the card that most helps the partner's known hand" passed before the build, because Hard's pass (which 5.1 used) picks the same 5 from the board alone. The partner-already-holds-a-5 test is the one that drives the build.
- [ ] Impossible burns with Medium's rule (no search over which card to burn). The search does model other seats' burns, one per rank.
- [ ] R5 finding 4 (Nit): the C-051 filter (no teammate kill) runs at the root only; deeper plies may value lines by teammate kills the bot's side would never play. Only the root move is played, so C-051 holds.
- [ ] R5 finding 5 (Nit): a stale `botAct` that does nothing still ends the alarm (F2 `break`); one extra alarm invocation, harmless.

## Spec approved (patch-2, 2026-12-10); built by `patch-2-build.md`

- Both items here are built: offline rename (task 3) and admin aliases (task 4).

## From the sweep review (2026-12-10)

- [ ] The latest-answer test covers `latestGate` with a copy of the App's pattern, not App's `refreshLb`. Move gate + load + apply into one small module and test that.
- [ ] The post-save `getAdminPlayers` in App.tsx (the Admin sheet's `onCall`) isn't gated or cancelled, and `?? adminPlayers` can read a stale list.
- [ ] The admin-list effect is covered only through its pure key (`adminListKey`); the effect wiring itself is a device check (no DOM tests).
- [ ] The hand-written Directory stub in `server-worker-routes.test.ts` copies the DO's method names, so it can drift from `DirectoryDO`.
- [ ] A changed token with the same player ID would not refetch the admin list (the key is the ID only; doesn't happen today).

## From patch-2 tasks 1–4 (2026-12-10)

- [ ] The phone still reads server messages with a plain cast (`socket.ts`); only the rematch-wait fields have a checker (`readRematchWait`). A full `ServerMsg` checker would guard against an older or newer server.
- [ ] During a rematch wait, a dropped player's 7 s grace ending re-sends the lobby with the same `back` (one extra message; harmless).
- [ ] Some guard tests passed before their build step because the behaviour already held (Q17b no-hidden-info scan; §11.1 aliased-to-someone-else, bad token first, unset secret). They guard against regressions rather than drive the change.

## From patch-2 tasks 5–8 (2026-12-10)

- [ ] 06 Lobby mode: 4–5 small buttons are 31 pt tall in WebKit (the timer controls, probably), under the 44 pt rule. Also in the old `default` frame, so not new in patch-2.
- [ ] 21 Leaderboard: the `lbd-chip` row runs past the right edge of the 393 pt frame (a sideways-scrolling chip row, by design?). Confirm it is meant to scroll; also in the `default` frame.
- [ ] `NotBuilt` (placeholder for a screen not yet built) still uses the `.crash` look; no live route reaches it any more. Remove it, or give it the Notice card.
- [ ] The scratch WebKit pass (393×852 frames: width, sideways overflow, buttons ≥ 44 pt) lives only in a scratch script; if wanted again, add it beside `scripts/layout-geometry.mjs`.
- [ ] Review: the drop test (Q17b back grows/shrinks) doesn't assert the seat stays `online` until the 7 s grace ends.
- [ ] Review: no test that OnlineGame wires Leave rematch to `onExit('left-game')`.
- [ ] Review: the Notice words test compares `NOTICE_WORDS` with literals, not with the frames.
- [ ] Review: `helloSync` leaves `busy` true if `hello()` throws (storage error); add a `finally` (older issue, the `online` retry depends on it).
- [x] ~~Settings version is hard-coded 1.0.0 (Settings.tsx:12); read it from package.json.~~ Done 2026-12-11 (device-test T0): package.json version + short commit.

## From bot-levels task 2.2 `boardAfter` (2026-12-10)

- [ ] `previewMove` isn't guarded by a T5-style Proxy test (reads only the four `BoardView` keys). It goes through the same helper, but `resolveBoard` spreads its input, so a `SeatView` passed straight to it is copied whole; `boardAfter` picks the four keys first, `previewMove` doesn't (harmless: it returns only steps and events).

## From bot-levels tasks 3.1–3.4 Medium (2026-12-10)

- [ ] `test/fixtures/bot-positions.json` is 1 MB (197 full States minus `board`). Storing card ids instead of card objects would cut it by about half if it starts to slow the suite.
- [ ] `scripts/gen-bot-positions.ts` runs with `npx jiti`, which is installed only as a dependency of another package (not in `package.json`). If it ever goes away, switch to the env-flag test pattern of `server-bench-fixture.test.ts`.
- [ ] `medium.ts` `passTargetOf` repeats the engine's `passTarget` (R-6.2.2), which isn't exported from `src/engine/index.ts` and takes a `State`. A test keeps them equal; exporting a `BoardView`-safe version from the engine would remove the copy.
- [x] ~~Score (§2): in team modes teammates always count like own marbles (the spec's "Team modes score the team"). The R-9.3 test checks TEAMMATE_CONTROL ON and all-home; with it OFF the score is the same, so no level treats OFF differently. Confirm that's the intent of the plan's R-9.3 line.~~ Blake confirmed 2026-12-10: team modes score teammates like your own.
- [ ] Score danger term counts only forward reach 1–13 from an opponent marble behind; it ignores 4-back, Jack switches and a start onto an occupied Starter Spot (C-022). Fine for Medium. Since 2026-12-11 Hard drops it for its own marbles (threat model instead) and Impossible's FFA leaves use an exact kill check; it still prices opponents' and teammates' danger.
- [ ] Two Task 3.4 tests passed before their code: R-10.1 Joker (falls out of 3.3's scoring) and the R-6.2.2 pass-target guard. They guard against regressions rather than drive the change.
- [ ] `boundaries.test.ts` now lets `src/bots/` files import each other (`./score`, `./easy`); outside imports are still only the engine index and `colorFight`.

## From bot-levels Step 4 Hard (2026-12-10)

- [ ] Threat model (4.1): a 7 is checked per target (a part of 1–7 landing on it) instead of listing every split (1,000+ per probe made the worst position 700 ms). It assumes the rest of the 7 fits (R-10.7.1) and ignores R-10.7.8's control-OFF hand-over, so it can overstate a 7 threat slightly.
- [ ] Threat model (4.1): only opponents count as threats; a teammate's kill (legal, R-10.7.3) is left out, since C-051 bots avoid it and partners rarely do it on purpose.
- [ ] Threat model (4.1): each later seat counts once and seats are taken as independent; a seat that plays twice before Hard's next turn (Hard out of cards) is counted once, and the card Hard passed to its partner isn't used as known.
- [x] ~~For Task 4.4 (CPU): the plan scored every follow-up uncounted (worst 244 ms).~~ Done in 4.4: `HARD_NODE_CAP` = 1,000 counts every position scored; worst ~40–50 ms locally.
- [ ] Hard team play (4.3): `LEAD_GUARD` and `STARTER_BLOCK` are both 0.5 × a marble's worth, Claude's pick (the spec gives no size). Tune with `bots:arena` (Blake). Both apply to every teammate (3v3 has two).
- [ ] Hard pass (4.3): "what I lose" uses its best single move with and without the card (threat model included), not the two-turn plan, to keep the pass cheap (stored pass positions: p50 9 ms, max 36 ms).
- [x] ~~R4 minor: `HARD_NODE_CAP` isn't enforced on the first ply; Medium's one-ply scoring is bounded only by `SPLIT_CAP` per 7, so 4–5 sevens (multi-deck) with many marbles out could pass 1,000 on their own. Dedupe same-rank cards at the first ply (two Jacks give the same boards and double the cost), or cap it.~~ Done 2026-12-11 (device-test T2): `scoredMoves` keeps one card per rank; an 8-seat five-7s hand (was 1,012) is in the Hard guard.
- [ ] R4 minor: C-051 (no teammate kill unless forced) is judged on the truncated follow-up / pass-probe move list, so a cut list can make a teammate kill look "forced". Affects only the valuation (the team score already counts the loss), never the move played.
- [ ] R4 minor: the threat model's `listLegalMoves`/`boardAfter` work isn't counted in `HARD_NODE_CAP` (only scored positions are). Say so in spec §4, and have `bots:bench` (6.1) time it.
- [ ] R4 minor: the cap-hit determinism test runs one seed twice in one process; add a seed-1 vs seed-7 check on a position with no tie.
- [ ] R4 note: the reviewer's single cold runs put a 3v3 pass at ~120 ms and play at ~48 ms; warm best-of-6 is ~24 ms after the loss cache. `bots:bench` should report cold first-call time too.
- [ ] Guards that passed before their code (they guard against regressions rather than drive the change): 4.1 R-5.4 hidden-hands and R-15.5 legal-move sweeps (on the Medium stub); 4.3 R-5.4 pass, C-051 and the stored-pass sweep.

## From the bot-level arena fixes checkpoint review (2026-12-11)

- [x] ~~Impossible FFA: which score a line that ends the round uses.~~ Blake, 2026-12-11: the shared score with its danger term (spec §2.3). Built: a last-ply leaf that plays the round's last card now keeps it too.
- [ ] Impossible FFA: a last-ply leaf is marked as ending the round only when it plays the last card held. A kill that will fold the remaining seats (R-6.3.6, on their next turn) isn't seen at the leaf, so that leaf still gets the exact kill check (folded-to-be seats kill nothing, so the loss there is 0).
- [x] ~~Impossible `bestReply` throws OUT (budget spent) when the seat to move holds no card.~~ Done 2026-12-11 (device-test T1): returns null, takes no nodes.
- [x] ~~Scratch judge (Hard opponents reply, then the root's best next move; one turn deep): against the old Impossible, the new FFA picks were better on 14 positions and worse on 24; Hard's danger fix rated 9 better and 9 worse. It is a rough check that prices danger the old way. The arena decides.~~ Closed 2026-12-11: note only; arena run 3 decided.
- [x] ~~`bots:bench` cold worst for Medium (50.7–58 ms) and Hard (122–124 ms) is over the §4 ceilings (50 / 100).~~ Blake, 2026-12-11: warm ceilings stay 50 / 100 / 200 ms; one cold first-call ceiling of 200 ms for every level (spec §4). All levels are under it.
- [ ] Impossible beats Hard in FFA by 1.85× fair share (arena run 3: 37%, interval 30–43%, bar 32%; run 2 was 32%). Strength upgrade candidate after launch.

## From bot-levels Tasks 7.1 and 7.3 (2026-12-11)

- [ ] `BotLevel` is defined twice: `src/bots/decide.ts` (session, bots) and `src/shared/protocol.ts` (phone/server wire), since UI code may not reach `src/bots` except through the session. A test keeps the lists equal.
- [ ] `LobbyView.botLevel` (top level) is kept for builds from before per-bot levels and now carries the first bot's level. The phone's `lobbyLive.ts` still reads it until Task 7.4 switches to `seats[].botLevel`; drop it once no old build is in use.
- [x] ~~The 04 row (`isSelectable`) still offers Easy only, so a remembered level can't be other than Easy until Task 7.2.~~ Closed 2026-12-11: Task 7.2 built.
- [ ] The R-5.4 per-level message scan checks for the words `options`, `nodes`, `score`, `depth` and `botSeed`; it can't prove a search value isn't sent under another name (Impossible returns only a `BotAction`, which is what keeps it safe).

## From bot-levels Tasks 7.2, 7.4 to 7.6 (2026-12-11)

- [ ] The "Impossible under 300 ms on iPhone 16" check (spec §4) has no dev-only timing line yet, so device check row 2 is by feel. Add the line (dev builds only) if Blake wants the number.
- [ ] The level order lives in three places now: `src/bots/decide.ts`, `src/shared/protocol.ts` and `DIFFICULTIES` in `src/ui/logic/playVsAi.ts` (the UI may not import protocol values, `boundaries.test.ts`). The 05 chip cycle (`botLevelTap`) uses the UI copy; the server cycle test covers the other.
- [ ] 05 with 4 people-and-bots rows scrolls (Leave lobby is below the fold in No theme, Clean and Christmas); the frames say the same. The design frame lights FFA with 4 players, which R-3.1 doesn't allow, so the app's mode list differs from the frame there.
- [ ] Christmas 05 stockings are 13 pt taller in the app than in the frames (inherited, also in the default frame); the ✕ badge and gold tag follow the frame's look, not its exact position.


## From the R7 review of bot-levels Step 7 (2026-12-11)

- [ ] The level list is now in five places (`decide.ts`, `protocol.ts`, `storage.ts`, `DIFFICULTIES`, `BOT_RANK` in `LobbyWaiting.tsx`); only the first two are tied by a test. `botLevelTap` repeats `nextBotLevel`.
- [ ] The 04 level row is `role="radio"` without roving tabindex or arrow keys (fine for touch and VoiceOver; matters with a keyboard).
- [ ] The 04 pick is remembered when Start is tapped, not when the segment is tapped.
- [ ] The ✕ and level chip are buttons inside a `role="button"` row (nested interactive); keys no longer leak, but the ARIA nesting stays.
- [ ] Fix 05 bot-levels frame: it shows 4-player FFA, which R-3.1 doesn't allow.

## From the device-test prep, T0–T4 (2026-12-11)

- [ ] T4: the Easy fallback in `decide` reuses the rng the failed level may have drawn from (still deterministic, but not Easy's usual draw). If Easy itself throws, nothing catches it (server: the alarm's fail count; offline: the bot timer).
- [ ] T4: a throw is only `console.error`ed; online it shows in Workers logs, offline nowhere. Consider a dev-only notice.
- [ ] T2: one card per rank now applies to Medium too, so of two same-rank cards the first in hand is played (same board). Hard's follow-ups and Impossible's root already did this.
- [ ] T1: `Budget` and `Search` in `impossible.ts` are exported for tests only.
- [ ] T0: the commit comes from `WORKERS_CI_COMMIT_SHA` in Workers Builds (else git). Check on a phone that Settings shows a commit after the deploy; if it shows only `1.0.0`, the variable isn't set there.

## After launch (audit findings, 2026-12-11)
- Online version skew after a rule deploy: clients and rooms on different rule versions can disagree (`protocol.ts:9`, `room.ts:383`, `updateGate.ts:21`).
- Old offline saves fail replay after a rule change (`session.ts:96-98`).
- R-7.4, R-7.7 and R-2.4 have no ID-named tests.
- `rule-coverage.test.ts:13` doesn't require R-6.3.x, R-6.4.2, R-7.1–7.7, R-8.2–8.7.
- `seven.test.ts:180`: the 500 ms timing can fail by chance.
- RULES.md §0 still lists open hands for online, contradicting `online-bots.md:35`.
- Ops: no deploys during family games.
