// The hidden-information scan (phase-4-online §5.2, §10.2). roomRig runs it on EVERY outgoing message; a test may
// not turn it off. It throws on the first leak.
import type { State } from '../../src/engine/index';
import type { ServerMsg } from '../../src/shared/protocol';

export interface ScanCtx {
  /** The seat this message is addressed to; null for a lobby or a not-yet-seated socket. */
  seat: number | null;
  /** The full server state, when a game exists, to find other seats' card ids. */
  state: State | null;
  openHands: boolean;
  /** The seed and every token, as strings. */
  secrets: string[];
  /** The open colour fight's public progress, when there is one: ranks beyond it must be null. */
  fight?: { revealed: string[]; round: number } | null;
}

/** §5.2: keys that never appear anywhere in an outgoing message. */
export const FORBIDDEN_KEYS = ['seed', 'botSeed', 'draws', 'drawPile', 'foldedPile', 'passes', 'passTimedOut', 'deck', 'cards', 'votes', 'token', 'tokenHash'];
/** R-2.3: the stored colour-fight state's keys; only checked in lobby and fight messages (a game view has its own `result`). */
export const FIGHT_KEYS = ['result', 'rounds', 'mustRepick'];


/**
 * Card ids this message must not carry: other seats' hands (unless OPEN_HANDS), and always the draw pile and the folded
 * pile (R-5.4, R-6.3.7). A batch with a `reshuffle` skips the piles: played cards go back into the draw pile in that same
 * action, and their ids were public a moment before.
 */
const otherCards = (ctx: ScanCtx, seat: number, events: readonly { type: string }[] = []): Set<string> => {
  const ids = new Set<string>();
  if (!ctx.state) return ids;
  if (!ctx.openHands) ctx.state.hands.forEach((h, i) => i !== seat && h.forEach((c) => ids.add(c.id)));
  if (!events.some((e) => e.type === 'reshuffle')) for (const c of [...ctx.state.drawPile, ...ctx.state.foldedPile]) ids.add(c.id);
  // A seat that folds right after the pass folds the card it was just given: its own pass events name cards it knows.
  for (const e of events as { type: string; seat?: number; cardId?: string }[]) {
    if ((e.type === 'passReceived' || e.type === 'passSent') && e.seat === seat && e.cardId) ids.delete(e.cardId);
  }
  return ids;
};

function containsAny(x: unknown, ids: Set<string>): boolean {
  let found = false;
  walk(x, '', (_k, v) => {
    if (typeof v === 'string' && ids.has(v)) found = true;
  });
  return found;
}

function walk(x: unknown, at: string, visit: (key: string | null, value: unknown, path: string, parent?: object) => void): void {
  if (Array.isArray(x)) x.forEach((v, i) => walk(v, `${at}[${i}]`, visit));
  else if (x && typeof x === 'object') {
    for (const [k, v] of Object.entries(x)) {
      visit(k, v, `${at}.${k}`, x);
      walk(v, `${at}.${k}`, visit);
    }
  } else visit(null, x, at);
}

const fail = (msg: ServerMsg, why: string): never => {
  throw new Error(`hidden-info scan: ${why} (in a '${msg.t}' message)`);
};

export function scanOutgoing(msg: ServerMsg, ctx: ScanCtx): void {
  // 1. Forbidden keys, anywhere.
  // A Card carries a `deck` number (which physical deck it came from); that is not the colour-fight deck order.
  const isCard = (o: object | undefined) => !!o && Object.keys(o).sort().join() === 'deck,id,rank,suit' && typeof (o as { deck: unknown }).deck === 'number';
  walk(msg, msg.t, (key, _v, path, parent) => {
    if (key === 'deck' && isCard(parent)) return;
    if (key !== null && (FORBIDDEN_KEYS.includes(key) || ((msg.t === 'lobby' || msg.t === 'fight') && FIGHT_KEYS.includes(key)))) fail(msg, `forbidden key '${key}' at ${path}`);
  });

  // 2. Secrets (the seed, every token) as values. A short secret (a small test seed) can only be matched as an exact
  //    string, since a number like 7 is everywhere; 6+ characters match numbers and substrings too.
  walk(msg, msg.t, (key, v, path) => {
    if (key !== null) return;
    for (const secret of ctx.secrets) {
      if (secret === '') continue;
      const long = secret.length >= 6;
      if (typeof v === 'string' && (v === secret || (long && v.includes(secret)))) fail(msg, `secret value at ${path}`);
      if (typeof v === 'number' && long && String(v) === secret) fail(msg, `secret value at ${path}`);
    }
  });

  // 2b. R-2.3: a colour-fight rank is shown only once that player has drawn it.
  if (msg.t === 'fight') {
    msg.fight.fights.forEach((f) =>
      f.shown.forEach((round, r) =>
        round.forEach((d) => {
          const revealed = ctx.fight ? r < ctx.fight.round || ctx.fight.revealed.includes(d.playerId) : false;
          if (d.rank !== null && !revealed) fail(msg, `unrevealed rank for ${d.playerId} in round ${r}`);
        }),
      ),
    );
  }

  // 3. Per-seat card rules apply to what is sent for one seat of a running game.
  if (msg.t !== 'batch' && msg.t !== 'snapshot' && msg.t !== 'actResult') return;
  const seat = ctx.seat;
  if (seat === null) return;
  if (msg.t === 'actResult') {
    // The sender's own result carries the events its batch carries: the same filter applies.
    if (!msg.result.ok) return;
    const others = otherCards(ctx, seat, msg.result.events);
    for (const e of msg.result.events as { type: string; seat?: number }[]) {
      if ((e.type === 'passSent' || e.type === 'passReceived') && e.seat !== seat) fail(msg, `${e.type} for seat ${e.seat} sent to seat ${seat}`);
      if (e.type === 'passSent') continue;
      if (containsAny(e, others)) fail(msg, `another seat's card in an actResult event ${JSON.stringify(e)}`);
    }
    return;
  }
  const parts: { actor: number; action: unknown; events: unknown[] }[] =
    msg.t === 'batch' ? [{ actor: msg.batch.seat, action: msg.batch.action, events: msg.batch.events }] : msg.snap.history.map((h) => ({ actor: h.seat, action: h.action, events: h.events }));
  const view = msg.t === 'batch' ? msg.batch.view : msg.snap.view;

  // The view's `turn.last` names the card just played (public); after a round-ending play it may sit in a new hand.
  const publicNow = new Set<string>();
  for (const p of parts) walk(p.action, '', (k, v) => k === 'cardId' && typeof v === 'string' && publicNow.add(v));
  const others = otherCards(ctx, seat, parts.flatMap((p) => p.events as { type: string }[]));
  const leaks = (x: unknown, exempt: ReadonlySet<string> = new Set()): string | null => {
    let found: string | null = null;
    walk(x, '', (_k, v, _p) => {
      if (typeof v === 'string' && others.has(v) && !exempt.has(v)) found = `${v} at ${_p}`;
    });
    return found;
  };

  for (const p of parts) {
    const a = p.action as { kind: string; cardId?: string | null };
    // R-6.2.1: another seat's pass pick is hidden; the actor's own is theirs to see.
    if (a.kind === 'pass' && p.actor !== seat && !ctx.openHands && a.cardId !== null) fail(msg, `seat ${p.actor}'s pass cardId is shown to seat ${seat}`);
    const own = p.actor === seat && a.kind === 'pass';
    if (!own) {
      // The card an action plays or burns is public the moment it is played; the same action may end the round, so the
      // redeal that follows can put that card in another seat's hand (it was face up on the table first).
      const played = new Set<string>();
      walk(p.action, '', (k, v) => k === 'cardId' && typeof v === 'string' && played.add(v));
      const hit = leaks(p.action, played);
      if (hit) fail(msg, `another seat's card ${hit} in an action`);
    }
    for (const e of p.events as { type: string; seat?: number }[]) {
      if ((e.type === 'passSent' || e.type === 'passReceived') && e.seat !== seat) fail(msg, `${e.type} for seat ${e.seat} sent to seat ${seat}`);
      // This seat's own passSent names a card that is now in someone else's hand: allowed.
      if (e.type === 'passSent') continue;
      const hit = leaks(e, publicNow);
      if (hit) fail(msg, `another seat's card ${hit} in an event ${JSON.stringify(e)}`);
    }
  }
  const hit = leaks(view, publicNow);
  if (hit) fail(msg, `another seat's card ${hit} in the view`);
}
