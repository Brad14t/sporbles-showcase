// Task 0.2 (Q5): SMS invite → Safari landing page. Spec §4.3, Q5, Q6.
import { describe, expect, it } from 'vitest';
import { inviteSms, joinLanding } from '../src/ui/logic/joinLanding';

describe('join landing (Q5)', () => {
  it('§4.3 Q5: /join/kqwz in Safari gives the landing with code KQWZ', () => {
    expect(joinLanding('/join/kqwz', false)).toEqual({ code: 'KQWZ', mode: 'safari' });
  });
  it('§4.3: /join/KQWZ in the installed app routes to join (app mode)', () => {
    expect(joinLanding('/join/KQWZ', true)).toEqual({ code: 'KQWZ', mode: 'app' });
  });
  it('Q6: a code with I or O is still accepted and uppercased', () => {
    expect(joinLanding('/join/ioio', false)).toEqual({ code: 'IOIO', mode: 'safari' });
  });
  it('§4.3: /join/ with no code gives null (main menu)', () => {
    expect(joinLanding('/join/', false)).toBeNull();
    expect(joinLanding('/', false)).toBeNull();
    expect(joinLanding('/join/KQ', false)).toBeNull();
    expect(joinLanding('/join/KQWZX', false)).toBeNull();
  });
  it('§6.B.2: the invite is sms: with code-first text and no link (Blake, 2026-12-05)', () => {
    const s = inviteSms('KQWZ');
    expect(s.startsWith('sms:&body=')).toBe(true);
    const text = decodeURIComponent(s.slice('sms:&body='.length));
    expect(text).toBe('Join my Sporbles game! Code: KQWZ. Open Sporbles and tap Join a game.');
    expect(text).not.toMatch(/https?:|\/join\//);
  });
});
