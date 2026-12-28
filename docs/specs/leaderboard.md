# Leaderboard — spec

**Status:** ✅ **Approved** (Blake, 2026-12-08). Every question in §9 is decided. Q13 was changed by Blake: the admin sheet can also re-link a player's new Player ID to their existing row (§10.6). The §11 drafts (admin sheet, loading/offline/empty copy) were approved as written (Blake, 2026-12-08).
**Rules:** R-12.1, R-12.2, R-12.4, R-12.5, R-15.3, R-15.5, R-3.4, C-146, C-168, C-173, C-184, C-186, C-190.
**Design:** `docs/design/screens/21-leaderboard/` (4 themes), DESIGN-SPEC §6.B.0 (Main Menu flair, updated 2026-12-08 for Q2–Q4), §6 row "Leaderboard", §14 (Most deaths), Retro and Christmas notes (§19).
**Builds on:** `docs/specs/phase-4-online.md` §1 "What Phase 4 must provide", Task 10.1 (`src/shared/results.ts`, `src/server/directory/results.ts`).
**Data:** `docs/data/demo-scores.md` (made-up demo scores, not real results).

---

## 1. Scope

### In
- A read API that turns stored result records into the numbers screen 21 shows.
- Screen 21 switches from fixture data to live data; the "Sample data" tag goes away (phase-3-ui Q8).
- An "Unranked" list on screen 21 for players with fewer than 5 games (Q4).
- Main Menu flair (🔥 / 💩) from live data, by win rate (Q2), and on Pre-Lobby chips (Q9 default).
- Per-mode filters (All · 2v2 · 3v3 · 2v2v2 · Free-for-all) and the FFA table-size picker (3–8).
- A one-time import of the legacy family scores, linking legacy names to Player IDs, and re-linking a player's new Player ID to their existing row (§10).
- Tests for every number, built from hand-made records (no games are played, per CLAUDE.md Testing).

### Out
- Changing what counts for online games. That is fixed by R-12.5, C-168, C-184, C-190 and already enforced by `buildResult` (bot, dev and near-end games, games ended early, abandoned games write no record).
- Self-service Player ID recovery and accounts (phase-4-online Out). Only Blake can re-link a new Player ID (§10.6).
- Stats not in the design (Q8 default).

---

## 2. Input

### 2.1 Online games (Phase 4, Task 10.1)
One `ResultRecord` per counted game, kept forever (Q13 of phase-4), in the single `DirectoryDO` SQLite store under `result:<gameId>`:

```ts
{ gameId, endedAt, mode, playerCount,
  players: [{ playerId, name, seat, team, color, won, home, kills, eliminations, deaths }] }
```

and `name:<playerId>` = the player's latest display name.

- `won` is true for **every** winning teammate (R-12.1, C-146). There is no 2nd place.
- `home` is not read by any leaderboard number: FFA standings are display only (R-12.2).
- `kills` includes eliminations; `eliminations` is also counted on its own; `deaths` counts every killed marble, eliminations included (R-15.3, C-186).

### 2.2 Legacy games (§10)
43 imported records marked `legacy: true`, with no date and no kills, eliminations or deaths.

---

## 3. What it shows

All numbers come from counted games (online records + legacy records). A player's "games" = records they appear in.

| Section (design order) | Number | Ranking and ties |
|---|---|---|
| Leader line + **Leader** tile | 1st ranked row of Win rate | — |
| **Team games** tile | Records with mode ≠ FFA (legacy included) | — |
| **FFA games** tile | Records with mode = FFA (legacy included) | — |
| 📈 **Win rate** | wins ÷ games, `wins/games` and %, 10-segment bar | **Decides the ranking.** Ties: more wins, then more games, then name A–Z (Q3). Only players with **≥ 5 games** are ranked; 🔥 on 1st, 💩 on last ranked (Q4). |
| 📈 **Unranked** (under Win rate) | Players with 1–4 games: `wins/games`, no rank, no 🔥/💩 | Ordered like Win rate. Hidden when empty. |
| 🏆 **Most wins** | Wins, one block per win | Ties: same order as Q3 |
| 💀 **Most kills** | Kills, with `⚡ eliminations` | Online games only (legacy has none). Ties: more kills, then fewer games, then A–Z. Medals top 3 |
| 🪦 **Most deaths** | Deaths | Online games only. Same tie order as kills |
| 🤝 **Partnerships** | Every pair of teammates in a team game (Q6): won–lost and % | 3v3 gives 3 pairs per team. Ordered by % then games, then A–Z |
| ⚔️ **Matchups** | Team vs team, same members: wins each side | The winning team beats **every team not on it** (Q6). In 2v2v2 the winning team gets +1 against each of the two other teams; the two losing teams get nothing against each other |
| 🎯 **Free-for-all wins** | Wins per player at the picked table size (3–8) | Everyone who played that size is listed, 0 wins included (Q7 default). Picker defaults to 5 |

- Ranking is per view: the "2v2" chip ranks by 2v2 win rate with its own 5-game minimum. Flair always uses "All".
- Legacy records count for wins, games, win %, Most wins, Partnerships, Matchups and FFA. They never count for kills, eliminations or deaths, and they don't count as a "0" there either: a player with only legacy games has no row in Most kills or Most deaths.

### 3.1 Per-mode view
- A mode chip recomputes **every section** and the tiles from only that mode's records.
- Sections that can't apply are **hidden** (Q5 default): FFA section on team chips; Partnerships and Matchups on Free-for-all.

### 3.2 Per-player view
- No per-player screen in v1 (Q8 default). Your own row shows the "You" tag / outline (needs the viewer's Player ID, which the app has).

### 3.3 Main Menu and Pre-Lobby flair (Q2, Q4)
- 🔥 for the player ranked 1st by win rate in "All"; 💩 for the player ranked last. Exactly one each (Q3 breaks every tie).
- Fewer than 5 games → Unranked → no flair. A brand-new player gets nothing.
- No ranked players yet → no flair anywhere.
- `flairFor` in `src/ui/logic/menu.ts` (currently by total wins) is replaced by the shared win-rate ranking.
- DESIGN-SPEC §6.B.0 has been updated to match.

---

## 4. Who sees it (Q1: decided)
- **One board for everyone.** Every player with at least one counted game (online or linked legacy) appears; unlinked legacy names appear too (§10.3).
- Anyone can open it from the Main Menu (R-12.4).

---

## 5. Where it lives in the app
- Main Menu tile **Leaderboard** → screen 21 (as built). Back returns to the Main Menu.
- The screen fetches `GET /api/leaderboard` each time it opens. No live push while it's open; "Updates after every game" means "next time you open it".
- The Main Menu and Pre-Lobby use the same response (cached on the phone) for flair.
- Loading, offline and empty states: plain one-liners in all four themes, drafted for Blake's approval in the plan (Q10 default). Offline shows the last saved response if there is one.

---

## 6. Names and IDs
- **Rows are keyed by `playerId`**, never by name (R-3.4, C-173).
- **Displayed name** = the latest name in the directory (the player's record, updated by `POST /api/hello`). A linked player always shows their current app name; the legacy family name shows only until that player is linked (L4). A blank app name is never shown: the row falls back to the record's or the legacy name.
- **Name and colour reach the server right away** (Blake, 2026-12-09): the phone sends `POST /api/hello` on start, when it comes back to the foreground, and about 2 s after the name or the default marble colour changes (one call, not one per keystroke; the hello limit is 20 then 1 per 3 s, §9). Everyone sees the change the next time they open the board (§5: no live push).
- **Approved 2026-12-10.** A name change made offline is sent as soon as the connection returns.
- **Two rows with the same name** get ` #NNNN` after the name, only while they clash (Q11 default).
- **Colour dot (Q12, changed by Blake 2026-12-09):** the player's **default marble colour** from Settings, sent in the hello. A player who never chose one: the colour they used most in online games, ties broken by the latest game. Neither: a neutral grey dot. An unlinked legacy name always gets the grey dot.
- **Bars with no colour:** a grey-dot row's filled bar segments, win stacks and FFA blocks use one leaderboard fill per theme (`--sp-ui-lb-fill`: Clean navy, None black, Retro off-white, Christmas pine). It is never the empty-segment grey (a filled bar must not look empty) and never a marble colour (a row with no colour must not look like Red or Magenta).
- **One person, two Player IDs** (app data wiped, app reinstalled, new phone): two rows until Blake re-links the new ID to the existing row (Q13, §10.6). After that they are one row, and that player's phone sees its own flair and "You" tag on it.
- The ID-change-once rule (R-3.4 v1.3) happens before the ID is confirmed, so no record holds an unconfirmed ID.

---

## 7. Server design

### 7.1 Read API
- `GET /api/leaderboard` → the whole board for every mode in one JSON body: per player per mode `{ playerId | legacyName, name, color, games, wins, kills, eliminations, deaths }`, plus partnerships, matchups and FFA by size. `names` and `colors` hold each board Player ID's current name and default colour (from the hello); `colors` may be missing in a response saved before 2026-12-09 and then counts as empty. The phone filters, sorts and ranks (shared pure functions), so changing chips costs nothing. A few KB.
- No edge cache: a result must show right after Game over.

### 7.2 Storage: one summary row, updated when a result is written
- In the **same transaction** that `storeResult` already runs, the Directory updates one summary row `lb:summary`. A board read is **one row read**.
- `rebuildSummary()` recomputes it from all `result:*` and `legacy:*` rows plus the link table (§10.3). It runs on import, on each link change, and in tests. A test checks that adding records one at a time and rebuilding from scratch give the same summary.
- `storeResult`'s existing guard (a repeat game id changes nothing) also guards the summary.
- Ranking, ties, Unranked and flair are pure functions in `src/shared/leaderboard.ts`, shared by server and phone, built test-first.

### 7.3 Workers Free cost
Figures from phase-4-online §2.2 and Cloudflare's Durable Objects pricing page; the plan's first step re-checks them.

| Item | Per event | Free allowance / day | Expected use (10 games, 100 opens a day) |
|---|---|---|---|
| DO requests | 1 per board open or flair refresh | 100,000 | ~200 (0.2%) |
| SQLite rows written | +1 per finished game (summary); one-time import ≈ 53 rows | 100,000 | ~10 |
| SQLite rows read | 1 per open; a rebuild reads every record (~43 + games so far) | 5,000,000 | ~200 |
| Storage | summary row: tens of KB at family scale (2 MB per-value cap) | 5 GB | negligible |
| CPU (10 ms per call) | Summary update is O(players in one game). Rebuild is O(records); measured in the plan | — | far under |

Conclusion: **$0**, with a large margin.

---

## 8. Tests (names cite rules and questions)
- `R-12.1 C-146: every winning teammate gets a win; every losing teammate a loss; no 2nd place`
- `R-12.2: FFA home counts are not used by any leaderboard number`
- `R-12.4: a result shows on the next board read`
- `R-12.4: a repeated game id is counted once`
- `R-12.5 C-168 C-184 C-190: only stored records are read` (the "never written" cases are Task 10.1's tests)
- `R-15.3 C-186: kills include eliminations; ⚡ shows eliminations; deaths include eliminations`
- `R-3.4 C-173: two players with the same name are two rows with #NNNN; the latest name is shown`
- `Q3: win-rate ties break by wins, then games, then name`
- `Q4: fewer than 5 games is Unranked and gets no flair`
- `Q2 §6.B.0: flair is 1st and last ranked by win rate in All`
- `Q6: every pair of teammates is a partnership (3 pairs per 3v3 team)`
- `Q6: in 2v2v2 the winner beats both other teams; losers get nothing against each other`
- `Per-mode filter recomputes every section and its own ranking`
- `Summary built one record at a time equals rebuildSummary()`
- Legacy (§10.5).
All tests use hand-made records. No games are played.

---

## 9. Decisions (all approved by Blake, 2026-12-08)

| # | Question | Decision |
|---|---|---|
| Q1 | Whose rows? | **Decided:** one board for everyone. |
| Q2 | Flair by wins or win rate? | **Decided:** win rate, board and Main Menu. Design note fixed. |
| Q3 | Win-rate ties | **Decided:** more wins, then more games, then name A–Z. |
| Q4 | Minimum games | **Decided:** 5 to be ranked or get 🔥/💩; fewer in "Unranked". |
| Q5 | Sections that don't apply under a mode chip | **Approved:** Hide them. |
| Q6 | Partnerships and matchups in 3v3 / 2v2v2 | **Decided:** every teammate pair; winner beats every team not on it. **Approved:** in 2v2v2 the two losing teams get nothing against each other. |
| Q7 | FFA list: 0-win players? | **Approved:** List everyone who played that table size, 0 included. |
| Q8 | Stats beyond the design | **Approved:** None in v1. |
| Q9 | Pre-Lobby chip flair | **Approved:** In this spec (same data, already designed). |
| Q10 | Loading / offline / empty copy | **Approved:** Drafted in §11.2 for approval. |
| Q11 | Same-name rows | **Approved:** Add ` #NNNN` only while names clash. |
| Q12 | Colour dot | **Changed by Blake (2026-12-09):** the player's default marble colour (Settings); if none, most-used online colour, ties by latest game; else grey. Unlinked legacy names are grey. |
| Q13 | Merging two Player IDs | **Decided (changed by Blake):** the Link family names sheet can re-link a player's new Player ID to their existing row; undo allowed (§10.6). |
| Q14 | All-time or rolling window | **Approved:** All-time. |
| L1 | Who links a legacy name to a Player ID, and where? | **Approved:** Blake only. His Player ID is set as a Worker secret (`ADMIN_PLAYER_ID`). On his phone only, the Leaderboard shows a small "Link family names" sheet: each legacy name with a picker of directory players. New UI with no design: drafted in §11 for approval. |
| L2 | Show legacy names before they're linked? | **Approved:** Yes: as rows with the legacy name and a grey dot, so the board isn't empty on day one. |
| L3 | Can a link be undone? | **Approved:** Yes, by Blake, from the same sheet (rebuilds the summary). One legacy name → at most one Player ID, and one Player ID → at most one legacy name. |
| L4 | Legacy "Blake" vs app name | **Approved:** The link decides; the row shows the app's latest name once linked. |

---

## 10. Legacy import

### 10.1 Source
`docs/data/demo-scores.md`, verbatim. Parsed into records by a pure function with tests; the counts are checked against the file:

| Line | Records |
|---|---|
| Ari & Remy 3 vs Blake & Kim 5 | 8 (3 won by Ari & Remy, 5 by Blake & Kim) |
| Ari & Kim 6 vs Blake & Remy 2 | 8 |
| Blake & Kim 4 vs Kit & Remy 3 | 7 |
| Blake & Ari 2 vs Kim & Remy 5 | 7 |
| Blake & Kit 3 vs Kim & Remy 1 | 4 |
| 5-player FFA (9 games) | 9 (Kim 2, Blake 1, Ari 3, Kit 1, Remy 2 wins) |
| **Total** | **43** (34 team, 9 FFA) |

### 10.2 Record shape
```ts
{ gameId: 'legacy-2v2-1-01' … 'legacy-ffa5-09', legacy: true, endedAt: null, mode, playerCount,
  players: [{ legacyName, team, won }] }   // no playerId, seat, colour, home, kills, eliminations, deaths
```
- Stored under `legacy:<gameId>`. Game ids are fixed by the parser (line number + game index), so the same file always gives the same ids.
- Each record is one game: one side (or one FFA player) has `won: true`.

### 10.3 Linking names to Player IDs
- A link table `link:<legacyName>` = `playerId`, set by Blake (L1). The records themselves are never rewritten.
- `rebuildSummary()` resolves each legacy player through the link table: linked → counted under that Player ID (merged with their online games); unlinked → counted under the legacy name (L2). Then every Player ID is resolved through the alias table (§10.6).

### 10.4 Runs once, can't double-count
- The import is a one-time action from Blake's phone (or a dev route in local testing). It writes all 43 records and a marker `legacy:imported` = file hash, in **one transaction**.
- If the marker exists, the import does nothing. Writes are by fixed game id, so even a partial retry can't add a second copy.
- Linking a name a second time replaces the link; it never adds games.

### 10.5 Expected numbers (used as a test fixture)
From the file, before any online games:

| Player | Team W/G | FFA W/G | All W/G | Win % | Rank |
|---|---|---|---|---|---|
| Kim | 21/34 | 2/9 | 23/43 | 53.5% | 1st 🔥 |
| Ari | 11/23 | 3/9 | 14/32 | 43.8% | 2nd |
| Blake | 16/34 | 1/9 | 17/43 | 39.5% | 3rd |
| Remy | 14/34 | 2/9 | 16/43 | 37.2% | 4th |
| Kit | 6/11 | 1/9 | 7/20 | 35.0% | 5th 💩 |

Tests: `legacy: the file parses to 43 records`, `legacy: these totals, ranks and flair`, `legacy: importing twice changes nothing`, `legacy: kills, eliminations and deaths ignore legacy games`, `legacy: linking a name moves its games to that Player ID`, `legacy: unlinking moves them back`.

### 10.6 Re-linking a new Player ID (Q13)
- When a player's iPhone wipes the app's data, or the app is reinstalled, the phone gets a new Player ID (R-3.4) and shows up as a new, empty row.
- From the same sheet, Blake picks the **new** Player ID and the **existing** row. The server stores `alias:<newId>` = `<existingId>`. Records are never rewritten.
- `rebuildSummary()` counts every record of an aliased ID under the existing row. Name shown = the latest name of either ID. Colour = most-used across both.
- Rules: an ID can be aliased to one row only; the target must be a row's own ID, never another alias (re-linking a third phone points straight at the original row); an ID can't be aliased to itself; a legacy name links to the row (its root ID), not to an alias.
- Undo: Blake removes the alias; the new ID's games go back to its own row.
- `GET /api/leaderboard` includes the alias map, so the phone resolves its own ID to its row for flair and the "You" tag.
- If Blake's own phone is wiped: his new ID won't be the admin. Blake changes the `ADMIN_PLAYER_ID` secret in the Cloudflare dashboard to the new ID, then re-links himself.
- Tests: `Q13: an aliased ID's games count under the existing row`, `Q13: undo moves them back`, `Q13: an alias of an alias points at the root`, `Q13: the phone with the new ID gets the row's flair`, `Q13: only the admin Player ID can link, alias or import`.

---

## 11. Admin sheet and states (L1, Q10) — approved as written (Blake, 2026-12-08)

Described, not drawn.

### 11.1 "Link family names" sheet (admin only)
- **Who sees it:** only the phone whose verified Player ID equals the Worker secret `ADMIN_PLAYER_ID`. The server checks this on every admin call (Player ID + token, as other `/api/*` calls); hiding the button is only cosmetic.
- **Approved 2026-12-10.** The admin is ADMIN_PLAYER_ID plus any Player ID linked to it as a moved phone.
- **Entry:** a small text button "Link family names" at the bottom of the Leaderboard, above the footer. No other player sees it.
- **Look:** the same bottom sheet as Chat / Kills this game (modal, dimmed board behind, Close bar), in the current theme. One scrolling list, three groups:
  1. **Import** (shown only until done): "Import family scores — 43 games from before the app" and an **Import** button. Tap → confirm "Add 43 old games to the leaderboard? This can only be done once." [Import] [Cancel]. After success the group disappears.
  2. **Family names** (one row per legacy name: Ari, Blake, Kim, Kit, Remy): name and its old-game count from §10.1 (Blake 43, Kim 43, Remy 43, Ari 32, Kit 20; checked against `docs/data/demo-scores.md`), and either "Not linked" + **Link**, or a colour dot + "Ari #4821" + **Change** and **Unlink**. Link/Change opens a picker of every known Player ID (latest name + `#NNNN`, A–Z, a search box at the top). Picking one → confirm "Link Ari's 43 old games to Ari #4821?" [Link] [Cancel]. A Player ID already linked to another name is greyed out with "linked to Remy".
  3. **Moved phones** (re-link, §10.6): a **Re-link a new phone** button → step 1 "Which is the new Player ID?" (same picker), step 2 "Which row is theirs?" (rows on the board) → confirm "Count Ari #5102's games as Ari #4821? Both will show as one row." [Re-link] [Cancel]. Below, each existing re-link: "#5102 → Ari #4821" with **Undo** (confirm "Undo this re-link? #5102's games go back to their own row.").
- After each change the board behind the sheet refreshes.
- Errors (no connection, not allowed): one line in red under the group, "Couldn't save. Try again."
- Touch targets ≥ 44 pt; works at 393×852 with the keyboard up for search.

### 11.2 Loading, offline and empty text

| State | Plain (None, Clean) | Retro | Christmas |
|---|---|---|---|
| Loading (first open, nothing saved) | "Loading the leaderboard…" | "LOADING…" (blinking) | "Checking the list twice…" |
| Offline, showing the saved board (thin line under the title) | "Offline · showing scores from 3:42 PM" | "NO SIGNAL · SCORES FROM 3:42 PM" | "No signal at the North Pole · list from 3:42 PM" |
| Offline, nothing saved | "Can't load the leaderboard. Check your connection." + **Try again** | "NO SIGNAL" + **TRY AGAIN** | "Santa's list is out of reach. Check your connection." + **Try again** |
| Empty board (no counted games) | "No games yet. Finish an online game to get on the board. Bot games don't count." | "NO SCORES YET · PLAY ONLINE TO ENTER" | "The list is empty. Finish an online game to get on it 🎅" |
| Mode chip with no games | "No 3v3 games yet." | "NO 3V3 GAMES YET" | "No 3v3 games yet." |
| Unranked heading | "Unranked · fewer than 5 games" | "UNRANKED · UNDER 5 GAMES" | "Unranked · fewer than 5 games" |
| Unlinked legacy row tag | "old scores" | "OLD" | "old scores" |

**Approved 2026-12-10.** Empty Leaderboard (as built, `Leaderboard.tsx`): the title and this one line only, centred, with no summary, chips, tiles or cards. The words are the "Empty board" row above. Drawn in patch-2 (`21-leaderboard/leaderboard--empty--clean`).

The time is the phone's local time of the saved response (date added when it isn't today: "Dec 7, 3:42 PM").
