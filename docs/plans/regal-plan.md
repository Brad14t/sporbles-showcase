# Regal theme (5th theme) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (Blake's method: one commit per task, checkpoints with a fresh Opus review). Steps use `- [ ]`.

**Goal:** add Regal (`regal`) as the 5th per-player theme, matching the approved design in every screen.
**Architecture:** Regal follows the theme model (DESIGN-SPEC §6.A): Clean layout and behaviour; new `[data-theme="regal"]` tokens, generated deck and board art, a `regal` entry in every per-theme record, and Regal CSS per screen. No rule or layout changes.
**Tech stack:** as built (React + Vite, TypeScript strict, Vitest). **No new packages.** Cinzel is self-hosted `.woff2` (SIL OFL), like the other theme fonts.
**Spec (approved by Blake, 2026-12-15):** `docs/themes/regal.md` (sub-spec) · `docs/design/regal-theme-handoff.md` · DESIGN-SPEC §16c · frames `docs/design/screens/*/*--regal.html` (PNGs on disk only, see INDEX).
**Status:** plan only. Nothing built yet.

## Global constraints
- Display name **Regal**, id **`regal`**, every file and token uses `regal`.
- Picker order: `none, clean, retro, christmas, regal`; 3 + 2 grid (row 2 centred). Default theme stays `clean`.
- Fonts: Cinzel 400/600/700/900 for titles, buttons, card indexes; Inter for names, chat, small text.
- Words exactly as handoff §3 and §4 (Squire / Knight / Baron / Monarch; "Hall of Fame"; etc.).
- Decided 2026-12-15: crown (1st) / jester cap (last) on the **Main Menu only**; lobby and Hall of Fame keep 🔥 / 💩, restyled.
- Every animation has a Reduce Motion version (handoff §8 table, last column).
- Hit areas ≥ 44 pt; all 8 marbles visible (gold bezel 1.5 px `#E3B43C` + 0.7 px `#9A7420`).
- Tests never play full games (CLAUDE.md): seeded scenarios / gallery fixtures only. Tests read Regal **HTML** frames only — Regal PNGs aren't in git.
- Each task: failing test first → code → `npm test` **and** `npm run typecheck` green → one commit → push → confirm the Workers Builds deploy (`npx wrangler deployments list`). Never commit red. Cite rule IDs where game logic is touched (none expected).

## Review focus (most likely to bite)
1. A device with `theme: "regal"` saved opens an older cached build → today `parseSettings` rejects the whole settings object and resets colour and toggles too (gap G1). Test in Task 2.
2. Per-theme ternaries that fall through to Clean (`theme === 'retro' ? … : theme === 'christmas' ? … : clean`) silently give Regal Clean words (16 files). Task 6's copy test walks every row of handoff §3.
3. Lemon / Lime / Cyan gems on ivory and Royal / Brown on emerald: the bezel must render at every board size 3–8 and in the enlarged crowded picker. Task 4 test + Task 10 layout case.
4. Reduce Motion: coin rain, title shimmer, pass flash, countdown scaling must all stop. Task 8 test per animation.
5. Settings with the picker open is 940 pt tall in every theme: the page must scroll and the Regal tile (row 2) must be reachable at 800 pt. Task 10 case.

---

### Task 1: Regal tokens + Cinzel
**Files:** `src/app/theme/tokens.css`, `src/ui/screens/screen-tokens.css`, `src/app/fonts/fonts.css`, `src/app/fonts/cinzel-400-900-latin{,-ext}.woff2` (new), `src/app/fonts/LICENSES`, test `test/ui-theme.test.ts`.
- [ ] Test `regal tokens match docs/design/tokens/tokens.css`: every `--sp-*` colour in the docs `[data-theme="regal"]` block with a plain colour value equals the app block (same check the other themes have, if present; else add it for all 5).
- [ ] Test `fonts: Cinzel declared and files exist`: fonts.css has `font-family: 'Cinzel'`, weight `400 900`, both woff2 files exist; LICENSES lists Cinzel (OFL 1.1).
- [ ] Run → FAIL. Download Cinzel variable woff2 (latin + latin-ext) from Google Fonts into `src/app/fonts/` (only network fetch in the plan; approved by Blake 2026-12-15). Add the `[data-theme="regal"]` blocks (`--sp-font-display: 'Cinzel', Georgia, serif`).
- [ ] Green → commit `regal: tokens and self-hosted Cinzel`.

### Task 2: Theme id `regal` + saved-theme handling
**Files:** `src/app/theme/themes.ts`, `src/app/settings.ts`, every `Record<ThemeId, …>` the compiler flags (copy.ts, miniCard.ts, …), tests `test/ui-theme.test.ts`, `test/ui-settings.test.ts`.
**Produces:** `ThemeId = 'none'|'clean'|'retro'|'christmas'|'regal'`; `THEMES` in picker order; `themeAssets('regal')` with `themeColor: '#0B3A2C'`. Until Tasks 5–9 land, Regal's deck/marker/words entries are **copies of Clean's**, each with a `// Task N` comment; later tasks replace them.
- [ ] Tests: `parseTheme('regal') === 'regal'`; `THEMES` equals the order above; each of the 4 older saved themes still loads unchanged; `themeAssets('regal').themeColor === '#0B3A2C'`.
- [ ] Test (G1, if Blake approves the fix): settings with an unknown theme keep colour and toggles and fall back to `clean` only.
- [ ] Implement; green → commit `regal: theme id and saved-theme handling`.

### Task 3: Theme picker, 3 + 2 grid in all 5 themes
**Files:** `src/ui/screens/03-settings/Settings.tsx`, `settings.css`, `src/ui/fixtures/*` (settings gallery), test `test/ui-settings.test.ts`.
- [ ] Tests: the listbox has 5 options in picker order with names `No theme, Clean, Retro, Christmas, Regal`; each tile has 3 marbles + its name; selected tile has `aria-selected` and ✓; tile previews use the **tile's** theme, ring uses the **viewer's** theme; gallery frame `settings--theme-picker--regal` exists.
- [ ] CSS: 6-column grid, tiles span 2, row 2 starts at column 2 (centred). Matches the 5 replaced picker frames.
- [ ] Green → commit `settings: theme picker 3+2 grid with Regal`. (Regal becomes selectable here — see decision D2.)

### Task 4: Board, marbles, turn bar, hand tray
**Files:** `scripts/gen-board-art.ts`, `src/ui/components/Board/{art.ts,board.css,Board.tsx}`, `Marble/marble.css`, `TurnBar/turn-bar.css`, `HandBox/hand-box.css`, `09-game-board/game-board.css`, test `test/ui-board-art.test.ts`.
- [ ] Test: generated Regal board art equals the ornaments in `game-board--default--regal.html` (same check as the other themes).
- [ ] Test: Regal marble markup has the bezel ring (`#E3B43C` 1.5 px, `#9A7420` 0.7 px), gem at 0.86 × hole; selected = white 2 px offset; playable = gold dashed; target = `#F8C42E` ring + `rgba(248,196,46,0.28)`; kill = `#C8102E`.
- [ ] CSS: ivory board, emerald rim + beads, gold-ring start/home/base, gold trays, centre medallion; turn bar gold-leaf current pill with mini crown, gold-coin "D"; middle-row medallion buttons, red wax-seal collusion; emerald velvet hand tray.
- [ ] Green → commit `regal: board, gem marbles, turn bar and hand tray`.

### Task 5: Cards and hand states
**Files:** `scripts/gen-card-decks.ts`, `src/ui/components/Card/{extractDeck.ts,decks/regal.ts (generated),card.css,Card.tsx}`, `src/ui/logic/{cardFace.ts,miniCard.ts}`, `themes.ts` (deck `'regal'`), test `test/ui-card-face.test.ts`.
- [ ] Tests: every colour rebuilds `deck--regal.html` exactly (15 faces × 8); discard frame `discard-and-fold--discard--regal.html` matches; hand states on the face: chosen = 6 px `#F8C42E` border + "Chosen" tab, can't play = grey face, ink 45%, burn = orange border + "Burned" banner, received = giver's colour, no tag; no filter/glow on scaled cards.
- [ ] Generate, wire `cardFace` `case 'regal'`; green → commit `regal: deck and hand states`.

**Checkpoint A:** fresh Opus review of Tasks 1–5 (diff + this plan + regal.md). Fix findings in new commits before Task 6.

### Task 6: Themed words
**Files:** `src/ui/screens/copy.ts`, `src/ui/logic/burn.ts`, `themes.ts` (`killWord 'BANISHED!'`, `startWord 'CHARGE!'`), `20-game-over/GameOver.tsx`, `21-leaderboard/Leaderboard.tsx`, `19-connection/ConnectionOverlay.tsx`, `09-game-board/NewRoundBanner.tsx`, test `test/ui-regal-copy.test.ts` (new).
- [ ] One `it` per handoff §3 row, asserting the exact Regal string (e.g. `'🏰 BESIEGED! 🏰'`, `'Abdicated · try again next round'`, `'Hear ye!'`, `'Round 2 · By royal decree'`, `'Long may Blake reign!'`, `'Long may Team A reign!'`, `'Dethroned.'` + `'Good game! Blake takes the crown · you placed 3rd'`, `'Hall of Fame'`, `'Counts in the Hall of Fame'`, `"This game's result goes in the Hall of Fame."`, `'Not counted in the Hall of Fame'`, `'The messenger is lost'`, `'Riding back to court…'`, `'Awaiting the court · host picks a mode'`, `'Summon a knight 🤖'`, `'TREASON!'`), and §4 `difficulties`/`botLevels` = Squire / Knight / Baron / Monarch. Join errors, notices and crash = Clean words.
- [ ] Green → commit `regal: themed words, bot levels, Hall of Fame`.

### Task 7: Screen styling (one commit each, gallery frame vs Regal HTML side by side)
- [ ] 7a Main Menu (filigree corners, crown + gold-leaf title, gem row, crown/jester flair — G4), Settings, Join, Notice (23), Crash (22).
- [ ] 7b Pre-lobby: 04 Play vs AI, 05 waiting, 06 mode, 07 colour fight (Regal deck), 08 game starting.
- [ ] 7c In game: 10 card choices, 11 seven split, 13 discard/fold, 14 pass phase, 15 chat (ivory bubbles), 16 game info, 17 collusion, 19 connection, dialogs.
- [ ] 7d 20 Game over, 21 Hall of Fame (🔥/💩 restyled, admin sheet).
Each: test that the gallery renders every Regal state of that screen with `data-theme="regal"` and the screen's Regal classes; in the same commit add `regal` to that screen's Themes cell in `docs/design/INDEX.md` (test/ui-gallery.test.ts reads it, so it can only list themes the gallery has); commit `regal: <screens> styling`.

### Task 8: Animations + Reduce Motion
**Files:** screen CSS from Task 7, `08-game-starting/GameStarting.tsx`, `09-game-board/GameBoard.tsx`, `12-kills-and-home/kills-and-home.css`, test `test/ui-regal-motion.test.ts`.
- [ ] Tests per handoff §8: title shimmer 6 s loop; pass flash 1.6 s ease-in-out (stops on pick); countdown Hear ye → 3 → 2 → 1 → CHARGE! 4 s; kill pop 3 s; home 2.2 s; all-home 4 s banner + 22 coins; new round 4 s; spinners 0.9 s. Each has a `prefers-reduced-motion` rule giving the still version in the last column (coins off, no scaling, steady bright gold, etc.).
- [ ] Green → commit `regal: animations with Reduce Motion`.

### Task 9: Kill marker + eliminations
**Files:** `src/ui/logic/killMarkers.ts` (`killMarker: 'crown'`, cracked gold crown with a gem in the victim's colour), `18-eliminations/{animation.ts,effects.generated.ts}`, generator (G2), tests `test/ui-kill-markers.test.ts`, `test/ui-elimination-engine.test.ts`.
- [ ] Tests: Regal marker markup uses `cracked-crown--regal.svg` shapes with the victim colour; `Th` takes a 5th value and each of the 6 effects with `regal` equals the values in `eliminations--<name>--regal.html`.
- [ ] Green → commit `regal: cracked-crown marker and eliminations`.

**Checkpoint B:** fresh Opus review of Tasks 6–9.

### Task 10: check:layout for 5 themes
**Files:** `scripts/layout-geometry.mjs`.
- [ ] `THEMES` adds `regal`; every existing case (bubbles, pass heading, crowded picker, Most wins baseline) runs in 5 themes; new case: Settings with the picker open scrolls and the Regal tile is fully on screen after scrolling, at 852 and 800 pt.
- [ ] `npm run check:layout` exits 0; tests + typecheck green → commit `check:layout: 5 themes and picker scroll`.

### Task 11: Screen-by-screen checks
- [x] Write `docs/plans/regal-device-checks.md`: all 117 Regal states (handoff §7) as a checklist, gallery link per state, plus device-only items (Cinzel loads offline from the PWA cache, theme-color bar, Reduce Motion on iPhone).
- [ ] Walk the gallery for every state vs the Regal PNG on disk; fix mismatches in their own commits.

**Checkpoint C:** fresh Opus whole-branch review; push; confirm deploy; hand the checklist to Blake.

---

## Gaps between the design and the code (flagged, not decided)
- **G1 Saved settings rollback.** `parseSettings` (src/app/settings.ts:47) returns null for an unknown theme, so the whole object resets (colour, toggles). Older builds still in a phone's cache would wipe settings for anyone who picked Regal. **Decision D1:** fall back the theme only? (Recommended; app code, no rule.)
- **G2 Elimination generator isn't in git.** `effects.generated.ts` comes from `.superpowers/sdd/phase-3-plan/elim/convert.py` (ignored folder) with a 4-theme `Th`. Task 9 either extends that script (and commits it under `scripts/`) or adds the Regal values by hand with a test against the Regal HTML.
- **G3 Regal PNGs aren't in git** (190 MB, ignored). Tests and generators must read HTML only; anyone on a fresh clone needs the zip to compare visuals.
- **G4 Main Menu flair** is hard-coded 🔥 / 💩 in `MainMenu.tsx`; Regal needs crown / jester-cap SVGs there only.
- **G5 Game over "everyone else"** sub-line is built by `placedLine()` for every theme; Regal's "Good game! Blake takes the crown · you placed 3rd" adds the winner's name, so the copy hook needs the winner.
- **G6 Bot name line** in Game info ("Easy bots: Pip, Dot") isn't in the Regal word table. Keep "Easy" or say "Squire"? **Decision D3.**
- **D2 When Regal appears in the picker:** from Task 3 (Blake can try it on device while it grows; half-styled screens visible to friends) or only at Task 11. Recommended: from Task 3.
- Christmas difficulties in code are Elf / Reindeer / Santa / Krampus but DESIGN-SPEC §16b says Sleepy elf / Busy elf / Head elf / Santa himself. Pre-existing; not touched here.
