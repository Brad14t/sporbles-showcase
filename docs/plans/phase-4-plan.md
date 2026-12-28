# Phase 4 Implementation Plan — Online multiplayer

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task (**native build**, chosen by Blake). Stop at each 🔍 checkpoint for a fresh reviewer on **Opus**. Steps use checkbox (`- [ ]`) syntax.

**Goal:** 3–8 people, each on their own iPhone, play one game together over the internet; the server runs the engine and is the only holder of hidden information.

**Architecture:**
- One Worker deploy: static app + `/api/*`. A **Directory DO** (one instance: identity, codes, rate limits, active-game index, result records) and a **Room DO** per code (lobby → colour fight → game → over), both SQLite-backed (spec §2.4).
- All server logic is **pure TS** in `src/server/room/` and `src/server/directory/`, driven by an injected clock, store, socket hub and randomness, tested with plain Vitest. `src/server/worker/` is the only code that imports Cloudflare APIs.
- On the phone, `NetworkSession` implements the same `GameSession` interface as `LocalSession`, so screens 09–20 run unchanged.

**Tech stack:** TypeScript strict (7.0.2), Vitest 5.1.0, React 19, Cloudflare Workers + Durable Objects (Wrangler), Node's built-in `WebSocket` for integration scripts.

**Spec:** `docs/specs/phase-4-online.md` (Approved, 2026-12-05). **Rulebook:** `docs/RULES.md` **v1.3** (R-3.4, C-188–C-190; the spec header still says v1.2). **Design:** `docs/design/DESIGN-SPEC.md` §6.B, §6.E, §6.F.

**Status:** ✅ **Phase 4 complete** (Blake, 2026-12-08; iPhone checks in `phase-4-iphone-checks.md` all passed). Originally approved (Blake, 2026-12-05), with his decisions: Review Focus 5 = spec Q19; wrangler stays 4.170.0; Workers Paid OK if Step 0 confirms (stop and tell Blake); Task 0.1 fallback = spec Q20, tried before Paid.

## Global Constraints
- **Rules:** never change, add or reinterpret a rule. If a question isn't answered by RULES.md v1.3 or the spec, **stop and ask Blake**.
- **No full games** in any test, check or review (CLAUDE.md). Reach states with `scenario()` (`test/helpers/scenario.ts`), `nearEnd()` (`test/helpers/shortRuns.ts`), the Task 0.1 fixtures, or a capped action count (≤ 20 actions per seat).
- **Tests:**
  - Titles start with the rule ID (`R-x.x` / `C-xxx`), or `§n` of the spec / `Qn` where no rule applies, before the first `: `. Rule IDs also go in code comments.
  - Test files at the **top level of `test/`** (the coverage gate is non-recursive). Names: `server-*.test.ts` (room/directory core), `net-*.test.ts` (client network), `ui-*.test.ts`, `session-*.test.ts`.
  - Every room test uses `roomRig()` (Task 2.2), which **scans every outgoing message** for hidden data (§10.2 "Hidden info"). A test may not turn the scan off.
- **Test cycle for every task:** write the failing tests → run them, see them fail for the expected reason → implement → `npm test` and `npm run typecheck` both green → commit with the task's exact message (no Co-Authored-By line).
- **Git:** `main` only, remote `<owner>/<private-repo>`. Never amend, rebase or force-push a pushed commit. Push after each step's last task and at each 🔍.
- **Packages:** only §Packages, exact versions, `--save-exact`, in the task its row names. Anything else needs a new approval.
- **Engine unchanged:** no edit under `src/engine/`, except the Q20 addendum if Task 0.1 triggers it and Blake approves its spec. No `Math.random` in `src/engine`, `src/session`, `src/server`, `src/shared`. Server randomness = `crypto.getRandomValues` in the Worker adapter only, injected as `random(): number` (uint32).
- **Boundaries** (`test/boundaries.test.ts` grows in Task 2.1):
  - `src/server/room`, `src/server/directory`, `src/shared` import no `cloudflare:*`, no `src/ui`, no `src/app`.
  - `src/server/**` imports nothing from `src/ui` or `src/app`; `src/ui` imports nothing from `src/server`.
  - Client code reaches server types only through `src/shared/`.
- **Optional fields** are `null`, never `undefined` (Phase 3 rule), in protocol messages and stored records too.
- **Privacy (spec §9):** no chat text, names or tokens in logs; errors log code, seq and Player ID only. Never send another player's token or hash.
- **Limits (spec values):** code alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ`, 4 letters (Q6); IDs `#0000`–`#9999`, refuse new IDs past 9,000 (§3); incoming message ≤ 8 KB; join ≤ 10/min per token and per IP; lobbies ≤ 3/hour per device; chat ≤ 200 chars, 1/s burst 5, last 5 kept (Q15); turn timer 10 s – 10 min (Q11); colour fight auto-draw 15 s (C-188), auto-pick 20 s (C-189); presence grace 10 s (Q9); host handoff 2 min offline (Q7); empty lobby closes 8 min; abandoned after 30 min with nobody online (C-190, Q10); finished-game logs 30 days, results forever (Q13); timer cap = `animationBudget + 2 s`, ≤ 20 s (§6.2); collusion 20 s (`VOTE_MS`).
- **Dev-only server features** (near-end start, open table) are refused unless the Worker env has `DEV_STARTS = "1"` (set only in `.dev.vars`, never in `wrangler.jsonc`). Such games are `dev: true` and never recorded.
- **Ask first:** before deleting files, creating Cloudflare resources other than the two DO classes in this repo's Worker (Task 0.1's bench Worker counts — ask), changing the Cloudflare plan, or running anything outside this folder.

## Review Focus
1. **The worst-case 7 sends 6,946 split moves to one phone.** The batch must stay under the WebSocket message limit (1 MiB on Workers) and parse quickly on an iPhone. Task 0.1 records its size; test in Task 5.2: `R-6.4.4: the batch to the seat holding the worst-case 7 is under 1 MiB`. If it isn't, stop and ask (the fix is a protocol choice).
2. **One player, two sockets** (Safari + app, or a reconnect racing the old socket). The newest socket owns the seat; the old one is closed and gets nothing more. Test in Task 7.2: `C-166: a second socket for the same player replaces the first, which receives no further messages`.
3. **A human act racing the timeout alarm.** Whichever lands first wins; the other is refused as stale and nothing double-applies. Test in Task 6.2: `C-163: an act carrying the pre-timeout seq after the timeout fired is refused stale and the hand is unchanged`.
4. **A long game outgrowing one storage value** (DO values are capped at 2 MB). The log is stored one entry per key. Test in Task 7.4: `§7.4: with 2,000 synthetic log entries every stored value is under 128 KiB and the snapshot round-trips`.
5. **A player leaves mid colour fight.** Decided (spec Q19): the fight is cancelled, everyone returns to the lobby, and the mode clears if it no longer fits (§4.4). Test in Task 4.3: `R-2.3: a player leaving mid-fight cancels it; the lobby returns with the mode cleared if the count no longer fits (R-3.1)`.

## Packages (approved by Blake, 2026-12-05; none installed yet)
| Package | Exact version | Kind | Why | Installed in |
|---|---|---|---|---|
| `wrangler` | `4.170.0` | devDependency | Local dev, deploy, bench (Q4; already used via `npx`, same version as Workers Builds). 4.171.0 is out; stays on 4.170.0 unless you say otherwise. | Task 0.1 |
| `@cloudflare/workers-types` | `5.20261203.1` | devDependency | Types for `src/server/worker/` only (Q4). Satisfies wrangler 4.170.0's peer `^5.20261129.1`. | Task 0.1 |

**Not used:** Colyseus, Socket.IO, `@cloudflare/vitest-pool-workers`, any `ws` package (Node ≥ 22.12 has `WebSocket`). Versions checked against npm on 2026-12-05.

## Order of work
| Step | Tasks | Ends with |
|---|---|---|
| 0 Measure | 0.1 Q2 CPU bench · 0.1b Q20 fallback (if needed) · 0.2 Q5 Safari landing + iPhone check | go / Workers Paid decision; Q5 verified |
| 1 Interface | 1.1 `GameSession` async (Q18) | one commit, Phase 3 green |
| 2 Room core | 2.1 shared protocol + boundaries · 2.2 room scaffold, jobs, rig, hidden scan | pure core skeleton |
| 3 Identity | 3.1 Directory identity · 3.2 phone identity | |
| 4 Lobby | 4.1 codes, create/join, rate limits · 4.2 lobby reducer · 4.3 colour fight | **🔍 R1** |
| 5 Game | 5.1 shared game core · 5.2 room game + hidden scan in play | |
| 6 Timer | 6.1 animation budget · 6.2 server timer | **🔍 R2** |
| 7 Disconnect | 7.1 presence + host handoff · 7.2 rejoin snapshot · 7.3 abandoned · 7.4 persistence + migrations · 7.5 protocol version | |
| 8 Social | 8.1 chat · 8.2 collusion | |
| 9 Live | 9.1 Worker adapters + local integration · 9.2 NetworkSession · 9.3 connection + 19 · 9.4 lobby screens live · 9.5 board online, Rejoin box | |
| 10 Results | 10.1 result records + directory · 10.2 rematch · 10.3 near-end integration, coverage gate, iPhone checks, deploy | **🔍 R3** |

---

## Step 0 — Measure first

### Task 0.1: Worst-case 7 CPU time on Workers Free (Q2)
**Files:** `test/server-bench-fixture.test.ts`, `test/fixtures/worst-seven.json`, `scripts/bench-worker/index.ts`, `scripts/bench-worker/wrangler.jsonc`, `docs/plans/phase-4-step0-results.md`, `package.json` (packages)
**Interfaces — Produces:**
```ts
// test/fixtures/worst-seven.json: { settings: Settings; seed: number; draws: number; seat: number; state: State }
// scripts/bench-worker: GET /bench?n=5 → { legalMs: number[]; perActionMs: number[]; rehydrateMs: number[]; splits: number; batchBytes: number }
```
- [ ] Ask Blake, then install the two §Packages rows (`npm i -D --save-exact wrangler@4.170.0 @cloudflare/workers-types@5.20261203.1`).
- [ ] Fixture generator without a new package (no `tsx`): `test/server-bench-fixture.test.ts`. With `BENCH_FIXTURE=1` it replays `WORST_SEVEN` (`reachCase`, 103 actions, not a full game) and writes `test/fixtures/worst-seven.json`; normally it only asserts the committed fixture gives 6,946 `split7` moves from `listLegalMoves(state, seat)`. Title: `R-10.7: the worst-case 7 fixture has 6,946 splits`.
- [ ] Bench worker (separate Worker name `bench-worker`, `workers_dev: true`, Free plan) times, median of 5, with `Date.now()`-free `performance.now()`:
  - `legalMs`: `listLegalMoves(state, seat)`.
  - `perActionMs`: the full per-action server path for the action **before** the 7: apply one move, `viewFor` + `eventsFor` for every seat, `listLegalMoves` for the next actor, `JSON.stringify` of the state and all batches.
  - `rehydrateMs`: `JSON.parse` of the stored snapshot + rng rewind of `draws` calls (what a woken DO does).
  - `batchBytes`: UTF-8 size of the actor's batch JSON (Review Focus 1).
- [ ] The same timing code runs locally under Vitest for a desktop reference number.
- [ ] Deploy the bench (`npx wrangler deploy -c scripts/bench-worker/wrangler.jsonc`), call it 20 times, read **CPU time** p50/p99 from the dashboard (Workers → bench-worker → Metrics → CPU time); also check for `exceededCpu` outcomes in `npx wrangler tail bench-worker`.
- [ ] Record in `docs/plans/phase-4-step0-results.md`: desktop numbers, Worker CPU p50/p99, outcome counts, `batchBytes`.
- [ ] **Decision:** p99 CPU < 10 ms for `perActionMs` and `rehydrateMs`, and `batchBytes` < 1 MiB → stay on Free, skip Task 0.1b. Otherwise → Task 0.1b first. (Reference: the Phase 3 bench measured the 7 *picker* at 35.7 ms on desktop.)
- [ ] After recording, ask Blake before deleting the `bench-worker` Worker; `scripts/bench-worker/` stays in the repo.
- **Done:** results file committed with numbers and the decision; fixture test green.
- **Commit:** `Step 0: worst-case 7 CPU bench on Workers (Q2)`

### Task 0.1b (only if 0.1 is over a limit): client-side legal moves fallback (spec Q20)
- [ ] Write `docs/specs/engine-seatview-moves.md`: `listLegalMoves` from a `SeatView` (own hand + public board) and `validateMove(state, seat, move): { ok: true } | { ok: false; reason }` that checks one move without listing all; tests proving both agree with today's `listLegalMoves` on scenario states and the worst-case-7 fixture (R-6.4.4, R-10.7). **Stop for Blake's approval.**
- [ ] Build it test-first; the protocol drops `legalMoves` from `Batch`/`Snapshot` (phones compute them; Tasks 2.1, 5.2, 9.2 adjust; `listLegalMoves`/`turnStatus` server calls become `validateMove` + the view-based versions).
- [ ] Re-run the Task 0.1 bench with the new per-action path; record it. Still over → **stop and tell Blake** to switch to Workers Paid ($5/month, Q2); add `"limits": { "cpu_ms": 1000 }` to `wrangler.jsonc` in Task 9.1.
- **Commits:** `Spec: SeatView legal moves and validateMove (Q20)`, then `Engine addendum: SeatView legal moves and validateMove (Q20)`, then `Step 0: re-measure with client-side legal moves (Q20)`

### Task 0.2: SMS invite → Safari landing page (Q5)
**Files:** `src/ui/logic/joinLanding.ts`, `src/ui/screens/02b-join-landing/JoinLanding.tsx` (+ `.css`), `src/app/router.ts`, `src/ui/logic/invite.ts`, `test/ui-join-landing.test.ts`, `docs/plans/phase-4-iphone-checks.md`
**Interfaces — Produces:**
```ts
export type LandingMode = 'safari' | 'app';
export function joinLanding(path: string, standalone: boolean): { code: string; mode: LandingMode } | null; // /join/KQWZ → code; any letters, uppercased (Q6)
export function inviteSms(code: string, origin: string): string; // 'sms:&body=' + encodeURIComponent(text + ' ' + origin + '/join/' + code)
```
- [ ] Tests: `§4.3 Q5: /join/kqwz in Safari gives the landing with code KQWZ`, `§4.3: /join/KQWZ in the installed app routes to join (app mode)`, `Q6: a code with I or O is still accepted and uppercased`, `§4.3: /join/ with no code gives null (main menu)`, `§6.B.2: the invite link is sms: with the encoded text and https://<host>/join/CODE`.
- [ ] Landing screen: code in large letters, **Copy code** (`navigator.clipboard.writeText`), "Open Sporbles from your Home Screen and tap Join a game.", and the Add to Home Screen steps (reuse Phase 3's install copy). In the app, `/join/CODE` shows a "join coming online soon" stub until Task 9.4. `standalone` = `navigator.standalone === true || matchMedia('(display-mode: standalone)').matches`. Shown in an iPhone 16 frame in the gallery.
- [ ] Deploy (static only, current Worker). **Real iPhone check** (write steps into `phase-4-iphone-checks.md` §Q5): text yourself a `/join/TEST` link → tap in Messages → Safari opens the landing (not the app) → Copy code works → open the home-screen app. Also note whether iOS ever offers to open the installed app. If anything differs from §4.3, **stop and ask Blake**.
- **Done:** tests green; checklist row Q5 marked pass with iOS version and date.
- **Commit:** `Step 0: Safari join landing page for SMS invites (Q5)`

---

## Step 1 — Interface

### Task 1.1: `GameSession` becomes async (Q18)
**Files:** `src/session/local/types.ts`, `src/session/local/session.ts`, `src/ui/screens/09-game-board/GameBoard.tsx`, `src/ui/screens/17-collusion/*`, `test/helpers/sessionDriver.ts`, `test/session-async.test.ts`
**Interfaces — Produces** (in `src/session/local/types.ts`, re-exported for the UI):
```ts
export type Presence = 'online' | 'offline';
export type Connection = 'connected' | 'reconnecting' | 'unreachable';
export type CollusionShown =
  | { kind: 'open'; starter: number; accused: number[]; deadline: number }
  | { kind: 'passed'; accused: number[] }
  | { kind: 'closed' };
export interface GameSession {           // the old LocalSession interface, plus:
  act(seat: number, action: SessionAction): Promise<ActResult>;
  startCollusion(seat: number, accused: number[]): Promise<{ ok: boolean; outcome: 'passed' | 'failed' | null }>;
  vote(seat: number, yes: boolean): Promise<void>;
  onCollusion(fn: (c: CollusionShown) => void): () => void;
  presence(seat: number): Presence;
  onConnection(fn: (c: Connection) => void): () => void;
}
export interface LocalSession extends GameSession {
  /** Sync path for bots, timers and test drivers; the UI never calls it. */
  actNow(seat: number, action: SessionAction): ActResult;
}
```
- [ ] Tests: `Q18: act resolves with the same ActResult actNow returns for the same action`, `R-6.4.4: a refused act resolves ok:false and the view is unchanged`, `Q18: LocalSession presence is always online and onConnection never fires`, `C-182: startCollusion resolves with the Phase 3 outcome`.
- [ ] `act = (s, a) => Promise.resolve(actNow(s, a))`; bots and `checkDeadlines` call `actNow`. UI imports `GameSession` only; the board's `queue.tap` awaits `act`. Test drivers switch to `actNow` (no test becomes async except the new ones).
- **Done:** every Phase 3 test still passes unchanged in meaning; `GameBoard` compiles against `GameSession`.
- **Commit:** `Q18: GameSession.act and startCollusion become async; LocalSession keeps actNow`

---

## Step 2 — Server room core (pure TS)

### Task 2.1: Shared protocol and boundaries
**Files:** `src/shared/protocol.ts`, `src/shared/results.ts`, `test/server-protocol.test.ts`, `test/boundaries.test.ts`
**Interfaces — Produces:**
```ts
export const PROTOCOL_VERSION = 1; export const MAX_MSG_BYTES = 8192;
export type JoinError = 'unknown' | 'full' | 'started' | 'closed' | 'rateLimited' | 'badToken' | 'otherGame';
export interface LobbyRules { teammateControl: boolean; homeLock: boolean; openHands: boolean; turnTimerSeconds: number | null }
export interface LobbySeat { seat: number; playerId: string; name: string; color: Color; online: boolean }
export interface LobbyView { code: string; host: string; seats: LobbySeat[]; mode: Mode | null; rules: LobbyRules; phase: 'lobby' | 'fight' | 'starting' }
export interface FightView { fights: { color: Color; shown: { playerId: string; rank: number | null }[][]; keeper: string | null }[];
  picking: string | null; pickDeadline: number | null; drawDeadline: number | null; taken: Color[] }
export type ClientMsg =
  | { t: 'hello'; v: number; playerId: string; token: string; name: string; lastSeq: number | null }
  | { t: 'lobby.mode'; mode: Mode } | { t: 'lobby.rules'; rules: LobbyRules } | { t: 'lobby.swap'; a: number; b: number }
  | { t: 'lobby.color'; color: Color } | { t: 'lobby.leave' } | { t: 'lobby.start' }
  | { t: 'fight.draw' } | { t: 'fight.pick'; color: Color }
  | { t: 'act'; id: string; seq: number; action: SessionAction } | { t: 'idle'; seq: number }
  | { t: 'chat'; text: string } | { t: 'collusion.start'; accused: number[] } | { t: 'collusion.vote'; yes: boolean }
  | { t: 'rematch' };
export interface Batch { seq: number; seat: number; action: LoggedAction; events: GameEvent[]; view: SeatView;
  legalMoves: Move[]; status: TurnStatus; deadline: number | null; serverNow: number }
export interface Snapshot extends Omit<Batch, 'seat' | 'action' | 'events'> { you: number; history: MoveLogEntry[]; seats: SeatInfo[];
  presence: Presence[]; chat: ChatMessage[]; collusion: CollusionShown | null; collusionUsed: boolean; meta: GameMeta; code: string }
export type ServerMsg =
  | { t: 'joinError'; error: JoinError } | { t: 'updateRequired' }
  | { t: 'lobby'; lobby: LobbyView; you: string } | { t: 'fight'; fight: FightView }
  | { t: 'snapshot'; snap: Snapshot } | { t: 'batch'; batch: Batch } | { t: 'actResult'; id: string; result: ActResult }
  | { t: 'deadline'; seat: number; at: number | null; serverNow: number } | { t: 'presence'; seat: number; online: boolean }
  | { t: 'chat'; m: ChatMessage } | { t: 'collusion'; c: CollusionShown }
  | { t: 'ended'; reason: 'abandoned' | 'over'; code: string } | { t: 'rematch'; code: string };
export function parseClientMsg(raw: string): ClientMsg | null; // null if > MAX_MSG_BYTES, not JSON, or wrong shape
// results.ts — spec §1 shape, verbatim:
export interface ResultRecord { gameId: string; endedAt: number; mode: Mode; playerCount: number;
  players: { playerId: string; name: string; seat: number; team: number | null; color: Color; won: boolean; home: number; kills: number; eliminations: number; deaths: number }[] }
```
- [ ] Tests: `§9: a message over 8 KB is refused`, `§9: every ClientMsg kind parses; an unknown t, extra seat field or wrong type is null`, `§5.1: act needs a string id ≤ 64 chars and an integer seq`, `§8.1: chat text over 200 chars is refused (Q15)`. Boundaries: `§2.4: src/server/room, src/server/directory and src/shared import no cloudflare: module, src/ui or src/app`, `§2.4: src/ui imports nothing from src/server`.
- **Commit:** `Phase 4: shared protocol types and boundary checks`

### Task 2.2: Room scaffold, job queue, test rig and hidden-info scan
**Files:** `src/server/room/deps.ts`, `src/server/room/jobs.ts`, `src/server/room/room.ts`, `test/helpers/roomRig.ts`, `test/helpers/hiddenScan.ts`, `test/server-jobs.test.ts`, `test/server-room.test.ts`
**Interfaces — Produces:**
```ts
// deps.ts
export interface RoomStore { get<T>(key: string): T | null; put(key: string, value: unknown): void; delete(key: string): void;
  list(prefix: string): string[]; transaction(fn: () => void): void; setAlarm(at: number | null): void }
export interface SocketHub { send(socketId: string, msg: ServerMsg): void; close(socketId: string): void;
  sockets(): { id: string; playerId: string | null }[]; bind(socketId: string, playerId: string): void }
export interface DirectoryPort { setActive(playerId: string, game: { code: string; mode: Mode | null } | null): void;
  freeCode(code: string): void; recordResult(r: ResultRecord, names: { playerId: string; name: string }[]): void }
export interface RoomDeps { clock: { now(): number }; store: RoomStore; hub: SocketHub; random(): number; directory: DirectoryPort; dev: boolean }
// jobs.ts — one DO alarm multiplexes every timer (§6.1)
export type Job =
  | { kind: 'turnStart'; key: string; seat: number } | { kind: 'turnEnd'; key: string; seat: number }
  | { kind: 'collusion' } | { kind: 'lobbyClose' } | { kind: 'hostHandoff'; playerId: string }
  | { kind: 'offline'; playerId: string } | { kind: 'abandon' } | { kind: 'fightDraw'; round: number }
  | { kind: 'fightPick'; playerId: string } | { kind: 'rematchGo' } | { kind: 'purge' };
export interface Scheduled { at: number; job: Job }
export function jobId(j: Job): string;                       // stable identity; scheduling the same id replaces it
export function schedule(q: Scheduled[], s: Scheduled): Scheduled[];
export function cancel(q: Scheduled[], pred: (j: Job) => boolean): Scheduled[];
export function nextAlarm(q: Scheduled[]): number | null;
export function takeDue(q: Scheduled[], now: number): { due: Scheduled[]; rest: Scheduled[] }; // ordered by at, then id
// room.ts
export class Room {
  static create(code: string, host: { playerId: string; name: string; color: Color }, deps: RoomDeps): Room;
  static load(deps: RoomDeps): Room;                          // from store; see Task 7.4
  connect(socketId: string): void;                             // waits for hello
  message(socketId: string, raw: string): void;
  disconnect(socketId: string): void;
  alarm(): void;                                               // runs takeDue, then setAlarm(nextAlarm)
}
// test/helpers/roomRig.ts
export interface RoomRig { room: Room; clock: FakeClock; store: MemoryStore; sent: { to: string; msg: ServerMsg }[];
  join(playerId: string, name?: string, color?: Color): string /* socketId */; say(socketId: string, msg: ClientMsg): void;
  advance(ms: number): void /* moves the clock and fires the alarm if due */; restart(): void /* Room.load from the same store */;
  last<T extends ServerMsg['t']>(socketId: string, t: T): Extract<ServerMsg, { t: T }> | null }
export function roomRig(opts?: { seed?: number; dev?: boolean }): RoomRig;
// test/helpers/hiddenScan.ts
export function scanOutgoing(msg: ServerMsg, ctx: { seat: number | null; state: State | null; openHands: boolean; secrets: string[] }): void; // throws
```
- [ ] `hiddenScan` rules (spec §5.2): no key anywhere named `seed`, `draws`, `drawPile`, `foldedPile`, `passes`, `passTimedOut`, `deck`, `cards`, `votes`, `token`, `tokenHash`; no value from `ctx.secrets` (the seed and every token, as strings); for a seat-addressed `batch`/`snapshot` with `openHands` OFF, no card id now in another seat's hand appears in `view`, `events` or `legalMoves`, except in this seat's own `passSent`; no `passSent`/`passReceived` for another seat; `action.cardId` of another seat's `pass` is `null`. `roomRig` runs it on every send.
- [ ] Tests: `§6.1: nextAlarm is the earliest job; scheduling the same jobId replaces it`, `§6.1: takeDue returns jobs at or before now in order and keeps the rest`, `§6.1: an alarm with nothing due changes nothing (at-least-once)`, `§5.2: the scan throws on a seed key, a token value, another seat's card id, a passSent for another seat`, `§9: a message that fails parseClientMsg is dropped and the socket gets nothing`, `§3: a socket that sends anything before hello is closed`.
- **Commit:** `Phase 4: pure room scaffold, alarm job queue and hidden-info scan rig`

---

## Step 3 — Identity

### Task 3.1: Directory identity (R-3.4, C-170–C-173)
**Files:** `src/server/directory/identity.ts`, `src/server/directory/directory.ts`, `test/server-identity.test.ts`
**Interfaces — Produces:**
```ts
export interface PlayerRec { tokenHash: string; name: string; confirmedAt: number }
export type HelloReq = { playerId: string; tokenHash: string; name: string; confirmed: boolean }; // confirmed = the phone already had a server-confirmed ID
export type HelloRes = { ok: true; playerId: string; changed: boolean } | { ok: false; error: 'badToken' | 'idSpaceFull' };
export function hello(players: ReadonlyMap<string, PlayerRec>, req: HelloReq, now: number, random: () => number): { res: HelloRes; put: [string, PlayerRec] | null };
export const ID_LIMIT = 9000; // 90% of #0000–#9999 (§3)
export function verify(players: ReadonlyMap<string, PlayerRec>, playerId: string, tokenHash: string): boolean;
```
- [ ] Tests: `R-3.4: a free #NNNN is confirmed and stored with the hash`, `R-3.4: an unconfirmed ID owned by another token gets a new free ID (changed: true)`, `R-3.4: a confirmed ID with the wrong token is refused badToken and never reassigned`, `R-3.4: the same token and ID confirm again with changed: false`, `§3: past 9,000 IDs a new ID is refused idSpaceFull`, `C-172: hello updates the stored name`, `C-173: two IDs may share a name`, `§9: verify is false for a wrong token`. Existing C-170/C-171 tests stay green.
- **Commit:** `R-3.4: Directory identity with one-time ID change before confirmation`

### Task 3.2: Phone identity
**Files:** `src/app/profile.ts`, `src/app/identity.ts`, `src/app/api.ts`, `test/app-identity.test.ts`
**Interfaces — Produces:**
```ts
// Profile gains: token: string (32 hex chars, 128-bit, crypto.getRandomValues), confirmed: boolean
export async function helloOnStart(store: Storage, fetcher: typeof fetch): Promise<Profile>; // silent; offline → profile unchanged, still provisional
export async function hashToken(token: string): Promise<string>; // SHA-256 hex via crypto.subtle; shared by Worker (src/shared/hash.ts)
```
- [ ] Tests: `C-170: first launch creates a token and an unconfirmed ID with no screen`, `R-3.4: a changed ID from hello is saved and confirmed`, `R-3.4: once confirmed, a later hello can't change the ID (badToken leaves it and logs)`, `§3: offline hello leaves the ID provisional`, `§3: the token never appears in rendered UI` (render Settings and Main Menu fixtures, search text). Older profiles without `token` get one on load.
- **Commit:** `R-3.4: device token and silent hello on start-up`

---

## Step 4 — Lobby and colour fight

### Task 4.1: Codes, create, join errors, rate limits
**Files:** `src/server/directory/codes.ts`, `src/server/directory/rateLimit.ts`, `src/server/directory/active.ts`, `test/server-codes.test.ts`
**Interfaces — Produces:**
```ts
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export function allocateCode(taken: ReadonlySet<string>, random: () => number): string;
export function normalizeCode(input: string): string | null; // 4 letters A–Z any case → upper; else null
export interface Bucket { tokens: number; at: number }
export function take(b: Bucket | null, now: number, perMs: number, burst: number): { ok: boolean; b: Bucket };
export const JOIN_LIMIT = { perMs: 6_000, burst: 10 }; export const CREATE_LIMIT = { perMs: 1_200_000, burst: 3 };
export interface ActiveGame { code: string; mode: Mode | null; phase: 'lobby' | 'game' | 'ended' }
export function canCreate(active: ActiveGame | null): 'ok' | 'otherGame'; // Q12
```
- [ ] Tests: `Q6: allocated codes use only the 24 letters and never a taken code`, `Q6: normalizeCode accepts i and o and uppercases`, `§9: the 11th join in a minute is rateLimited per token and per IP`, `§9: the 4th lobby in an hour is rateLimited`, `Q12: create while in an active game returns otherGame`, `§4.2: unknown code gives unknown`, `§9: there is no function or route that lists codes` (Directory exports checked).
- **Commit:** `§4.1: lobby codes, join rate limits and one active game per player`

### Task 4.2: Lobby reducer in the room (R-3.1–R-3.3, C-169)
**Files:** `src/server/room/lobby.ts`, `src/server/room/room.ts`, `test/server-lobby.test.ts`
**Interfaces — Produces:**
```ts
export interface LobbyState { code: string; host: string; joinOrder: string[] /* seat i = joinOrder[i] after swaps */; seats: string[];
  players: Record<string, { name: string; color: Color }>; mode: Mode | null; rules: LobbyRules; createdAt: number }
export type LobbyResult = { ok: true; l: LobbyState } | { ok: false; error: JoinError | 'notHost' | 'badMode' | 'badRules' | 'badSeat' };
export function join(l: LobbyState, p: { playerId: string; name: string; color: Color | null }): LobbyResult; // color null → first unused
export function leave(l: LobbyState, playerId: string): LobbyState;   // later players move up (Q7); host → next by join order; mode clears if it no longer fits
export function swap(l: LobbyState, by: string, a: number, b: number): LobbyResult;
export function setMode(l: LobbyState, by: string, mode: Mode): LobbyResult;
export function setRules(l: LobbyState, by: string, rules: LobbyRules): LobbyResult;
export function setColor(l: LobbyState, playerId: string, color: Color): LobbyState; // taken colour allowed (R-2.3)
export function lobbyView(l: LobbyState, online: (id: string) => boolean): LobbyView;
```
- [ ] Tests (through `roomRig`): `C-169: players take seats in join order, host is Seat 1`, `C-169: host swap moves both players and everyone gets one lobby snapshot`, `R-3.2: teams follow seats after a swap`, `R-3.1: a mode that doesn't fit the count is refused`, `R-3.1: leaving clears a mode that no longer fits`, `Q7: leaving moves later players up one seat`, `§4.6: host leaving passes host to the next by join order`, `§4.6: only the host can set mode, rules, seats and start (notHost)`, `§4.6: there is no remove-player message`, `Q11: turn timer 9 s and 601 s are refused, 10 s and 600 s accepted`, `§4.4: TEAMMATE_CONTROL is refused in Free-for-All`, `§4.2: the 9th join gets full`, `§4.2: a join after start gets started`, `§4.6: an empty lobby closes after 8 minutes (fake clock), frees the code, and a later join gets closed`, `C-173: the lobby keeps the name a player joined with`, `§5.2: open hands is refused unless dev`.
- **Commit:** `C-169: server lobby — seats, host, mode, rules, leave and 8-minute close`

### Task 4.3: Colour fight in the room (R-2.3, C-176, C-177, C-188, C-189)
**Files:** `src/server/room/fight.ts`, `src/server/room/room.ts`, `test/server-fight.test.ts`, `test/rule-coverage.test.ts`
**Interfaces — Produces:**
```ts
export interface FightState { result: FightResult /* runColorFight with the server rng, never sent */; revealed: string[];
  round: number; drawDeadline: number; picks: Record<string, Color>; pickOrder: string[]; pickDeadline: number | null }
export function startFight(players: LobbyPlayer[], rng: Rng, now: number): FightState | null; // null = no shared colours → start at once
export function draw(f: FightState, playerId: string, now: number): FightState;          // reveals that player's card in the current round
export function autoDraw(f: FightState, now: number): FightState;                        // C-188: every undrawn player in the round, at 15 s
export function pick(f: FightState, playerId: string, color: Color, taken: Color[], now: number): { ok: boolean; f: FightState };
export function autoPick(f: FightState, taken: Color[], now: number): FightState;        // C-189: first unused in COLORS order, at 20 s
export function fightView(f: FightState, taken: Color[]): FightView;                    // ranks only once revealed
```
- [ ] Fight rng: `createSeededRng(deps.random())`, separate from the game seed. Draw ties: the next round's deadline is 15 s from when the round opens (C-188 "or after a tie redraw").
- [ ] Tests: `C-176: two players sharing a colour fight; the higher card keeps it, the other picks`, `C-177: three sharing pick in draw order`, `R-2.3: a tie draws again`, `C-188: a player who hasn't drawn after 15 s draws automatically`, `C-188: the 15 s restarts for a tie redraw`, `C-189: a player who hasn't picked in 20 s gets the first unused colour in COLORS order and the next picker starts`, `R-2.3: a taken colour can't be picked`, `R-2.3: the deck order and unrevealed ranks are in no message` (scan + explicit check of `FightView`), `R-2.3: no shared colours → the game starts without a fight`, Review Focus 5 test. Remove C-188 and C-189 from `DEFERRED`.
- **Commit:** `C-176–C-177, C-188–C-189: server colour fight with timeouts`

### 🔍 R1 — Identity + lobby review
- [ ] Push. Dispatch a fresh reviewer (`Agent`, `model: "opus"`) with: this plan, the spec, RULES.md v1.3, `git diff <Step 2 start>..HEAD`. Ask for: rule fidelity (R-3.4, C-169, C-176–C-177, C-188–C-189), hidden-info scan holes, boundary leaks, tests that would pass with a wrong implementation, anything that plays a full game.
- [ ] Use superpowers:receiving-code-review; fix confirmed findings in new commits; report the list to Blake before Step 5.

---

## Step 5 — Game session

### Task 5.1: Shared game core (moved from LocalSession)
**Files:** `src/shared/gameCore.ts`, `src/session/local/session.ts`, `test/session-core.test.ts`, `test/boundaries.test.ts`
**Interfaces — Produces:**
```ts
export function countingRng(seed: number, draws?: number): Rng & { draws: number; rewind(to: number): void };
export interface LogEntry { seq: number; seat: number; action: SessionAction; events: GameEvent[]; noMove: NoMoveReason | null }
export interface GameCore { state(): State; log(): readonly LogEntry[]; draws(): number;
  apply(seat: number, a: SessionAction): { ok: true; entry: LogEntry } | { ok: false; reason: string }; // R-6.4.4 rollback
  shownAction(actor: number, a: SessionAction, viewer: number): LoggedAction;  // R-6.2.1
  history(viewer: number): MoveLogEntry[];
  due(): Due[]; }
export function createGameCore(init: { settings: Settings; seed: number; state: State | null; draws: number; log: LogEntry[] }): GameCore; // state null → newGame
```
- [ ] Tests: `R-6.4.4: a refused action leaves state, log and rng draws unchanged`, `R-6.2.1: shownAction hides another seat's pass pick unless OPEN_HANDS`, `§7.4: a core rebuilt from (state, draws, log) gives the same next deal as the original` (scenario + 5 actions, then force a reshuffle via `scenario` with a short draw pile). LocalSession uses the core; all Phase 3 session tests stay green.
- **Commit:** `Phase 4: move apply, rollback and shownAction into a shared game core`

### Task 5.2: Room game — start, actions, per-seat batches (R-6.4.4, R-5.4, R-6.2.1)
**Files:** `src/server/room/game.ts`, `src/server/room/room.ts`, `test/server-game.test.ts`
**Interfaces — Produces:**
```ts
export interface RoomGame { core: GameCore; seats: SeatInfo[]; players: string[] /* playerId per seat */; meta: GameMeta;
  gameId: string; seed: number; actionIds: Record<string, { id: string; result: ActResult }[]> /* last 8 per seat */ }
export function startGame(l: LobbyState, colors: Record<string, Color>, deps: Pick<RoomDeps, 'random' | 'dev'>, start?: 'nearEnd'): RoomGame;
export function handleAct(g: RoomGame, seat: number, m: Extract<ClientMsg, { t: 'act' }>): { result: ActResult; accepted: boolean };
export function batchFor(g: RoomGame, entry: LogEntry, seat: number, deadline: number | null, now: number): Batch;
export function snapshotFor(g: RoomGame, seat: number, extra: Pick<Snapshot, 'presence' | 'chat' | 'collusion' | 'collusionUsed' | 'deadline' | 'serverNow'>): Snapshot;
```
- [ ] Seat comes from the socket's bound `playerId`, never from the message. `legalMoves` only for seats in `core.due()`, else `[]`. `nearEnd` start only when `deps.dev` (uses `nearEnd()` logic moved from `test/helpers/shortRuns.ts` into `src/server/room/devStarts.ts`; the test helper re-exports it).
- [ ] Tests: `R-4.2: the game starts with seats in lobby order and settled colours`, `R-6.4.4: an illegal move is refused and nothing is broadcast`, `§5.1: an act with a stale seq is refused`, `§5.1: a repeated action id returns the first result and applies once`, `§5.1: a seat can't act for another seat by naming it` (protocol has no seat field; a non-due seat's act is refused), `R-5.4: each seat's batch has only its own hand` (2v2 and FFA 3, 20 actions max, scan on), `R-6.2.1: in the pass phase only the receiver sees the card and the sender`, `R-5.4: OPEN_HANDS ON shows every hand and the scan allows it`, `§5.3: legalMoves are sent only to the seat that must act`, `§5.2: open table is refused in production`, `§5.2: a near-end start is refused in production`, Review Focus 1 (load `test/fixtures/worst-seven.json`).
- **Commit:** `R-6.4.4, R-5.4: server game actions and per-seat batches`

---

## Step 6 — Turn timer

### Task 6.1: Animation budget (§6.2)
**Files:** `src/shared/animation.ts`, `src/ui/logic/eliminationTiming.ts`, `src/ui/logic/sevenWalk.ts` (+ any other duration source the event queue uses), `test/ui-animation-budget.test.ts`
**Interfaces — Produces:**
```ts
export const ANIM_MS: Readonly<Record<GameEvent['type'], number>>; // phase-3-ui §6 / DESIGN-SPEC §14.5 durations, Reduce Motion off
export const ELIMINATION_MS: Readonly<Record<EliminationType, number>>;
export function animationBudget(events: readonly GameEvent[]): number; // sum of durations
export function timerCap(events: readonly GameEvent[]): number;      // min(animationBudget + 2000, 20000)
```
- [ ] UI duration tables import their numbers from `src/shared/animation.ts` (one source).
- [ ] Tests: `§6.2: timerCap is budget + 2 s`, `§6.2: timerCap never exceeds 20 s (a 7 with two eliminations)`, `§6.2: the UI event queue's total for a batch equals animationBudget` (drive the queue with a fake clock over three recorded batches).
- **Commit:** `§6.2: shared animation budget for the server timer cap`

### Task 6.2: Server turn timer (C-163, C-165, C-174, C-175)
**Files:** `src/server/room/timer.ts`, `src/server/room/room.ts`, `test/server-timer.test.ts`
**Interfaces — Produces:**
```ts
export interface TimerState { pending: Record<string /* Due.key */, { seat: number; dueAt: number; cap: number; startedAt: number | null }> }
export function onDue(t: TimerState, due: Due[], events: GameEvent[], now: number): { t: TimerState; jobs: Scheduled[] }; // schedules turnStart at dueAt+cap
export function onIdle(t: TimerState, seat: number, now: number, turnMs: number): { t: TimerState; jobs: Scheduled[] };     // starts this seat's due timers now
export function deadlineOf(t: TimerState, seat: number, turnMs: number | null): number | null;
```
- [ ] At `turnEnd` the room re-checks the key is still in `core.due()` before calling `timeout`; then broadcasts the batch. `idle { seq }` with an old seq is ignored.
- [ ] Tests: `C-163: at 0 a random card is discarded and shown as burned`, `C-174: a pass-phase timeout passes a random card`, `C-175: a timeout with a Joker in hand still discards`, `§6.2: the actor's idle starts the timer before the cap`, `§6.2: with no idle the timer starts at dueAt + cap`, `R-6.2.1 §6.2: in the pass phase each seat's own idle starts its own timer`, `§6.1: the alarm fires twice for the same key and timeout runs once`, `§6.1: the deadline survives restart()` (rig restart between idle and deadline), `C-165: an offline actor times out as usual`, `R-12: no timer jobs once state.result is set`, Review Focus 3.
- **Commit:** `C-163, C-165, C-174, C-175: server-owned turn timer on one DO alarm`

### 🔍 R2 — Game session + timer review
- [ ] Push. Fresh reviewer on **Opus** with the plan, spec and `git diff <R1 end>..HEAD`. Focus: hidden-info completeness (every §5.2 row), rollback and dedupe, at-least-once alarms, restart safety, CPU per action vs Task 0.1 numbers, no full games.
- [ ] Fix confirmed findings in new commits; report to Blake.

---

## Step 7 — Disconnect, rejoin, saves

### Task 7.1: Presence and host handoff (Q9, Q7)
**Files:** `src/server/room/presence.ts`, `test/server-presence.test.ts`
**Interfaces — Produces:** `export function onSocketGone(p: PresenceState, playerId: string, now: number): { p; jobs: Scheduled[] }` (schedules `offline` at +10 s and, for the lobby host, `hostHandoff` at +2 min); `onSocketBack(p, playerId)` cancels both; `presenceOf(p, playerId): Presence`.
- [ ] Tests: `Q9: a seat shows offline only after 10 s without a socket`, `Q9: back within 10 s sends no presence change`, `Q7: a lobby host offline for 2 minutes passes host by join order`, `C-164: presence never changes the game state` (state equal before and after).
- **Commit:** `Q7, Q9: presence grace and host handoff`

### Task 7.2: Rejoin and snapshots (C-164, C-165, C-166)
**Files:** `src/server/room/room.ts`, `test/server-rejoin.test.ts`, `test/rule-coverage.test.ts`
- [ ] `hello` from a player who holds a seat (any phase) binds the socket, closes any older socket for that player (Review Focus 2) and sends one `snapshot` (game) or `lobby`/`fight` (pre-game). Never replays batches.
- [ ] Tests: `C-166: a rejoining seat gets a snapshot equal to its own view, hand and history`, `C-164: with the timer OFF the game waits with the clock 7 days ahead and no action`, `C-164: everyone else keeps playing while one seat is offline`, `C-165: with the timer ON an offline seat's turn burns at 0 on each of its turns`, `§4.2: a started game's join with a seat in it rejoins; without one gives started`, `§7.3: hello with lastSeq gets a snapshot, not missed batches`, Review Focus 2. Remove C-164, C-166 from `DEFERRED`.
- **Commit:** `C-164–C-166: rejoin with a fresh per-seat snapshot`

### Task 7.3: Abandoned games (C-190, C-168)
**Files:** `src/server/room/room.ts`, `test/server-abandon.test.ts`, `test/rule-coverage.test.ts`
- [ ] When the last socket goes, schedule `abandon` at +30 min; any socket cancels it. On fire: phase `abandoned`, `ended { reason: 'abandoned' }` to anyone who later connects, `directory.setActive(..., ended)`, **no** `recordResult`, schedule `purge` at +30 days.
- [ ] Tests: `C-190: nobody online for 30 minutes closes the game as abandoned`, `C-190: one player online keeps it open past 30 minutes (C-164)`, `C-168: an abandoned game writes no result record`, `§7.5: a player who connects after gets ended abandoned`. Remove C-168, C-190 from `DEFERRED`.
- [ ] **R1 carry-over (lobbies):** the 8-minute close (4.2) only covers a lobby with nobody seated. A lobby whose players are all offline, or whose creator never connects (the host is seated at create), never closes, and with Q12 locks those players out of creating another game. `abandon` must also run for a lobby or fight with no socket for 30 minutes (free the code, clear `setActive`). Test: `C-190: a lobby nobody is connected to closes after 30 minutes and frees its players (Q12)`.
- **Commit:** `C-190, C-168: abandon a game after 30 minutes with nobody online`

### Task 7.4: Persistence and migrations (§7.4)
**Files:** `src/server/room/persist.ts`, `test/server-persist.test.ts`
**Interfaces — Produces:**
```ts
export const SCHEMA_VERSION = 1;
export interface StoredGame { schemaVersion: number; settings: Settings; seed: number; draws: number; state: State; seats: SeatInfo[];
  players: string[]; meta: GameMeta; gameId: string; logLength: number; actionIds: RoomGame['actionIds'] }
// keys: 'room' (phase, lobby, fight, timers, jobs, collusion, chat), 'game' (StoredGame), 'log:<seq padded to 6>' (LogEntry)
export function saveAction(store: RoomStore, g: RoomGame, entry: LogEntry, room: RoomMeta): void; // one transaction
export function loadRoom(store: RoomStore): { ok: true; room: RoomMeta; game: RoomGame | null } | { ok: false; reason: string };
export function migrateState(raw: unknown): State | null; // R-15.3: missing stats → zeros per seat
```
- [ ] Tests: `§7.4: a room saved mid-game loads to the same views and next deal`, `R-15.3: a stored State without stats loads with zero stats for every seat`, `C-168: a snapshot that fails its shape check closes the game as abandoned, unrecorded, and is logged without names or chat`, `§7.4: one accepted action is one transaction (a throw mid-save leaves the old snapshot)`, Review Focus 4.
- **Commit:** `§7.4: room snapshots, per-entry log and State migrations`

### Task 7.5: Protocol version and update required (§7.6)
**Files:** `src/server/room/room.ts`, `test/server-version.test.ts`
- [ ] Accept `hello.v` ∈ {`PROTOCOL_VERSION`, `PROTOCOL_VERSION - 1`}; else `updateRequired` and close. Add a note block "Protocol changes" to this plan whenever `PROTOCOL_VERSION` changes.
- [ ] Tests: `§7.6: the current and previous protocol versions are accepted`, `§7.6: an older version gets updateRequired and keeps its seat for rejoin`.
- **Commit:** `§7.6: protocol version check with update-required`

---

## Step 8 — Chat and collusion

### Task 8.1: Chat (R-15.6, C-187)
**Files:** `src/server/room/chat.ts`, `test/server-chat.test.ts`
**Interfaces — Produces:** `export function postChat(c: ChatState, seat: number, text: string, now: number): { c: ChatState; relay: ChatMessage | null }` (bucket 1/s burst 5; keeps last 5; text trimmed, ≤ 200).
- [ ] Tests: `C-187: chat is relayed to every seat with the sender's seat from the socket`, `C-187: the stored game snapshot is byte-identical before and after chat`, `Q15: a 6th message in one second is dropped silently`, `§8.1: a rejoin snapshot carries the last 5 messages`, `§9: chat text never reaches the log sink` (rig captures `console`).
- **Commit:** `C-187: server chat relay with rate limit and last five kept`

### Task 8.2: Collusion vote (R-15.4, C-182, C-183)
**Files:** `src/server/room/collusionRoom.ts`, `test/server-collusion.test.ts`
- [ ] Uses `src/session/collusion.ts` (`onRound`, `startVote`, `castVote`, `settle`) with `playerId` keys and the room clock; a `collusion` job at the deadline; `players` = every player in the game.
- [ ] Tests: `R-15.4: the starter's yes is automatic`, `C-182: a second start in the same round is refused, also after leave and rejoin and restart()`, `C-183: passes only with yes from more than half of all players, online or not`, `C-183: a failed or timed-out vote sends nothing`, `Q14: no message carries individual votes`, `C-183: the game snapshot is byte-identical before and after a vote`.
- **Commit:** `C-182, C-183: server collusion vote`

---

## Step 9 — NetworkSession and live screens

### Task 9.1: Worker adapters and local integration
**Files:** `src/server/worker/index.ts`, `src/server/worker/RoomDO.ts`, `src/server/worker/DirectoryDO.ts`, `src/server/worker/store.ts`, `wrangler.jsonc`, `tsconfig.worker.json`, `tsconfig.json` (exclude `src/server/worker`), `package.json` (`typecheck` runs both configs), `public/_headers`, `.dev.vars.example`, `scripts/integration.mjs`, `docs/plans/phase-4-integration.md`
- [ ] Read current docs first (context7 / developers.cloudflare.com): `assets.run_worker_first` patterns, SQLite DO `ctx.storage.sql` + `transactionSync`, WebSocket hibernation (`acceptWebSocket`, `serializeAttachment`, `setWebSocketAutoResponse`), alarms. Note any difference from this plan in the commit message.
- [ ] `wrangler.jsonc`: `main`, `durable_objects.bindings` `ROOM` / `DIRECTORY`, `migrations: [{ tag: "v1", new_sqlite_classes: ["RoomDO", "DirectoryDO"] }]`, `assets.run_worker_first: ["/api/*"]`, keep SPA fallback; `limits.cpu_ms` only if Task 0.1 chose Paid.
- [ ] Routes: `POST /api/hello`, `POST /api/rooms` (create), `GET /api/me` (active game), `GET /api/rooms/:code/ws` (Directory rate-limit check, then forward to `ROOM.idFromName(code)`). Every response gets `X-Robots-Tag: noindex`; `public/_headers` too. `store.ts` maps `RoomStore` to one `kv(key TEXT PRIMARY KEY, value TEXT)` table. The hub keeps `{ playerId }` in each socket's attachment; protocol pings auto-respond.
- [ ] `scripts/integration.mjs` (Node built-in `WebSocket`, against `npx wrangler dev`): 3 clients create/join/start, **20 actions each** in FFA 3 and 2v2 (pass phase), one disconnect + rejoin, one timeout with a 10 s timer. Stops at the cap; never plays to the end. Not part of `npm test`; results recorded in `phase-4-integration.md`.
- [ ] **R1 carry-over (identity):** `Room.hello` trusts `hello.playerId` (the token is parsed and dropped). The Worker verifies `playerId + token` with the Directory **before** upgrading, binds the verified ID to the socket, and the Room must refuse a `hello` whose `playerId` differs from the bound one. Test: `§3: a hello claiming another player's ID is refused and the socket closed`.
- [ ] **R1 carry-over (Q12 on join):** the Directory's `canCreate` only guards create. A join (`/api/rooms/:code/ws`) by a player whose active game is a different lobby or game answers `otherGame` (the `JoinError` already exists); a player already seated in this room rejoins as usual. Test: `Q12: joining a second room while seated in another gets otherGame`.
- [ ] **R1 carry-over (freed codes):** `Room.freeCode` on close frees a code whose Room DO (`idFromName(code)`) still holds the closed state, so a reused code would hit it. Either free the code only at `purge`, or make `Room.create` over a closed room reset it. Test: `§4.6: a code freed by a closed lobby can host a new lobby`.
- **Done:** typecheck covers the Worker; integration script passes locally.
- **Commit:** `Phase 4: Worker, Room and Directory Durable Objects with local integration script`

### Task 9.2: NetworkSession (§5.3, §5.4)
**Files:** `src/session/network/session.ts`, `src/session/network/clockOffset.ts`, `test/net-session.test.ts`, `test/helpers/fakeServer.ts`
**Interfaces — Produces:**
```ts
export interface Transport { send(m: ClientMsg): void; onMessage(fn: (m: ServerMsg) => void): () => void; onState(fn: (c: Connection) => void): () => void; reconnect(): void; close(): void }
export function createNetworkSession(t: Transport, first: Snapshot, clock: Pick<Clock, 'now'>): GameSession;
export function offset(serverNow: number, localNow: number): number; // deadline(seat) = serverDeadline - offset
```
- [ ] `fakeServer` wraps a `roomRig` Room behind a `Transport`, so these tests run the real server core.
- [ ] Tests: `§5.4: view, legalMoves, status, history, seats and meta come from the last snapshot and batches`, `§5.4: act resolves with the server's actResult`, `§5.4: preview and noMoveReason run locally on the cached view`, `§5.4: deadline is converted with the clock offset`, `§5.4: idle sends idle with the last seq`, `§5.4: subscribe delivers batches in seq order and drops duplicates`, `§5.4: a snapshot after reconnect replaces the cache without firing batches`, `C-187 §5.4: chat and onChat go through the server`, `R-15.4 §5.4: startCollusion, vote and onCollusion round-trip`.
- [ ] **R1 carry-over (in-flight guard):** `GameBoard` drops the promise from `act`, and online its tap gate does not stop a second tap before the batch arrives. `NetworkSession.act` rejects (`ok:false`, reason `busy`) a second act while one is awaiting its `actResult`. Test: `§5.4: a second act before the first actResult is refused and sends nothing`.
- **Commit:** `§5.4: NetworkSession implements GameSession over the protocol`

### Task 9.3: Socket, reconnect and screen 19 (§7.3)
**Files:** `src/session/network/socket.ts`, `src/ui/logic/connection.ts`, `src/ui/screens/19-connection/*`, `test/net-socket.test.ts`, `test/ui-connection.test.ts`
**Interfaces — Produces:** `export function backoffMs(attempt: number): number` (1, 2, 4 … 30 s); `export function connectionBanner(c: Connection, sinceMs: number): 'none' | 'reconnecting' | 'unreachable'` (reconnecting after 3 s, unreachable after 60 s).
- [ ] Tests: `§7.3: backoff is 1, 2, 4, 8, 16, 30, 30 s`, `§7.3: visibilitychange to visible and online reconnect at once`, `§7.3: Reconnecting… shows after 3 s, Can't reach after 60 s with Try again and Back to main menu`, `§7.6: updateRequired applies the update, reloads and rejoins` (update gate exception), `§7.1: the ⌛ pill shows for an offline seat with the countdown when the timer is ON` (DESIGN-SPEC §6.F). Screen 19 shown in an iPhone 16 frame in the gallery.
- **Commit:** `§7.3: reconnect with backoff and the 19 Connection screen`

### Task 9.4: Lobby screens live — 02, 05, 06, 07, invite
**Files:** `src/ui/screens/02-join-game/*`, `05-lobby-waiting/*`, `06-lobby-mode/*`, `07-color-card-pick/*`, `src/session/network/lobbyClient.ts`, `src/ui/logic/joinErrors.ts`, `test/ui-lobby-live.test.ts`
**Interfaces — Produces:** `export function joinErrorText(e: JoinError): string` with the spec §4.2 strings verbatim ("No game with that code", "Game is full", "Game already started", "This lobby closed", "Try again in a minute"); `createLobbyClient(t: Transport): { lobby(): LobbyView | null; fight(): FightView | null; on(fn): () => void; send(m: ClientMsg): void }`.
- [ ] Tests: `§4.2: each JoinError shows its exact text`, `§4.1: Create while in a game asks first (Q12)`, `C-169: 05 renders seats from the lobby snapshot; host tap-tap sends lobby.swap`, `R-3.1: 06 lights modes from the count and only the host can tap`, `R-2.3: 07 shows revealed ranks, crossed-out taken colours and the 15/20 s countdowns`, `§4.3: Send invite opens the sms: link`, `§4.3: /join/CODE in the app goes straight to 05 (Main Menu first if no name)`. Each screen checked in an iPhone 16 frame.
- [ ] **R1 carry-over (names):** the Room stores an empty name as the Player ID. The phone sends `shownName(profile.name)` in `hello` so lobbies never show an ID as a name.
- **Commit:** `§4: live lobby screens — join, waiting, mode, colour fight, invite`

### Task 9.5: Board online and the Rejoin box
**Files:** `src/app/App.tsx`, `src/app/storage.ts` (`onlineGame` slot `{ code, mode }`), `src/ui/logic/menu.ts`, `src/ui/screens/01-main-menu/*`, `test/ui-online-board.test.ts`
- [ ] Tests: `§7.4: the phone stores only { code, mode } for an online game (no seed, state or actions)`, `§7.3: the Rejoin box shows "Rejoin game · 2v2 · Code KQWZ" from /api/me`, `§7.3: an ended game shows "🏁 Game #KQWZ ended while you were away"`, `Q15 §7.3: Leave game keeps the seat`, `C-184: Play vs AI still uses LocalSession and the v1 save`, `§5.4: GameBoard runs on a NetworkSession over fakeServer for 10 actions` (capped).
- **Commit:** `§7.3: online board, Rejoin box and ended-while-away notice`

---

## Step 10 — Results, rematch, release

### Task 10.1: Result records and player directory (§1, R-12.4, R-12.5)
**Files:** `src/server/room/results.ts`, `src/server/directory/results.ts`, `test/server-results.test.ts`
**Interfaces — Produces:** `export function buildResult(g: RoomGame, endedAt: number): ResultRecord | null` (null when `meta.bot || meta.dev`); Directory `recordResult` stores `result:<gameId>` once (idempotent) and `name:<playerId>` = latest name.
- [ ] Tests (near-end scenarios only): `R-12.1: every winning teammate has won: true`, `R-12.2: home counts per player`, `R-15.3 C-186: kills, eliminations and deaths come from state.stats`, `R-12.4: the record is written once even if the alarm and the action both see the result`, `R-12.5 C-184: dev and near-end games write none`, `C-168: an ended-early or abandoned game writes none`, `§1: the player directory keeps the latest name`, `Q13: a finished game's log is purged after 30 days and the record stays`.
- **Commit:** `R-12.4, R-12.5: write one result record per counted game`

### Task 10.2: Rematch (Q17)
**Files:** `src/server/room/rematch.ts`, `src/ui/screens/20-game-over/*`, `test/server-rematch.test.ts`
- [ ] Host's `rematch` → Directory allocates a new code; the new room is created with the same settings, seats and colours for every player still on Game over; everyone else gets a "Rematch started" Rejoin box; the countdown starts when all are connected or after 30 s (`rematchGo` job).
- [ ] Tests: `Q17: only the host can start a rematch`, `Q17: same settings and seat order`, `Q17: the countdown starts when everyone is back or after 30 s`, `Q17: a player who left gets a Rematch started Rejoin box`.
- **Commit:** `Q17: online rematch`

### Task 10.3: Near-end integration, coverage gate, iPhone checks, deploy
**Files:** `scripts/integration.mjs`, `test/rule-coverage.test.ts`, `docs/plans/phase-4-iphone-checks.md`, `docs/plans/phase-4-integration.md`
- [ ] Integration: one dev near-end server start (local only) played to the win → Game over on 3 clients → exactly one result record. Record.
- [ ] `DEFERRED` is now empty of C-164, C-166, C-168, C-169, C-188, C-189, C-190 (C-169 is covered by Task 4.2's titles); the gate passes.
- [ ] Deploy (`npm run build`, `npx wrangler deploy`). Real iPhones, per `phase-4-iphone-checks.md` (spec §10.4): 3 phones SMS → Safari → app → join; background mid-turn; airplane mode on the current player with timer OFF and ON; force-quit → Rejoin box → same seat and hand; deploy mid-game → phones update and rejoin. Each check plays a few turns only. Blake ticks each row.
- **Commit:** `Phase 4: near-end integration, coverage gate and iPhone checks`

### 🔍 R3 — Final review
- [ ] Push. Fresh reviewer on **Opus**, whole Phase 4 diff, against spec §10.5 acceptance criteria 1–10 one by one, plus the Review Focus list. Fix confirmed findings in new commits; report results and any open item to Blake; mark Phase 4 complete only when he agrees.

---

## Self-review notes
- **Spec coverage:** §1 → 10.1 · §2 → 2.x, 9.1 · §3 → 3.1–3.2 · §4.1–4.2 → 4.1, 9.4 · §4.3 → 0.2, 9.4 · §4.4/4.6 → 4.2, 7.1 · §4.5 → 4.3 · §5.1–5.3 → 5.1–5.2 · §5.4 → 1.1, 9.2 · §6 → 6.1–6.2 · §7.1 → 7.1, 9.3 · §7.2–7.3 → 7.2, 9.3, 9.5 · §7.4 → 7.4, 9.5 · §7.5 → 7.3, 10.1 · §7.6 → 7.5, 9.3 · §8 → 8.1–8.2 · §9 → 2.1, 3.1, 4.1, 9.1 · §10.3 → 9.1, 10.3 · §10.4 → 0.2, 10.3 · Q2 → 0.1 · Q5 → 0.2 · Q17 → 10.2 · Q18 → 1.1.
- **Decided at approval:** Q19 (leave mid-fight), wrangler 4.170.0, Q20 fallback before Workers Paid.

## Open items for later
- Real-device test with 4–8 players (only 3 players tested; needs more phones).
- Designed rematch-waiting screen (Phase 5).
- Bots in online games (later feature).
