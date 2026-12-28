# 14 Pass phase: flashing "Pass a card to [Name]" heading

**Status:** ✅ **Approved** (Blake, 2026-12-15), with the new `pass-pick` frame added alongside the existing `pass-phase` frame, not replacing it. Wording set by Blake 2026-12-15: "Pass a card to [name]".
**Builds on:** 14 Pass phase (`src/ui/logic/passPhase.ts`, `HandBox`), DESIGN-SPEC §6.F "Card pass".
**Rules:** R-6.2.1–R-6.2.6, C-013, C-174. No rule changes.

---

## 1. Scope

### In
- The hand-box heading in the pass phase reads **"Pass a card to [teammate name]"** (e.g. "Pass a card to Dot").
  It replaces "Pass a card to your teammate [Name]".
- The heading flashes gently until a card is picked, then stops.
- Each theme has its own flash. With Reduce Motion, the heading doesn't flash (Retro and Christmas stay highlighted; No theme and Clean are just the words).
- Tests, a check:layout case, the 14-pass-phase design frames, the gallery, DESIGN-SPEC §6.F and INDEX.md.

### Out
- Other pass-phase titles: "Dealing and trading" and "Time's up · a random card was passed" stay as they are.
- Free-for-all never has a pass phase (R-6.2.6), so it never shows the heading.
- The Pass button, the received card and the pass bubbles.

## 2. When it flashes

| State | Heading | Flashes |
|---|---|---|
| Pass phase, no card picked | Pass a card to Dot | Yes |
| A card picked (the Pass button shows) | Pass a card to Dot | No, it shows as a normal title |
| The pick cancelled with ⓧ | Pass a card to Dot | Yes again |
| Card passed (locked) | Dealing and trading | No |
| Timed out (C-174) | Time's up · a random card was passed | No |
| Any phase except the pass phase | The normal titles | No |

- 3v3 passes two seats on (R-6.2.1, C-013), and that player is still a teammate, so the wording holds in every team mode.
- Watching a game: the heading never flashes, because there's no hand to pick from.

## 3. Look per theme

| Theme | Flash | With Reduce Motion |
|---|---|---|
| No theme, Clean | Soft fade: the words fade from full to 55% and back, 1.6 s, ease-in-out. **Just the words, with no background or oval behind them** (Blake, 2026-12-15, after the device test). | Full opacity, in the theme's selected colour, no flash. |
| Retro | Arcade blink: on/off steps, 1 s (0.5 s bright yellow with glow, 0.5 s at 30%). The text stays readable. | Bright yellow with glow, no blink. |
| Christmas | Gold shimmer: gold gradient text with a light band that sweeps across, 2.4 s. | Gold text, no sweep. |

- Every colour comes from theme tokens (new `--sp-ui-ps-head-*` tokens in `screen-tokens.css`), with no literal colours in component CSS.
- The heading's size, position and padding don't change, so nothing in the hand box moves while it flashes.

## 4. Build

1. **Logic (pure):** `passTitle` returns "Pass a card to [Name]". A new `passPrompt(v, viewer, picked)` returns true only in the pass phase, team mode, viewer not locked and nothing picked.
2. **HandBox:** a new `titleFlash` prop sets `data-flash` on `.gb-hand-title`. CSS in `hand-box.css`, keyed by theme, with a `prefers-reduced-motion` block.
3. **GameBoard:** passes `titleFlash={passPrompt(...)}`.

## 5. Tests first

- **Vitest (`test/ui-pass.test.ts`):**
  - the title reads "Pass a card to [Name]" (R-6.2.1);
  - `passPrompt` is true in the pass phase with nothing picked;
  - it's false once a card is picked, after the pass is locked, after a timeout, outside the pass phase and in FFA (R-6.2.6).
- **check:layout (WebKit 393×852, `#/new?n=4&mode=2v2&seed=8`, which opens in the pass phase; no full game):**
  - in all 4 themes, the heading reads "Pass a card to [Name]" and is animating;
  - after tapping a card, its animation is `none`;
  - with `reducedMotion: 'reduce'`, the animation is `none` and, in Retro and Christmas, the heading still has its highlight;
  - in No theme and Clean, nothing sits behind the words (no background, no box-shadow), flashing or not (Blake, 2026-12-15).

## 6. Design frames and gallery

- **New frame state `pass-pick`** in 4 themes (HTML + PNG in `docs/design/screens/14-pass-phase/`):
  - nothing picked, with the heading in its flashing look (Retro and Christmas: the bright frame; No theme and Clean: the words only, no oval);
  - a note in each frame names the flash and its timing.
- **Existing `pass-phase` frames** (a card picked): the text changes to "Pass a card to Jo", with no highlight.
- **Gallery:** `catalog.ts` gains `pass-pick`, and the `14-pass-phase` case renders it.
- **Docs:** INDEX.md row 14 (states 4 → 5, files 32 → 40) and DESIGN-SPEC §6.F "Hand title".

## 7. Decisions

1. **New `pass-pick` frame state** (Blake, 2026-12-15): the pass phase with nothing picked and the heading highlighted, one frame per theme (4). It sits alongside the existing `pass-phase` frame (a card picked), which is not replaced. Recorded in DESIGN-SPEC (Card pass) and INDEX.md as a design gap; this commit adds the 8 files.
