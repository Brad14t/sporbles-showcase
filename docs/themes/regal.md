# Regal theme (`regal`)

Theme sub-spec for Sporbles' 5th theme. It follows the theme model in DESIGN-SPEC §6.A: Clean layout and behaviour, with Regal tokens, assets and words. The full description is in DESIGN-SPEC §16c, and the frames are in `docs/design/screens/*/*--regal.*`.

## 1. Decisions
- **Name and id:** display name **Regal**, code id **`regal`**. The name avoids a clash with the Royal marble colour. Every file name and token uses `regal`.
- **Direction:** a throne room in emerald malachite and gold leaf.
  - **Backgrounds:** every screen, game included, uses deep emerald malachite with gold veins (`#0B3A2C` / `#145A45` / `#062419`).
  - **Gold:** gold-leaf lines and plaques (`#E3B43C`, bright `#F8C42E`, shadow `#9A7420`), plus gold filigree corners on the menu and settings screens.
  - **Ivory:** dialogs, cards, bubbles and the board are ivory (`#F2ECDD`) with ink text (`#13241D`).
  - **Fonts:** titles, buttons and card indexes are in **Cinzel**. All names, chat and small text are in **Inter**.
  - **Source:** the palette comes from Blake's malachite inspiration swatches: `#68875A` sage, `#304F27` moss, `#E3B43C`, `#F8C42E`.
- **Board:** option A, **ivory marble**. Its parts:
  - an emerald rim band between two gold lines, with gold beads;
  - carved spaces;
  - gold-ring start/home/base spaces with a marble-colour band;
  - gold-tray bases;
  - the centre card on an emerald medallion with a gold ring.

  The walnut alternative was drawn and rejected.
- **Marbles:** polished gem cabochons in a gold bezel, drawn at 0.86 × the hole size.
  - **Selected:** white outline, 2 px offset.
  - **Playable:** gold dashed outline.
  - **Trail:** gold-centred glow in the mover's colour.
  - **Move targets:** gold ring with a soft gold fill, pulsing.
  - **Kill targets:** garnet `#C8102E` ring.
- **Cards:** flat heraldic style. Number cards (2–10) are one big Cinzel numeral in the middle. The face cards are:
  - **A:** a crown over a big "A".
  - **K:** King. **Q:** Queen.
  - **J:** Knight, with the ⇄ switch badge.
  - **Joker:** Jester, with the ★ any badge.
  - **Back:** malachite with a gold frame. The crest is a small crown inside the circle, above a gold spoon and a red marble.
- **Hand states** are drawn on the card face:
  - **Chosen:** 6 px bright-gold border and a "Chosen" tab.
  - **Can't play:** grey face, ink at 45%.
  - **Burn:** orange border and a red "Burned" banner.
  - **Received:** the card is drawn in the giver's colour, with no tag (same as the other themes).
- **No deviations from Clean behaviour.** Layout, rows, hit areas (≥ 44 pt) and rules are unchanged. Every Regal frame was built from the Clean frame for the same state.

## 2. Tokens (`[data-theme="regal"]`, same names as the other themes)

| Token | Value |
|---|---|
| color-background | `#0B3A2C` |
| color-background-2 | `#062419` |
| color-background-art | malachite: `#0B3A2C`/`#145A45` with gold veins (`assets/icons/malachite-bg--regal.svg`) |
| color-surface | `#F2ECDD` (ivory: dialogs, cards, bubbles) |
| color-surface-dark | `rgba(6,36,25,0.62)` (emerald panels: hand tray, lobby rows) |
| color-surface-raised | `#11483A` |
| color-text | `#F6EFD9` |
| color-text-on-surface | `#13241D` |
| color-text-muted | `#B9C7B4` |
| color-text-muted-on-surface | `#4C5E53` |
| color-border | `rgba(227,180,60,0.45)` |
| color-border-strong | `#E3B43C` |
| color-accent | `#E3B43C` |
| color-accent-bright | `#F8C42E` |
| color-accent-dark | `#9A7420` |
| color-on-accent | `#13241D` |
| color-success | `#1F8A4C` |
| color-warn | `#F8C42E` |
| color-danger / color-kill | `#C8102E` (garnet) |
| color-board | `#F2ECDD` ivory marble (radial `#FBF7EC` → `#E6DCC4`, faint veins) |
| color-board-rim | `#0B3A2C` band, `#E3B43C` lines, `#F8C42E` beads |
| color-track-hole | `#E4D9BF`, carved (inset shadow) |
| color-home-lane | gold ring + marble-colour band |
| color-base | gold tray `#EFE6D0`, marble-colour inner line |
| color-blocker-highlight | `#F8C42E` |
| color-legal-move / -ring | `rgba(248,196,46,0.28)` / `#F8C42E` |
| color-selected | `#FFFFFF` |
| color-emerald / -2 / -3 | `#0B3A2C` / `#145A45` / `#062419` |
| color-sage / color-moss | `#68875A` / `#304F27` |
| color-gold / -bright / -dark | `#E3B43C` / `#F8C42E` / `#9A7420` |
| color-ivory / color-ink | `#F2ECDD` / `#13241D` |
| color-overlay | `rgba(3,20,14,0.62)` |
| marble-ring-all | 1.5 px `#E3B43C` bezel + 0.7 px `#9A7420` outer line |
| font-body | `Inter, system-ui, sans-serif` |
| font-display / font-card-index | `'Cinzel', Georgia, serif` (400/600/700/900) |
| radius sm / md / lg / pill / card | 8 / 14 / 18 / 999 / 12 px |
| shadow-card | `0 6px 14px rgba(0,0,0,0.35)` |
| shadow-button | `inset 0 1px 0 rgba(255,255,255,0.6), 0 0 0 1.5px #9A7420, 0 4px 0 #9A7420, 0 8px 14px rgba(0,0,0,0.35)` |
| shadow-modal | `inset 0 0 0 4px #F2ECDD, inset 0 0 0 5px rgba(154,116,32,0.55), 0 18px 40px rgba(0,0,0,0.45)` |
| shadow-gold-glow | `0 0 16px rgba(248,196,46,0.55)` |

**Buttons:**
- **Primary:** gold leaf (`linear-gradient(180deg, #FBE08A, #E3B43C 45%, #C8952A)`), ink Cinzel label, `shadow-button`.
- **On ivory dialogs:** emerald buttons (`#145A45` → `#0B3A2C`) with a `#F8C42E` label and a 1.5 px gold border.
- **Danger:** stays garnet/red.

`common.motion.countdown` now reads "Retro/Christmas/Regal 4s with GO!/SLEIGH!/CHARGE!".

## 3. Themed words

| Situation | Clean | Regal |
|---|---|---|
| Kill pop | (none) | **BANISHED!** |
| 7 double kill | (none) | **ROYAL DECREE!** |
| Marble home | (none) | **SAFE IN THE KEEP!** |
| All home | (none) | **ALL HAIL!** (gold coins rain) |
| Fold | Try again next round | **Abdicated · try again next round** |
| Blockaded | 🧱 BLOCKADED 🧱 | **🏰 BESIEGED! 🏰** |
| Game start | GAME STARTING · 3 · 2 · 1 | **Hear ye! · 3 · 2 · 1 · CHARGE!** |
| New round card | Round 2 | **Round 2 · By royal decree** |
| Win | Blake wins! | **Long may Blake reign!** (team: Long may Team A reign!) |
| Lose (everyone else) | Blake wins! · Good game! You placed 3rd | **Dethroned.** · Good game! Blake takes the crown · you placed 3rd |
| Leaderboard name | Leaderboard | **Hall of Fame** |
| Counts on leaderboard | Counts on leaderboard / on the leaderboard | **Counts in the Hall of Fame** / in the Hall of Fame (on, off, locked and "Not counted" lines) |
| No server | Can't reach the server | **The messenger is lost** |
| Reconnecting | Reconnecting… | **Riding back to court…** |
| Join errors | as built | same as Clean |
| Waiting room | Waiting for host to pick a mode | **Awaiting the court · host picks a mode** |
| Bot add button | Add a bot 🤖 · Easy | **Summon a knight 🤖 · Squire** |
| Collusion passed | COLLUSION | **TREASON!** |
| Kill marker | gravestone | **cracked gold crown** with a gem in the victim's colour |
| Pass heading | Pass a card to Jo (flash) | Pass a card to Jo, **gold shimmer flash** |
| Notices (23), crash (22) | as built | same words as Clean, in Regal styling |

## 4. Bot level names
Easy / Medium / Hard / Impossible → **Squire / Knight / Baron / Monarch**. This applies to 04 Play vs AI (difficulty list and bot-level row) and to the 05 lobby bot chips.

## 5. Theme picker change
- **New layout:** a **3 + 2 grid**. Row 1 has No theme, Clean and Retro. Row 2 has Christmas and Regal, centred.
- Each tile shows a mini preview of its theme with 3 marbles, plus the theme name. The selected tile gets the viewer theme's selected ring and a ✓.
- **Drawn in all 5 themes:**
  - `03-settings/settings--theme-picker--{none,clean,retro,christmas,regal}`
  - The files for the 4 existing themes replace the current ones. They also fix the patch-1 open issue, where the Retro/Christmas pickers listed the 6 old themes.
- The theme-picker frame is 393 × 940 (1179 × 2820 @3x) in every theme, so the open picker isn't cut off. On the phone, Settings scrolls.

## 6. Marble contrast check
WCAG contrast of each marble against the ivory board (`#F2ECDD`), the carved hole (`#E4D9BF`), the emerald background (`#0B3A2C`) and the gold bezel's outer line (`#9A7420`):

| Marble | vs ivory | vs hole | vs emerald | vs bezel line | Lift |
|---|---|---|---|---|---|
| Red `#FF1F3D` | 3.2 | 2.7 | 3.3 | 1.1 | gold bezel |
| Orange `#FF8A00` | 2.0 | 1.7 | 5.4 | 1.8 | gold bezel |
| Lemon `#FFF04D` | 1.0 | 1.2 | 10.8 | 3.6 | **the bezel's dark outer line** carries it on ivory; darker card edges |
| Lime `#7CE800` | 1.3 | 1.1 | 8.1 | 2.7 | bezel line; darker card edges |
| Cyan `#00D5FF` | 1.5 | 1.3 | 7.2 | 2.4 | bezel line; darker card edges |
| Royal `#2B3CFF` | 5.6 | 4.7 | 1.9 | 1.5 | **gold bezel** carries it on emerald (gold vs emerald 6.6) |
| Magenta `#E400C8` | 3.5 | 2.9 | 3.1 | 1.1 | gold bezel |
| Brown `#7A4A1F` | 6.3 | 5.3 | 1.7 | 1.7 | **gold bezel** carries it on emerald |

- **The fix is the same for all 8:** every marble is a gem in a gold setting, with a 1.5 px `#E3B43C` ring and a 0.7 px `#9A7420` line around it. The ring separates the light gems from the ivory board (gold line vs ivory ≈ 3.9:1). It also separates Royal and Brown from emerald (gold vs emerald 6.6:1).
- The marble colours themselves are unchanged.
- **Card numerals:** Lemon, Lime and Cyan use a darker, thicker edge so they read on ivory.
- **Text:**
  - cream on emerald 11.0:1
  - muted on emerald 7.2:1
  - ink on ivory 13.7:1
  - gold on emerald 6.6:1
  - ink on gold 8.4:1
  - muted ink on ivory 5.9:1

  All pass AA.

## 8. Animations

| Animation | Where | Duration | Loop / once | Reduced motion |
|---|---|---|---|---|
| Title shimmer | Main Menu "Sporbles" (gold leaf) | 6 s | loop | static gold gradient |
| Pass heading flash | 14 pass-pick / pass-phase heading: cream ↔ bright gold with a soft glow | 1.6 s ease-in-out | loop until a card is picked | steady bright-gold text |
| Countdown | 08: Hear ye! → 3 → 2 → 1 → CHARGE! in a gold-ringed emerald medallion | 4 s (1 s each) | once | numbers swap with no scaling |
| Kill pop | "BANISHED!" (scale-in with a tilt, hold, fade) | 3 s | once per kill | word shown 1.5 s, then hidden |
| 7 double kill | "ROYAL DECREE!" | 3 s | once | as above |
| Marble home | "SAFE IN THE KEEP!" floats up | 2.2 s | once | shown 1.5 s, no movement |
| All home | "ALL HAIL!" card plus gold coin rain (22 coins, 2.2–3.4 s each) | 4 s banner; celebration 5 s then off (common token) | once | banner only, no coins |
| New round | ivory card "Round 2 · By royal decree" | 4 s | once per round | shown 2 s, no scaling |
| Kill marker | cracked crown appears where the victim was | (none) | (none) | same |
| Eliminations (6) | same engines as Clean, restyled: gem marbles, ivory/orange Cinzel card, cracked-crown marker, ivory bubble | per eliminations handoff | once each, in sequence | as eliminations handoff |
| Spinners | 23 connecting / updating, 19 reconnecting | 0.9 s linear | loop | static ring |
| Inherited from Clean | kill flyback, target pulse, timer ring, chat bubble pop | as Clean | as Clean | as Clean |

## 9. Decided differences from the frames (Blake, 2026-12-15)
- **New-round card** plays inside the shared 1.6 s round strip (`STRIP_MS`), not the 4 s in §8; Reduce Motion fades it.
- **Team loss line** reads "Good game! Team A takes the crown · N turns" (no place in team games, R-12.1).
- **Pop words** (BANISHED!, ROYAL DECREE!, SAFE IN THE KEEP!, ALL HAIL!) and the countdown carry a soft gold glow only: the frames' hard `0 4px 0` offset shadow read as a second copy of the word on the phone and was dropped.
