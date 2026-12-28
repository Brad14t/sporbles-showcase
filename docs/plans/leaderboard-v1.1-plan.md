# Leaderboard v1.1 Implementation Plan — Choose which games count

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task (native build). Stop at each ⛔ checkpoint for Blake and each 🔍 checkpoint for a fresh reviewer on **Opus**. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the host can set a lobby game not to count, and the admin can Remove or Restore any stored online game; a game that doesn't count is left out of every leaderboard number.

**Spec:** `docs/specs/leaderboard-v1.1-counts.md` (✅ Approved, Blake, 2026-12-09; Q1–Q10 as recommended, Q8 no limit). **Rules:** `docs/RULES.md` v1.5 (R-12.4, R-12.5, R-3.4, C-168, C-184, C-190). **Design:** DESIGN-SPEC §6.E Game rules, §6.F Game starting / Game over, §6.D Link family names row, §16 and §16b "Leaderboard v1.1 copy" (all added 2026-12-09). **Builds on:** `docs/specs/leaderboard.md` (v1), `src/server/directory/lbTestClear.ts` (Step 4 Task 1).

**Architecture:**
- One pure rule in `src/shared/leaderboard.ts` decides whether a game counts: the admin's `lbcount:<gameId>` row if present, else the record's `counts`, else true. `addRecord` and `rebuildSummary` both use it, so "one at a time = rebuild" still holds.
- The lobby switch is a new `LobbyRules` field; at start it is copied into `GameMeta.counts` (beside `bot` and `dev`), then into `ResultRecord.counts` by `buildResult`. The phone reads it through `session.meta()` / `countsOnLeaderboard()`, which already drive the Game over line.
- The admin list and Remove/Restore are two new ops on the existing admin route (`games`, `count`), same Player ID + token + `ADMIN_PLAYER_ID` check.

**Status:** 📝 **Waiting for Blake's approval.** Do not start Task 1.1 until Blake says go.

## Global Constraints
- **Rules:** never change, add or reinterpret a rule. Anything the spec doesn't answer → stop and ask Blake.
- **No games in tests** (CLAUDE.md). Hand-made `ResultRecord`s, hand-made lobby states and the scenario builder only. Nothing plays a game, including reviewers and the visual check.
- **Test names** start with `v1.1` plus the rule or spec ID (`v1.1 R-12.5: …`, `v1.1 §4: …`, `v1.1 Q7: …`), as in spec §6.
- **Test cycle per task:** write the failing tests → run them and see each fail for the right reason → implement → `npm test` and `npm run typecheck` both green → one commit with the task's message (no Co-Authored-By line) → push at each checkpoint, wait for Workers Builds and confirm with `npx wrangler deployments list`.
- **Boundaries:** no edit under `src/engine/` (the engine `Settings` type stays as is; `countsOnLeaderboard` is stripped before the engine sees the rules). `src/shared` and `src/server/directory` import no `cloudflare:*`, `src/ui` or `src/app`.
- **Records are never rewritten** (v1 §10.3). The admin's choice lives only in `lbcount:<gameId>`.
- **Optional fields** are `null` in API bodies; `counts` on a stored record and on `GameMeta` may be missing (old data) and then means true.
- **Privacy:** the admin list sends only `gameId`, `endedAt`, `mode`, `playerCount`, players' `playerId` / `team` / `won`, and `counts` + `why`. No seed, deck, hands, moves, kills, tokens. No names or tokens in logs.
- **Packages:** none added.
- **Copy:** exact strings from spec §3.2 / §4.2 and DESIGN-SPEC §16 / §16b (Retro capitals in the admin group and Game starting; Christmas "Nice list" for players, plain in the admin sheet).

## Review Focus
1. **Older phone builds in an open lobby.** A cached PWA sends `lobby.rules` without `countsOnLeaderboard`. Expected: the message is accepted and the switch keeps its current value (today `rulesOk` uses `exact(...)` and would refuse it). → test in Task 1.2.
2. **A game in progress during the deploy.** Its stored `GameMeta` has no `counts`. Expected: it counts when it finishes. → test in Task 1.2.
3. **Restore of a game that isn't stored** (typo id, a cleared test game, a bot game id). Expected: refused, nothing written, summary unchanged. → test in Task 1.3.
4. **The 51st game and Show more.** Two games with the same `endedAt` on the page boundary. Expected: none skipped, none twice (page key = `endedAt` then `gameId`). → test in Task 1.3.
5. **A player whose only games are removed.** Expected: no row anywhere, no flair, not in Unranked, and their colour isn't used as a fallback (Q7). → test in Task 1.1.

## Order of work

| Step | Tasks | Checkpoint |
|---|---|---|
| 1 Shared + server | 1.1 counting rule in the summary · 1.2 lobby switch to the record · 1.3 Directory: store, list, Remove/Restore | **🔍 R1** |
| 2 Phone | 2.1 lobby row · 2.2 Game starting + Game over lines · 2.3 admin Recent games · 2.4 visual check 393×852, four themes | **🔍 R2** |
| 3 Release | 3.1 local integration · 3.2 deploy + device checklist | **⛔ C3** Blake ticks the device checks |

---

## Step 1 — Shared logic and server (test-first)

### Task 1.1: The counting rule in the summary (R-12.5, spec §2, Q7)
**Files:** `src/shared/results.ts`, `src/shared/leaderboard.ts`, `test/lb-counts.test.ts`
**Produces:**
- `ResultRecord.counts?: boolean` (missing = true).
- `type CountOverrides = Record<string, boolean>` (gameId → admin's choice).
- `gameCounts(rec: ResultRecord, overrides: CountOverrides): boolean` — `overrides[rec.gameId] ?? rec.counts ?? true`.
- `addRecord(sum, rec, links, overrides)` returns `sum` unchanged when the game doesn't count; `rebuildSummary({ results, legacy, links, aliases, overrides })` skips those records.
- [ ] Tests (one `it` each):
  - `v1.1 R-12.5: a game that doesn't count is in no number` — build a summary from records A (counts) + B (`counts: false`) and assert it deep-equals the summary from A alone: win rate, games, wins, ranks, Unranked, flair, Most wins / kills / deaths and the fewer-games tie-break, partnerships, matchups, FFA by size, Team games and FFA games tiles.
  - `v1.1 Q7: a game that doesn't count is not used for the colour fallback`.
  - `v1.1 §2: a player whose only games don't count has no row, no flair and is not Unranked`.
  - `v1.1 §2: the admin override beats the record (false over true, true over false)`.
  - `v1.1 §2: a record saved before v1.1 (no counts) counts`.
  - `v1.1 §7.2: one at a time equals rebuildSummary(), with games that don't count and overrides`.
- [ ] Update every existing caller of `addRecord` / `rebuildSummary` to pass `{}` for now (Task 1.3 passes the real table).
- **Commit:** `v1.1 R-12.5: games that don't count are left out of the summary`

### Task 1.2: The lobby switch, from lobby to result record (R-12.5, spec §3.1)
**Files:** `src/shared/protocol.ts`, `src/server/room/lobby.ts`, `src/server/room/game.ts`, `src/session/local/types.ts`, `src/session/local/session.ts`, `src/server/room/rematch.ts`, `src/server/room/results.ts`, `test/server-lobby-counts.test.ts`
**Consumes:** `ResultRecord.counts` (1.1). **Produces:**
- `LobbyRules.countsOnLeaderboard: boolean`; `DEFAULT_RULES.countsOnLeaderboard = true`.
- `rulesOk` accepts the old four-key shape too; a missing `countsOnLeaderboard` keeps the lobby's current value (Review Focus 1).
- `GameMeta.counts?: boolean` (missing = true). `startGame` sets it from `l.rules.countsOnLeaderboard` and leaves it out of the engine `Settings`.
- `countsOnLeaderboard(meta)` = `!meta.bot && !meta.dev && meta.counts !== false`. Add `notCounted(meta): boolean` = `!meta.bot && !meta.dev && meta.counts === false` (the phone needs to tell "bots" from "switched off").
- `buildResult` still returns `null` for bot/dev/no winner; otherwise sets `counts: g.meta.counts !== false`.
- `rematchSpecOf` copies `countsOnLeaderboard` into `rules`; the rematch room's `meta.counts` equals the old one.
- [ ] Tests:
  - `v1.1 §3.1: the lobby switch is on by default`
  - `v1.1 §3.1: only the host can change the switch; every player's LobbyView shows it`
  - `v1.1 §3.1: the switch can't change once the lobby is in the fight or starting phase`
  - `v1.1 §3.1: a rematch keeps the switch` (both on and off)
  - `v1.1 R-12.4: a game with the switch off is still saved, with counts false` (buildResult on a hand-made finished `RoomGame` from the scenario builder)
  - `v1.1 R-12.5 C-184: a bot game is still not saved, whatever the switch`
  - `v1.1 Review 1: a lobby.rules message without the new key is accepted and keeps the current value`
  - `v1.1 Review 2: a stored game with no meta.counts counts when it finishes`
- **Commit:** `v1.1 R-12.5: host's Counts on leaderboard switch reaches the result record`

### Task 1.3: Directory — store, list, Remove and Restore (spec §2, §4.1, §5)
**Files:** `src/server/directory/lbStore.ts`, `src/server/directory/results.ts`, `src/server/directory/leaderboardAdmin.ts`, `src/server/directory/directory.ts`, `src/server/worker/index.ts`, `src/shared/protocol.ts`, `test/server-lb-counts.test.ts`
**Consumes:** `gameCounts`, `CountOverrides`, `addRecord`/`rebuildSummary` with overrides (1.1). **Produces:**
- `export const COUNT = 'lbcount:'`; `readOverrides(store): CountOverrides`; `rebuildStored` passes it.
- `storeResult`: repeat check, clear guard, then write record + names; call `addRecord` only when `gameCounts(rec, readOverrides(store))`.
- `AdminOp` gains `{ op: 'games'; before: { endedAt: number; gameId: string } | null }` and `{ op: 'count'; gameId: string; counts: boolean }`.
- `AdminRes` gains `{ ok: true; games: AdminGame[]; more: boolean }` with `AdminGame = { gameId: string; endedAt: number; mode: Mode; playerCount: number; players: { playerId: string; team: number | null; won: boolean }[]; counts: boolean; why: 'lobby' | 'admin' | null }` (`why` null when it counts).
- `listGames(store, before)`: every `result:*` row, sorted newest first by `endedAt` then `gameId`, the 50 after `before`, `more` = any left. Names are resolved on the phone from the board body's `names` (v1 §6).
- `setCount(store, gameId, counts)`: refuse (`error: 'refused'`, nothing written) when `result:<gameId>` is missing or `isClearedTestResult` covers it; else write `lbcount:<gameId>` and `rebuildStored` in one transaction. Plain "set to": same value twice writes the same thing.
- Routes: `GET /api/leaderboard/admin/games?before=<endedAt>:<gameId>` and `POST /api/leaderboard/admin/count` `{ gameId, counts }`, through the existing `admin()` check. `parseAdminOp` validates `gameId` with the same pattern `buildResult` ids use.
- [ ] Tests:
  - `v1.1 §4.1: Remove then Restore gives the same summary as before`
  - `v1.1 §4.1: Restore brings back a game the host turned off`
  - `v1.1 §4.1: Remove and Restore twice change nothing more`
  - `v1.1 R-12.4: a re-sent result doesn't undo a Remove`
  - `v1.1 Task 1: a cleared game is never stored, never listed, and Restore of it is refused`
  - `v1.1 Review 3: Restore of an unknown game id is refused and writes nothing`
  - `v1.1 L1: only the admin Player ID can list, Remove or Restore` (non-admin, bad token, no secret)
  - `v1.1 §2: the admin list has no seed, deck, hands, moves or kills` (exact keys of `AdminGame`)
  - `v1.1 §2: GET /api/leaderboard has no games that don't count and no list of them`
  - `v1.1 Q3: the list is newest first, 50 per page, more = true until the last page`
  - `v1.1 Review 4: two games with the same endedAt on a page boundary are each listed once`
  - `v1.1 Q4: why = 'lobby' for a switched-off game, 'admin' for a removed one, null when it counts`
- **Commit:** `v1.1 §4: admin list, Remove and Restore`

### 🔍 R1 — Shared and server review
- [ ] Push; confirm the deploy. Fresh reviewer on **Opus** (`superpowers:requesting-code-review`), given the spec and this plan: Step 1 diff against spec §2, §3.1, §4.1, §5 line by line; every place the summary is built honours the counting rule; transaction boundaries; clear guard order; no private fields in either body; Review Focus 1–5 each have a passing test. Fix confirmed findings in new commits; report to Blake.

---

## Step 2 — Phone

### Task 2.1: Lobby row "Counts on leaderboard" (spec §3.2, DESIGN-SPEC §6.E)
**Files:** `src/ui/screens/copy.ts` (`ModeStageCopy.rows.counts`), `src/ui/screens/06-lobby-mode/LobbyMode.tsx`, `test/ui-lobby-counts.test.ts`
**Consumes:** `LobbyRules.countsOnLeaderboard` (1.2).
- Row at the top of Game rules, every mode, same card + switch pattern. Plain: `['Counts on leaderboard', on: "This game's result goes on the leaderboard.", off: "Just for fun. This game won't change the leaderboard."]`. Retro: same words. Christmas: `'Counts on the Nice list'`, `"This game's result goes on the Nice list."`, `"Just for fun. This game won't change the Nice list."`.
- [ ] Tests: `v1.1 §3.2: the row is first in Game rules in every mode`, `v1.1 §3.2: the description follows the switch`, `v1.1 §3.2: a non-host sees the state and can't tap it`, `v1.1 §3.2: Christmas says Nice list`.
- **Commit:** `v1.1 §3.2: Counts on leaderboard row in the lobby`

### Task 2.2: Game starting and Game over lines (spec §3.2, Q5, DESIGN-SPEC §6.F)
**Files:** `src/ui/screens/copy.ts` (`StartingCopy.notCounted`), `src/ui/screens/08-game-starting/GameStarting.tsx`, `src/ui/screens/20-game-over/GameOver.tsx`, `src/app/App.tsx` (pass `notCounted(meta)` in), `test/ui-not-counted.test.ts`
**Consumes:** `notCounted(meta)` (1.2).
- Game starting: one small muted line under the existing content when `notCounted`. Plain "Not counted on the leaderboard"; Retro "NOT COUNTED ON THE LEADERBOARD"; Christmas "Not counted on the Nice list".
- Game over: `Words.notCounted` replaces the saved line when `notCounted` (Plain/Retro "Not counted on the leaderboard"; Christmas "Not counted on the Nice list"). The bots line is unchanged.
- [ ] Tests: `v1.1 Q5: Game starting shows the line only when the switch is off`, `v1.1 Q5: Game over replaces the saved line in FFA and team games`, `v1.1 C-184: a bot game still shows the bots line`, `v1.1 Q6: Game info is unchanged`.
- **Commit:** `v1.1 Q5: Not counted line on Game starting and Game over`

### Task 2.3: Admin "Recent games" group (spec §4.2, DESIGN-SPEC §6.D)
**Files:** `src/app/leaderboardClient.ts` (`listGames(before)`, `setCount(gameId, counts)`), `src/ui/screens/21-leaderboard/AdminSheet.tsx`, `src/ui/screens/21-leaderboard/admin-sheet.css`, `test/ui-lb-recent.test.ts`, `test/net-lb-client.test.ts`
**Consumes:** the `games` and `count` ops and `AdminGame` (1.3); `names` from the board body.
- Fourth group below Moved phones. Row: line 1 date/time + mode (today = time only; "2v2", "Free-for-all · 5"); line 2 current names (`#NNNN` while clashing), winners first, 🏆 before the winner/team; Remove/Restore in a fixed-width slot; dimmed + tag "Off in lobby" / "Removed" when it doesn't count. Show more loads the next 50. Empty "No online games yet." Error "Couldn't save. Try again." under the group, row unchanged. After a change: row updates in place, board refreshes. Retro capitals per DESIGN-SPEC §16.
- [ ] Tests: `v1.1 §4.2: rows newest first with date, mode, winners first and 🏆`, `v1.1 §4.2: today shows the time only`, `v1.1 Q4: tag Off in lobby vs Removed`, `v1.1 §4.2: Remove swaps to Restore in place and refreshes the board`, `v1.1 §4.2: a failed save shows the error and keeps the row`, `v1.1 Q3: Show more appends the next page and hides when more is false`, `v1.1 §4.2: empty list text`, `v1.1 §4.2: Retro capitals`, `v1.1 §4.2: the button slot has a fixed width and ≥ 44 pt height`.
- **Commit:** `v1.1 §4.2: Recent games in the Link family names sheet`

### Task 2.4: Visual check at 393×852, four themes
**Files:** `docs/plans/leaderboard-v1.1-visual.md` (results + screenshot list; screenshots stay in the scratchpad, not committed)
- [ ] `npm run dev`; viewport 393×852. Reach each state through the dev gallery / seeded fixtures only (no games played). In **No theme, Clean, Retro, Christmas**: Mode stage as host (switch on and off) and as non-host; Game starting with the line; Game over FFA and team with the line; Link family names sheet with Recent games (counting, Off in lobby, Removed, Show more, empty, error). 4 themes × 9 states = 36 screenshots.
- [ ] Check each: nothing clipped or overflowing, no horizontal scroll, touch targets ≥ 44 pt, rows don't shift on Remove ↔ Restore, text readable on each theme background, copy exactly as DESIGN-SPEC. Run `npm run check:layout`. Run `/impeccable critique` on the lobby row and the Recent games group.
- [ ] Fix anything found in a separate commit before writing the results.
- **Commit:** `v1.1: visual check at 393×852 in four themes`

### 🔍 R2 — Phone review
- [ ] Push; confirm the deploy. Fresh reviewer on **Opus**, given the spec, DESIGN-SPEC additions and the 36 screenshots: Step 2 diff against spec §3.2 / §4.2 and DESIGN-SPEC §6.D/E/F, §16, §16b line by line; copy exact in all four themes; non-host can't change the switch; no admin UI for non-admins. Fix and report.

---

## Step 3 — Release

### Task 3.1: Local integration (no games played)
**Files:** `scripts/lb-seed-local.mjs` (extend), `docs/plans/leaderboard-integration.md` (new v1.1 section)
- [ ] `wrangler dev` with a local `ADMIN_PLAYER_ID`: seed 4 hand-made records (one with `counts: false`) through the existing dev-only seed route; read the board and check totals against hand-computed values; list games (4, `why` correct); Remove one, Restore the switched-off one; board totals match each time; re-send one record → unchanged; Restore an unknown id → refused.
- **Commit:** `v1.1: local integration`

### Task 3.2: Deploy and device checklist
**Files:** `docs/plans/leaderboard-v1.1-device-checks.md`
- [ ] Push; wait for Workers Builds; confirm with `npx wrangler deployments list`; report the version.
- [ ] Write the checklist for Blake (one row each, tick box, notes column). These may use real games (CLAUDE.md allows manual device play):
  1. App updates on the iPhone (close and reopen the home-screen app; new version shown).
  2. Host, Mode stage: "Counts on leaderboard" is the top rule, on by default; turning it off changes the description.
  3. Second phone (non-host): sees the switch change live; can't tap it.
  4. Start with the switch off: Game starting shows "Not counted on the leaderboard".
  5. Finish that game (shortest real game Blake likes): Game over shows "Not counted on the leaderboard"; the Leaderboard numbers don't change.
  6. Rematch from it: the new game is also not counted.
  7. Admin, Link family names → Recent games: that game is dimmed with "Off in lobby"; Restore → board updates and the game now counts.
  8. Remove a counted game → dimmed "Removed"; board drops it; Restore → back as before.
  9. Show more appears only past 50 games (skip if fewer).
  10. Airplane mode, tap Remove → "Couldn't save. Try again."; the row stays as it was.
  11. Non-admin phone: no Link family names button.
  12. Repeat rows 2, 4 and 7 in Retro and Christmas (capitals in Retro; "Nice list" in Christmas).
  13. A game with the switch on still saves and shows "Win saved to the leaderboard…".
- **Commit:** `v1.1: deploy and device checklist`

### ⛔ C3 — Blake
- [ ] Blake ticks the device checks and agrees v1.1 is done.
