# Leaderboard v1.1 — Choose which games count

**Status:** ✅ **Approved** (Blake, 2026-12-09). All 10 open questions answered as recommended (§8). Plan: `docs/plans/leaderboard-v1.1-plan.md`.
**Builds on:** `docs/specs/leaderboard.md` (approved v1), Step 4 Task 1 clear guard (`src/server/directory/lbTestClear.ts`).
**Rules:** R-12.4, R-12.5, R-3.4, C-168, C-184, C-190. R-12.5 updated in RULES.md v1.5 (Q1, approved).

---

## 1. Scope

### In
- **A. Host toggle:** a "Counts on leaderboard" switch in the lobby.
- **B. Admin remove and restore:** a list of recent online games in the Link family names sheet, each with Remove or Restore.
- The shared rules in §2, server changes (§5) and tests (§6).

### Out
- Games R-12.5 already excludes (bot games, games ended early, abandoned games). They still write no record, so they never appear in the admin list and can't be restored.
- Legacy games (§10 of v1). They are not in the recent games list and can't be removed.
- Deleting a result record. Remove only marks it as not counting.
- Any change for non-admin players beyond the lobby switch and the Game over line.

---

## 2. Shared rules

- **Every finished online game is still saved.** `storeResult` writes the record as today, with the host's lobby setting in a new field `counts` (true or false).
- **The admin's choice is kept apart from the record.** Remove or Restore writes one row `lbcount:<gameId>` = true or false. Records are still never rewritten (v1 §10.3). The game **counts** when the admin row says so; with no admin row, it follows the record's `counts`. A record saved before v1.1 has no `counts` and counts.
- **A game that doesn't count is left out of everything:** win rate, games, wins, ranks, Unranked, 🔥/💩 flair (Main Menu and lobby chips), Most wins, Most kills, Most deaths (including the "fewer games" tie-break), Partnerships, Matchups, Free-for-all wins, the Team games and FFA games tiles, and the "most-used online colour" fallback for the colour dot (v1 §6, Q12). A player whose only games don't count has no row.
- **Every change rebuilds the summary row.** A Remove or Restore runs `rebuildStored()` in the same transaction as the `lbcount:` write. A new record with `counts: false` is stored without touching the summary (nothing to add).
- **The clear guard keeps working.** `storeResult` still checks `isClearedTestResult` before anything else, so a cleared game is never stored, whatever its `counts`. A cleared game is never in the admin list. Restore of a game id that isn't a stored result, or that the guard covers, is refused and writes nothing.
- **A repeat result changes nothing.** A finished room re-sends its result on wake and at its 30-day purge (R-12.4). The existing "game id already stored" check returns first, so a re-send can't undo the admin's choice or the host's setting.
- **No hidden game info reaches clients.** The lobby sends only the switch's on/off. The admin list sends only finished games' date, mode, player names, winners and count state: no seed, deck, hands, moves or kills. `GET /api/leaderboard` never includes games that don't count, or any list of them. Only the admin Player ID can read the list (same check as v1 §11.1).

---

## 3. A. Host toggle

### 3.1 Behaviour
- A new lobby setting `countsOnLeaderboard`, **on by default**, beside the other game rules in `LobbyRules`.
- **Only the host can change it.** The Room refuses a change from anyone else, as it does for the other rules. Every player in the lobby sees its state live.
- **It locks when the game starts:** once the lobby moves to the fight or starting phase, the Room refuses any change. The value is copied into the game's settings and from there into the result record.
- **A rematch keeps it:** `RematchSpec.rules` carries it, so the new room starts with the same value. The rematch lobby has no point where it can be changed (it starts by itself, phase-4 Q17), so it is locked there too.
- Play vs AI has no switch: bot games never count (R-12.5).

### 3.2 Screen changes (described, not drawn)
- **Pre-Lobby, Mode stage (screen 06), Game rules list:** a new row at the **top** of the list, "Counts on leaderboard", using the same card + switch + changing-description pattern as the other rules.
  - On: "This game's result goes on the leaderboard."
  - Off: "Just for fun. This game won't change the leaderboard."
  - Shown in every mode.
- **Non-host view of the same row:** the switch shows the current state but can't be tapped, like the other rules today. It updates live when the host changes it.
- **Game starting (screen 08), when the switch is off:** one small line under the existing content, "Not counted on the leaderboard", so nobody is surprised at the end. Nothing extra when it's on.
- **Game over (screen 20), when the game doesn't count:** the "🏅 Win saved to the leaderboard…" line is replaced by "Not counted on the leaderboard". Rematch and Back to main menu are unchanged.
- **In-game Game info (screen 16):** no change in v1.1 (see Q6).

---

## 4. B. Admin remove and restore

### 4.1 Behaviour
- Admin only, checked on the server on every call (v1 §11.1).
- **Remove** sets the game to not counting; **Restore** sets it to counting. Each is a plain "set to" call, never a flip, so a double tap or a retry does nothing extra.
- **No confirm step**, since every change can be undone.
- Works for any stored online game: one the host turned off can be restored, and one the admin removed can be restored.

### 4.2 Screen changes (described, not drawn)
- **Link family names sheet (Leaderboard, admin only), new fourth group "Recent games"** below "Moved phones". One row per finished online game, newest first:
  - Line 1: date and time ("Dec 9, 3:42 PM", today shows the time only) and the mode ("2v2", "Free-for-all · 5").
  - Line 2: the players by their current names (v1 §6, with `#NNNN` while names clash), winners first, with a 🏆 before the winning player or team.
  - On the right: **Remove** (when it counts) or **Restore** (when it doesn't).
  - A game that doesn't count is dimmed and tagged: "Off in lobby" (the host's setting) or "Removed" (the admin's choice).
- The group shows the **50** most recent games, with a **Show more** button at the bottom that loads the next 50 (Q3).
- After each change the row updates in place and the board behind the sheet refreshes, as with the other groups.
- Errors: the same red line under the group, "Couldn't save. Try again." The row keeps its old state.
- Empty: "No online games yet."
- Touch targets ≥ 44 pt; Remove and Restore sit in a fixed-width slot so rows don't shift when the button changes. All four themes.
- Retro uses upper case ("REMOVE", "RESTORE", "OFF IN LOBBY", "REMOVED"), like the other admin buttons.

---

## 5. Server design

- `ResultRecord` gets `counts?: boolean` (missing = true). `buildResult` copies it from the game settings.
- `storeResult`: guard check, repeat check, then write the record and names. The summary update (`addRecord`) runs only when the game counts.
- `rebuildSummary()` takes the `lbcount:` table and skips every game that doesn't count. The v1 test "one at a time equals a rebuild" is extended with games that don't count.
- New admin ops in `leaderboardAdmin.ts` (same route and checks as link/alias): `games` (list, paged by `before` = ended time), `count` with `{ gameId, counts: boolean }`.
- **Cost:** the list reads every result row to sort them; a Remove or Restore reads every row once to rebuild. At family scale (tens to hundreds of games) this is far under the Workers Free limits in v1 §7.3. Still $0.

---

## 6. Tests (test-first; hand-made records only, no games are played)
- `v1.1: the lobby switch is on by default`
- `v1.1: only the host can change the switch; everyone sees it`
- `v1.1: the switch can't change once the game starts`
- `v1.1: a rematch keeps the switch`
- `v1.1 R-12.4: a game with the switch off is still saved, with counts false`
- `v1.1: a game that doesn't count is in no number: win rate, ranks, Unranked, flair, wins, kills, deaths, kills/deaths tie-break, partnerships, matchups, FFA, tiles, colour fallback`
- `v1.1: Remove then Restore gives the same summary as before`
- `v1.1: Restore brings back a game the host turned off`
- `v1.1: Remove and Restore twice change nothing more`
- `v1.1: one at a time equals rebuildSummary(), with games that don't count`
- `v1.1 R-12.4: a re-sent result doesn't undo a Remove`
- `v1.1 Task 1: a cleared game is never stored, never listed, and Restore of it is refused`
- `v1.1: only the admin Player ID can list, Remove or Restore`
- `v1.1: the admin list has no seed, deck, hands, moves or kills; the board body has no games that don't count`
- `v1.1: a record saved before v1.1 counts`

---

## 7. Screens to add to `docs/design/DESIGN-SPEC.md`
1. **§6.E Pre-Lobby → Game rules:** new row "Counts on leaderboard" (default ON, all modes, host only, locks at start, kept by rematch) in the settings table, and the non-host read-only state.
2. **§6.F Game starting** (screen 08): the "Not counted on the leaderboard" line.
3. **§6.F Game over** (screen 20): the replacement line when the game doesn't count.
4. **Leaderboard → Link family names sheet:** the "Recent games" group (rows, Remove/Restore, dim + tag, Show more, empty, error). The sheet itself is only in the leaderboard spec §11.1 today; DESIGN-SPEC needs an entry for it.
5. **§19 or the Retro/Christmas notes:** the new copy in Retro and Christmas.

---

## 8. Questions (answered by Blake, 2026-12-09)

All accepted as recommended. Q8: no limit.

| # | Question | Answer |
|---|---|---|
| Q1 | R-12.5 lists what doesn't count. Add "games the host set not to count, and games the admin removed" to RULES.md? | **Yes.** Done in RULES.md v1.5. |
| Q2 | Where is the switch: Waiting stage or Mode stage? | **Mode stage, top of Game rules.** It's a game setting like the others and uses the same pattern; the Waiting stage is only for joining and picking a mode. |
| Q3 | How many games does the admin list show? | **50, with Show more.** Covers months of family play in one screen. |
| Q4 | Show why a game doesn't count ("Off in lobby" vs "Removed")? | **Yes.** It tells you whether the table chose it or you did. |
| Q5 | Tell players during and after the game that it doesn't count? | **Yes:** one line on Game starting and on Game over. Nothing on the board itself. |
| Q6 | Also show it on the in-game Game info screen? | **No** in v1.1. Game starting and Game over are enough; add it later if someone asks. |
| Q7 | Should a game that doesn't count still feed the colour-dot fallback ("most-used online colour")? | **No**, to match "left out of everything". Most players set a default colour anyway. |
| Q8 | Can the host turn the switch off in a lobby where the admin isn't playing, with no limit? | **Yes, no limit.** You can Restore any game you think should count. |
| Q9 | Should the admin be told when a game was played with the switch off? | **No.** It shows dimmed in the list; that's enough. |
| Q10 | Show the switch state on lobby chips or the Join screen before someone joins? | **No.** Players see it in the lobby before the game starts. |
