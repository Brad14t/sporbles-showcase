# Phase 4 — Worker integration run (Task 9.1)

`scripts/integration/` drives the **real Worker and Durable Objects** with headless phones (Node's built-in `WebSocket`). It is not part of `npm test`. Capped: each seat stops after 20 accepted actions, so no game is played to its end (CLAUDE.md).

```
npx wrangler dev --port 8787            # needs .dev.vars (copy .dev.vars.example); build first: npm run build
npx vitest run -c vitest.integration.config.ts
GAME_URL=https://…workers.dev npx vitest run -c vitest.integration.config.ts   # against a deployed Worker (no x-test-ip: join limit applies to your IP)
```

| Check | Result (local `wrangler dev`, 2026-12-06) |
|---|---|
| FFA 3: create, join, start, 20 actions per seat | pass |
| 2v2 (pass phase): 20 actions per seat, one socket dropped, rejoin gets a snapshot, `/api/me` shows the game | pass |
| 10 s turn timer: a seat that does not act is timed out by the server (C-165) | pass |
| Q12: a second create while in a lobby is refused `otherGame`; an unknown code is `unknown` | pass |

Notes
- Local runs pose as separate networks with an `x-test-ip` header that only a `DEV_STARTS=1` server honours (the join limit is 10/min per IP, §9).
- Plan said `scripts/integration.mjs`; it is TypeScript run by Vitest (`vitest.integration.config.ts`), because the phones reuse the engine's `listLegalMoves` and the Easy bot and no TS runner may be installed.

## Online bots (Task 3.1, `bots.itest.ts`)

Two headless phones and bot seats on the real Worker, stopped after **3 bot actions** (never a full game, CLAUDE.md). Local only: it creates a room, so it is not run against production (Blake, 2026-12-10; the live CPU check is a device-check step instead, see `docs/plans/online-bots-cpu.md`).

```
npx wrangler dev --port 8787            # .dev.vars with DEV_STARTS=1; build first: npm run build
npx vitest run -c vitest.integration.config.ts scripts/integration/bots.itest.ts
```

| Check | Result (local `wrangler dev`, 2026-12-10) |
|---|---|
| Host adds 2 bots, removes 1, adds 1; the guest sees the same bots live; `botLevel` is `easy` | pass |
| 2v2 with 2 people + 2 bots: start; bot passes and moves arrive as normal `batch` messages on both phones, same `seq` | pass (3 bot actions) |
| No message holds a bot's hand (every bot seat is `{count}`) and none contains `botSeed` (R-5.4) | pass |
| A bot's move arrives ≥ 1.0 s after the batch before it (pace 1.2 s; passes are staggered 250 ms) | pass; this run's first 3 bot actions were passes: gaps 4.8 s (deal animation), 0.2 s, 4.8 s |

Notes
- `client.ts` now sends the phone's own keepalive (`ping`, every 5 s, answered `pong`). Without it the server marks a quiet socket offline after 14 s (Q9) and stops sending to it; bot games are slower than the old runs, so the host's socket went quiet mid-game. This is the headless phone's fault, not the server's: the real socket sends `ping`.
- `client.ts` also records each message's arrival time (`logAt`).
