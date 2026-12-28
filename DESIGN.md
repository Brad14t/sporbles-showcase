---
name: Sporbles
description: A private, iPhone-only remake of the family's house-rules Tock, for 3–8 remote players.
colors:
  ink-navy: "#1B2333"
  warm-paper: "#F6F5F2"
  card-white: "#FFFFFF"
  linen-shade: "#ECEAE5"
  slate-muted: "#5B6474"
  pebble-outline: "#D9D6CE"
  rejoin-honey: "#FDEBC2"
  rejoin-honey-edge: "#E2B456"
  leaderboard-mist: "#E4EAF4"
  leaderboard-mist-edge: "#C5D0E2"
  felt-green: "#1F8A4C"
  warning-orange: "#FF8A00"
  kill-red: "#E0182D"
  trophy-gold: "#C9963B"
  board-white: "#FFFFFF"
  board-rim: "#CFCBC2"
  track-hole: "#D8D3C8"
  base-well: "#F1EFEA"
  marble-red: "#FF1F3D"
  marble-orange: "#FF8A00"
  marble-lemon: "#FFF04D"
  marble-lime: "#7CE800"
  marble-cyan: "#00D5FF"
  marble-royal: "#2B3CFF"
  marble-magenta: "#E400C8"
  marble-brown: "#7A4A1F"
typography:
  display:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "36px"
    fontWeight: 900
  headline:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 800
  title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
  card-index:
    fontFamily: "Oswald, Inter, sans-serif"
    fontWeight: 700
rounded:
  sm: "8px"
  md: "14px"
  lg: "18px"
  card: "22px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
components:
  button-primary:
    backgroundColor: "{colors.ink-navy}"
    textColor: "{colors.card-white}"
    rounded: "{rounded.lg}"
    height: "96px"
  button-secondary:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.lg}"
    height: "64px"
  button-leaderboard:
    backgroundColor: "{colors.leaderboard-mist}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.lg}"
    height: "64px"
  button-small:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.md}"
    height: "48px"
  card-rejoin:
    backgroundColor: "{colors.rejoin-honey}"
    textColor: "{colors.ink-navy}"
    rounded: "{rounded.lg}"
    height: "72px"
  input-name:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.ink-navy}"
    rounded: "16px"
    height: "54px"
    padding: "0 16px"
---

# Design System: Sporbles

> **Precedence:** `src/app/theme/tokens.css` and the design export in `docs/design/` (v1.0) win over any value here. This file records them for design tools; if they disagree, fix this file.

## Overview

**Creative North Star: "The Party Board"**

Sporbles is a quiet table with loud pieces. The Clean base theme is warm off-white paper, ink-navy type and thin pebble outlines; everything that carries colour is part of the game: the eight "Bold party" marbles, player colours on cards and seats, and the big comic moments (kills, eliminations, "all home", flair for first and last place). The chrome stays clean and restrained so the party happens on the board.

The layout is fixed: one iPhone 16 portrait frame (393×852 pt) with safe areas, your seat always at the bottom, tap don't drag. Themes (No theme, Clean, Retro, Christmas) are per-player costumes over that one layout. They change colour, type, decoration and celebration words, never the marble colours, and never positions, hit areas or behaviour except where a theme's approved frames show it (Retro and Christmas menu and Settings; Blake, 2026-12-03: the frames win).

Rejected looks: generic mobile-game advertising (gem counters, loot boxes, upsell banners) and corporate productivity UI (dashboard grey, enterprise density).

**Key Characteristics:**
- Calm, warm neutral chrome; saturated colour reserved for marbles, player colours and celebrations.
- Big, thumb-first controls (at least 44 pt; menu buttons 64–96 pt tall).
- Rounded, soft forms with thin 1.5 px outlines and gentle shadows.
- One layout, four themes; marble colours identical in every theme.

## Colors

A warm paper-and-ink neutral base, with all the saturation handed to the players' marbles.

### Primary
- **Ink Navy** (`ink-navy`): text, primary buttons (Create a game), selected states, legal-move rings and the blocker highlight. Also the app icon and splash background.

### Neutral
- **Warm Paper** (`warm-paper`): the app background.
- **Card White** (`card-white`): surfaces, secondary buttons, inputs, the board face.
- **Linen Shade** (`linen-shade`): secondary surfaces.
- **Slate Muted** (`slate-muted`): secondary text.
- **Pebble Outline** (`pebble-outline`): 1.5 px outlines on surfaces, buttons and inputs.
- **Board Rim, Track Hole, Base Well** (`board-rim`, `track-hole`, `base-well`): the board's rim, empty spaces and base boxes.

### Accent surfaces
- **Rejoin Honey** (`rejoin-honey`, edge `rejoin-honey-edge`): only the Rejoin box on the Main Menu.
- **Leaderboard Mist** (`leaderboard-mist`, edge `leaderboard-mist-edge`): only the Leaderboard button and Leaderboard surfaces.

### Status
- **Felt Green** (`felt-green`): success. **Warning Orange** (`warning-orange`): warnings and low timer. **Kill Red** (`kill-red`): kills, danger, the kill target ring. **Trophy Gold** (`trophy-gold`): legal-move fill (at 35% alpha) and first-place flair.

### Marbles ("Bold party", fixed order)
Red, Orange, Lemon, Lime, Cyan, Royal, Magenta, Brown (`marble-*`). Marbles render glossy: top-left highlight, inner shade at the bottom, soft drop shadow, thin dark outline (keeps Lemon visible on light boards and Royal/Brown on dark ones).

**The Locked Marbles Rule.** The eight marble colours are identical in every theme and are never re-tinted, re-ordered or used as UI chrome colours.

**The Party-On-The-Board Rule.** Saturated colour belongs to marbles, player colours and celebrations. Chrome (buttons, panels, bars) stays in ink, paper and pebble.

## Typography

**Display Font:** Inter (with system-ui)
**Body Font:** Inter (with system-ui)
**Card Index Font:** Oswald (with Inter)

**Character:** One sturdy sans in heavy weights for titles and buttons, regular weight for reading, and a condensed face for card ranks so they read at a glance.

### Hierarchy
- **Display** (900, 36 px): screen titles and the SPORBLES wordmark; drawn white with a 3 px ink outline.
- **Headline** (800, 28 px): big numbers and countdowns, celebration words.
- **Title** (700, 20 px): menu button labels, panel headers.
- **Body** (400, 15 px): names, chat, rules text.
- **Label** (600, 13 px): tags, captions, small metadata. Extra-small (11 px) only for dense tables.
- **Card index** (Oswald 700): card ranks in corners.

Retro swaps display and card index to Press Start 2P; Christmas uses Mountains of Christmas for display and Fredoka for buttons and card index. Inter stays the body face in every theme.

## Layout

Fixed iPhone 16 portrait frame, 393×852 pt, honouring safe areas (59 pt top, 34 pt bottom) via `env(safe-area-inset-*)`. Spacing follows a 4 pt base: 4, 8, 12, 16, 24, 32. Screens are a single column of full-width controls with 16–24 pt side padding. The board sits in a fixed square (385 pt) in the middle of the game screen, with the turn bar above and the hand box below; your seat is always at the bottom.

**The Thumb Rule.** Every tap target is at least 44×44 pt. Interaction is tap, never drag.

## Elevation & Depth

Mostly flat with soft, warm shadows that lift interactive things off the paper: buttons and inputs carry a whisper shadow, primary buttons and cards a stronger one, modals the strongest. Depth comes from outlines and tone first, shadow second.

### Shadow Vocabulary
- **Whisper** (`box-shadow: 0 1px 2px rgba(27,35,51,0.05)`): secondary buttons, inputs.
- **Card** (`box-shadow: 0 6px 14px rgba(27,35,51,0.14)`): playing cards and raised panels.
- **Primary lift** (`box-shadow: 0 6px 16px rgba(27,35,51,0.22)`): the primary menu button.
- **Modal** (`box-shadow: 0 12px 30px rgba(27,35,51,0.22)`): dialogs over the board.

## Shapes

Generous, friendly rounding that grows with size: small chips 8 px, inputs and small buttons 14–16 px, menu buttons and panels 18–20 px, playing cards 22 px, pills fully round. Outlines are 1.5 px. Marbles and arcade-style action buttons are circles.

## Components

Clean and restrained: quiet surfaces and thin outlines, so marbles and cards carry the colour.

### Buttons
- **Shape:** gently rounded (18 px; 14 px for small buttons).
- **Primary:** ink navy with white 800-weight text, 96 pt tall on the Main Menu, primary lift shadow. One per screen.
- **Secondary:** card white with a 1.5 px pebble outline, ink 700-weight text, 64 pt tall, whisper shadow.
- **Leaderboard:** leaderboard mist with its own edge colour.
- **Small (Settings):** 160×48 pt, card white, 600-weight text.

### Cards / Containers
- **Rejoin box:** rejoin honey with a honey edge, 72 pt tall, 18 px radius, warm shadow.
- **Panels and dialogs:** card white, 1.5 px pebble outline, 18 px radius, card or modal shadow.

### Inputs / Fields
- **Name field:** card white, 1.5 px pebble outline, 16 px radius, 54 pt tall, Inter 500 17 px, whisper shadow.

### Playing cards (signature)
22 px radius, linen face with a border in the owner's marble colour, Oswald corner index. No theme and Clean share one deck; Retro and Christmas each have their own. Hand states: selected (lifted), can't play (dimmed), burn (fire glow), received (flash).

### Board (signature)
White face on a pebble rim, track holes in warm grey, start/home/base spaces ringed in the owner's colour, legal moves as a gold fill with an ink ring, kill targets as a red ring.

## Do's and Don'ts

### Do:
- **Do** build every screen from the frames in `docs/design/screens/`, in all four themes.
- **Do** use only `var(--sp-…)` tokens in components; never hard-code a colour.
- **Do** keep tap targets at least 44×44 pt and keep the hand, turn bar and board in their designed positions in every theme.
- **Do** keep the eight marble colours identical in every theme.

### Don't:
- **Don't** use generic mobile-game advertising patterns: gem or coin counters, loot boxes, upsell or "watch an ad" banners.
- **Don't** drift into corporate productivity UI: grey dashboards, dense tables of controls, enterprise chrome.
- **Don't** spend saturated colour on chrome; it belongs to marbles, player colours and celebrations.
- **Don't** change layout, hit areas or behaviour between themes beyond what a theme's approved frames show; themes change colour, type, decoration and celebration words. Where a theme's frames differ in layout (Retro and Christmas: Join a game as a full button, Settings section headers and footer row), the frames win (Blake, 2026-12-03).
