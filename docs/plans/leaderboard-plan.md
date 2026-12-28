# Leaderboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task (native build). Stop at each ⛔ checkpoint for Blake and each 🔍 checkpoint for a fresh reviewer on **Opus**. Steps use checkbox (`- [ ]`) syntax.

**Goal:** screen 21, Main Menu flair and Pre-Lobby flair show real results (online games + Blake's legacy family scores), ranked by win rate, with an admin-only sheet to import, link and re-link.

**Spec:** `docs/specs/leaderboard.md` (✅ Approved, Blake, 2026-12-08). **Rules:** `docs/RULES.md` v1.4 (R-12.1, R-12.2, R-12.4, R-12.5, R-15.3, R-3.4, C-146, C-168, C-173, C-184, C-186, C-190). **Design:** `docs/design/screens/21-leaderboard/`, DESIGN-SPEC §6.B.0 (updated 2026-12-08). **Data:** `docs/data/demo-scores.md`.

**Architecture:**
- All numbers come from pure functions in `src/shared/leaderboard.ts` (summary build, ranking, ties, Unranked, flair, legacy parse, link/alias resolution), used by both the Directory and the phone.
- The Directory keeps one row `lb:summary`, updated in the same transaction as `storeResult`, and rebuilt from `result:*` + `legacy:*` + `link:*` + `alias:*` on import, link changes, and when the row is missing (first deploy).
- `GET /api/leaderboard` returns the summary + alias map in one body; the phone filters, sorts and caches it.
- Admin calls (`/api/leaderboard/admin/*`) need the verified Player ID + token to equal the Worker secret `ADMIN_PLAYER_ID`.

**Status:** ✅ **Approved** (Blake, 2026-12-08). Spec §11 drafts approved as written. **Do not start Step 1 until Blake says go.**

## Global Constraints
- **Rules:** never change, add or reinterpret a rule. Anything the spec doesn't answer → stop and ask Blake.
- **No games in tests** (CLAUDE.md). Every test uses hand-made `ResultRecord`s or the legacy file. The one local integration check seeds records through a dev-only route; it never plays a game.
- **Tests:** titles start with the rule ID, or `§n` / `Qn` / `Ln` of the leaderboard spec where no rule applies. Test files at the top level of `test/`: `lb-*.test.ts` (shared logic), `server-lb-*.test.ts`, `ui-lb-*.test.ts`.
- **Test cycle per task:** failing tests → see them fail for the right reason → implement → `npm test` and `npm run typecheck` green → commit with the task's message (no Co-Authored-By line) → push at the end of each step and at each checkpoint, then wait for Workers Builds and confirm with `npx wrangler deployments list`.
- **Boundaries:** `src/shared` and `src/server/directory` import no `cloudflare:*`, `src/ui` or `src/app`; `src/ui` reaches server types only through `src/shared`.
- **Optional fields** are `null`, never `undefined`, in API bodies and stored rows.
- **Privacy:** no names or tokens in logs. `ADMIN_PLAYER_ID` lives only as a Cloudflare secret (and `.dev.vars` locally), never in the repo.
- **Packages:** none added.
- **Ask first:** before deleting files, creating Cloudflare resources, or setting secrets. Blake sets `ADMIN_PLAYER_ID` himself (⛔ C0).
- **Engine and result writing unchanged:** no edit under `src/engine/`; `buildResult` keeps deciding what counts (R-12.5, C-184, C-168, C-190).

## Order of work

| Step | Tasks | Checkpoint |
|---|---|---|
| 0 Approvals | — | **⛔ C0** Blake approves spec §11 drafts; Blake sets `ADMIN_PLAYER_ID` |
| 1 Shared logic | 1.1 summary from online records · 1.2 ranking, ties, Unranked, flair · 1.3 partnerships, matchups, FFA · 1.4 legacy parse · 1.5 links, aliases, rebuild | **🔍 R1** |
| 2 Server | 2.1 summary in `storeResult` · 2.2 read route · 2.3 admin routes | **🔍 R2** |
| 3 Phone | 3.1 client + cache · 3.2 screen 21 live · 3.3 flair · 3.4 admin sheet · 3.5 states copy | **🔍 R3** |
| 4 Release | 4.1 local integration · 4.2 deploy, import, link, iPhone checks | **⛔ C4** Blake ticks the iPhone checks |

---

## Step 0 — Approvals

### ⛔ C0 — Blake
- [x] Blake approves (or changes) spec §11.1 (Link family names sheet) and §11.2 (loading/offline/empty text). Approved as written (Blake, 2026-12-08).
- [ ] Blake sets the secret himself: `npx wrangler secret put ADMIN_PLAYER_ID` with his Player ID (shown in Settings). Claude adds `ADMIN_PLAYER_ID` to the `Env` type and a placeholder to `.dev.vars` only.

---

## Step 1 — Shared logic (pure TS, test-first)

### Task 1.1: Summary from online records (R-12.1, R-12.4, R-15.3, C-146, C-186)
**Files:** `src/shared/leaderboard.ts`, `test/lb-summary.test.ts`
**Produces:** `type LbSummary`, `emptySummary()`, `addRecord(sum, rec): LbSummary` (pure; per player per mode: games, wins, kills, eliminations, deaths, colour counts, latest game; tiles: team games, FFA games).
- [ ] Tests: `R-12.1 C-146: every winning teammate gets a win and every losing teammate a loss`, `R-12.2: home is never read`, `R-15.3 C-186: kills include eliminations; eliminations and deaths are counted`, `Q12: colour = most used, ties by latest game`, `§3.1: each mode keeps its own totals; All = sum`.
- **Commit:** `R-12.4: leaderboard summary from result records`

### Task 1.2: Ranking, ties, Unranked, flair (Q2, Q3, Q4)
**Files:** `src/shared/leaderboard.ts`, `test/lb-rank.test.ts`
**Produces:** `rankWinRate(rows)`, `unranked(rows)`, `flairFor(sum, playerId, aliases): 'fire' | 'poop' | 'none'`, `rankBy(rows, key)` for wins/kills/deaths.
- [ ] Tests: `Q3: win-rate ties break by wins, then games, then name A–Z`, `Q4: under 5 games is Unranked and gets no flair`, `Q2 §6.B.0: 🔥 = 1st and 💩 = last ranked in All, exactly one each`, `Q4: no ranked players means no flair`, `Q2: a mode chip ranks with its own 5-game minimum; flair always uses All`, `§3: kills ties break by kills, fewer games, name`.
- **Commit:** `Q2-Q4: win-rate ranking, Unranked and flair`

### Task 1.3: Partnerships, matchups, FFA by size (Q6, Q7)
**Files:** `src/shared/leaderboard.ts`, `test/lb-teams.test.ts`
- [ ] Tests: `Q6: every pair of teammates is a partnership (3 pairs per 3v3 team)`, `Q6: matchup = same members on each side; winner +1`, `Q6: in 2v2v2 the winner beats both other teams; the losers get nothing against each other`, `Q7: FFA by size lists everyone who played it, 0 wins included`.
- **Commit:** `Q6, Q7: partnerships, matchups and FFA by table size`

### Task 1.4: Legacy scores parser (§10)
**Files:** `src/shared/legacyScores.ts` (the file text as a constant + `parseLegacy(text)`), `test/lb-legacy.test.ts`
- [ ] Tests: `§10.1: the constant equals docs/data/demo-scores.md byte for byte` (reads the file with `fs`), `§10.1: parses to 43 records (34 team, 9 FFA)`, `§10.2: game ids are fixed and unique`, `§10.5: totals, ranks and flair match the table` (games: Blake 43, Kim 43, Remy 43, Ari 32, Kit 20; Kim 🔥 … Kit 💩), `§2.2: legacy games never count for kills, eliminations or deaths, and add no 0 rows there`, `§10.1: a malformed line throws, naming the line`.
- **Commit:** `§10: parse the legacy family scores`

### Task 1.5: Links, aliases, rebuild (§10.3, §10.6, Q13, L2–L4)
**Files:** `src/shared/leaderboard.ts`, `test/lb-links.test.ts`
**Produces:** `rebuildSummary({ results, legacy, links, aliases })`, `resolveId(id, aliases)`, `validateLink(...)`, `validateAlias(...)`.
- [ ] Tests: `L2: an unlinked legacy name is its own row with a grey dot`, `§10.3: linking moves the name's games to that Player ID`, `L3: unlinking moves them back`, `L3: one name ↔ one Player ID`, `Q13: an aliased ID counts under the existing row`, `Q13: undo moves them back`, `Q13: an alias of an alias points at the root`, `Q13: an ID can't alias itself`, `Q11: same names get #NNNN only while they clash`, `L4: a linked row shows the app's latest name`, `§7.2: adding records one at a time equals rebuildSummary()`.
- **Commit:** `§10.3, Q13: legacy links, re-linked Player IDs and rebuild`

### 🔍 R1 — Shared logic review
- [ ] Push. Fresh reviewer on **Opus**: Step 1 diff against spec §3, §6, §10 one by one; recompute §10.5 by hand; check every tie path. Fix confirmed findings in new commits; report to Blake.

---

## Step 2 — Server

### Task 2.1: Summary kept with each result (R-12.4)
**Files:** `src/server/directory/results.ts`, `src/server/directory/directory.ts`, `test/server-lb-summary.test.ts`
- [ ] `storeResult` updates `lb:summary` inside its existing transaction; a repeat game id still changes nothing. If `lb:summary` is missing on first read, the Directory rebuilds it once (covers results written in Phase 4).
- [ ] Tests: `R-12.4: a stored result is in the summary`, `R-12.4: a repeated game id is counted once`, `R-12.5 C-184 C-168 C-190: only stored records are counted`, `§7.2: a missing summary is rebuilt from stored records`.
- **Commit:** `R-12.4: keep the leaderboard summary with each result`

### Task 2.2: `GET /api/leaderboard` (§7.1)
**Files:** `src/server/directory/directory.ts`, `src/server/worker/DirectoryDO.ts`, `src/server/worker/index.ts`, `src/shared/protocol.ts`, `test/server-lb-read.test.ts`
- [ ] Returns `{ v, summary, aliases, names, imported }`; `Cache-Control: no-store`; one row read.
- [ ] Tests: `R-12.4: the body has the summary, names and aliases`, `§7.1: no hidden data (tokens, hashes) in the body`, `§7.3: one store read per call`.
- **Commit:** `R-12.4: leaderboard read route`

### Task 2.3: Admin routes (L1, §10.4, §10.6)
**Files:** `src/server/directory/leaderboardAdmin.ts`, `src/server/worker/index.ts`, `test/server-lb-admin.test.ts`
- [ ] `POST /api/leaderboard/admin/{import,link,unlink,alias,unalias}` and `GET …/admin/players` (every known Player ID with latest name). Each checks Player ID + token, then `playerId === env.ADMIN_PLAYER_ID`; missing secret = refuse all.
- [ ] Import writes 43 `legacy:*` rows + `legacy:imported` in one transaction; refuses when the marker exists. Every change rebuilds the summary.
- [ ] Tests: `L1: a non-admin Player ID is refused for every admin call`, `L1: no secret set refuses everyone`, `§10.4: importing twice changes nothing`, `§10.4: a failed import writes nothing`, `L3: link/unlink rules`, `Q13: alias/unalias rules`, `§7.3: rebuild of 43 + 500 records stays under 10 ms CPU locally` (measured, logged; stop and tell Blake if over).
- **Commit:** `L1, §10.4, Q13: admin import, link and re-link`

### 🔍 R2 — Server review
- [ ] Push and confirm deploy. Fresh **Opus** reviewer: admin auth, idempotency, transaction boundaries, cost per call vs spec §7.3. Fix and report.

---

## Step 3 — Phone

Each task is checked at 393×852 in all four themes against `docs/design/screens/21-leaderboard/` (and 01 Main Menu, 05 Lobby for flair).

### Task 3.1: Leaderboard client and cache (§5)
**Files:** `src/app/leaderboardClient.ts` (beside `src/app/api.ts`), `test/net-lb-client.test.ts`
- [ ] Fetch on open; save the last good body + time in `localStorage`; offline returns the saved body with its time.
- [ ] Tests: `§5: a good response is cached`, `§5: offline returns the cached body and its time`, `§5: offline with no cache is an error state`.
- **Commit:** `§5: leaderboard client and offline cache`

### Task 3.2: Screen 21 on live data (§3, Q5, Q7, Q11, Q12, L2)
**Files:** `src/ui/screens/21-leaderboard/*`, `src/ui/logic/leaderboard.ts`, `test/ui-lb-screen.test.ts`
- [ ] Replace fixtures with the shared functions; drop the "Sample data" tag; add Unranked; hide sections that don't apply (Q5); `#NNNN` on clashes; grey dot and "old scores" tag for unlinked legacy; "You" via alias resolution.
- [ ] Tests: `Q5: FFA section hidden on team chips; Partnerships and Matchups hidden on Free-for-all`, `Q4: Unranked list shows under Win rate and hides when empty`, `Q13: the viewer's aliased ID gets the You tag on the existing row`, `phase-3 Q8: no Sample data tag on live data`.
- **Commit:** `R-12.4: Leaderboard screen on live data`

### Task 3.3: Main Menu and Pre-Lobby flair (Q2, Q9, §6.B.0)
**Files:** `src/ui/logic/menu.ts`, `src/ui/screens/01-main-menu/*`, `src/ui/screens/05-lobby-waiting/*`, `test/ui-lb-flair.test.ts`
- [ ] Replace the wins-based `flairFor` with the shared one; Pre-Lobby chips get fire/drips per DESIGN-SPEC line 334.
- [ ] Tests: `Q2 §6.B.0: Main Menu flair follows win rate`, `Q4: an Unranked player has no flair`, `Q9: lobby chips show flair for ranked 1st and last`.
- **Commit:** `Q2, Q9: flair by win rate on Main Menu and lobby chips`

### Task 3.4: Link family names sheet (spec §11.1, after ⛔ C0)
**Files:** `src/ui/screens/21-leaderboard/AdminSheet.tsx`, `test/ui-lb-admin.test.ts`
- [ ] As approved at C0. Shown only when the viewer is the admin (server still checks every call).
- [ ] Tests: `L1: the button is hidden for non-admins`, `§10.4: Import group disappears after import`, `L3: a Player ID linked elsewhere is greyed out`, `Q13: re-link two-step flow and Undo`, `§11.1: a failed save shows the error line`.
- **Commit:** `L1: Link family names sheet`

### Task 3.5: Loading, offline and empty states (spec §11.2, after ⛔ C0)
**Files:** `src/ui/screens/21-leaderboard/*`, `test/ui-lb-states.test.ts`
- [ ] Copy as approved, four themes; time format per §11.2.
- [ ] Tests: one per state row in §11.2.
- **Commit:** `Q10: leaderboard loading, offline and empty states`

### 🔍 R3 — Phone review
- [ ] Push and confirm deploy. Fresh **Opus** reviewer: screens vs design frames in four themes (`/impeccable critique`), spec §3/§5/§11 one by one. Fix and report.

---

## Step 4 — Release

### Task 4.1: Local integration (no games played)
**Files:** `scripts/lb-integration.mjs`, `docs/plans/leaderboard-integration.md`
- [ ] `wrangler dev` with `DEV_STARTS=1` and a local `ADMIN_PLAYER_ID`: seed 3 hand-made records via a dev-only route (refused without `DEV_STARTS`), import legacy, link two names, alias one ID, read the board; check totals against hand-computed values; import again → unchanged. Record the results.
- **Commit:** `Leaderboard: local integration`

### Task 4.2: Deploy and iPhone checks
**Files:** `docs/plans/leaderboard-iphone-checks.md`
- [ ] Push; confirm the deploy is live. On Blake's iPhone: open Leaderboard (live, no Sample tag); Import family scores; board matches §10.5; link the five names as family members install; re-link check on a spare install; Main Menu flair; airplane mode shows the offline line; non-admin phone has no admin button. Blake ticks each row.
- **Commit:** `Leaderboard: iPhone checks`

### ⛔ C4 — Blake
- [ ] Blake ticks the checks and agrees the leaderboard is done.

## Open items for later
- Self-service recovery of a Player ID (out of scope; Blake re-links by hand).
