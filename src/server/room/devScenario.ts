// Scenario builder: sets up a State by seat. Tests use it to reach a position fast (CLAUDE.md Testing); the dev-only near-end start uses it too (phase-4 §5.2).
import { createSeededRng } from '../../engine/rng';
import { setupGame } from '../../engine/setup';
import type { Card, HomeSlot, Location, Mode, Phase, Rank, Settings, State } from '../../engine/types';

type Place = 'base' | number | 'H1' | 'H2' | 'H3' | 'H4';

export interface ScenarioSpec {
  n: number;
  mode?: Mode;
  settings?: Partial<Settings>;
  /** Up to 4 places per seat, for marbles m{seat}-0, -1, …; the rest stay in base. */
  marbles?: Record<number, Place[]>;
  /** Ranks per seat, e.g. ['A', '7', 'JOKER']. Seats not listed get an empty hand. */
  hands?: Record<number, string[]>;
  turn?: number;
  phase?: Phase;
  seed?: number;
}

function toLocation(p: Place): Location {
  if (p === 'base') return { kind: 'base' };
  if (typeof p === 'number') return { kind: 'track', index: p };
  return { kind: 'home', slot: Number(p.slice(1)) as HomeSlot };
}

export function scenario(spec: ScenarioSpec): State {
  const { n } = spec;
  const mode = spec.mode ?? (n === 4 ? '2v2' : 'FFA');
  const settings: Settings = {
    playerCount: n,
    mode,
    teammateControl: false,
    homeLock: false,
    openHands: false,
    turnTimerSeconds: null,
    ...spec.settings,
  };
  const base = setupGame(settings, createSeededRng(spec.seed ?? 1));
  const L = base.board.trackLength;
  for (const [seat, places] of Object.entries(spec.marbles ?? {})) {
    if (places.length > 4) throw new Error(`scenario: seat ${seat} has more than 4 marbles`);
    for (const p of places) {
      if (typeof p === 'number' && (!Number.isInteger(p) || p < 0 || p >= L)) {
        throw new Error(`scenario: track index ${p} is off the board (0..${L - 1})`);
      }
    }
  }

  // Marbles.
  const marbles = base.marbles.map((m) => {
    const k = Number(m.id.split('-')[1]);
    const place = spec.marbles?.[m.owner]?.[k];
    return place === undefined ? m : { ...m, loc: toLocation(place) };
  });
  const seen = new Set<string>();
  for (const m of marbles) {
    const key =
      m.loc.kind === 'track' ? `t${m.loc.index}` : m.loc.kind === 'home' ? `h${m.owner}-${m.loc.slot}` : null;
    if (key === null) continue;
    if (seen.has(key)) throw new Error(`scenario: two marbles at ${key}`);
    seen.add(key);
  }

  // Hands: take real cards of the requested ranks so ids stay unique and totals are conserved.
  const pool: Card[] = [...base.drawPile, ...base.hands.flat(), ...base.played, ...base.foldedPile];
  const hands: Card[][] = Array.from({ length: n }, () => []);
  for (let seat = 0; seat < n; seat++) {
    for (const rank of spec.hands?.[seat] ?? []) {
      const i = pool.findIndex((c) => c.rank === (rank as Rank));
      if (i < 0) throw new Error(`scenario: no ${rank} left in the deck`);
      hands[seat]!.push(pool.splice(i, 1)[0]!);
    }
  }

  const turnSeat = spec.turn ?? 0;
  return {
    ...base,
    marbles,
    hands,
    drawPile: pool,
    played: [],
    foldedPile: [],
    phase: spec.phase ?? 'play',
    // Keep R-4.3 / R-5.3 consistent: the seat to move leads, so the dealer is on its right.
    round: {
      ...base.round,
      dealer: (turnSeat - 1 + n) % n,
      leader: turnSeat,
      passes: Array.from({ length: n }, () => null),
      passTimedOut: Array.from({ length: n }, () => false),
      lastActor: null,
    },
    turn: { seat: turnSeat, number: 0, last: null },
  };
}
