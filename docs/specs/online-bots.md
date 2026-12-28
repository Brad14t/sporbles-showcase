# Spec: Bots in online games

**Status:** ✅ **Approved** (Blake, 2026-12-09). All 12 open questions answered as recommended (§10). Q11: Tock is on **Workers Paid** now, so bot moves run on the server with no engine change (§6.3). Rule changes applied in `docs/RULES.md` v1.6 (§11). Plan: `docs/plans/online-bots-plan.md`.
**Rulebook:** `docs/RULES.md` v1.5 (R-2.3, R-3.1–R-3.3, R-5.4, R-6.2, R-12.5, R-15.4, R-15.5, C-164, C-169, C-183, C-184, C-190)
**Builds on:** `docs/specs/bots-easy.md` (approved), `docs/specs/phase-4-online.md` (approved; its §1 "Out: online games with bots" is what this spec takes on), `docs/specs/engine-seatview-moves.md`, `docs/specs/leaderboard-v1.1-counts.md`.

---

## 1. Purpose and scope

People and bots in one online game: the host adds bots to the lobby, and the Room runs them on the server.

### In
- Adding and removing bots in the lobby (host only), Easy only, with room for the other three levels.
- Running bot turns, pass picks and votes inside the Room DO, paced by DO alarms.
- Bots in seat swaps, teams, the colour step and rematches.
- What phones are shown (described in words, §8), tests (§9).

### Out
- Medium, Hard and Impossible bots (B1). This spec only keeps a place for the level (§3.4).
- Bots chatting (bots-easy §1).
- A bot playing for a disconnected person (§10 Q4 recommends no).
- Play vs AI on one phone. It stays local and unchanged.

---

## 2. Where the starting points meet RULES.md and the code

Each item below needs Blake's answer before building. None of these rules is changed by this draft.

| # | Starting point / topic | What RULES.md or the code says | Proposed handling |
|---|---|---|---|
| A | Mixed games at all | **R-15.5:** "A player can play a game against bots, with **every other seat** filled by bots." About this document: "3–8 **people** on phones". There is no rule for people and bots in one game. | Rule change: R-15.5 gets a line for online games with bots (§10 Q5). |
| B | "Fill empty seats" | A lobby has no empty seats. **R-3.3 / C-169:** each player who joins takes the next seat; the count picks the modes (R-3.1). | A bot is added like a join: it takes the next seat. The host then swaps seats as usual. |
| C | "Never reach any phone" | **R-5.4:** with `OPEN_HANDS` ON everyone sees every hand, bots included. In production `OPEN_HANDS` is refused (`startGame`, dev only). | Production: a bot's hand and pick never leave the server. Dev open table: a bot's hand shows like any hand (R-5.4). |
| D | Leaderboard | **R-12.5, C-184:** "games against AI bots" don't count. It doesn't say whether a game with people **and** bots is one. | Treat any game with a bot seat as a bot game (§10 Q1). Clarify the wording of R-12.5 and C-184. |
| E | Collusion vote | **R-15.4 / C-183:** passes only if more than half of **all players** vote yes. bots-easy Q7: bots vote no at once. With 2 people and 2 bots, no vote can ever pass. | Rule change: bots don't vote and don't count (§10 Q2). |
| F | Bot taking over a disconnected seat | **C-164:** "Nobody can skip, kick or **replace** them." | No takeover (§10 Q4). C-164 stays as written. |
| G | Bot colours | **R-2.3:** every player picks a colour; shared colours go to a colour fight. bots-easy §3.6: bots take unused colours, so they never fight. | Bots never fight: they move to a free colour (§10 Q7). |
| H | Bot host | **R-3.3:** "The host is Seat 1." Host hand-off follows join order (phase-4 §4.6). | Bots never host and aren't in the join order; Seat 1 stays the host's at the start (§10 Q6). |
| I | Reuse `src/bots/easy.ts` as-is | `easyDecide` needs **every** legal move. Phase 4 took `listLegalMoves` off the server because it costs **~12 ms desktop, ~31 ms p50 on the Worker** (engine-seatview-moves §1), against the **10 ms** Workers Free CPU limit. No phone can list a bot's moves (its hand is secret). | **Decided (Q11):** Tock is on Workers Paid, so the Room lists the bot's moves on the server. `easy.ts` stays unchanged. The plan measures the CPU time on live (§6.3). |

---

## 3. Lobby

### 3.1 Adding and removing (host only)
- **Add a bot** while the lobby has fewer than 8 seats and is in the Waiting stage. It takes the next seat (R-3.3), like a join. The Room refuses it from anyone but the host, or with 8 seats.
- **Remove a bot** in the Waiting stage. Later seats move up one, as when a person leaves (phase-4 Q7).
- Adding or removing changes the count, so a mode that no longer fits is cleared and the stage goes back to Waiting, as for a join or leave (R-3.1).
- **Minimum people:** the host can't start with fewer than **2 people** (§10 Q5). The seat count still has to be 3–8 and fit the mode.
- **A full lobby:** a person can't join while 8 seats are taken, bots included. The host removes a bot to make room (§10 Q10).

### 3.2 What a bot seat is in the Room
- **Bot ID:** `bot:1` … `bot:7`, an ID the identity server never issues. Any hello, join or socket that claims a `bot:` ID is refused, so no phone can bind to a bot seat.
- Bots are in `seats` and `players`, **not** in `joinOrder`, so host hand-off skips them (§10 Q6).
- If the last person leaves a lobby that only has bots, the lobby closes as an empty one does today.
- `LobbyView` seats get `bot: boolean`. Bots always show online.

### 3.3 Swaps, teams, colours
- **Swaps (C-169):** a bot seat is swapped like any seat. Teams follow the seats (R-3.2). A bot can be anyone's partner.
- **Colours (§10 Q7):**
  - A new bot takes the first unused colour (R-2.3 order).
  - If a person picks a bot's colour, the bot moves at once to the person's old colour, or the first unused one if the old one is still held. With at most 8 seats and 8 colours, one is always free.
  - So no bot is ever in a colour fight (C-176, C-177). The fight runs among people only, as today.

### 3.4 Level
- The lobby stores one `botLevel` for the whole game (R-15.5: one difficulty for all bots). Only `'easy'` is accepted for now. Medium, Hard and Impossible will be added as new values with no new protocol.

### 3.5 The "Counts on leaderboard" switch (v1.1)
- While any bot is seated, the switch is **off and locked**. Its description reads "Games with bots don't count on the leaderboard." (§10 Q1).
- Removing the last bot turns it back to what the host last set.

---

## 4. Running bots in the Room

### 4.1 Same path as a person's move
- When a decision is due for a bot seat (`dueSeats`, same keys as the turn timer), the Room schedules a **`botAct` job** `{ kind: 'botAct'; key; seat }` in the existing job queue. The one DO alarm runs it (phase-4 §6.1), so hibernation keeps working.
- The job reads `viewFor(state, seat)` and `listLegalMoves(view, seat)`, calls `easyDecide` with `botRng(botSeed, seat, round, turn, phaseCode)`, and applies the result through `core.apply(seat, action)`. That's the same core and the same broadcast as a person's accepted move. Every phone gets its usual per-seat `batch` (R-5.4).
- **At least once:** the job does nothing if its key is no longer due, so a repeated or late alarm can't act twice.
- **Self-healing:** on every wake and every load, any due bot decision with no `botAct` job gets one. A lost job can't stall the game, even with `TURN_TIMER` OFF.
- If the engine refuses a bot action (it shouldn't), the Room logs it and discards a random card through the timeout path (C-163), so the game moves on.

### 4.2 Pace
- **Play turn:** `botAct` runs at `dueAt + timerCap(events) + BOT_DELAY_MS`. `timerCap` is the slowest normal playback of the batch that made the turn due (the same number the turn timer already uses). So every phone has finished its animations, and then sees a short pause.
- `BOT_DELAY_MS` online = **1,200 ms** (Play vs AI uses 800 ms after its own queue empties). Online phones lag a little behind each other, so the extra 400 ms lets everyone follow (§10 Q9).
- **Pass phase (R-6.2.1):** each bot picks at `dueAt + cap + BOT_DELAY_MS + 250 ms × (its order among bot seats)` (bots-easy Q4).
- **`TURN_TIMER` ON:** the delay is `min(BOT_DELAY_MS, timer ÷ 4)` (bots-easy Q5). A bot never times out. The timer job still runs for bot seats as a safety net.
- Bots don't wait for people's `idle`. The cap is enough and keeps the job queue simple.
- **Cost:** one alarm per bot decision. That's far fewer than the 7 s heartbeat sweep already running during a game (phase-4 §7).

### 4.3 Collusion vote (§10 Q2)
- Bots never start a vote and never vote.
- "All players" in R-15.4 / C-183 becomes "all people": a vote passes when more than half of the **people** vote yes. The 20 s limit, once per round, and the shown results stay as they are.
- A bot can be accused like anyone. It's shaming only (R-15.4).

### 4.4 Card passing (§10 Q3)
- A bot picks a random card from its own hand (`easyDecide`, bots-easy §3.4). Its pick is hidden like any pick (R-6.2.1) and is revealed when everyone has locked in.
- A bot that receives a card does nothing with it until its turn.

### 4.5 Disconnects, abandon, host
- **People:** C-164, C-165 and C-166 are unchanged. The game waits for a disconnected person's turn. Bots keep playing their own turns until a disconnected person is next, then the game waits.
- **Abandon (C-190):** bots never count as online. A game where no person has been online for 30 minutes is abandoned, as today.
- **Host (§10 Q6):** a bot is never host. Hand-off goes to the next person by join order.

### 4.6 Secrets
- A bot's hand, its pass pick and `botSeed` exist only in the Room's state and storage. They appear in no `batch`, `snapshot`, `history`, lobby view or log line.
- `shownAction` and `eventsFor` already hide other seats' cards and picks. Nothing new is sent except `bot: true` on seats.
- `botSeed` is created with the game seed (`crypto.getRandomValues`) and stored in `StoredGame`, never sent.

### 4.7 Rematch
- `RematchSpec.seats` keeps the bots in the same seats with the same names and colours. The `botLevel` is kept too, and so is the locked leaderboard switch.
- The rematch countdown waits only for people (Q17a). Bots are always "back".

---

## 5. Results and the leaderboard (§10 Q1)
- `meta.bot` is `true` when any seat's controller is `'bot'`. `buildResult` already returns `null` for that, so no record is written. A game with bots is never in the admin "Recent games" list (v1.1 §1 Out).
- Game over shows the existing line "Bot games don't count on the leaderboard" (Christmas: "…on the Nice list"), as Play vs AI does today.

---

## 6. Code shape

### 6.1 Reused unchanged
- `src/bots/easy.ts`: `easyDecide`, `botRng`, `BOT_NAMES`. `easyVote` isn't used online (§4.3).
- `dueSeats`, `timerCap`, the job queue, `core.apply`, `batchFor`, `snapshotFor`, `buildResult`.
- The boundaries test still holds: `src/bots/` imports only the engine and `COLORS`.

### 6.2 New or changed
- `src/server/room/lobby.ts`: `addBot`, `removeBot`, a bot colour that moves aside on `setColor`, `botLevel`, the people minimum, and the locked leaderboard switch.
- `src/server/room/bots.ts` (new, pure): due decisions → `botAct` jobs and times; one job → a `SessionAction` or nothing.
- `jobs.ts`: the `botAct` job kind. `game.ts`: seats with `controller: 'bot'`, `botSeed`, `meta.bot`. `rematch.ts`: bots and level kept.
- `collusionRoom.ts`: only people vote and count.
- `protocol.ts`: `addBot` / `removeBot` client messages (host only); `bot` on lobby seats.
- Bot names: in the order bots are added, the first of `BOT_NAMES` not already used in the room. A removed bot's name is free again.

### 6.3 CPU and cost (Workers Paid, decided Q11)
- Tock is on **Workers Paid** now (Blake, 2026-12-09), so the 10 ms Workers Free CPU limit no longer applies. Running bot moves on the server is fine.
- A `botAct` alarm runs `listLegalMoves` for the bot's seat. That's the call Phase 4 moved to the phones (~31 ms p50, 75 ms max on the Worker at the worst seeded 7; `docs/plans/phase-4-step0-results.md`). That is far below the Paid per-invocation CPU limit (30 s by default).
- Cost: one short alarm per bot decision, billed as normal Paid CPU time. No engine change and no per-card engine addendum.
- The plan still measures the `botAct` CPU time on the real deploy after release, read from `wrangler tail` or Workers Metrics, and records it, so a slow case is found before devices, not during a game. No temporary bench Worker (Blake, 2026-12-09).

---

## 7. Hidden data checklist
- No outgoing message to any socket ever contains a bot seat's hand as an array, its pick before the reveal, or `botSeed` (production settings).
- No socket can bind to a `bot:` ID.

---

## 8. Screen changes (in words; no mockups)

| Screen | Change |
|---|---|
| **05 Lobby · Waiting (host)** | Under the seat list, an **"Add a bot 🤖"** button while there are fewer than 8 seats, with a small "Easy" label beside it (later, a level picker). Each bot row shows its colour dot, name and a small 🤖 after the name, and, for the host, an **✕** on the right to remove it (≥ 44 pt). |
| **05 Lobby · Waiting (guest)** | Bot rows as above, without ✕. Bots never show ⌛. |
| **05 Lobby · Swap seats** | Bot rows can be picked and swapped like any row. |
| **05 Start button** | With fewer than 2 people, Start is disabled and a line under it reads "Invite at least one more person." |
| **06 Lobby · Mode · Game rules** | With any bot seated, "Counts on leaderboard" is off and greyed, and its description reads "Games with bots don't count on the leaderboard." |
| **06 Colour step / colour picker** | A colour held by a bot shows as free to pick (the bot will move). The colour fight never lists bots. |
| **08 Game starting** | The existing "Not counted on the leaderboard" line (v1.1) shows when bots are seated. |
| **09 Board · turn bar and hand box** | A bot's pill shows its name and a small 🤖. "[Name] is playing" works as for anyone. A bot never shows ⌛. |
| **17 Collusion** | The accuse list includes bots. The vote panel and passed message are unchanged. "More than half" now means people (no copy change). |
| **20 Game over** | The "Bot games don't count on the leaderboard" line replaces the save line. Rematch keeps the bots. |
| **16 Game info** | One line, "🤖 Easy bots: Pip, Dot", when bots are seated. |

**Added to `docs/design/DESIGN-SPEC.md` (2026-12-09):**
1. §6.E Waiting stage: the Add a bot button, bot rows (🤖, ✕ for the host), the 2-people Start rule and its line.
2. §6.E Mode stage / Game rules: the locked leaderboard switch with bots.
3. §6.E Fight / card pick: bots never fight; their colours count as free.
4. §6.F Layout (turn bar): the 🤖 marker; no ⌛ on bots.
5. §6.F Game over and §6.D Game info: the bot lines.
6. §16 / §16b notes for Retro and Christmas copy (Retro: "ADD BOT"; Christmas: "Add an elf 🤖").

---

## 9. Tests (test-first; shortest setups only, no full games)

Each test uses the smallest lobby or a seeded scenario position, a fake clock and the in-memory store. Turns are capped.

| Rule | Test | Setup |
|---|---|---|
| R-3.3, C-169 | Add a bot takes the next seat; remove moves later seats up; only the host can do either; refused at 8 seats or outside Waiting | lobby reducer only |
| R-3.1 | Adding or removing a bot clears a mode that no longer fits | lobby reducer only |
| R-3.2, C-169 | A bot seat swaps; teams follow | 4-seat lobby, 2 people + 2 bots |
| R-2.3, C-176 | A person picks a bot's colour → the bot moves to a free colour; the fight list has no bots | 3-seat lobby |
| R-15.5 (Q5) | Start refused with 1 person + bots | 3-seat lobby |
| R-3.3 (Q6) | Host leaves → hand-off skips bots; last person leaves → lobby closes | 3-seat lobby |
| R-12.5, C-184 | Switch locked off with a bot; near-end game with a bot writes no record | lobby reducer; near-end scenario |
| R-15.5 | A due bot turn gets a `botAct` at `dueAt + cap + delay`; the alarm applies a move from `legalMoves`; a repeated alarm does nothing | 3-seat FFA, 2 people + 1 bot, fake clock, ≤ 3 actions |
| R-15.5 | Self-healing: drop the job, reload the room → the job comes back | same, stored and reloaded |
| R-6.2.1 | Pass phase: bots pick staggered; picks hidden until all lock in | 2v2 seeded at round 1 pass, 2 people + 2 bots |
| R-5.4 | No message to any socket carries the bot's hand, its pick, or `botSeed` | same two setups, every sent message checked |
| R-15.4, C-183 (Q2) | Bots don't vote; a vote passes on a majority of people | 4 seats, 2 people + 2 bots, vote only |
| C-164 | A disconnected person's turn waits; bots before it still play | 3-seat FFA, ≤ 3 actions |
| C-190 | No person online for 30 min → abandoned, even with bots | fake clock |
| TURN_TIMER | A bot's delay is `min(1,200, timer ÷ 4)`; it never times out | 3-seat FFA, 10 s timer, 1 action |
| Rematch | The spec keeps bots, seats, colours, level, the locked switch; the countdown doesn't wait for bots | `rematchSpecOf` only |
| Identity | A `bot:` ID can't say hello, join or bind a socket | Room only |

Coverage gate: no new C-ids unless §10 adds them. R-15.4 and R-15.5 tests gain the online rows above.

---

## 10. Open questions (recommendation first)

**Answered (Blake, 2026-12-09):** Q1–Q12 all as recommended. Q11: already on Workers Paid (see §6.3).

| # | Question | Recommendation |
|---|---|---|
| **Q1** | Do games with people **and** bots count on the leaderboard? | **No.** R-12.5 and C-184 already leave out "games against AI bots". Wins against random bots would raise win rates and kills. Lock the v1.1 switch off with a bot seated, and show the existing bots line on Game over. Clarify R-12.5 and C-184: "any game with a bot seat". |
| **Q2** | How do bots handle the collusion vote? | **Bots don't vote and don't count; a vote passes on more than half of the people.** Today's "bots vote no" (bots-easy Q7) would make a vote with 2 people and 2 bots impossible to pass. Bots never start votes; they can be accused. Needs a change to R-15.4 / C-183 ("all players" → "all people"). |
| **Q3** | How do bots pass cards? | **As in Play vs AI:** a random card from their own hand, staggered 250 ms per bot after the delay, hidden until everyone locks in. No rule change (R-6.2.1, R-6.2.3). |
| **Q4** | Does a bot take over for a disconnected person? | **No.** C-164 says nobody can replace them, and the wait already works. A takeover would also make the person's moves "bot moves" in a game that might have counted. If wanted later, it gets its own spec and a C-164 change. |
| **Q5** | Minimum number of people? | **2.** One person with bots is Play vs AI, which works offline and costs nothing on the server. Seats stay 3–8. Needs a line in R-15.5 and the "3–8 people" note at the top of RULES.md ("3–8 seats, at least 2 people; bots fill the rest"). |
| **Q6** | Can a bot be host? | **No.** The host taps Start, swaps seats, sets rules and starts rematches. Bots aren't in the join order, so hand-off goes to the next person. A lobby with no people closes. Add to R-3.3. |
| **Q7** | Bot colours: do bots enter the colour fight? | **No, bots give way.** A new bot takes the first unused colour; if a person picks a bot's colour, the bot moves to a free one at once. People never lose a fight to a bot. Add to R-2.3. |
| **Q8** | Bot names and how they show | **Names from `BOT_NAMES` (Pip, Dot, Ziggy, Bingo, Rusty, Clank, Nova), in the order added, plus a small 🤖 after the name** in the lobby, turn bar and Game info. This is different from bots-easy Q3 (no marker), because in a mixed game people need to tell who's a bot. Not on board marbles. A person may also be called Pip; the 🤖 tells them apart (C-173). |
| **Q9** | Bot pace online | **1,200 ms after the slowest animation** (`timerCap`), and 250 ms more per bot in the pass phase. A little slower than Play vs AI's 800 ms, since phones lag each other. Tune on devices. |
| **Q10** | A person wants to join a lobby full of bots | **Refused as "full"; the host removes a bot.** A bot giving up its seat by itself would move seats and teams nobody chose. |
| **Q11** | Server CPU for bot turns (§6.3) | **Answered:** Tock is on Workers Paid, so bot moves run on the server; no engine change. The plan measures the CPU time on live. |
| **Q12** | Should Medium/Hard/Impossible get a level picker now (greyed)? | **No.** Show only "Easy" as a label. The stored `botLevel` keeps the place for the others. |

---

## 11. Rule changes (approved by Blake, 2026-12-09; applied in `docs/RULES.md` v1.6)
- R-15.5: online games may mix people and bots; at least 2 people; one level for all bots (Q5).
- R-12.5 / C-184: "any game with a bot seat" (Q1).
- R-15.4 / C-183: votes count people only (Q2).
- R-2.3: bots take a free colour and never fight (Q7).
- R-3.3: the host adds bots as the next seat; bots never host (Q6).
- About this document: "3–8 people" → "3–8 seats, at least 2 people" (Q5).
