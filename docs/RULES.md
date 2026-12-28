# Tock — Master Rulebook & Conditionals (House Rules Edition)

**Version:** 1.8 — final, for app implementation
**Changes in 1.8:** a Jack switch may never swap two marbles of the same color, whether two of your own or two of a teammate's you control (R-10.5, C-105) (Blake, 2026-12-13).
**Changes in 1.7:** bot levels online: offline, all bots in a game use one difficulty; online, the host sets each bot's difficulty separately in the Waiting stage, and new bots start on Easy (R-15.5; `docs/specs/bot-levels.md` §5, Q7) (Blake, 2026-12-10).
**Changes in 1.6:** online games may mix people and bots (`docs/specs/online-bots.md` Q1, Q2, Q5–Q7): at least 2 people and one bot level (R-15.5, About this document); the host adds bots, and a bot never hosts (R-3.3); bots never enter a colour fight (R-2.3); any game with a bot seat doesn't count (R-12.5, C-184); only people vote on collusion and count toward a pass (R-15.4, C-183) (Blake, 2026-12-09).
**Changes in 1.5:** two more kinds of game don't count on the leaderboard: a game the host set not to count in the lobby, and a game the admin removed (R-12.5; `docs/specs/leaderboard-v1.1-counts.md` Q1) (Blake, 2026-12-09).
**Changes in 1.4:** when others see a player as offline (⌛) (C-191) (Blake, 2026-12-07).
**Changes in 1.3:** online play rulings from the Phase 4 spec (`docs/specs/phase-4-online.md` Q3, Q8, Q10): a Player ID may change once, before the server first confirms it (R-3.4); colour-fight timeouts (C-188, C-189); a game with no player online for 30 minutes is abandoned (C-190) (Blake, 2026-12-05).
**Changes in 1.2:** the Game over screen lists Free-for-All standings by marbles home (R-12.2, display only), and team games list only the winning team (R-12.1, C-146) (Blake, 2026-12-05).
**Changes in 1.1:** Settings shows only the Player ID; the display name is shown and edited on the Main Menu (R-3.4, C-171), matching the approved design (Blake, 2026-12-03).
**Changes in 1.0:** aligned with the final design (`docs/design/DESIGN-SPEC.md` §19, approved 2026-12-03):
- new marble colors, with duplicates settled by a color fight (R-2.3, C-176–177)
- tap-to-play, with a second tap only for kills (R-6.4.3, C-160–161, C-180–181)
- the always-on tracker list is dropped (R-5.3)
- discards are shown as "burning" (R-6.4.1)
- the leaderboard is in v1 (R-12.4)
- new §15 Game Extras: eliminations, kill markers, kills/deaths, collusion vote, chat, Play vs AI (C-178–179, C-182–187)

**Changes in 0.9:** a later part of a 7 may move a home marble into a space an earlier part just vacated (C-094).
**Changes in 0.8:** a move whose way into home is blocked by your own home marble keeps going around with `HOME_LOCK` OFF (C-055) and is illegal for that marble with `HOME_LOCK` ON (C-056).
**Changes in 0.7:** a normal card moving a teammate's marble is judged by the moved marble's owner: landing on your marble kills it (C-053), landing on another of that teammate's marbles is illegal (C-054).
**Changes in 0.6:** rulings from the rules-engine spec review: 3v3 pass parity (C-013), starting a teammate's marble (C-026), what counts as a fit into home (C-052), backward 4 with `HOME_LOCK` ON (C-068), a 7 that finishes your last marble early (C-093), turn timer in the pass phase (C-174) and with a Joker in hand (C-175).
**Changes in 0.5:** player identity (R-3.4, C-170–173), one 7 part per marble (R-10.7.2, C-092), disconnect wait made explicit (C-164), team win ends the game for everyone (R-12.1, C-146), leaderboard deferred to its own spec (R-12.4).
**Status:** Every rule is decided. Nothing is pending.

## About this document (read first)
- **What it is:** the complete, authoritative rule set for a multiplayer app version of **Tock**, the marble-and-card board game (also known as Carbles). It covers the family's house rules.
- **Who it's for:** developers and AI assistants building the game engine and UI. If this document conflicts with general knowledge of Tock, **this document wins**.
- **Players:** 3–8 seats, at least 2 of them people on phones, each in their own place, playing together online. Bots fill any other seats (R-15.5).
- **How it's organized:**
  - §0 lobby settings
  - §1 definitions
  - §2 board geometry
  - §3–6 modes, setup, dealing and round flow
  - §7–11 movement and card rules
  - §12 winning
  - §13 conditionals: specific situations with their rulings, one per row
  - §15 game extras: features that sit around the rules (eliminations, chat, votes, bots)
- **IDs:** rules use `R-x.x` and conditionals use `C-xxx`. Reference them in code, tests and bug reports.
- **Board files:** a 3-player board was built from the same geometry as the 4–8 player boards (§2). Its files (`board_3p.png`, `board_3p.svg`, `board_3p.json`) are separate. If they aren't available, §2 has everything needed to generate any board.
- **Screens and visuals:** `docs/design/` (DESIGN-SPEC.md and the screens). This rulebook decides *what* happens. The design decides *how it looks*.
- **Out of scope:** Joker card art and marble customization (such as hats) are designed separately.

## Tags

| Tag | Meaning |
|---|---|
| **[HOUSE]** | Decided rule. Implement as written. |
| **[SETTING]** | A lobby toggle the host picks before the game starts. |

---

## 0. Lobby Settings (summary)

| Setting | Default | OFF | ON |
|---|---|---|---|
| `TEAMMATE_CONTROL` | **OFF** | You move only your own marbles until all 4 are home. Then you move your teammates' marbles. A Joker can always start a teammate's marble. | You can always move your own and your teammates' marbles. |
| `HOME_LOCK` | OFF | A marble can go past its Home Entry and take another lap. When a move fits exactly into home, the player picks: go in, or keep going. | A marble can never go past its Home Entry. A move that doesn't fit exactly is illegal for that marble. |
| `OPEN_HANDS` | OFF | Each player sees only their own hand. | Everyone sees everyone's hand. |
| `TURN_TIMER` | OFF | No time limit. | The host sets a time limit per turn, in seconds or minutes. On timeout, **a random card from that player's hand is discarded**. |

Team-only settings (`TEAMMATE_CONTROL`) are hidden in Free-for-All.

---

## 1. Definitions

| Term | Definition |
|---|---|
| **Marble** | A game piece. Each player has **4**. |
| **Base** | The box where a player's marbles start and where killed marbles go back to. |
| **Track** | The shared loop of spaces. All forward movement is **clockwise**. |
| **Starter Spot** | The track space a marble lands on when it leaves base. Each player has one. |
| **Blocker** | A marble on **its own** Starter Spot. It's safe, and **no** marble may pass it or land on it. That includes the owner's own marbles (§8). |
| **Home Entry** | The track space your home lane branches off from. It's 2 spaces before your Starter Spot. |
| **Home** | Each player's private 4-space lane (H1 → H4). Once a marble is in, it can never come out. |
| **Controllable marbles** | Every marble you're allowed to move right now (§9). |
| **Round** | One deal: Deal → Pass → Play, until every hand is empty or folded. |
| **Turn** | One player plays or discards exactly one card, or folds. |
| **Kill** | Sending a marble back to its owner's base. |
| **Fold** | Your whole remaining hand is thrown out and you sit out the rest of the round (§6.3). |
| **Discard** | You throw away one card of your choice as your turn, because none of your cards has a legal move (§6.4). |

---

## 2. Board

### R-2.1 Geometry — the same for every player count **[HOUSE — measured from the reference boards for 4–8 players]**

| Parameter | Value |
|---|---|
| Track spaces per seat | **18** (3p = 54, 4p = 72, 5p = 90, 6p = 108, 7p = 126, 8p = 144) |
| Home Entry | 2 spaces before each Starter Spot |
| Home lane | 4 spaces |
| Base | 4 holes, next to the Starter Spot |

**One seat's arm:**
- Starter Spot at one corner of a 5-hole end row.
- Home Entry in the middle of that row, with the home lane running from it toward the center.
- Two 6-hole columns.
- One junction hole linking it to the next arm.

### R-2.2 Indexing (engine)
- The track is numbered 0 … `18n−1` clockwise.
- Seat `s`: Starter Spot is index `18s`. Home Entry is index `18s − 2` (wrapping around).
- From your Starter Spot, your Home Entry is `18n − 2` spaces forward.

### R-2.3 Seats and colors **[HOUSE]**
- Seats are numbered **Seat 1 … Seat n**, clockwise.
- Colors are **not** tied to seats. Each player has a default color that they can change in the lobby before the game starts.
- **Color list:** Red, Orange, Lemon, Lime, Cyan, Royal, Magenta, Brown.
- More customization (for example hats on marbles) is planned for later. It isn't covered by these rules.
- **[HOUSE]** In the lobby, a player **may** pick a color someone else has.
- **[HOUSE] Color fight:** when the host starts the game, every shared color is settled first. Each player in the conflict draws one card from a shuffled deck of number cards 2–10. The highest card keeps the color, and ties draw again. The others then pick an unused color, in draw order (C-176, C-177).
- **[HOUSE] Bots never fight (v1.6):** a bot added in the lobby takes the first unused color in list order. If a person picks a bot's color, the bot moves at once to that person's old color, or to the first unused color if that one is taken. So only people are ever in a color fight.
- **[HOUSE]** Every player has a **different color before play begins**.
- The colors in the board preview files are only placeholders.

### R-2.4 3-player board **[HOUSE]**
3 arms 120° apart, 54 spaces. Files: `board_3p.png`, `board_3p.svg`, `board_3p.json`.

---

## 3. Game Modes & Seating

### R-3.1 Modes **[HOUSE]**

| Players | Modes |
|---|---|
| 3 | Free-for-All |
| 4 | 2v2 |
| 5 | Free-for-All |
| 6 | 2v2v2, 3v3, or Free-for-All (the host picks) |
| 7 | Free-for-All |
| 8 | Free-for-All |

### R-3.2 Team seating **[HOUSE]**
- **2v2:** Seats 1 & 3 vs. 2 & 4 (partners across from each other).
- **2v2v2:** 1 & 4, 2 & 5, 3 & 6 (partners across from each other).
- **3v3:** Seats 1, 3, 5 vs. 2, 4, 6 (teams alternate).

### R-3.3 Who goes in which seat **[HOUSE]**
- The host is **Seat 1**. Each player who joins takes the next seat clockwise, in the order they join.
- Team modes: seats decide teams (R-3.2).
- Before the game starts, the host can rearrange the seats (and so the teams).
- **Bots (v1.6, R-15.5):** before the game starts, the host can add a bot, which takes the next seat like a person joining, and remove one, which moves the later seats up one. A bot is never the host: if the host leaves, hosting passes to the next **person** by join order. A lobby with no people in it closes.

### R-3.4 Player identity **[HOUSE]**
- **No sign-up and no first-time setup.** Players join a game with a **room code**.
- **User ID:** the first time someone opens the app, it gives them a unique user ID and saves it on that device. The ID never changes, and it's how the app tells players apart from game to game.
  - **Note (v1.3):** the server makes the ID unique. If the ID the app made is already taken, or the app was first opened offline, the server may give it a new ID **once**, before the ID is first confirmed. After that it never changes.
- **Settings:** the main menu has a settings button. Settings shows the player's user ID as `Player ID #NNNN` (read-only). The display name is shown and edited on the main menu, not in Settings.
- **Display name:** players can change it any time from the main menu. Other players see it in the lobby and in games. Before the player sets one, a default name is shown.
- Display names don't have to be unique. The user ID is what identifies a player.

---

## 4. Setup
- **R-4.1** All marbles start in their bases. **[HOUSE]**
- **R-4.2** The first dealer is picked **at random**. No cards are dealt face up. **[HOUSE]**
- **R-4.3** The player on the dealer's left (clockwise) leads. **[HOUSE]**

---

## 5. Dealing

### R-5.1 Decks & hand sizes **[HOUSE]**
- Each deck is 54 cards (52 + 2 Jokers). Add decks as needed.
- Hands follow a **5-then-4** pattern.

| Players | Decks | Hands per deck cycle |
|---|---|---|
| 3 | 1 | 5-4-4-4 |
| 4 | 1 | 5-4-4 |
| 5 | 2 | 5-4-4-4-4 |
| 6 | 1 | 5-4 |
| 7 | 2 | 5-4-4 |
| 8 | 2 | 5-4-4 |

### R-5.2 Reshuffle **[HOUSE]**
- When the cards left can't give every player a full hand, the deck is reshuffled.
- The reshuffle takes in **all** cards: leftovers, played, discarded and folded.
- After a reshuffle, the hand pattern **starts over at 5 cards**.

### R-5.3 Dealer rotation & tracker **[HOUSE]**
- The dealer moves one seat clockwise every round.
- The player on the dealer's left leads.
- **Always on screen:**
  - The dealer badge **D**.
  - The current player, highlighted.
  - The turn order: previous · current · next.
  - Who starts the next round.
- Round number, other players' hand sizes, and the deck and played counts are **not** shown. Layout: DESIGN-SPEC §6.F.

### R-5.4 What everyone can see **[HOUSE]**
- **Your own hand:** only you, unless `OPEN_HANDS` is ON.
- **Played and discarded cards:** everyone.
- **Folded hands:** the cards stay hidden, but everyone sees that the player folded.

---

## 6. Round Structure

```
DEAL → PASS (team modes only) → PLAY: turns go clockwise from the leader; a fold check runs at the start of every turn → ROUND END → next round / GAME END
```

### 6.2 Pass phase (team modes only) **[HOUSE]**
- **R-6.2.1** Every player picks one card to give a teammate. Everyone picks at the same time, and picks stay hidden. Incoming cards are revealed once everyone has locked in.
- **R-6.2.2** Who passes to whom:
  - **2v2 / 2v2v2:** you swap with your partner.
  - **3v3:** odd rounds, you pass to your next teammate clockwise. Even rounds, counter-clockwise.
- **R-6.2.3** You can pass any card, including your only starter.
- **R-6.2.4** A player whose marbles are all home still passes and receives.
- **R-6.2.5** There's a pass every round.
- **R-6.2.6** Free-for-All has **no pass**.

### 6.3 Fold check — on every turn **[HOUSE]**
- **R-6.3.1 When:**
  - The check runs **at the start of each of your turns**, using the board as it is right then.
  - The app can work it out in the background. You see your hand first, and the fold happens when your turn arrives.
- **R-6.3.2 Condition.** You fold your whole remaining hand if **all three** are true:
  1. None of your **controllable** marbles are on the track. "Controllable" includes your teammates' marbles when `TEAMMATE_CONTROL` is ON or all your marbles are home.
  2. None of your controllable home-lane marbles can legally move deeper with any card you hold.
  3. You have no starter (A, K, Joker) that can legally start a controllable marble.
- **R-6.3.3** The card passed to you counts, because the check happens after the pass.
- **R-6.3.4** Everyone is checked separately.
  - Example: you fold. Then your teammate starts a marble, which you would now control.
  - You **stay folded** for the rest of the round.
- **R-6.3.5** All your marbles are home and you're playing for a teammate whose marbles are all in base: if you have no starter, you fold.
- **R-6.3.6** If your marbles get killed mid-round and you're left with nothing to move and no starter, you fold on your next turn.
- **R-6.3.7** A folded hand goes to the discard pile face down. That seat is skipped for the rest of the round, and teammates play as usual.
- **R-6.3.8** A player holding a Joker never folds or discards, because "do nothing" is always a legal play (§10.1), except on a turn-timer timeout (C-175).

### 6.4 Taking a turn **[HOUSE]**
- **R-6.4.1** On your turn you do one of these:
  - **Play** one card for a legal move.
  - **Discard** one card of your choice. Only allowed when no card in your hand has a legal move, but you still have a controllable marble on the board (e.g. it's stuck behind a Blocker). The app calls this **burning** a card, and a timeout discard (C-163) is shown the same way.
  - **Fold** (§6.3).
- **R-6.4.2 Forced play.** If any legal move exists, you must make one, even if it hurts you (a backward 4, killing a teammate). You choose which legal move.
- **R-6.4.3 Playing a move.** The flow is: tap a card → tap a marble → tap a highlighted space.
  - Tapping the space **plays the move right away**. There's no separate Confirm.
  - **Exception, kills:** the first tap on a space that would kill a marble marks it. A second tap on the same space plays it.
  - Until the move is played, you can change the card or the marble, or cancel.
  - Once played, the move is final.
  - The 7 uses a step picker. Its details are in DESIGN-SPEC §6.F and §14.4.
- **R-6.4.4** The app only offers legal moves.

### 6.5 Round end
- The round ends when every player has used or folded all their cards.
- The dealer moves clockwise and the next round is dealt.

---

## 7. Movement

- **R-7.1** Every card moves forward (clockwise), except the **4**, which moves backward.
- **R-7.2** You count from the next space. A move of N ends exactly N spaces away.
- **R-7.3** You must use the card's full value.
- **R-7.4** Only one marble can be on a space.
- **R-7.5** Passing over marbles:
  - Normal cards may pass over any marble **except a Blocker**.
  - The **7** has stricter rules (§10.7).
- **R-7.6** Landing on a marble:

  | Land on… | Result |
  |---|---|
  | Opponent | Kill |
  | Teammate | Kill |
  | Your own marble | ⛔ Illegal |
  | Any Blocker | ⛔ Illegal |
  | Another color on someone else's Starter Spot | Kill (it isn't protected) |

- **R-7.7** A killed marble goes back to its owner's base.

### R-7.8 Home entry (`HOME_LOCK`) **[HOUSE]**
- **OFF (default):**
  - A forward move that reaches your Home Entry with count left over may go into home **or** keep going around. The player picks.
  - A move that would overshoot the open home spaces must keep going around.
- **ON:**
  - A marble can never pass its Home Entry.
  - Overshooting moves are illegal. If you have no other legal move, discard.
- **Both settings:** once a marble is in home, it can only move deeper. It can never come out.

### R-7.9 The 4 and home **[HOUSE]**
- A backward 4 never goes into home.
- A 4 that crosses your Home Entry just moves past it, along the track.
- **The 4-back shortcut:** once a marble is behind its Home Entry, by any route (a backward 4 from the Starter Spot, a switch, or a lap), a forward card on a later turn can take it into home.
- Whether a marble can go home depends **only on where it is**. The app doesn't track laps.

---

## 8. Starter Spot & Blockers **[HOUSE]**

- **R-8.1** A marble on **its own** Starter Spot is a **Blocker**:
  - Safe: it can't be killed by any card, the 7 included.
  - No marble can pass it or land on it, going forward **or backward**. That includes **the owner's own other marbles**.
- **R-8.2** It's a Blocker however it got there: by starting, by a 4 backward, or by coming around again.
- **R-8.3** The Blocker itself **can** leave its spot with any legal card, including a backward 4.
- **R-8.4** Marbles stuck behind a Blocker still have to make any legal move they have. If a backward 4 is the only legal move, they must play it.
- **R-8.5 Switching a Blocker.** It may be picked for a Jack switch only by a player who controls it:
  - Its owner, any time.
  - A teammate, when `TEAMMATE_CONTROL` is ON.
  - A teammate whose own marbles are all home, when `TEAMMATE_CONTROL` is OFF.
  - Opponents can never switch it.
- **R-8.6** A marble on **another player's** Starter Spot has no protection:
  - It can be passed, landed on, killed and switched.
  - If that spot's owner starts a marble, the marble already there is killed (unless it's the owner's own, in which case the start is illegal).
- **R-8.7 Starting a marble:**
  - Your own marble is on your Starter Spot → you can't start ⛔. An A or K can be used as 1 or 13 instead.
  - Any other marble on your Starter Spot (opponent or teammate) → it's killed.

---

## 9. Control **[HOUSE]**

- **R-9.1** `TEAMMATE_CONTROL` works as shown in §0. **Default: OFF.**
- **R-9.2** With control OFF:
  - A **Joker** is the only card that can start a teammate's marble, until all your marbles are home.
  - An A or K can start only your own marbles.
- **R-9.3** Once all your marbles are home, you control your teammates' marbles as if they were yours. That includes moving them, starting them with A/K/Joker, switching them, and switching their Blockers.
- **R-9.4** In 3v3 with all your marbles home, you may play on **either** teammate.
- **R-9.5** "All home" means all 4 marbles are anywhere in H1–H4.
- **R-9.6** In Free-for-All you control only your own marbles.

---

## 10. Cards **[HOUSE]**

### 10.1 Joker
- **Team modes:** start your marble or a teammate's marble, **or** do nothing.
- **Free-for-All:** start your marble **or** do nothing.
- "Do nothing" counts as playing the Joker. It goes to the played pile and your turn ends.
- In the reference app the Joker shows a **"★ A wild"** badge. Its look will be redesigned later. That's a UI task, not a rule.

### 10.2 Ace
Start, **or** forward 1.

### 10.3 King
Start, **or** forward 13.

### 10.4 Queen
Forward 12.

### 10.5 Jack — switch **or** forward 11 (player's choice)
- **Switch:**
  - Pick one of your controllable marbles on the track.
  - Swap places with any other track marble, of any color, but never two marbles of the same color (Blake, 2026-12-13).
- **Can't be picked:**
  - Marbles in base.
  - Marbles in home.
  - A Blocker you don't control (R-8.5).
- A switch isn't a move. It doesn't kill anything, and Blockers in between don't matter.

### 10.6 Four — backward 4
- Kills **only** the marble it lands on. Marbles it passes aren't affected.
- Can't:
  - Go into home.
  - Be played on a marble in base or in home.
  - Pass or land on a Blocker.
  - Land on your own marble.
- A Blocker may move back 4 off its own spot.
- A 4 can land a marble on its own empty Starter Spot, which makes it a Blocker again.

### 10.7 Seven — forward 7, can be split
- **R-10.7.1** All 7 spaces must be used. If no legal way to use all 7 exists, the card can't be played.
- **R-10.7.2** It can be split across **up to 3** controllable marbles. Each part is at least 1. Each marble gets **at most one part**. The parts happen one at a time, in order.
- **R-10.7.3** Every opponent **and teammate** marble that a part passes over or lands on is **killed**.
- **R-10.7.4** A part **can't pass or land on a marble of the same color as the marble it's moving**. Those marbles stop it the way a wall would.
  - Example: a 7 moving a Yellow marble can't pass any Yellow marble.
  - Marbles of every **other** color that it passes over or lands on are killed. If you're moving a teammate's marble, that includes your own marbles.
- **R-10.7.5** A part can't pass or land on a Blocker.
- **R-10.7.6** Parts can move marbles inside a home lane, but those marbles can't pass each other.
- **R-10.7.7** Parts happen in order. A space emptied by a kill in one part is open for the next part.
- **R-10.7.8** With control OFF: if one part puts your last marble into home, the rest may go to a teammate's marble.
- **R-10.7.9** A win only counts if the **whole** 7 is played legally (§12).

### 10.8 2, 3, 5, 6, 8, 9, 10
Forward by face value.

### 10.9 Summary

| Card | Start | Forward | Back | Switch | Split | Kills passed | Kills landed |
|---|---|---|---|---|---|---|---|
| Joker | ✅ / nothing | — | — | — | — | — | ✅ (on start) |
| A | ✅ | 1 | — | — | — | — | ✅ |
| K | ✅ | 13 | — | — | — | — | ✅ |
| Q | — | 12 | — | — | — | — | ✅ |
| J | — | 11 | — | ✅ | — | — | ✅ (11) |
| 2 3 5 6 8 9 10 | — | value | — | — | — | — | ✅ |
| 7 | — | 7 | — | — | ✅ (≤ 3 marbles) | ✅ (not your own; blocked by them) | ✅ |
| 4 | — | — | 4 | — | — | — | ✅ |

---

## 11. Home **[HOUSE]**
- **R-11.1** You need an exact count to go into home (or to move deeper in it).
- **R-11.2** Marbles in home only move forward, and they never leave.
- **R-11.3** No marble can pass a marble already in home, coming from the track or moving inside the lane. The front marble has to move deeper first.
- **R-11.4** Marbles in home are completely safe: they can't be killed, switched or moved backward.
- **R-11.5** From the Home Entry, +1 is H1, +2 is H2, +3 is H3 and +4 is H4.

---

## 12. Winning **[HOUSE]**
- **R-12.1 Team modes:** a team wins when **every** teammate's 4 marbles are all home. The game **ends right away** for everyone. There's no 2nd place.
- **R-12.2 Free-for-All:** the first player with all 4 marbles home wins, and the game **ends right away**. The Game over screen lists the others under the winner by marbles home (ties share a place). This is a display only: it is not a rule of play and the leaderboard does not use it.
- **R-12.3** The win is checked **after the whole card has resolved**. A 7 that can't be played for the full 7 isn't a legal move, so it can't win the game.
- **R-12.4** Results of finished games go **straight to the leaderboard**. The leaderboard is **in v1**. Anyone can open it from the main menu. Its layout is in `docs/design/screens/21-leaderboard` and DESIGN-SPEC.
- **R-12.5** These **don't count** on the leaderboard:
  - games that are abandoned or ended early
  - games with **any bot seat**: Play vs AI, and online games with people and bots (R-15.5)
  - games the host set **not to count** in the lobby (the "Counts on leaderboard" switch, on by default; it can't change once the game starts)
  - games the admin **removed** from the leaderboard
  - The last two are still saved, so the admin can restore them; a restored game counts again.

---

## 13. Conditionals

⛔ = illegal.

### A. Pass & fold

| ID | Situation | Ruling |
|---|---|---|
| C-001 | Your turn: no controllable marble on the track, no home move, no usable starter | Fold |
| C-002 | Passed card is a starter that saves you | Play normally |
| C-003 | Nothing on the track, but a home marble can move deeper with a card you hold | Don't fold |
| C-004 | A controllable marble on the track, but no legal move | Discard one card of your choice |
| C-005 | You pass away your only starter | Allowed. You fold if what you get back doesn't save you |
| C-006 | All yours home, teammates' marbles in base, no starter | Fold |
| C-007 | Control ON, your marbles in base, teammate has a marble on the track | Don't fold |
| C-008 | Folded player's turn | Skipped |
| C-009 | Every player folds | Round ends, next deal |
| C-010 | All your marbles killed mid-round, no legal move, no starter | Fold on your next turn |
| C-011 | You fold, then your teammate starts a marble you'd control | You stay folded |
| C-012 | Holding a Joker | Never fold or discard |
| C-013 | 3v3 pass direction | Odd and even rounds count from round 1 of the game. Reshuffles don't reset the count |

### B. Starting

| ID | Situation | Ruling |
|---|---|---|
| C-020 | Starter played, your spot is empty | Marble goes on. It's a Blocker |
| C-021 | Your own marble is on your spot | ⛔ start. A/K may be used as 1/13 |
| C-022 | Opponent or teammate marble on your spot | Starting kills it |
| C-023 | Joker starting a teammate's marble (control OFF) | Allowed |
| C-024 | A/K starting a teammate's marble (control OFF, yours not all home) | ⛔ |
| C-025 | A/K/Joker starting a teammate's marble (control ON, or yours all home) | Allowed |
| C-026 | Where a started teammate marble goes | On the teammate's own Starter Spot. ⛔ if the teammate's own marble is already there. Any other marble there is killed |

### C. Forward movement

| ID | Situation | Ruling |
|---|---|---|
| C-040 | Passing a marble that isn't a Blocker (normal card) | Allowed, no effect |
| C-041 | Landing on an opponent or teammate | Kill |
| C-042 | Landing on your own marble | ⛔ |
| C-043 | Passing or landing on any Blocker (including your own) | ⛔ |
| C-044 | Exact fit into home, `HOME_LOCK` OFF | Player picks: go in or keep going around |
| C-045 | Overshoots home, `HOME_LOCK` OFF | Keeps going around |
| C-046 | Overshoots home, `HOME_LOCK` ON | ⛔ for that marble |
| C-047 | Would pass a marble in your home | ⛔ |
| C-048 | Passing another player's Home Entry | Stays on the track |
| C-049 | Landing exactly on your Home Entry | Stays on the track |
| C-050 | Laps around onto your own empty Starter Spot | Allowed. It's a Blocker again |
| C-051 | Only legal move kills your teammate | Must play it |
| C-052 | What counts as a fit into home | The move ends on **any** empty home space without passing a marble in home. It doesn't have to be the deepest open space |
| C-053 | A normal card (not a 7, including a 4) moves a teammate's marble onto your marble | Your marble is killed. Landing is judged by the moved marble's owner, as in C-090 |
| C-054 | A normal card (not a 7, including a 4) moves a teammate's marble onto another of that teammate's marbles | ⛔. Landing is judged by the moved marble's owner, as in C-091 |
| C-055 | Entering home is blocked by your own home marble (C-047), `HOME_LOCK` OFF | The move keeps going around the track |
| C-056 | Entering home is blocked by your own home marble (C-047), `HOME_LOCK` ON | ⛔ for that marble |

### D. Four

| ID | Situation | Ruling |
|---|---|---|
| C-060 | 4 on your Blocker | Allowed. It moves back 4 |
| C-061 | 4 crosses your Home Entry | Passes it, stays on the track |
| C-062 | 4 lands on your own empty Starter Spot | Allowed. It becomes a Blocker |
| C-063 | 4 into home / on a marble in home or base | ⛔ |
| C-064 | 4 would pass or land on any Blocker | ⛔ |
| C-065 | 4 lands on an opponent or teammate | Kill |
| C-066 | 4 lands on your own marble | ⛔ |
| C-067 | Only legal move is a 4 for a marble stuck behind a Blocker | Must play it |
| C-068 | 4 crosses your Home Entry, `HOME_LOCK` ON | Allowed. It stays on the track. `HOME_LOCK` limits forward moves only |

### E. Seven

| ID | Situation | Ruling |
|---|---|---|
| C-080 | Passes or lands on an opponent or teammate | Killed |
| C-081 | Would pass or land on a marble of the same color as the marble being moved | ⛔ for that part |
| C-082 | Would pass or land on a Blocker | ⛔ for that part |
| C-083 | No legal way to use all 7 | Card can't be played |
| C-084 | Part 1 kills, part 2 moves through the emptied space | Allowed |
| C-085 | Split across 4 marbles | ⛔ (3 at most) |
| C-086 | Parts moving marbles inside home | Allowed, no passing |
| C-087 | Last marble goes home in the middle of the 7 | Only wins if the whole 7 is played legally |
| C-088 | Part puts your last marble home, control OFF | The rest may go to a teammate |
| C-089 | Part overshoots home | `HOME_LOCK` OFF: keeps going around. ON: ⛔ |
| C-090 | A 7 moving a teammate's (Yellow) marble passes your (Red) marble | Your marble is killed |
| C-091 | A 7 moving a teammate's (Yellow) marble reaches another Yellow marble | ⛔ for that part (wall) |
| C-092 | Two parts of one 7 on the same marble | ⛔ (one part per marble) |
| C-093 | A part puts your last marble home, and the rest of the 7 has no legal marble to move (Free-for-All, or your team is now complete) | ⛔ for that split, because all 7 must be used. Other splits of the same 7 may still be legal |
| C-094 | Parts of one 7 inside a home lane, e.g. H3 → H4, then H1 → H3 | Allowed. Parts happen in order (R-10.7.7), so a later part may use a space an earlier part vacated; nothing is passed (R-10.7.6) |

### F. Jack

| ID | Situation | Ruling |
|---|---|---|
| C-100 | Switch is possible but the player picks 11 | Allowed |
| C-101 | Switch with any marble on the track you're allowed to pick | Allowed |
| C-102 | Switch your own Blocker | Allowed |
| C-103 | Switch someone else's Blocker that you don't control | ⛔ |
| C-104 | Switch a marble in base or home | ⛔ |
| C-105 | Switch two marbles of the same color: two of your own, or two of a teammate's you control | ⛔ (Blake, 2026-12-13) |
| C-106 | No legal switch and no legal 11 | Card can't be played |
| C-107 | Switch puts another color onto your Starter Spot | That marble isn't protected |

### G. Late game & control

| ID | Situation | Ruling |
|---|---|---|
| C-140 | Your 4th marble goes home mid-round, control OFF | From then on you play on your teammates |
| C-141 | 3v3, all yours home | Play on either teammate |
| C-142 | 3v3, two teammates finished | Both play on the last teammate |
| C-143 | All yours home, control OFF, teammate's marbles in base, you hold A/K | You can start the teammate's marble |
| C-144 | Teammate wants to switch your Blocker | Only if control is ON, or that teammate's marbles are all home |
| C-145 | Free-for-All, a player gets all 4 home | Game ends right away |
| C-146 | Team modes, a team gets all its marbles home | Game ends right away for everyone. No 2nd place |

### H. App

| ID | Situation | Ruling |
|---|---|---|
| C-160 | Card and marble chosen, no space tapped yet | Can still change or cancel |
| C-161 | Move played (a space tapped, or a kill tapped twice) | Final |
| C-162 | A card has more than one use (A, K, J, Joker, 7 splits, exact fit at home with `HOME_LOCK` OFF) | The app asks the player |
| C-163 | `TURN_TIMER` runs out | A random card from that player's hand is discarded (shown as burned) |
| C-164 | Player disconnects, timer OFF | Everyone else keeps playing. When the disconnected player's turn comes, the game **waits** for them to rejoin, with no time limit. Nobody can skip, kick or replace them |
| C-165 | Player disconnects, timer ON | Their turn times out as usual: a random card is discarded. They can rejoin any time |
| C-166 | Disconnected player rejoins | Returns to their seat with their hand and board as they left them |
| C-167 | Not enough cards left for a full hand | Reshuffle all cards, restart at 5 |
| C-168 | Game abandoned or ended early | Not recorded on the leaderboard |
| C-169 | Seat order | Join order, host is Seat 1. The host can rearrange seats before the game starts |
| C-170 | First time opening the app | A user ID is created and saved on the device. No setup screen |
| C-171 | Player opens Settings | Sees their user ID as `Player ID #NNNN`. The display name is on the main menu, not in Settings |
| C-172 | Player changes their display name from the main menu | Allowed any time. The new name shows in later lobbies and games |
| C-173 | Two players pick the same display name | Allowed. Players are told apart by user ID |
| C-174 | `TURN_TIMER` runs out during the pass phase | A random card from that player's hand is passed |
| C-175 | `TURN_TIMER` runs out while the player holds a Joker | A random card is still discarded. The timeout is a penalty, not a choice (overrides R-6.3.8) |
| C-176 | Two players share a color when the host taps Start | Color fight: each draws one card (2–10). Highest keeps the color, ties draw again, and the other picks an unused color. Then the game starts |
| C-177 | Three or more players share a color | All of them draw. Highest keeps it, and the rest pick unused colors in draw order |
| C-180 | A highlighted space that isn't a kill is tapped | The move plays immediately |
| C-181 | A kill space is tapped | The first tap marks it ("confirm kill?"). A second tap on the same space plays it. Tapping elsewhere or cancelling unmarks it |
| C-188 | Colour fight: a player in the conflict hasn't drawn a card 15 s after the fight starts (or after a tie redraw) | A card is drawn for them automatically. The fight goes on as in C-176/C-177 |
| C-189 | Colour fight: a player who must pick a new colour hasn't picked within 20 s | They get the first unused colour in list order (R-2.3). Later players in draw order then pick as usual |
| C-190 | No player in an online game is online for 30 minutes | The game is closed as abandoned and not recorded on the leaderboard (C-168, R-12.5). While any player is online, C-164's wait still applies |
| C-191 | A player's app is closed or hidden, or their phone loses signal | Others see ⌛ on that player after 7 s without a connection. A phone that loses signal without closing is noticed within 7 s more (⌛ 14 s after it was last heard). Display only: it never changes the game (C-164, C-165) |

### I. Game extras (§15)

| ID | Situation | Ruling |
|---|---|---|
| C-178 | A move kills a marble | Roll for an elimination at the R-15.1 chance. On a hit, one of the 6 eliminations is picked at random. Either way, the result is the same as a kill |
| C-179 | A 7 kills two or more marbles | The chance is worked out once, when the 7 is played. Each kill gets its own roll at that chance |
| C-182 | A player starts a second collusion vote in the same round | ⛔ Once per player per round |
| C-183 | A collusion vote ends | It passes only if more than half of **all people** in the game (bots don't count) voted yes within 20 s. If it fails or times out, nothing is shown. Neither outcome changes the game |
| C-184 | A game with any bot seat finishes (Play vs AI, or online with people and bots) | Not recorded on the leaderboard or in player stats |
| C-185 | A marble is killed | A kill marker appears: a gravestone in the killed marble's color (a present in the Christmas theme). It disappears when the next player plays a card |
| C-186 | A marble is eliminated | It counts as a kill **and** as an elimination for the attacker, and as a death for the victim |
| C-187 | Chat during a game | Allowed any time, by any player, including on other players' turns. It never affects the game |

---

## 14. Status

**All rules are decided.** No open questions.

**Handled separately, outside this rulebook:**
- Screens, animations and the leaderboard layout: `docs/design/`.
- Joker card design.
- Marble customization such as hats.

---

## 15. Game Extras **[HOUSE]**

These sit around the core rules. Apart from §15.1, none of them changes where marbles end up.

### R-15.1 Eliminations
- Every kill rolls an **elimination chance** on the server, so every player sees the same result.
- **Chance** = `25% + 41% × min(1, totalHome ÷ (2 × players))`.
  - `totalHome` is every player's marbles in home.
  - The chance starts at 25% and reaches its **66%** maximum when half of all marbles are home.
  - It's worked out at the moment of the kill. It never goes down, because home marbles never leave.
- On a hit, the server picks one of 6 eliminations at random. The list and animations are in DESIGN-SPEC §6.F.
- **The result is the same as a kill.** The victim goes to its base and the attacker ends on the space (C-178).
- A 7 that kills more than once rolls once per kill. The chance is worked out **once, when the 7 is played**, before any part resolves, so a part that brings a marble home doesn't change it (C-179).
- Players never see the percentage.

### R-15.2 Kill markers
- When a marble is killed (including an elimination, and each kill of a 7), a marker appears where it died. It's a gravestone in the killed marble's color, or a present in the Christmas theme.
- It disappears when the next player plays a card (C-185).

### R-15.3 Kills and deaths
- Each game tracks **kills** per player (eliminations included, and also counted separately) and **deaths** per player (every time one of their marbles was killed) (C-186).
- These feed the in-game 💀 window and the leaderboard's Most kills and Most deaths.

### R-15.4 Collusion vote
- Any player may start **one vote per round**: they pick the accused players, and they automatically vote yes (C-182).
- Every person votes yes or no within **20 s**, including the accused. **Bots never start a vote and never vote** (v1.6); a bot can be accused.
- **Passes** only if more than half of **all people** in the game vote yes (bots don't count). A passed vote shows a red "🚨 COLLUSION 🚨" message with the accused players' names.
- **Fails**, or times out: nothing is shown.
- It's for shaming only. It has **no effect on the game** (C-183).

### R-15.5 Play vs AI
- A player can play a game against bots, with every other seat filled by bots. There are four difficulties: **Easy, Medium, Hard or Impossible**.
  - Easy: random legal moves.
  - Medium: simple strategy (kill when possible, head home, stay safe).
  - Hard: short look-ahead search.
  - Impossible: deep search that can see every hand and the deck order. This is on purpose.
- Bots follow every rule in this book and only ever make legal moves.
- **Online games with bots (v1.6):** the host may also add bots to an online lobby (R-3.3). The game needs 3–8 seats and **at least 2 people**; bots fill the other seats.
- **Difficulty (v1.7):** Offline, all bots in a game use one difficulty. Online, the host sets each bot's difficulty separately in the Waiting stage; new bots start on Easy.
- Any game with a bot seat **doesn't count** on the leaderboard or in player stats (R-12.5, C-184).

### R-15.6 Chat
- Players can send quick phrases, quick emoji or a custom message at any time. Messages show as bubbles over the board.
- Chat never affects the game (C-187). Its layout is in DESIGN-SPEC §6.F.
