# Patch-2 build plan

**Status:** plan, not started. Design and spec lines approved by Blake, 2026-12-10 (`docs/design/CHANGES-patch-2.md`).
**Sources:** screen 23 Notice and the Clean build states (`docs/design/INDEX.md` "Patch-2 frames"); `phase-4-online.md` Q17b; `leaderboard.md` §6, §11.1, §11.2.

## Rules for every task
- Test-first: write the named test, see it fail for the right reason, then build. Cite the rule or decision ID (R-x.x, C-xxx, Q17b, §6, §11.1) in test names and comments.
- One commit per task. Commit only when `npm test` and `npm run typecheck` both pass. No push until Blake says so; after a push, wait for Workers Builds and confirm with `npx wrangler deployments list`.
- Tests never play full games: room tests use `test/helpers/roomRig.ts` with the shortest setup (a finished 3-seat game made directly, then `rematch`); UI tests use fixtures.
- No new packages. Words exactly as in the frames (only `rematch-waiting` has new words).
- **Model:** Opus for server, protocol, identity and anything touching hidden info or the admin check; Sonnet for UI components, gallery and fixtures.

## Tasks

### 1. Protocol: the rematch "who's back" list (Opus)
- `src/shared/protocol.ts`: `LobbyView` gains `back?: string[]` (Player IDs only), `waitEndsAt?: number` and `serverNow?: number`, set only while `phase === 'starting'` (see Decisions).
- Test: `test/server-protocol.test.ts` › "Q17b: lobby `back` is a list of seat Player IDs, absent outside phase starting"; the protocol parser accepts it and refuses non-string entries.

### 2. Server: send who's back during the rematch wait (Opus)
- `src/server/room/room.ts` / `rematch.ts`: the starting lobby carries `back` = connected people + every bot seat from the start, with `waitEndsAt` and `serverNow`; a new lobby message goes out each time a player connects or drops during the wait. Nothing else is added (no tokens, no seat secrets, no seed).
- Tests: `test/server-rematch.test.ts` › "Q17b: bots are back from the start", "Q17b: back grows when a player connects and shrinks when they drop", "Q17b: back is cleared when the game starts or is cancelled (R-15.5)".
- Hidden-info test: the existing every-outgoing-message scan (phase-4-online §8) runs over the rematch-wait messages too: "Q17b: no seed, draw pile or card IDs in any rematch-wait message"; plus "Q17b: `back` holds only IDs already in `lobby.players`".

### 3. Offline rename is sent when the connection returns (Opus)
- `src/app/identity.ts` `helloSync`: a change that fails because the phone is offline is kept pending and sent on the window `online` event (and still on resume). One hello in flight at a time (R-3.4, the R5 finding) stays true.
- Tests: `test/app-identity.test.ts` › "leaderboard §6: a rename made offline is sent when `online` fires", "§6: two renames while offline send one hello with the latest name", "§6: `online` with nothing pending sends nothing", "R-3.4: an `online` during an in-flight hello doesn't start a second one".
- Wire the listener in `App.tsx` (add/remove with the existing visibility listener); test the wiring through a small exported function rather than a DOM test.

### 4. Admin includes moved-phone aliases (Opus)
- `src/server/directory/directory.ts` `admin()` / `lbAdmin()`: the caller is admin when its Player ID equals `ADMIN_PLAYER_ID` **or** the alias table maps it to `ADMIN_PLAYER_ID` (§11.1). The token check stays first; nothing from the request can claim admin.
- Client: the "Link family names" button shows for the same IDs (the board body already carries `aliases`); cosmetic only.
- Tests: `test/server-directory.test.ts` › "§11.1: an ID aliased to ADMIN_PLAYER_ID is admin", "§11.1: an ID aliased to someone else is refused", "§11.1: a bad token is refused before the alias is read", "§11.1: unset ADMIN_PLAYER_ID refuses everyone, aliases included"; `test/server-worker-routes.test.ts` › one admin route accepts an aliased caller; a UI-logic test for the button rule.
- Closes the later.md item "Admin names ignore moved-phone aliases".

### 5. Shared Notice component (Sonnet)
- `src/ui/components/Notice/` (`Notice.tsx`, `notice.css`): card, title, line, optional theme spinner, one button; themed with tokens per the 23 frames (all 4 themes). Replace every `.crash`-styled notice except the real crash screen: `OnlineGame.tsx` (Updating..., Game ended, Can't join, Connecting...) and `App.tsx` (Game over "That game has finished.", New game "Not available"). `ErrorBoundary.tsx` keeps 22 Crash.
- Tests: `test/ui-notice.test.ts` › "23: title, line and button render with the given words", "23: spinner only when asked (Connecting, Updating)", "23: words unchanged from the build" (the five strings, verbatim); an `OnlineGame` render test that no `.crash` class remains outside `ErrorBoundary`.

### 6. Rematch waiting screen (Sonnet; Opus reviews the state logic)
- `OnlineGame.tsx`: `lobby.phase === 'starting'` shows the Notice `rematch-waiting` state: one row per seat (marble, name, ✓ / "waiting..."; bots ✓ 🤖), a countdown from the wait's deadline, the line, **Leave rematch** → Main Menu (same exit as today's button). Retro capitals per the frame.
- Pure helper `rematchRows(lobby, back)` in `src/ui/logic/`.
- Tests: `test/ui-rematch.test.ts` › "Q17b: a seat in `back` shows ✓, others 'waiting...'", "Q17b: bot seats show ✓ 🤖", "Q17b: countdown counts down from 30 s and stops at 0:00", "Q17b: Leave rematch exits as before", "Retro words are capitals".

### 7. Gallery: add the patch-2 frames (Sonnet)
- `src/ui/gallery/catalog.ts`: screen 23 with its 5 states (all 4 themes), and the Clean-only states (04 replace-confirm, 05 bots, 06 counts-on/off/locked, 08 and 20 not-counted, 21 empty and the 5 admin states). The catalog gets an optional per-state theme list so Clean-only states show only in Clean (see Flags).
- Move the 23 row and the new states from INDEX.md "Patch-2 frames" into the main Screens table in the same commit.
- Test: `test/ui-gallery.test.ts` › the existing "catalog has every INDEX.md screen and state" check, extended so a state's themes come from the INDEX row and every frame still has its design file.

### 8. Device and layout checks (Sonnet)
- `npm run check:layout`; a scratch WebKit pass over the new gallery frames at 393×852 (safe areas, no sideways overflow, buttons ≥ 44 pt). Add the rematch wait, offline rename and admin-on-moved-phone checks to a device checklist for Blake.

### 9. Review: a fresh Opus subagent (Opus)
- A new Opus subagent with no prior context reviews the whole patch-2 diff against this plan, the 23 frames, Q17b and leaderboard §6 / §11.1: hidden info in the new message, the admin check order, the offline retry under races, Notice words, and test names citing IDs. Findings are fixed (or listed in `later.md`) before Blake's device test.

## Decisions (Blake, 2026-12-10)
- **Gallery themes:** the 13 Clean-only patch-2 states show in Clean only. Task 7 adds the optional per-state theme list and changes the gallery test to allow it.
- **Countdown source:** the rematch-wait lobby also carries `waitEndsAt` (when the wait ends) and `serverNow` (the server's current time), so the phone counts down on server time and its own clock doesn't matter. Added to phase-4-online Q17b. Task 1 adds the fields; task 2 sends them.
- **Task 5 scope:** includes the "Game over" and "New game / Not available" notices in `App.tsx`.
