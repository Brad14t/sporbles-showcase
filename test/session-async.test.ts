// Task 1.1: GameSession is async (Q18). LocalSession keeps a sync actNow for bots, timers and test drivers.
import { describe, expect, it } from 'vitest';
import { drive, rig, settingsOf, humanAction } from './helpers/sessionDriver';

function ready() {
  const r = rig(settingsOf(4, '2v2'), { seed: 9 });
  r.session.idle();
  drive(r, [0], 40); // into round 1's play, never a full game
  return r;
}

describe('Q18: GameSession async', () => {
  it('Q18: act resolves with the same ActResult actNow returns for the same action', async () => {
    const a = ready();
    const b = ready();
    const action = humanAction(a.session, 0);
    const viaAct = await a.session.act(0, action);
    const viaNow = b.session.actNow(0, humanAction(b.session, 0));
    expect(viaAct).toEqual(viaNow);
    expect(viaAct.ok).toBe(true);
  });

  it('R-6.4.4: a refused act resolves ok:false and the view is unchanged', async () => {
    const r = ready();
    const before = JSON.stringify(r.session.view(0));
    const res = await r.session.act(0, { kind: 'discard', cardId: 'no-such-card' });
    expect(res.ok).toBe(false);
    expect(JSON.stringify(r.session.view(0))).toBe(before);
  });

  it('Q18: LocalSession presence is always online and onConnection never fires', () => {
    const r = ready();
    let fired = 0;
    r.session.onConnection(() => fired++);
    r.session.idle();
    r.session.resync();
    expect([0, 1, 2, 3].map((s) => r.session.presence(s))).toEqual(['online', 'online', 'online', 'online']);
    expect(fired).toBe(0);
  });

  it('C-182: startCollusion resolves with the Phase 3 outcome', async () => {
    const r = ready();
    await expect(r.session.startCollusion(0, [1, 3])).resolves.toMatchObject({ ok: true, outcome: 'failed' });
    await expect(r.session.vote(0, true)).resolves.toBeUndefined();
    expect(r.session.collusionUsed(0)).toBe(true);
  });
});
