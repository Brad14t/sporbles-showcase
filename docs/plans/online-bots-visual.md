# Online bots: visual check at 393×852 (Task 2.4)

Frames: dev-only `#/gallery?bots=all/<theme>` (`src/ui/gallery/bots.tsx`, fixtures only, nothing plays a game). 9 states × 4 themes (No theme, Clean, Retro, Christmas) = 36.
States: waiting host · waiting guest · waiting full (8 seats, no Add a bot) · waiting long names · Start disabled (1 person + 2 bots) · Mode stage with the locked row · board with a bot as current · Game over with the bots line · Game info with the bots line.

Method: for every frame, a script measured horizontal scroll, anything outside the 393 pt frame, ✕ and Add a bot ≥ 44×44, name truncation with 🤖 still visible, and ⌛ count (always 0). Screenshots were looked at only where a measurement or a theme looked off.

## Found and fixed (same commit, before the results)
- **Retro:** on a bot row the ✕ took 44 pt of the row, so "Pip" showed as "P". The ✕ is now an overlay on the right edge (44×44 hit area, row keeps a 22 pt reserve) and the 🤖 never shrinks; only the name's text truncates.
- **Christmas:** the ✕ floated above the stocking tag, small and over the mantel. It now sits on the stocking, centred, white with a shadow, 44×44.

## Result after the fixes
36 of 36 frames: no horizontal scroll, nothing outside the frame, ✕ and Add a bot ≥ 44×44, 🤖 visible on every bot row, no ⌛. Only the deliberately long person names (Bartholomew, Maximilian-Jo) truncate, with an ellipsis. `npm run check:layout`: OK.

Not done: `/impeccable critique` on the Waiting stage (not run in this pass).
Note: "colour picker with a bot's colour free" is the existing 07 frame (a free colour looks the same whether or not a bot holds it), so it has no separate bot frame.
