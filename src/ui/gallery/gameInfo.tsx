// 16 Game info in the dev gallery: the sheets with the 16 frames' data, over the 09 default board.
import { useState } from 'react';
import type { ThemeId } from '../../app/theme/themes';
import type { Card, SeatInfo } from '../../session/local/types';
import { handsRows, killRanking, type MoveRow } from '../logic/movesLog';
import { HandsSheet, KillsSheet, MovesSheet } from '../screens/16-game-info/GameInfo';
import { galleryBoard } from './board';

const noop = () => {};
const SEATS: SeatInfo[] = [
  { seat: 0, name: 'Blake', color: 'Lime', controller: 'human', team: null },
  { seat: 1, name: 'Sam', color: 'Magenta', controller: 'bot', team: null },
  { seat: 2, name: 'Jo', color: 'Cyan', controller: 'bot', team: null },
  { seat: 3, name: 'Max', color: 'Orange', controller: 'bot', team: null },
];
const at = (seat: number) => ({ seat, name: SEATS[seat]!.name, color: SEATS[seat]!.color });
// 16 kills / deaths frames: Blake 3 · 1 ⚡, Max 2 · 1, Jo 1 · 0, Sam 0; deaths Sam 3, Jo 2, Blake 1, Max 0.
const STATS = [{ kills: 3, eliminations: 1, deaths: 1 }, { kills: 0, eliminations: 0, deaths: 3 }, { kills: 1, eliminations: 0, deaths: 2 }, { kills: 2, eliminations: 1, deaths: 0 }];
// 16 recent-plays frame, newest first (split over rounds 1 and 2 for the round headers, Blake 2026-12-05).
const PLAYS: MoveRow[] = [
  { key: '6', ...at(0), rank: '9', text: 'Moved 9 · sent Max home', round: 2, tags: ['KILL'] },
  { key: '5', ...at(3), rank: '3', text: 'Moved 3', round: 2, tags: [] },
  { key: '4', ...at(2), rank: 'K', text: 'Started a marble', round: 2, tags: [] },
  { key: '3', ...at(1), rank: '7', text: 'Split 7 · 4 + 3', round: 1, tags: ['HOME'] },
  { key: '2', ...at(0), rank: 'J', text: 'Switched with Jo', round: 1, tags: [] },
  { key: '1', ...at(3), rank: '5', text: 'No legal move', round: 1, tags: ['BURN'] },
];
const card = (rank: string, i: number): Card => ({ id: `h${i}`, rank: rank as Card['rank'], suit: null, deck: 0 });
// 16 open-hands frame: Sam 4 · 8 · K · Q, Jo 2 · 7 · J · A, Max 5 · 10 · 3.
const HANDS = [[], ['4', '8', 'K', 'Q'], ['2', '7', 'J', 'A'], ['5', '10', '3']].map((h, s) => h.map((r, i) => card(r, s * 10 + i)));

export function GalleryGameInfo({ state, theme }: { state: string; theme: ThemeId }) {
  const [tab, setTab] = useState<'kills' | 'deaths'>(state === 'deaths' ? 'deaths' : 'kills');
  const sheet =
    state === 'kills' || state === 'deaths' ? <KillsSheet rows={killRanking(STATS, SEATS, tab)} tab={tab} onTab={setTab} onClose={noop} />
    : state === 'recent-plays' ? <MovesSheet rows={PLAYS} onClose={noop} />
    : state === 'recent-plays-empty' ? <MovesSheet rows={[]} onClose={noop} />
    : state === 'open-hands' ? <HandsSheet rows={handsRows({ settings: { openHands: true } as never, hands: HANDS }, SEATS, 0) ?? []} onClose={noop} />
    : null;
  if (state !== 'open-hands-button' && !sheet) return null;
  return galleryBoard('default', theme, { sheet, onSheet: noop }, null, state === 'open-hands-button' || state === 'open-hands');
}
