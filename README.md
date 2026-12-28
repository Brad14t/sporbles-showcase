# Sporbles: a server-authoritative multiplayer game, built with security in mind

Sporbles is a private, real-time multiplayer marble-and-card game (a house-rules version of the board game Tock) for 3–8
players on iPhones. It is an installable web app (PWA) with a TypeScript game engine, AI opponents at four levels, and an
online mode on Cloudflare Workers and Durable Objects.

This repository is a **portfolio showcase** of that project, curated for SOC analyst applications. It contains the source,
tests, rulebook, specs, plans and code-review findings. It does not contain deployment details: the live address, Worker
name, account identifiers, player identities and real scores are removed or replaced with demo values (see
[Showcase curation](#showcase-curation)). Nothing in this repo deploys anything.

> **Licence:** all rights reserved, portfolio viewing only. See [LICENSE](LICENSE).

---

## Contents

1. [Overview](#overview)
2. [Screenshots](#screenshots)
3. [Architecture](#architecture)
4. [Security design](#security-design)
5. [Threat model](#threat-model)
6. [Review findings and fixes](#review-findings-and-fixes)
7. [Code walkthrough](#code-walkthrough)
8. [Testing](#testing)
9. [Detection notes (planned, not built)](#detection-notes-planned-not-built)
10. [AI-assisted build](#ai-assisted-build)
11. [Limits](#limits)
12. [Showcase curation](#showcase-curation)

---

## Overview

| | |
|---|---|
| Players | 3–8 per game; modes 2v2, 2v2v2, 3v3 and free-for-all (`docs/RULES.md` R-3.1) |
| Client | React 19 + Vite 8 PWA, iPhone portrait only (393×852 pt design frame) |
| Server | One Cloudflare Worker, two SQLite-backed Durable Object classes (`wrangler.jsonc`) |
| Engine | Pure, deterministic TypeScript (`src/engine/`); the same code runs offline on the phone and online in the room |
| Bots | Easy, Medium, Hard, Impossible (`src/bots/`), with CPU budgets and node caps |
| Size | ~31,600 lines of TypeScript/TSX in `src/`, ~23,000 lines of tests in `test/` |
| Tests | 201 Vitest files, 1,870 tests (see [Testing](#testing)) |
| Themes | No theme, Clean, Retro, Christmas, Regal (per player; layout never changes between themes) |

The rulebook (`docs/RULES.md`) is the source of truth. Rule IDs (`R-x.x`, `C-xxx`) are cited in code comments and in test
names, and `test/rule-coverage.test.ts` checks that rules have tests.

## Screenshots

All screenshots come from a local Vite dev build of this repo (the dev-only gallery route, which renders fixture states),
captured headless at 393×852 pt, 2× scale. Names, scores and the lobby code are demo fixtures. No browser chrome or URL is
shown.

| Main Menu (Clean) | Lobby with bots | Lobby mode and seats |
|---|---|---|
| ![Main Menu](docs/screenshots/01-menu-clean.png) | ![Lobby](docs/screenshots/02-lobby-clean.png) | ![Lobby mode](docs/screenshots/03-lobby-mode-clean.png) |

| Board: a move that kills | 6-player board | Jack: move 11 or switch |
|---|---|---|
| ![Board](docs/screenshots/04-board-clean.png) | ![6 players](docs/screenshots/05-board-6p-clean.png) | ![Jack](docs/screenshots/06-cards-jack-clean.png) |

| Seven split | Game over | Leaderboard (demo data) |
|---|---|---|
| ![Seven split](docs/screenshots/07-seven-split-clean.png) | ![Game over](docs/screenshots/08-game-over-clean.png) | ![Leaderboard](docs/screenshots/09-leaderboard-clean.png) |

**Clean vs Regal.** Themes change colour, type, decoration and words only; hit areas and layout stay the same.

| Main Menu (Regal) | Board (Regal), same state as the Clean board above | Game over (Regal) |
|---|---|---|
| ![Regal menu](docs/screenshots/10-menu-regal.png) | ![Regal board](docs/screenshots/11-board-regal.png) | ![Regal game over](docs/screenshots/12-game-over-regal.png) |

## Architecture

```mermaid
flowchart LR
  subgraph Phone["iPhone (installed PWA)"]
    UI["React screens<br/>src/ui"]
    LS["Local session<br/>src/session/local<br/>(offline vs bots)"]
    NS["Network session<br/>src/session/network"]
    ENG1["Engine<br/>src/engine"]
    ST[("localStorage<br/>Player ID + device token")]
    UI --> LS --> ENG1
    UI --> NS
    NS --- ST
  end

  subgraph CF["Cloudflare"]
    ASSETS["Static assets<br/>(dist/, SPA fallback)"]
    W["Worker<br/>src/server/worker/index.ts<br/>runs first for /api/*"]
    DIR[("DirectoryDO (one)<br/>players: tokenHash<br/>live codes, rate buckets<br/>results, leaderboard")]
    ROOM[("RoomDO (one per code)<br/>lobby, game state,<br/>timers, chat")]
    ENG2["Engine + bots<br/>(same code)"]
    W -->|"verify ID + token hash,<br/>rate limits"| DIR
    W -->|"WebSocket upgrade with<br/>x-verified-player only"| ROOM
    ROOM --> ENG2
    ROOM -->|"active game, results"| DIR
  end

  Phone -->|"HTTPS: app shell"| ASSETS
  NS -->|"POST /api/hello, /api/rooms<br/>GET /api/me, /api/leaderboard"| W
  NS <-->|"WSS /api/rooms/CODE/ws<br/>subprotocol auth.ID.token"| W
```

Key boundaries, each one checked in code:

- **Only `src/server/worker/` imports Cloudflare APIs** (`src/server/worker/env.ts`). The room and directory logic in
  `src/server/room/` and `src/server/directory/` is pure TypeScript with an injected clock, store and random source, so
  every server path is unit-tested without a runtime. `test/boundaries.test.ts` enforces the import rules between layers.
- **The server is authoritative.** The phone sends intents (`{ t: 'act', ... }`). The room finds the sender's seat from the
  socket, and the engine accepts only a move it generated itself (`applyMove` → `findLegalMove`).
- **Each seat gets its own view.** Hidden information (other hands, the draw pile, the RNG seed) never leaves the room;
  every outgoing message is filtered per seat (rule R-5.4).
- **The Directory never sees a device token**, only its SHA-256 hash. The Room never sees the token at all.

## Security design

| Control | How | Where |
|---|---|---|
| Identity without accounts | Each phone makes a 128-bit random device token (`crypto.getRandomValues`, 16 bytes) and a 4-digit Player ID. The server stores only `SHA-256(token)`. A confirmed ID is never reassigned to another token. | `src/app/profile.ts`, `src/shared/hash.ts`, `src/server/directory/identity.ts` |
| Hash comparison | The token-hash compare does not stop at the first differing character. | `identity.ts` `sameHash` |
| Token transport | HTTP calls send ID + token in the JSON body or `x-player-id` / `x-token` headers. The WebSocket sends them as a subprotocol (`auth.<id>.<token>`), so the token is never in a URL or server log. | `src/server/worker/index.ts` |
| Room binding | The Worker verifies the token with the Directory, then forwards only `x-verified-player` to the Room. The Room binds the socket to that ID and refuses a `hello` claiming another. | `index.ts`, `RoomDO.ts` `fetch`, `room.ts` hello |
| Server authority | The seat is the socket's player and is never taken from the message. Moves are re-derived from the engine's own legal-move list. Stale sequence numbers are ignored. | `room.ts` `gameMessage`, `src/engine/apply.ts` |
| Hidden information | Per-seat views and per-seat event batches. Test helper `hiddenScan.ts` runs on every outgoing message in room tests and fails on forbidden keys (`seed`, `botSeed`, `drawPile`, `token`, `tokenHash`, ...) or on any other seat's card ID. | `src/engine/view.ts`, `test/helpers/hiddenScan.ts` |
| Input validation | HTTP bodies are capped at 1,024 characters and must be JSON objects. Player IDs (`^#\d{4}$`), tokens (`^[0-9a-f]{32}$`), names (≤ 16) and colours are checked. WebSocket messages are capped at 8,192 bytes and every message type is checked against an exact key list. | `index.ts` `bodyOf`, `src/shared/protocol.ts` `parseClientMsg` |
| Rate limiting | Token buckets: 10 join tries/minute per device token **and** per IP (a refused try costs nothing on the other keys); 20 hellos/minute per IP; 3 lobbies/hour per player; chat 1/second, burst 5, 200 characters. Reconnecting to your own seat is not counted. | `src/server/directory/rateLimit.ts`, `directory.ts`, `src/server/room/chat.ts` |
| Lobby codes | 4 letters from a 24-letter alphabet (~330,000 codes), drawn with `crypto.getRandomValues` and rejection sampling (no modulo bias). There is no API that lists lobbies. | `src/server/directory/codes.ts` |
| Admin actions | Leaderboard admin calls need a valid token **and** a Player ID equal to a Worker secret (`ADMIN_PLAYER_ID`). If the secret is unset, every admin call is refused. Returns 401 for a bad token, 403 for a non-admin. | `index.ts`, `directory.ts` `admin` |
| Dev-only features | Near-end test starts, open hands and the `x-test-ip` override work only when `DEV_STARTS = "1"`, which is set only in local `.dev.vars`. The production room refuses open hands. | `devStarts.ts`, `room.ts`, `index.ts` |
| Privacy in logs | Errors log a short code only: no names, chat text or tokens. | `RoomDO.ts`, `src/app/identity.ts` |
| Indexing and caching | API responses send `x-robots-tag: noindex` and `cache-control: no-store`; static assets send `X-Robots-Tag: noindex`. | `index.ts` `json`, `public/_headers` |
| Failure handling | A room that fails to start frees its code and restores the player's previous game record. Alarm jobs run in a transaction and roll back on a throw. | `index.ts` (`cancelCreate`), `room.ts` |

## Threat model

Assets: device tokens, hidden game state (hands, draw order, seed), game integrity, leaderboard integrity, service
availability, and players' display names.

| # | Threat (STRIDE) | Example attack | Mitigation in the code | Test evidence |
|---|---|---|---|---|
| T1 | Spoofing | Join or act as another player by sending their Player ID | Every call checks ID + token hash; a confirmed ID is never reassigned; the room socket is bound to the verified ID | `server-identity.test.ts`, `server-directory.test.ts`, `server-worker-carryovers.test.ts` |
| T2 | Spoofing | Steal a token from a URL, a referrer or server logs | Token never in URLs (WebSocket subprotocol); logs carry codes only; server stores only the hash | `net-socket.test.ts`, `server-worker-routes.test.ts` |
| T3 | Tampering | Send an illegal move, act on another seat's turn, or replay an old action | Seat comes from the socket; engine re-derives the move from its own legal list; stale `seq` ignored | `server-game.test.ts`, `boundary.test.ts`, `final-review.test.ts` |
| T4 | Tampering | Malformed or oversized JSON to crash a room | 1 KB HTTP / 8 KB WS caps, exact-key schema checks, room errors caught and rolled back | `server-protocol.test.ts`, `server-room.test.ts` |
| T5 | Information disclosure | Read other players' cards, the draw pile or the RNG seed off the wire | Per-seat views; hidden-info scan on every outgoing message in room tests; bot search data stays in the room | `visibility.test.ts`, `server-bots-secrets.test.ts`, `hiddenScan.ts` |
| T6 | Information disclosure | Predict the shuffle from the seed | Seed drawn server-side with `crypto.getRandomValues`, never sent (`seed`, `botSeed`, `draws` are forbidden keys) | `hiddenScan.ts`, `server-game.test.ts` |
| T7 | Denial of service | Guess lobby codes to break into games | ~330k codes, few live at once, 10 tries/minute per token and per IP, no lobby listing | `server-codes.test.ts`, `server-directory.test.ts` |
| T8 | Denial of service | Flood chat or messages | Chat bucket (1/s, burst 5, dropped silently), message size cap | `server-chat.test.ts` |
| T9 | Elevation of privilege | Call leaderboard admin routes | Token check, then ID compared with a server secret; unset secret refuses all | `server-lb-admin.test.ts` |
| T10 | Elevation of privilege | Turn on dev features (open hands, near-end starts) in production | Gated on a dev-only variable; production room refuses open hands | `server-lobby.test.ts` |
| T11 | Tampering (stored XSS) | Put HTML or script in a name or chat message | Length caps; React renders names and chat as text. `dangerouslySetInnerHTML` is used only for the app's own static card and board art, never for user text | `server-chat.test.ts`, `server-protocol.test.ts` |
| T12 | Repudiation | Dispute what happened in a game | Append-only move log per game (`seq`, seat, action, events), one result record per game ID | `server-results.test.ts`, `server-persist.test.ts` |

## Review findings and fixes

Every phase of the build ended with a review by a fresh AI reviewer that had no build context (see
[AI-assisted build](#ai-assisted-build)). Findings were fixed test-first in new commits or filed with a reason in
`docs/plans/later.md`. A selection, each checked against the current code:

| Finding | Severity | Problem | Fix (where) |
|---|---|---|---|
| R3 finding 3 | Security | `POST /api/hello` had no rate limit, so anyone could create Player IDs without limit | 20 hellos/minute per IP, checked before anything is read or written (`rateLimit.ts` `HELLO_LIMIT`, `directory.ts` `hello`) |
| R1 carry-over | Security | A socket could `hello` as a different Player ID than the one the Worker verified | The Room binds the verified ID to the socket and refuses any other (`room.ts`, "a hello claiming another is refused") |
| R3 finding 5 | Integrity | If a new room failed to start, the player's "active game" still pointed at the dead code | `cancelCreate` frees the code and restores the previous record (`index.ts`, `directory.ts`) |
| R4 finding 1 | Integrity | A finished room re-sends its result on wake and at its 30-day purge, which could re-add cleared test results | Results that a clear removed, or that ended before it, are skipped for good (`lbTestClear.ts`, `results.ts`) |
| F3 | Low (hidden info) | `botSeed` was not a forbidden key in the hidden-information scan | Added to `FORBIDDEN_KEYS` (`test/helpers/hiddenScan.ts`) |
| F2 | Medium (availability) | One alarm could run up to 100 due bot decisions back to back, risking the CPU limit at the higher bot levels | At most one bot decision per alarm, then re-arm (`room.ts`, "F2") |
| F1 | Medium (availability) | Offline, a refused bot choice was dropped and the game froze with the turn timer off | Same fallback as the server: timeout if on, else first legal move, else burn the first card (`session.ts` `runBot`) |
| F4 | Low | A damaged save with bot seats but no `botSeed` schedules no bot turns | Filed: not reachable from any build (`later.md`) |

The full review tables are in `docs/plans/bot-levels.md` (Task 1.1) and `docs/plans/later.md`.

## Code walkthrough

**1. WebSocket authentication at the edge** (`src/server/worker/index.ts`). Browsers cannot set headers on a WebSocket,
so the token rides in the subprotocol list. Only the verified ID is passed on to the Room:

```ts
// `Sec-WebSocket-Protocol: tock1, auth.<playerId>.<token>`: a browser WebSocket cannot send headers, and the token stays out of the URL.
const offered = (request.headers.get('sec-websocket-protocol') ?? '').split(',').map((s) => s.trim());
const auth = /^auth\.(#\d{4})\.([0-9a-f]{32})$/.exec(offered.find((s) => s.startsWith('auth.')) ?? '');
if (!auth) return refusedSocket('badToken');
const playerId = auth[1]!;
const checked = await dir.checkJoin({ code: ws[1]!, playerId, tokenHash: await hashToken(auth[2]!), ip });
if (!checked.ok) return refusedSocket(checked.error);
// To the Room, without the token: only the verified ID travels on.
const forward = new Request(request.url, { headers: { upgrade: 'websocket', 'x-verified-player': playerId } });
return env.ROOM.get(env.ROOM.idFromName(checked.code)).fetch(forward);
```

**2. Identity: hashes only, and a confirmed ID is never handed over** (`src/server/directory/identity.ts`):

```ts
/** A hash compare that doesn't stop at the first difference. */
function sameHash(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
...
  if (mine && sameHash(mine.tokenHash, req.tokenHash)) { /* same phone: confirm again */ }
  if (mine && req.confirmed) return { res: { ok: false, error: 'badToken' }, put: null };
```

**3. Rate limits that fail closed across keys** (`src/server/directory/rateLimit.ts`). A join attempt must pass both the
token's and the IP's bucket. Nothing is spent unless all pass:

```ts
export function takeAll(buckets: ReadonlyMap<string, Bucket>, keys: readonly string[], now: number, limit: Limit): { ok: boolean; put: [string, Bucket][] } {
  const next = keys.map((k) => [k, take(buckets.get(k) ?? null, now, limit.perMs, limit.burst)] as const);
  if (next.some(([, r]) => !r.ok)) return { ok: false, put: [] };
  return { ok: true, put: next.map(([k, r]) => [k, r.b]) };
}
```

**4. Unbiased lobby codes** (`src/server/directory/codes.ts`):

```ts
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LIMIT = Math.floor(2 ** 32 / CODE_ALPHABET.length) * CODE_ALPHABET.length; // redraw above this: no modulo bias
...
    let r = random();
    while (r >= LIMIT) r = random();
    return CODE_ALPHABET[r % CODE_ALPHABET.length]!;
```

**5. Strict message parsing** (`src/shared/protocol.ts`). Size is checked before parsing, then every message type must
have exactly its own keys:

```ts
export function parseClientMsg(raw: string): ClientMsg | null {
  // A string of N chars is at least N bytes, so a long one is refused before it is measured or parsed.
  if (typeof raw !== 'string' || raw.length > MAX_MSG_BYTES || new TextEncoder().encode(raw).length > MAX_MSG_BYTES) return null;
  ...
    case 'lobby.mode':
      return exact(m, ['t', 'mode']) && isMode(m.mode) ? (m as ClientMsg) : null;
```

**6. The engine never trusts the client's move object** (`src/engine/apply.ts`):

```ts
export function applyMove(s: State, seat: number, requested: Move, rng: Rng): Result {
  // Use the engine's own listed move from here on, never the caller's object.
  const move = findLegalMove(s, seat, requested);
  if (!move) return { ok: false, reason: 'not a legal move' };
```

**7. Hidden-information scan in every room test** (`test/helpers/hiddenScan.ts`):

```ts
/** §5.2: keys that never appear anywhere in an outgoing message. */
export const FORBIDDEN_KEYS = ['seed', 'botSeed', 'draws', 'drawPile', 'foldedPile', 'passes', 'passTimedOut', 'deck', 'cards', 'votes', 'token', 'tokenHash'];
```

The scan also builds the set of every card ID the addressed seat must not know (other hands unless open hands is on, the
draw pile and the folded pile) and fails the test if any appears anywhere in the message.

## Testing

```sh
npm ci
npm run typecheck   # tsc for the app and, separately, for the Worker
npm test            # vitest run
npm run leak-check  # this showcase's leak check (needs a private denylist; see below)
```

Results in this repo: typecheck clean; **201 test files, 1,854 passed, 16 skipped**. Fifteen of the skips compare the
code with the private design export (HTML/PNG frames, tokens, icons), which is not published here; they skip themselves
when `docs/design/` is absent (`test/helpers/designExport.ts`). One skip is in the original suite.

How the suite is built:

- **Test-first for rules and server logic.** Test names start with the rule or spec ID they prove (e.g.
  `R-6.4.2: ...`, `§10.4: ...`).
- **No full games.** Tests reach the state under test with a scenario builder, seeded deals, stored positions and capped
  turns (`test/helpers/`), so the suite runs in about a minute and a half.
- **Deterministic.** Seeded RNG, injected clocks (`fakeClock.ts`), fake sockets and a fake server (`fakeServer.ts`).
- **Security-relevant suites:** `server-identity`, `server-directory`, `server-codes`, `server-protocol`,
  `server-worker-routes`, `server-lb-admin`, `server-bots-secrets`, `visibility`, `boundaries`.
- **Integration tests** in `scripts/integration/` run against a local `wrangler dev` server (`vitest.integration.config.ts`).
  They were not run for this showcase.

### Leak check

`scripts/leak-check.mjs` scans every file that would be committed: text lines, file and folder names, image metadata
(PNG text and EXIF chunks, JPEG EXIF/XMP/IPTC/comments, WebP EXIF/XMP, GIF comments), plus a byte scan of every binary.

- **Generic rules** are committed and hold no real values: any `*.workers.dev` or `*.pages.dev` host, e-mail addresses
  (with a short allow-list for third-party licence and package notices), Cloudflare account IDs in API paths, API tokens,
  user-profile paths, and files that must never be here (`.dev.vars`, `.env*`, agent notes, design handoffs and exports,
  real score files, Wrangler state).
- **A private denylist** of real values lives outside the repo and is never committed. Findings name the denylist line
  number, not the value, so the output is safe to share. Without a denylist the script exits 2, so a partial run can
  never pass as a full one.
- Before the first commit it was shown to catch planted leaks (a denylisted value in a file, a denylisted value in a
  filename, a generic `workers.dev` host, and a PNG with a `tEXt` metadata chunk), and the plants were removed.

## Detection notes (planned, not built)

> **Status: planned only. None of this is implemented.** Today the server logs only short error codes (no names, chat or
> tokens), and there is no alerting.

How I would add security monitoring, using the events the code already distinguishes:

| Planned event | Source in code | Planned use |
|---|---|---|
| `auth.bad_token` (Player ID, IP, route) | `verify` returns false in `directory.ts` | Alert on many bad tokens for one Player ID (token guessing) or from one IP across many IDs |
| `ratelimit.hit` (bucket key type, IP) | `spend` returns false | Baseline per IP; alert on sustained join-limit hits (code guessing) |
| `identity.new_id` (IP) | `hello` creates a record | Alert on new-ID bursts per IP or overall (identity flooding) |
| `admin.call` (op, Player ID, result) | `admin` in `directory.ts` | Audit trail; alert on any `notAdmin` or `badToken` result |
| `room.refused` (reason) | `refuse` in `room.ts` | Spot a socket claiming a different ID than the verified one |
| `ws.bad_message` | `parseClientMsg` returns null | Count malformed traffic per room |

Pipeline idea: structured JSON logs from the Worker → Workers Logs / Logpush → a SIEM. Detections written as queries
with thresholds tuned from a baseline week, each with a short runbook (what to check, how to block an IP, how to rotate
the admin secret).

## AI-assisted build

This project was built with Claude Code (Anthropic's coding agent) under my direction. My role: I owned the rulebook and
every rule change, wrote and approved specs and plans, chose the stack, set the security requirements, made design
decisions, and tested on real devices. The agent wrote most of the code and tests to those specs, test-first, one commit
per task.

The process, visible in `docs/specs/` and `docs/plans/`:

1. A written spec per feature, approved before any build (`docs/specs/*.md`).
2. A plan of small tasks with explicit checkpoints (`docs/plans/*.md`).
3. Tests first, typecheck and full suite green before every commit.
4. At each checkpoint, a **fresh reviewer agent with no build context** reviewed the diff against the spec. Findings were
   fixed in new commits or filed with a reason ([Review findings and fixes](#review-findings-and-fixes)).

This showcase itself (curation, scrubbing, leak check, screenshots and README) was also prepared with Claude Code, and
then checked by a fresh agent that tried to locate the live game from this folder alone.

## Limits

- **iPhone only.** The layout targets one iPhone 16 portrait frame; desktop and Android are out of scope.
- **The Regal theme is built but not device-verified.** All eleven Regal plan tasks are in the code and tests, but its
  on-device checklist (117 states) has not been ticked, and `docs/plans/regal-plan.md` still shows its original
  unticked task list. Known Phase 5 polish items are listed in `docs/plans/later.md`.
- **Design export not included.** `DESIGN.md`, `PRODUCT.md` and some specs refer to `docs/design/`, which is not in this
  showcase; 15 tests that compare against it are skipped.
- **Not independently tested.** The security controls are covered by unit tests and AI code review; there has been no
  external penetration test. It is a hobby project for one closed group of players.
- **No CI here.** Commands above are run locally; the integration tests need a local Workers runtime.
- **Docs are working notes.** Plans and specs record decisions as they were made; some sections are superseded by later
  ones.

## Showcase curation

Copied from the private repository's `main` branch (committed files only), with:

- **Excluded:** git history, environment files, agent instruction files, editor/tool configuration, the design export
  and design handoffs, the real legacy-score file, and on-device check logs that recorded deployment details.
- **Replaced:** the deployment address, Worker names and repository name → placeholders (`<worker>.<subdomain>.workers.dev`,
  `your-worker-name`); people's names → demo names (Ari, Blake, Kim, Kit, Remy); the real pre-app scores → made-up demo
  scores (`docs/data/demo-scores.md`), with the tests and spec tables that depend on them recomputed; one deployment
  version ID → `<deploy-id>`.
- **Checked:** every Player ID literal in the source is a synthetic fixture (most are derived from seeded random values in
  tests); real Player IDs exist only in the live service.
