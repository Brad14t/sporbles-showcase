// online-bots Task 1.6: a bot's secrets never leave the Room (R-5.4, R-6.2.1; spec §4.6, §7). Every message the room
// sends also goes through roomRig's hidden-data scan; this checks the bot-specific values explicitly.
import { describe, expect, it } from 'vitest';
import type { State } from '../src/engine/index';
import { scenario } from '../src/server/room/devScenario';
import { DEFAULT_RULES } from '../src/server/room/lobby';
import type { ServerMsg } from '../src/shared/protocol';
import { act, stored, tamper } from './helpers/startedRoom';
import { roomRig, type RoomRig } from './helpers/roomRig';

const P = ['#0001', '#0002'];
const LONG = 60_000;

function room(bots: 1 | 2, state: State, opts: { dev?: boolean; openHands?: boolean } = {}) {
  const r = roomRig({ dev: opts.dev });
  const socks = P.map((id) => r.join(id));
  for (let i = 0; i < bots; i++) r.say(socks[0]!, { t: 'lobby.addBot' });
  r.say(socks[0]!, { t: 'lobby.mode', mode: bots === 2 ? '2v2' : 'FFA' });
  if (opts.openHands) r.say(socks[0]!, { t: 'lobby.rules', rules: { ...DEFAULT_RULES, openHands: true } });
  r.say(socks[0]!, { t: 'lobby.start' });
  tamper(r, (g) => {
    g.state = { ...state, settings: { ...state.settings, openHands: !!opts.openHands } };
  });
  return { r, socks };
}

/** Every `hands` list in a message (a view's hands: own seat an array, others a count). */
const handLists = (m: ServerMsg): unknown[][] => {
  const out: unknown[][] = [];
  const walk = (x: unknown, key: string | null) => {
    if (Array.isArray(x)) {
      if (key === 'hands') out.push(x);
      x.forEach((y) => walk(y, null));
    } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, k);
  };
  walk(m, null);
  return out;
};

describe('bots: hidden data', () => {
  it('bots R-5.4: no message to any socket carries a bot\'s hand, its pass pick before the reveal, or botSeed', () => {
    // 1. Play: the Task 1.5 setup, the bot (seat 2) plays one turn.
    const play = room(1, scenario({ n: 3, marbles: { 0: [5], 1: [36], 2: [20] }, hands: { 0: ['3', '4'], 1: ['5', '6'], 2: ['8', '9'] }, turn: 2 }));
    play.r.advance(LONG);
    expect(stored(play.r).log.at(-1)!.seat).toBe(2);
    // 2. Pass (2v2, 2 people + 2 bots): the people pick, then both bots pick and the picks are revealed.
    const pass = room(2, scenario({ n: 4, mode: '2v2', marbles: { 0: [5], 1: [60], 2: [20], 3: [40] }, hands: { 0: ['3', '4'], 1: ['5', '6'], 2: ['8', '9'], 3: ['10', 'Q'] }, phase: 'pass' }));
    const h = stored(pass.r).state.hands;
    act(pass.r, pass.socks[0]!, 'p0', { kind: 'pass', cardId: h[0]![0]!.id });
    act(pass.r, pass.socks[1]!, 'p1', { kind: 'pass', cardId: h[1]![0]!.id });
    pass.r.advance(LONG);
    expect(stored(pass.r).state.phase).toBe('play'); // both bots picked and the pass resolved

    for (const [r, botSeats] of [
      [play.r, [2]],
      [pass.r, [2, 3]],
    ] as const) {
      const seed = stored(r).botSeed;
      expect(typeof seed).toBe('number');
      for (const { msg } of r.sent) {
        const text = JSON.stringify(msg);
        expect(text).not.toContain('botSeed');
        expect(text).not.toContain(String(seed));
        // A bot's hand is never sent as cards: people see only its count.
        for (const hands of handLists(msg)) for (const seat of botSeats) expect(Array.isArray(hands[seat])).toBe(false);
      }
    }
    // R-6.2.1: no person's batch names a bot's pick; the bots' pass actions are shown without a card.
    const botPasses = pass.r.sent.flatMap(({ msg }) => (msg.t === 'batch' && msg.batch.action.kind === 'pass' && msg.batch.seat >= 2 ? [msg.batch.action] : []));
    expect(botPasses.length).toBeGreaterThan(0);
    for (const a of botPasses) expect((a as { cardId: string | null }).cardId).toBeNull();
  });

  it('bots R-5.4: dev OPEN_HANDS shows a bot\'s hand like any hand', () => {
    const { r, socks } = room(1, scenario({ n: 3, marbles: { 0: [5], 1: [36], 2: [20] }, hands: { 0: ['3', '4'], 1: ['5', '6'], 2: ['8', '9'] }, turn: 2 }), { dev: true, openHands: true });
    const snap = r.last(socks[0]!, 'snapshot')!.snap;
    expect(Array.isArray(snap.view.hands[2])).toBe(true); // R-5.4: the open table shows every hand, a bot's too
  });
});
