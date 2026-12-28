# Spec: Phase 4 — Online multiplayer

**Status:** Approved (Blake, 2026-12-05). Q1–Q20 decided (§11): every proposed default accepted, except Q10 (30 minutes, not 7 days). Q19–Q20 added at plan approval (Blake, 2026-12-05). Rule changes are in `docs/RULES.md` v1.3 (R-3.4, C-188–C-190).
**Rulebook:** `docs/RULES.md` v1.2 · **Design:** `docs/design/DESIGN-SPEC.md` §6.B, §6.E, §6.F (§7 is superseded by this spec)
**Builds on:** `docs/specs/phase-3-ui.md` §3 (GameSession, LocalSession), `docs/plans/rules-v1.0-tasks.md` (Phase 4 notes)
**Stack:** TypeScript strict, Vitest. New packages are listed in §11 and need approval before installing.

> Qn = decided in §11. ⚖ = touched a rule; each is now in `docs/RULES.md` v1.3.

---

## 1. Purpose and scope

3–8 people, each on their own iPhone, play one game together over the internet. The server runs the engine and is the only thing that knows the hidden information.

### In
- A game server, hosted alongside the existing static app (§2).
- Unique `#NNNN` Player IDs, still with no sign-up (§3).
- Real lobbies: Create, join code, SMS invite link, seats, mode, settings, colour fight, Start (§4).
- A `NetworkSession` that implements the Phase 3 `GameSession` shape, so screens 09–20 work unchanged (§5).
- A server-owned turn timer (§6).
- Disconnect, rejoin, app updates and saved games (§7).
- Chat and the collusion vote between phones (§8).
- Access and privacy for a public URL (§9).
- Screens that go live: 02 Join (real errors), 05 Waiting, 06 Mode & settings, 07 Colour fight, 19 Connection, the Rejoin box for online games, Rematch.
- The coverage gate drops C-164, C-166, C-168 and C-169 from `DEFERRED`.

### Out
- **Leaderboard screens, queries and Main Menu flair.** They get their own spec (`docs/specs/leaderboard.md`). Phase 4 provides only what is listed below.
- Online games with bots. Play vs AI stays local (Phase 3 `LocalSession`), and never counts (C-184).
- Medium, Hard and Impossible bots (B1).
- Spectators, public matchmaking, accounts, Player ID recovery, push notifications (DESIGN-SPEC §6.C: no turn notifications).
- Android, desktop, the players' guide.

### What Phase 4 must provide for the leaderboard
1. **A result record** for every finished game that counts (R-12.4, R-12.5, C-168, C-184), written **once** (idempotent by game id) when the engine sets `state.result`:
   ```ts
   { gameId, endedAt, mode, playerCount,
     players: [{ playerId, name, seat, team, color, won, home, kills, eliminations, deaths }] }
   ```
   `won` is true for every winning teammate (R-12.1). `kills / eliminations / deaths` come from `state.stats` (R-15.3, C-186).
2. **Never written** for: bot games, dev games, near-end test starts, abandoned games (§7.5), or games ended early.
3. **A player directory:** `playerId → latest display name`, so the leaderboard can show current names.
4. **Durable storage** for both, readable by a later Worker route. The leaderboard spec decides the read API, sorting, ties and flair.

---

## 2. Architecture options

### 2.1 What the server has to do
- Run the pure engine (`newGame`, `applyMove`, `discard`, `pass`, `timeout`, `listLegalMoves`, `viewFor`, `eventsFor`) on full `State`.
- Hold a game for hours to days, including a turn that waits forever (C-164).
- Fire timers: turn timer, pass timer, collusion 20 s, lobby 8 min auto-close.
- Push events to 3–8 phones and accept reconnects after iOS kills the socket in the background.
- Survive server restarts and deploys without losing a game.

### 2.2 Comparison

| | **Cloudflare Workers + Durable Objects** | **Colyseus** | **boardgame.io** | **Small custom WebSocket server (Node)** |
|---|---|---|---|---|
| Hosting | Same Worker we already deploy (`wrangler.jsonc`) | Colyseus Cloud, or self-host on a Node host | Self-host on a Node host | Any Node host (Fly, Render, a VPS) |
| Free tier | Yes, on Workers Free: 100,000 DO requests/day; incoming WebSocket messages billed 20:1 (outgoing and protocol pings free); 13,000 GB-s duration/day; 5 GB SQLite storage [1][2] | Framework free; **Colyseus Cloud has no free tier**, from $15/month per location [5] | Library free; needs a host | Depends on host; an always-on box is usually paid |
| Cost at 3–8 players | **$0.** One 8-player game ≈ 2,000 actions × ~10 incoming messages ≈ 1,000 billed requests (1% of a day's free tier). Hibernation means idle games cost no duration [1][3]. Fallback: Workers Paid, $5/month | ≈ $15+/month, or a self-hosted box | Host cost only | Host cost only |
| Persistence | Built in: each DO has its own SQLite, writes are durable | Rooms live in memory; we add storage | Storage adapter (file/SQLite) | We build it |
| Timers | DO Alarms: durable, at-least-once, one per object (we multiplex) [4] | `clock` in the room (in memory) | Turn timers not built in | We build it (lost on restart unless stored) |
| Reconnect | We build it: rejoin by device token, server sends a fresh snapshot. Hibernation keeps sockets open while the DO sleeps [3] | `allowReconnection(client, seconds)` holds a seat for a window, client retries with backoff; also from a cached token after an app restart [6] | Credentials per match; re-sync on reconnect | We build it |
| Hidden info | Ours: `viewFor` / `eventsFor` per socket | Schema state sync is shared by default; per-client views need `StateView` filters or plain messages | `playerView` strips secrets server-side [7] | Ours |
| Fit with `GameSession` | **Direct.** The engine is pure TS and runs as-is inside the DO; the server reuses `LocalSession`'s logic (log, filters, `dueSeats`) | Good, if we ignore Schema and send our own messages, which removes most of its value | **Poor.** Engine would have to be rewritten as `G` + moves. Already rejected (rules-v1.0-tasks "Flags resolved" 2: **No boardgame.io**) | Direct, same as DO |
| C-164 (wait forever) | Natural: the DO sleeps until someone reconnects | `allowReconnection` is time-boxed; indefinite waits need manual handling | Possible | Natural |
| Main risks | Vendor lock-in; Workers Free has a **10 ms CPU limit per invocation** [8] (a big 7 split may need more, see Q2); local testing needs Wrangler | Second host and bill; most features unused | Engine rewrite; slow upstream; already rejected | We own sockets, persistence, restarts and deploys |

### 2.3 Recommendation: **Cloudflare Workers + Durable Objects**
- Same host, same deploy, same bill ($0) as the app today.
- Durable storage and durable alarms cover persistence, C-164's indefinite wait and the server timer without extra services.
- One DO per game is a natural "room"; it sleeps between moves.
- The engine needs no changes.

### 2.4 Shape of the server
```
Worker (one deploy: static assets + API)
├─ /api/hello            → Directory DO   (Player ID, device token)
├─ /api/rooms            → Directory DO   (allocate a code) → Room DO
├─ /api/rooms/:code/ws   → Room DO        (WebSocket, hibernation API)
└─ everything else       → static assets  (SPA fallback, as today)

Directory DO (one instance): player IDs + tokens, code allocation, active-game index, result records
Room DO (one per code): lobby → colour fight → game → over
```
- **Thin adapter, pure core.** All room logic lives in a pure `src/server/room/` module (no Cloudflare imports) driven by an injected clock, storage and socket list, so it is tested with plain Vitest like `LocalSession`. The DO class only wires Cloudflare APIs to it.
- `wrangler.jsonc` gains a `main` script, the two DO classes (SQLite-backed), and `assets.run_worker_first` for `/api/*` so the SPA fallback doesn't swallow API calls (verify against current Wrangler docs at plan time).
- `src/engine` stays free of server imports; `test/boundaries.test.ts` grows to check that `src/server` imports nothing from `src/ui` or `src/app`, and `src/ui` imports nothing from `src/server`.

---

## 3. Identity (R-3.4, C-170–C-173)

**No sign-up and no setup screen stay true.** The server only makes the `#NNNN` unique.

| Item | Spec |
|---|---|
| Device token | On first launch the app makes a random 128-bit token and keeps it in local storage beside the profile. It is the device's secret; it never shows on screen. |
| Registration | The app calls `/api/hello { playerId, token }` silently on start-up when online. The Directory stores `playerId → hash(token), name`. |
| Uniqueness | If the `#NNNN` is free, the server confirms it. If another token owns it, the server issues a free `#NNNN` and the app saves it (R-3.4, Q3). |
| Phase 3 IDs | Testers already have local IDs. They keep them unless two collide (first to register wins). |
| Offline first launch | The local ID is provisional until the first `hello`. |
| Every server call | Carries `{ playerId, token }`. The server ties a socket to a seat from these, never from a seat number in a message. |
| ID space | `#0000`–`#9999` (10,000). Ample for a family game; the Directory refuses new IDs past 90% and logs it. |
| Display name (C-172, C-173) | Sent on `hello` and on join. A lobby keeps the name a player had when they joined; a game keeps it to the end. Names are not unique. |
| Lost device / cleared storage | A new ID. No recovery in v1 (DESIGN-SPEC §6.C). |
| Safari vs home-screen app | iOS keeps separate storage for Safari and the installed app, so the same phone has a different token in each. Only the installed app plays (CLAUDE.md). See §4.3. |

⚖ **Q3 (decided):** an ID may change once, only before the server first confirms it (a collision, or an offline first launch). After that it never changes. RULES.md R-3.4 v1.3.

---

## 4. Lobby (DESIGN-SPEC §6.E; R-2.3, R-3.1–R-3.3, C-169, C-176, C-177)

### 4.1 Create
- **Create a game** → server allocates a **4-letter code** (A–Z, no `I` or `O`; Q6), creates the Room DO and seats the host as **Seat 1** (R-3.3).
- One active online lobby or game per player at a time (Q12). **Blake, 2026-12-07:** creating while in one shows a box with **Rejoin game** and **Create new game**, and a small ✕ below it; ✕ or a tap outside returns to the Main Menu. Create new is always allowed: the player leaves the old one (a lobby seat is freed; a started game keeps the seat and the others wait, C-164) and the new game becomes their active game. Joining another room by code while seated elsewhere is still refused ("otherGame").

### 4.2 Join by code (02)
| Result | Shown |
|---|---|
| Joined | → 05 Waiting |
| Unknown code | "No game with that code" |
| 8 players already | "Game is full" |
| Started | "Game already started" (unless you hold a seat in it: then it rejoins, §7) |
| Closed (8 min empty, §4.6) | "This lobby closed" |
| Too many tries | "Try again in a minute" (§9) |

### 4.3 SMS invite link (§6.B.2)
- **Send invite** opens Messages via an `sms:` link with a pre-made, **code-first text and no link** (Blake, 2026-12-05; everyone has the app installed): `Join my Sporbles game! Code: KQWZ. Open Sporbles and tap Join a game.` The player opens Sporbles, taps Join a game and types the code.
- The `/join/KQWZ` page below stays as a **backup only** (e.g. someone pastes or follows an old link). The invite no longer sends it.
- **Q5, iOS limit:** a link tapped in Messages opens **Safari**, not the installed home-screen app, and the two have separate storage. So the link can't drop the player straight into the Pre-Lobby as §6.B.2 describes. Decided (Q5):
  - In **Safari**, `/join/KQWZ` shows a small page: the code in large letters, **Copy code**, and "Open Sporbles from your Home Screen and tap Join a game." If the app isn't installed, it shows the Add to Home Screen steps.
  - In the **installed app**, `/join/KQWZ` (e.g. opened from the app's own history) behaves as designed: straight to 05, or Main Menu first if no name is saved.
  - Verified on a real iPhone in step 0 of the plan: iOS 26.6.2, 2026-12-05. The link opened Safari with the landing page, Copy code worked, and iOS did **not** offer to open the installed app.

### 4.4 Seats, mode, settings
- Players fill seats **clockwise in join order** (R-3.3, C-169).
- **Host swaps seats** by tap-tap (DESIGN-SPEC §20); the server applies the swap and sends the new seat list to everyone. Teams follow seats (R-3.2).
- A player leaving the lobby frees their seat; later players move up one seat each (keeps join order) (Q7).
- **Modes** light up from the player count (R-3.1). Only the host can select; the server refuses a mode that doesn't fit the count. If a player leaves and the selected mode no longer fits, the selection clears and the host is back on the Waiting stage.
- **Game rules** (§0): host-only. `TEAMMATE_CONTROL` only in team modes. `TURN_TIMER` length validated by the server ( (Q11): 10 s – 10 min).
- **Next / Back (Blake's decision, 2026-12-07 online test):** picking a mode moves nobody. Everyone moves from 05 to 06 only when the host taps **Next**, and back to 05 when the host taps **Back** (`lobby.stage`, host only; Next needs a mode). A cleared mode puts everyone back on 05.
- Every lobby change is sent to everyone in the room as one `lobby` snapshot.

### 4.5 Colours and the colour fight (R-2.3, C-176, C-177)
- Each player starts with their Settings default colour (or the first unused one if unset) and may change **their own** colour; picking a taken colour is allowed.
- **Start** (host only, any time, no ready check; R-3.1 count must fit the mode):
  1. No shared colours → game starts (08 countdown).
  2. Shared colours → the server runs the fight with `runColorFight` (`src/lobby/colorFight.ts`) and its **own server rng**. The deck order is never sent.
  3. Each player in the conflict taps the deck; the server reveals that player's card to everyone. Ties draw again.
  4. Losers pick an unused colour **in draw order**; taken colours are crossed out.
  5. When every colour is different, the game starts.
- ⚖ **Q8 (decided):** a player in the fight who hasn't drawn after 15 s draws automatically (C-188). A player who hasn't picked a new colour after 20 s gets the first unused colour in `COLORS` order (C-189).
- **Q19 (decided):** a player who leaves during the fight cancels it. Everyone returns to the lobby; the mode clears if the count no longer fits (§4.4, R-3.1). The host taps Start again.

### 4.6 Host rules
- Host = the player who tapped Create. Only the host picks mode, edits seats, sets rules, starts and starts a **Rematch**.
- **Host leaves** (taps Leave) → host passes to the next player **by join order**.
- **Host disconnects** without leaving → host passes after 2 minutes offline (Q7).
- The host **can't remove** players.
- **Empty lobby auto-closes after 8 minutes** (DESIGN-SPEC §6.E), by DO alarm. The code is then freed.
- Leave in the lobby has no game effect. Leave in a game is "Leave game?" and keeps the seat (§7).

---

## 5. Game session online

### 5.1 Server-authoritative
- The Room DO holds the full `State`, the game `Rng` and the action log, exactly as `LocalSession.build` does today (same `apply`, refusal rollback and `shownAction` logic, moved into a shared module).
- Every action is checked by the engine on the server (`validateMove`, then `applyMove`). The phone's own `legalMoves` only drives the UI (R-6.4.4).
- Randomness only on the server: deal, reshuffle (R-5.2), first dealer (R-4.2), timeout card (C-163, C-174, C-175), elimination rolls (R-15.1, C-178, C-179), colour fight (R-2.3).
- An action carries the client's last seen `seq` and a client action id. A repeated action id after a reconnect returns the first result (no double move). **Stale** is judged per decision (Blake, R2, 2026-12-06): in the play phase only one seat acts, so the seq must be the latest; in the pass phase every seat picks at once (R-6.2.1) and another seat's pick moves the log on, so a pick or `idle` is fresh if its seq is from anywhere in the current pass phase (a pick made after the phase ended is stale).

### 5.2 Hidden information stays on the server
Never sent to any phone:

| Data | Why |
|---|---|
| `seed`, rng position | With a deterministic engine the seed reveals every hand and the draw order (rules-v1.0-tasks Phase 4 note). A 32-bit seed can be searched exhaustively against a dealt hand, so **a server game is seeded with 128 bits** (Blake, R2, 2026-12-06): four `crypto.getRandomValues` words drive xoshiro128**, saved with the game, behind the same `Rng` interface. LocalSession and saved local games keep the engine's own generator. |
| `drawPile` (order and contents) | R-5.4 |
| Other seats' hands | R-5.4 (unless `OPEN_HANDS` ON) |
| `foldedPile` | R-5.4, R-6.3.7 |
| `round.passes`, `passTimedOut`, and the pass sender for anyone but the receiver | R-6.2.1, Q5 addendum |
| Other seats' pass picks in history | R-6.2.1 (`shownAction`) |
| Colour-fight deck order | R-2.3 |
| Individual collusion votes | Q14: only the outcome is shown |
| Device tokens of other players | §3 |

- The server builds every outgoing message per seat with `viewFor(state, seat)`, `eventsFor(events, seat)` and `history(seat)`.
- **No dev open table online.** The open-table flag is refused by the production server.

### 5.3 What each phone receives
After every accepted action, each seat gets one `batch`:
```ts
{ seq, seat, action /* shown */, events /* eventsFor(seat) */,
  view /* viewFor(seat) */,
  status /* turnStatus(seat) */, deadline /* server ms or null */, serverNow }
```
- **Q20 (engine addendum `docs/specs/engine-seatview-moves.md`, Blake 2026-12-05):** no `legalMoves` field. The phone runs `listLegalMoves(view, mySeat)` on the view it was sent, and `previewMove` and `noMoveReason` locally too (no round trip for each tap). The server never lists moves; it checks the one submitted move with `validateMove`. It still sends `status` (`turnStatus` stops at the first legal move, so it is cheap).
- On (re)connect the phone gets a `snapshot`: the same fields plus `history(seat)`, `seats()`, presence, and the open collusion vote if any.

### 5.4 `NetworkSession` and the `GameSession` interface
`NetworkSession` keeps the last snapshot and batches in memory and answers the read methods from them. Interface changes the UI needs (Q18; both sessions implement them):

| Method | Local today | Online |
|---|---|---|
| `view`, `status`, `history`, `seats`, `meta` | engine | cached from the server |
| `legalMoves` | engine | `listLegalMoves(view, seat)` on the cached view, memoised per `seq` (Q20) |
| `preview`, `noMoveReason` | engine on the view | same, locally |
| `act` | sync `ActResult` | **becomes `Promise<ActResult>`**. Local resolves at once. The UI already blocks input until its event queue drains, so it waits for the resolve. |
| `subscribe` | local batches | server batches |
| `idle()` | starts bots and timers | sends `idle { seq }` (§6) |
| `deadline(seat)` | local clock | server deadline, converted with the clock offset from `serverNow` |
| `resync()`, `stop()` | timer check / cancel | reconnect / close socket |
| `chat`, `onChat` | local | via server (§8) |
| `startCollusion` | sync | **async**; plus new `vote(seat, yes)` and `onCollusion(fn)` (bots vote no locally, so Phase 3 never needed them) |
| **new** `presence(seat)` | always online | online / offline (§7) |
| **new** `onConnection(fn)` | always connected | connected / reconnecting / can't reach (19) |

---

## 6. Turn timer on the server (§0 `TURN_TIMER`, C-163, C-165, C-174, C-175)

### 6.1 Who owns it
- The Room DO sets, stores and enforces every deadline. Phones only display it.
- Deadlines are stored in DO SQLite and driven by **one DO alarm** set to the earliest pending job (turn deadlines, pass deadlines, collusion end, lobby close). They survive DO restarts, deploys and everyone disconnecting.
- At the deadline the server calls `timeout(state, seat, rng)` once, as `LocalSession.checkDeadlines` does. Alarms are at-least-once [4], so the job checks the decision key (`dueSeats` key) is still due before acting.
- This also closes the Phase 4 note "turn deadline on rejoin": a force-quit and rejoin keeps the real deadline.

### 6.2 "Starts when animations finish" across phones
Phase 3 starts the countdown when the phone's event queue drains (Blake, 2026-12-04). Phones finish at different times. Options:

| Option | Fair to the actor | Can stall | Notes |
|---|---|---|---|
| A. Fixed allowance per batch | Mostly | No | Simple; over- or under-shoots short and long animations |
| **B. Acting player's phone, capped** | **Yes** | **No** | Recommended |
| C. Slowest phone | Over-generous | Yes (one slow or offline phone holds everyone) | Rejected |

**Recommended (B):**
1. When a decision becomes due, the server records `dueAt` and works out a **cap** from that batch's events: a pure `animationBudget(events)` shared with the UI's event queue (the real durations from phase-3-ui §6 and DESIGN-SPEC §14.5, without Reduce Motion), plus 2 s, at most 20 s.
2. The timer starts at the earlier of:
   - the acting seat's `idle { seq }` (their queue drained, or they skipped with a tap), or
   - `dueAt + cap`.
3. **Pass phase:** every seat is due at once (R-6.2.1); each seat's own `idle` starts its own timer, with the same cap.
4. The server broadcasts the deadline. Other phones may show a countdown that already started while they still animate; that's accepted (only the actor's time matters).
5. **Actor offline:** no `idle` arrives, so the timer starts at `dueAt + cap` and times out as usual (C-165).

---

## 7. Disconnect, rejoin, saves, updates

### 7.1 Presence
- A seat is **online** while it has an open socket. Each socket uses a protocol-level ping (auto-response, so the DO doesn't wake [3]).
- iOS closes sockets soon after the app goes to the background. To avoid a flashing ⌛ when someone glances at Messages, a seat is shown offline only after **7 s** without a socket (Q9; 10 s until Blake, 2026-12-07). The phone closes its own socket when the app is hidden or closed (`visibilitychange`, `pagehide`), so the server starts the grace at once, and reconnects when it is visible again (Blake's 2026-12-07 online test: ⌛ never showed). Presence has no game effect apart from §6.2 step 5.
- **Heartbeat (Blake, 2026-12-07):** a phone that loses signal (airplane mode, flat battery) sends no close. The phone pings every **3 s** (auto-answered, never wakes the DO). While a seated socket is open and the game is not over, the room runs a **sweep** alarm every **7 s**: a socket whose last answered ping (or open time) is **7 s** old is closed, and its grace counts from when it went silent, so ⌛ shows **14 s** after the last heartbeat. Cost on Workers Free: pings are free (no DO request); each sweep is one alarm = 1 request and about 2 row writes (room record + alarm), ≈ 515 requests and ≈ 1,030 row writes per room-hour, against 100,000 requests/day. The sweep also keeps the DO from hibernating during a game (≈ 460 GB-s per room-hour at 128 MB, against 13,000 GB-s/day: about 28 room-hours of play a day).
- Others see the designed state (DESIGN-SPEC §6.F Connection): dashed grey pill with ⌛, dimmed marbles. With the timer ON, the ⌛ pill shows the countdown and the note that a random card burns at 0:00 (§20).

### 7.2 Disconnect rules
| ID | Timer | Server behaviour |
|---|---|---|
| C-164 | OFF | Everyone else keeps playing. On the offline player's turn (or pass pick) the game waits with no limit. No skip, kick or replace action exists in the protocol. |
| C-165 | ON | The deadline runs as normal; at 0 a random card is discarded (or passed, C-174), even with a Joker (C-175). Repeats on each of their turns. |
| C-166 | — | On rejoin the seat gets a full snapshot: same seat, own hand, board as it is now. |

### 7.3 Rejoin
- **Automatic:** on `visibilitychange` to visible, on `online`, and with backoff (1 s, 2 s, 4 s … 30 s) while the board is open. Meanwhile 19 "Reconnecting…" shows after 3 s. After 60 s of failures, "Can't reach the server" with **Try again** / **Back to main menu**.
- **Missed batches:** the phone sends its last `seq`. The server sends the snapshot (not the missed animations); the Moves log shows what happened. A rejoin never replays animations.
- **Rejoin box (01):** the device stores only `{ code, mode }` for its online game. On start-up the app asks the Directory for the player's active game; the box shows "Rejoin game · 2v2 · Code KQWZ". If the game has ended: "🏁 Game #KQWZ ended while you were away" (DESIGN-SPEC §6.F).
- **Leave game** keeps the seat, as in Phase 3 (Q15). The player is simply offline.

### 7.4 Saved games
| Save | Where | Change |
|---|---|---|
| Play vs AI (Phase 3 `SavedGame` v1) | phone | **Unchanged.** Local games still save seed + actions on the phone; that's fine against bots (Phase 3 note). |
| Online game | phone | Only `{ code, mode }`. **No seed, state or actions** on the phone. |
| Online game | Room DO SQLite | `State` snapshot + action log + `schemaVersion` + deadlines + collusion record (C-182), written in one transaction per accepted action. |

- **The snapshot is authoritative**, not a replay from the seed. A deploy that changes engine code mid-game can't make an old log replay differently.
- **Migrations on load** by `schemaVersion`. The first one closes the rules-v1.0 Phase 4 note: a `State` without `stats` gets zeros for every seat (R-15.3). Each migration has a test.
- A snapshot that fails its shape check or migration closes the game as abandoned (not recorded, C-168) and is logged, rather than crashing every phone.

### 7.5 Abandoned and finished games
- ⚖ **Q10 (decided):** a game with **no player online for 30 minutes** is closed as abandoned, by DO alarm. Not recorded (R-12.5, C-168, C-190). Players see "🏁 Game #CODE ended while you were away". C-164's wait still applies while anyone is online.
- A finished game writes its result record (§1) and keeps its log for 30 days, then it is deleted; result records are kept (Q13).

### 7.6 App updates mid-game
- Static assets and the server ship in **one** `wrangler deploy`, so the server and fresh clients always match. Phones still running the old cached app are the gap.
- The socket `hello` carries a **protocol version**. The server accepts the current and previous version.
- The Phase 3 update gate (no reload while a game is on screen) stays. Exception: if the server answers "update required", the app applies the update at once, reloads and rejoins its seat (C-166). The player sees "Updating…" then their board.
- Any protocol change that breaks the previous version needs its own note in the plan and a release when no game is running, if possible.

---

## 8. Chat and collusion vote

### 8.1 Chat (R-15.6, C-187)
- The phone sends `chat { text }`. The server stamps the sender's seat (from the socket, never the message), the time, and relays it to every seat in the game.
- Limits: 200 characters (Q15); 1 message/s, bursts of 5. Over the limit, the message is dropped and the sender sees nothing.
- The server keeps the **last 5** messages per game (the modal shows 5 max), and sends them in the rejoin snapshot. Older messages are not stored.
- Chat never touches `State` (C-187). A test asserts the snapshot is byte-identical before and after.

### 8.2 Collusion vote (R-15.4, C-182, C-183)
- The server runs the existing pure reducer (`src/session/collusion.ts`): `onRound`, `startVote`, `castVote`, `settle`, with the server clock. Player keys are `playerId`s.
- **Start:** a seat sends `collusion.start { accused }`. The server refuses a second start in the round (C-182) and refuses while a vote is open. The starter's yes is automatic.
- **Vote:** every phone shows the vote with the server's deadline (20 s). Each seat sends `collusion.vote { yes }` once.
- **Settle:** after every vote and at the deadline (alarm). Passes only when yes votes are more than half of **all** players in the game, online or not (C-183). Offline players simply can't vote.
- **Shown:** passed → everyone gets the red "🚨 COLLUSION 🚨" message with the accused names. Failed or timed out → nothing. Individual votes are not sent (Q14).
- The "used this round" record is saved with the game (C-182 across rejoin).
- No game effect (C-183): same snapshot test as chat.

---

## 9. Access and privacy

The app is on a public URL (`*.workers.dev` today). Anyone could find it.

| Topic | Spec |
|---|---|
| Who can play | Anyone with the app and a valid code. No accounts. No extra gate (Q16). |
| No game listing | There's no API that lists lobbies or games. Codes are the only way in. |
| Code guessing | Join attempts are rate-limited per device token and per IP (e.g. 10 a minute); a lobby has at most 8 seats and closes when empty. With ~330,000 codes (§4.1, Q6) and few live games, guessing is impractical. |
| Device tokens | Stored hashed. Every call checks `playerId + token`; a wrong token is refused. |
| Personal data | Only display names and `#NNNN`. No email, phone number, contacts or location. The SMS invite is composed on the phone; the server never sees numbers. |
| Logs | No chat text in logs. Errors log game code, seq and Player ID only. |
| Search engines | `X-Robots-Tag: noindex` on every response (via `public/_headers` and the Worker). |
| Input | Names and chat are plain text, length-capped and rendered as text (never HTML). Messages are size-capped (e.g. 8 KB) and shape-checked before reaching the room. |
| Abuse limits | Lobbies per device (e.g. 3 an hour). Free-tier limits fail closed: an error, never a wrong game state. |
| Data retention | §7.5 and Q13. Result records and the player directory are kept for the leaderboard. |

---

## 10. Test plan and acceptance criteria

### 10.1 Testing rules
- **No full games**, anywhere (CLAUDE.md). Every test reaches its state with the shortest setup: scenario builder states (`test/helpers`), seeded deals, near-end starts, or a capped number of actions.
- Test-first for all room logic (`src/server/room/`), the network session and the protocol, with an injected clock, storage and fake sockets. Titles start with the rule ID.
- `npm test` and `npm run typecheck` pass before every commit.

### 10.2 Unit and room tests (plain Vitest)
| Area | Tests |
|---|---|
| Identity | new ID issued; collision gets a new ID, only before first confirmation (R-3.4); wrong token refused; C-170–C-173 still pass |
| Lobby | join order seats (C-169); host swap; mode refused for wrong count (R-3.1); full / started / unknown / closed errors; host hand-off on leave; 8-min close (fake clock) |
| Colour fight | C-176, C-177 through the room; C-188 auto-draw at 15 s, C-189 auto-pick at 20 s (fake clock); deck never in any message |
| Hidden info | **Every outgoing message in every room test is scanned**: no seed, no draw pile, no other seat's card ids (unless `OPEN_HANDS`), no pass pick or sender for non-receivers (R-5.4, R-6.2.1) |
| Actions | refused action changes nothing (R-6.4.4); stale seq refused; duplicate action id applied once; seat comes from the socket |
| Timer | C-163, C-165, C-174, C-175 via fake clock; §6.2 idle vs cap; deadline survives a simulated restart; at-least-once alarm acts once |
| Disconnect | C-164 waits with timer OFF (fake clock far ahead, no action); C-165; C-166 snapshot equals the seat's view |
| Persistence | snapshot round-trip; migration fills `stats` zeros (R-15.3); bad snapshot → abandoned, not recorded (C-168) |
| Abandoned | C-190: no player online for 30 minutes (fake clock) → closed, no result record (C-168); one player online keeps it open (C-164) |
| Results | written once at `state.result` from a near-end scenario (R-12.1, R-12.2, R-12.4); never for bot, dev or abandoned games (R-12.5, C-184) |
| Chat / collusion | C-187 and C-183: state unchanged; C-182 kept across rejoin; majority of **all** players |
| Interface | `LocalSession` still passes all Phase 3 tests after `act` becomes async |
| Coverage gate | C-164, C-166, C-168, C-169 leave `DEFERRED`; C-188–C-190 (RULES.md v1.3) are deferred until built, then leave it too |

### 10.3 Integration (Wrangler local dev)
- 3 scripted clients against the local Worker: create, join, start, **20 actions** each in FFA and in 2v2 (pass phase), one disconnect + rejoin, one timeout. Capped; never to the end.
- One near-end scenario game (dev-only server start, refused in production) played to the win → Game over on every client → one result record.

### 10.4 Real iPhones (manual, with a checklist like `phase-3-iphone-checks.md`)
- 3 phones: SMS invite → Safari page → app → join (Q5).
- Background one phone mid-turn, return: no lost turn, timer correct.
- Airplane mode on the current player: ⌛ on others' phones; timer OFF waits, timer ON burns.
- Force-quit and reopen: Rejoin box → same seat and hand.
- Deploy a new version mid-game: phones update and rejoin.
- Each check plays a few turns only, from a near-end or fresh start.

### 10.5 Acceptance criteria
1. 3–8 players on separate iPhones can create, join (code and invite), seat, pick mode and rules, settle colours and start a game, in every mode (R-3.1).
2. Every action is checked on the server; phones are only offered legal moves (R-6.4.4).
3. No phone ever receives hidden data (§5.2); the scan in §10.2 runs in every room test.
4. Disconnect and rejoin follow C-164–C-166; the deadline survives disconnects and server restarts.
5. The timer starts per §6.2 and times out per C-163, C-174, C-175.
6. Chat and collusion work between phones and never change the game (C-187, C-183).
7. A finished, eligible game writes exactly one result record; bot, dev and abandoned games write none (R-12.5).
8. A deploy mid-game doesn't lose the game; phones update and rejoin.
9. Runs on the Workers Free plan at expected use, or the reason it can't is reported with numbers (Q2).
10. Only approved packages; `npm test` and `npm run typecheck` pass; the engine is changed only by the Q20 addendum (`docs/specs/engine-seatview-moves.md`).

---

## 11. Resolved questions

All decided by Blake, 2026-12-05: every proposed default accepted, except Q10.

| # | Question | Decision |
|---|---|---|
| Q1 | Hosting | **Cloudflare Workers + Durable Objects** (§2.3). |
| Q2 | Workers Free has a 10 ms CPU limit per invocation [8]; a large 7 split (`listLegalMoves`) may exceed it. | Measure the worst-case seeded 7 in the plan's first step. If it exceeds 10 ms, move to **Workers Paid ($5/month)**, which allows longer CPU time, rather than change the engine. **Approved** if the measurement needs it. |
| Q3 ⚖ | Collision or offline first launch may change a `#NNNN` once (R-3.4 said it never changes). | Allow one change, only before the ID is first confirmed by the server. Added to R-3.4 (RULES.md v1.3). |
| Q4 | Packages | `wrangler` as a pinned devDependency (4.170.0, already used via `npx`) and `@cloudflare/workers-types` for types. **No** Colyseus, Socket.IO or `@cloudflare/vitest-pool-workers`: the room core is plain TS tested with plain Vitest. Each still needs approval. |
| Q5 | SMS link opens Safari, not the app (§4.3). | Safari landing page with the code, Copy code and instructions, kept as a backup. The invite itself is code-first with no link (Blake, 2026-12-05). |
| Q6 | Code alphabet | 4 letters, A–Z without `I` and `O` (24⁴ ≈ 330,000). Join modal still accepts any letters. |
| Q7 | Lobby: seats after someone leaves; host disconnect. | Later players move up one seat. Host passes after 2 minutes offline. |
| Q8 ⚖ | Colour fight when a player doesn't draw or pick. | Auto-draw after 15 s (C-188); auto-pick first unused colour in `COLORS` order after 20 s (C-189). |
| Q9 | Presence grace before ⌛ shows | 7 s (was 10 s; Blake, 2026-12-07). Lost signal: ⌛ 14 s after the last heartbeat (§7.1). |
| Q10 ⚖ | When is a game abandoned? (C-164 waits forever, C-168 needs a definition.) | **No player online for 30 minutes** → closed as abandoned, not recorded (C-190). Changed from the proposed 7 days. |
| Q11 | Turn timer range the host can set | 10 s – 10 min. |
| Q12 | Several online games per player at once? | One. The Rejoin box shows one game. Blake, 2026-12-07: Create new game is always allowed and replaces the active game (§4.1). |
| Q13 | Keep finished game logs how long? | 30 days; result records forever. |
| Q14 | Are individual collusion votes shown? | No, only a passed result (DESIGN-SPEC §14.7 shows no tally). |
| Q15 | Chat custom message length | 200 characters (match the UI's field cap if it differs). |
| Q16 | Extra access gate (e.g. a family passcode)? | None for v1: unlisted codes, rate limits, no listing. Revisit if strangers show up. |
| Q17 | Rematch online: who is in it? | Host taps Rematch → a new game, same settings and seats, with every player still on Game over; anyone who left gets a "Rematch started" Rejoin box until it begins. Countdown waits until everyone is back or 30 s. |
| Q17a | Rematch details (Blake, 2026-12-07). | (1) Start anyway: a seat whose player left or isn't connected at 30 s stays offline (existing offline and timer handling) and keeps its Rejoin box. (2) Fresh seed, normal R-4.3 dealer rule. (3) If the host left, host passes per §4.6 and the new host gets Rematch. (4) A non-host's Game over screen switches straight to the countdown (`rematch { code }`). (5) "Still on Game over" means connected. A non-host sees "Waiting for the host to start a rematch…" under Back to main menu. (6) Cancel (Blake, 2026-12-10, R-15.5): for every rematch, with fewer than 2 people back after 30 s the rematch is cancelled, never started short. Everyone who is back gets the "Game ended" notice with "The rematch was cancelled: not enough players came back." and a Back to main menu button; the code is freed. |
| Q17b | Rematch wait: who is back (patch-2 screen 23 `rematch-waiting`). | **Approved 2026-12-10.** While a rematch waits, the server sends everyone in it the Player IDs that are back, again each time that list changes. IDs only: names, colours and seats are already in the lobby, and nothing hidden is sent. Bots count as back from the start. Screen 23 rematch-waiting shows ✓ for each ID in the list. The message also carries when the wait ends and the server's current time. Approved 2026-12-10. |
| Q18 | `GameSession.act` becomes async (§5.4). | Yes, for both sessions, in one commit before any network code. |
| Q19 | A player leaves during the colour fight. | Cancel the fight, back to the lobby, clear the mode if the count no longer fits (§4.5). |
| Q20 | Step 0 finds per-action CPU over 10 ms or the worst-case batch over the message limit. | First fallback, before Workers Paid: phones list their own legal moves from their `SeatView`, and the server validates only the submitted move. Needs an engine addendum (`listLegalMoves` from a `SeatView` + `validateMove`), spec'd and approved before building; acceptance criterion 10's "engine unchanged" then means "changed only by that addendum". Workers Paid only if still over after it. |

---

## 12. References
1. Cloudflare, Durable Objects pricing (free plan, WebSocket 20:1 billing, duration): https://developers.cloudflare.com/durable-objects/platform/pricing
2. Cloudflare, Durable Objects limits (SQLite storage, per-object size): https://developers.cloudflare.com/durable-objects/platform/limits
3. Cloudflare, WebSockets and the Hibernation API: https://developers.cloudflare.com/durable-objects/best-practices/websockets
4. Cloudflare, Alarms API (one alarm per object, at-least-once): https://developers.cloudflare.com/durable-objects/api/alarms
5. Colyseus Cloud pricing (from $15/month, no free tier): https://colyseus.io/pricing · https://docs.colyseus.io/cloud/pricing-billing
6. Colyseus reconnection (`allowReconnection`, cached token): https://docs.colyseus.io/room/reconnection
7. boardgame.io (secret state, `playerView`): https://github.com/boardgameio/boardgame.io
8. Cloudflare Workers limits (CPU time 10 ms on Free): https://developers.cloudflare.com/workers/platform/limits

All figures were checked on 2026-12-05. They change, so re-check them at plan time.
