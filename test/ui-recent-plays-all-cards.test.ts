// Blake's online test (2026-12-07): every card played shows in Recent plays (§6.F Moves), for every colour and
// every card type, in every theme. R-5.4: passes are never listed; plays (R-6.4) and burns (R-6.4.1, R-8.1) are.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { THEMES, type ThemeId } from '../src/app/theme/themes';
import { COLORS } from '../src/lobby/colorFight';
import type { Move } from '../src/engine/index';
import type { MoveLogEntry, SeatInfo } from '../src/session/local/types';
import { movesLog } from '../src/ui/logic/movesLog';
import { MovesSheet } from '../src/ui/screens/16-game-info/GameInfo';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
// One played move per card type, as the engine logs it (card ids: "0-9H", "1-10S", "0-JOKER-1").
const playFor = (rank: string, cardId: string): Move =>
  rank === 'JOKER' ? { type: 'joker', cardId } as unknown as Move
  : rank === '7' ? { type: 'split7', cardId, parts: [{ marbleId: 'm0-0', steps: 4 }, { marbleId: 'm0-1', steps: 3 }] } as unknown as Move
  : rank === '4' ? { type: 'back4', cardId, marbleId: 'm0-0' } as unknown as Move
  : rank === 'J' ? { type: 'switch', cardId, marbleId: 'm0-0', targetId: 'm1-0' } as unknown as Move
  : rank === 'A' || rank === 'K' ? { type: 'start', cardId } as unknown as Move
  : { type: 'forward', cardId, marbleId: 'm0-0', steps: Number(rank) || 12 } as unknown as Move;

const seatsFor = (color: (typeof COLORS)[number]): SeatInfo[] => [
  { seat: 0, name: 'P', color, controller: 'human', team: null },
  { seat: 1, name: 'Q', color: color === 'Red' ? 'Cyan' : 'Red', controller: 'bot', team: null },
];

describe('Recent plays shows every card played (§6.F, R-5.4, R-6.4)', () => {
  const ids = [...RANKS.flatMap((r, i) => [`${i % 2}-${r}${'SHDC'[i % 4]}`]), '0-JOKER-1', '1-JOKER-2'];
  for (const theme of THEMES as ThemeId[]) {
    for (const color of COLORS) {
      it(`${theme} · ${color}: a mini card for every rank, played and burned`, () => {
        let seq = 0;
        const history: MoveLogEntry[] = ids.flatMap((id) => {
          const rank = id.split('-')[1]!.replace(/[SHDC]$/, '');
          return [
            { seq: ++seq, seat: 0, action: { kind: 'move', move: playFor(rank, id) }, events: [], noMove: null },
            { seq: ++seq, seat: 0, action: { kind: 'discard', cardId: id }, events: [{ type: 'discard', seat: 0, cardId: id, timeout: false }], noMove: 'noLegal' },
          ] as MoveLogEntry[];
        });
        const seats = seatsFor(color);
        const rows = movesLog(history, seats, 0);
        expect(rows).toHaveLength(history.length);
        const html = renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: createElement(MovesSheet, { rows, onClose: () => {} }) }));
        const cards = [...html.matchAll(/class="gi-play-card"[^>]*><span class="card[^"]*"[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);
        expect(cards).toHaveLength(history.length);
        expect(html).not.toMatch(/undefined|NaN/);
        for (const label of cards) expect(label).toContain(color);
      });
    }
  }
});
