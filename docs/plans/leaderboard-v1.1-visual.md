# Leaderboard v1.1 · visual check (Task 2.4)

Date: 2026-12-09. WebKit (Playwright), 393×852, four themes (No theme, Clean, Retro, Christmas). Each state was reached with a temporary fixture page (hand-made props, no game played; the page was deleted after the check). Screenshots stayed in the scratchpad and are not committed.

| # | State | Result |
|---|---|---|
| 1 | Mode stage, host, switch on | OK |
| 2 | Mode stage, host, switch off | OK |
| 3 | Mode stage, non-host (2v2v2), switch off | OK (switch disabled, state shown) |
| 4 | Game starting with the line | OK |
| 5 | Game over, FFA, with the line | OK |
| 6 | Game over, team, with the line | OK |
| 7 | Recent games: counting, Off in lobby, Removed, Show more | OK |
| 8 | Recent games: empty | OK (checked by script and in markup) |
| 9 | Recent games: error | OK |

Checked in all 36: no horizontal scroll, no page errors, no clipped text, copy as DESIGN-SPEC §16 / §16b, Remove and Restore buttons 44 pt tall in a slot 96 pt wide on every row (same width in every row, so rows don't shift).

Seen, not caused by v1.1, left alone:
- The Game rules switches (the new row too) are 30–32 pt tall inside a larger card; that is the existing switch pattern.
- Retro/Christmas backdrop art (`sp-grid`, `sp-hills`) extends past the frame edge by design.
- The Game over "Not counted…" line keeps the 🏅 icon of the line it replaces, as the bots line does.

`npm run check:layout`: OK. `/impeccable critique` was not run.
