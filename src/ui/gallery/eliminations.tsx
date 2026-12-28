// 18 Eliminations in the dev gallery: the frames' scene (Max, Orange, on track 70 plays a 5 and eliminates
// Blake's Lime marble on track 3; Anvil and Blade strike from track 2), drawn on the 09 default board, with the
// real effect looping so it can be compared with the animation page embedded in each 18 frame.
import { useEffect, useState } from 'react';
import type { ThemeId } from '../../app/theme/themes';
import { BOARD_FIXTURES } from '../fixtures/board';
import { basePoint, spacePoint } from '../logic/boardGeometry';
import { ELIMINATIONS, type EliminationType } from '../logic/eliminationTiming';
import { buildElimination } from '../screens/18-eliminations/animation';
import { galleryBoard } from './board';

const TYPES: Record<string, EliminationType> = { lightning: 1, tnt: 2, fireball: 3, anvil: 4, blade: 5, vortex: 6 };

export function GalleryElimination({ state, theme }: { state: string; theme: ThemeId }) {
  const type = TYPES[state];
  const [run, setRun] = useState(0);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const built = type
    ? buildElimination({
        id: `g${run}`,
        type,
        theme,
        A: spacePoint(4, ELIMINATIONS[type].range === 'short' ? 2 : 70, 0),
        V: spacePoint(4, 3, 0),
        H: basePoint(4, 0, 2, 0),
        attacker: '#FF8A00',
        victim: '#7CE800',
        reduced: reduced ?? false,
        startAt: 0,
        speed: 1,
      })
    : null;
  useEffect(() => {
    if (!built) return;
    const t = setTimeout(() => setRun((r) => r + 1), built.shownMs + 1200);
    return () => clearTimeout(t);
  }, [built?.shownMs, run]);
  const f = BOARD_FIXTURES.default;
  if (!type || !built || !f) return null;
  // Max's marble on its start square, Blake's on track 3 (the frames' kill scene).
  const marbles = f.marbles.map((m) =>
    m.id === 'm1-0' ? { ...m, loc: { kind: 'track' as const, index: ELIMINATIONS[type].range === 'short' ? 2 : 70 }, baseSlot: null }
    : m.id === 'm0-0' ? { ...m, loc: { kind: 'track' as const, index: 3 }, baseSlot: null }
    : m,
  );
  return galleryBoard('default', theme, { elims: [{ key: `g${run}`, css: built.css, html: built.html }], hidden: new Set(['m1-0', 'm0-0']) }, { ...f, marbles, trail: [] });
}
