// Dev-only starts (phase-4-online §5.2): refused unless the Worker env has DEV_STARTS = "1". A game started this way is
// `dev: true` and is never recorded.
import type { Settings, State } from '../../engine/index';
import { scenario } from './devScenario';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

/**
 * Every seat close to finishing: two or three marbles already home, the rest a few spaces before Home Entry,
 * four cards each, in the play phase. Seeded, so each seed gives a different mix.
 */
export function nearEnd(settings: Settings, seed: number): State {
  const n = settings.playerCount;
  const L = 18 * n; // R-2.1
  const marbles: Record<number, (number | 'H1' | 'H2' | 'H3' | 'H4')[]> = {};
  const hands: Record<number, string[]> = {};
  for (let seat = 0; seat < n; seat++) {
    const entry = (18 * seat - 2 + L) % L;
    const d = 1 + ((seed + seat) % 6);
    const home: ('H2' | 'H3' | 'H4')[] = (seed + seat) % 2 ? ['H2', 'H3', 'H4'] : ['H3', 'H4'];
    const track = home.length === 3 ? [(entry - d + L) % L] : [(entry - d + L) % L, (entry - d - 5 + L) % L];
    marbles[seat] = [...home, ...track];
    hands[seat] = [0, 1, 2, 3].map((j) => RANKS[(seed * 3 + seat * 4 + j) % RANKS.length]!);
  }
  return scenario({ n, mode: settings.mode, settings, marbles, hands, turn: seed % n, seed });
}
