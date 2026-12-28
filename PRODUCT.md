# Product

<!-- impeccable:product-schema 1 -->

> **Precedence:** `docs/RULES.md` wins over any rules fact here (modes, player counts, settings), and `docs/design/` wins over any design fact. This file summarises them for design tools.

## Platform

web

## Users
Blake and his family and friends: 3–8 people, each in a different place, playing together on their own iPhones. They already know the house rules of Tock (Carbles) and want to keep playing them together remotely, without anyone arbitrating rules.

## Product Purpose
Sporbles is a private online remake of Tock, the marble-and-card board game, using the family's house rules. Success means:
- a full game played remotely, start to finish, with no rules disputes, because the engine enforces every rule;
- joining a game in under 30 seconds from a shared link;
- a dropped connection or closed app never ruins a game: rejoin restores it.

Non-goals: public matchmaking, monetization, App Store release.

## Positioning
The family's own house-rules Tock, exactly as they play it (`docs/RULES.md` is the authority), on the phones they already carry, for a closed group. It is not a general Tock app: no strangers, no accounts, no store listing.

## Operating Context
- Played in portrait on an iPhone, launched from a home-screen icon (installed PWA, standalone, works offline for local games).
- Design frame: iPhone 16, 393×852 pt, with safe areas (59 pt top, 34 pt bottom). Touch targets at least 44 pt.
- Games are social and long-running: players take turns while chatting, may leave the app and come back, and expect to rejoin the same game.
- Phase 3 (now): one human per phone against Easy bots, through a local game session. Phase 4 adds real multiplayer.

## Capabilities and Constraints
- Modes: 2v2 (4 players), 2v2v2 and 3v3 (6), and free-for-all (3–8). No team modes above 6.
- Four lobby settings: HOME_LOCK, TEAMMATE_CONTROL, OPEN_HANDS, TURN_TIMER.
- In v1: Main Menu, Join, Settings, Play vs AI, lobby and colour fight, the game board with every card choice, the 7 split, kills, eliminations, discard and fold, the pass phase, chat, game info, collusion vote, game over, leaderboard.
- Out of scope for v1: players' guide, accounts, Android, desktop or general web.
- Rules are never changed, added or reinterpreted without Blake's approval; rule IDs (`R-x.x`, `C-xxx`) are cited in code and tests.
- Every v1 screen is designed in `docs/design/` (v1.0), in four per-player themes: No theme, Clean (default), Retro, Christmas. Marble colours never change with the theme.
- Stack: TypeScript (strict), React + Vite, Vitest, vite-plugin-pwa. The multiplayer framework is not chosen yet.

## Brand Commitments
- Name: **Sporbles**. App icon and splash: `docs/design/assets/pwa/` (navy `#1B2333`), the same for every theme.
- Marble palette "Bold party", fixed order: Red, Orange, Lemon, Lime, Cyan, Royal, Magenta, Brown.
- Approved design decisions over the rulebook: `docs/design/DESIGN-SPEC.md` §19.

## Evidence on Hand
- Rulebook: `docs/RULES.md` v1.0. Design spec and export: `docs/design/DESIGN-SPEC.md`, `docs/design/INDEX.md`, 94 states × 4 themes in `docs/design/screens/`, tokens in `docs/design/tokens/`, card decks, boards and icons in `docs/design/assets/`.
- Specs: `docs/specs/phase-3-ui.md`, `docs/specs/bots-easy.md`, `docs/specs/rules-engine-phase3-addendum.md`.
- No real leaderboard data exists yet: screen 21 shows fixture data with a "Sample data" tag until Phase 4.

## Product Principles
1. The rulebook is the referee: the app enforces every rule so players never argue about one.
2. Never lose a game: closing the app, a crash or a dropped connection must always be recoverable.
3. Built for one closed group of friends and family, not for strangers or growth.
4. The design export is the spec: build what is designed, and ask before inventing.
