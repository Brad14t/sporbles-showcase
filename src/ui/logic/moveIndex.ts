// What each card in the hand can do, grouped for tapping (R-6.4.3, R-6.4.4, C-162). Pure: built only from
// legalMoves and previewMove, so the UI never decides legality itself (phase-3-ui §5).
import type { Move, MovePreview } from '../../session/local/types';

type Location = MovePreview['marbles'][number]['to'];

/** One space that lights for a card (C-162: each use of a card is its own target). */
export interface Target {
  /** Unique within its card. */
  key: string;
  /** A 7 part: the step number drawn in the spot (§14.4); null for other cards. */
  step: number | null;
  /** Where it lights: the moving marble's end spot (for a J switch, the partner's spot). */
  loc: Location;
  /** Whose home lane `loc` is in (home spots only); otherwise null. */
  homeOwner: number | null;
  /** The marble that moves. */
  marbleId: string;
  /** The action only, never a player (DESIGN-SPEC §6.F, C-162). Null for a single-use card. */
  label: 'Start' | 'switch' | 'Home' | 'Keep going' | `+${number}` | null;
  /** previewMove found a kill: the first tap only marks it (C-181). */
  kill: boolean;
  /** Seats whose marbles this move kills, in event order (12 confirm-kill names the first). */
  victims: number[];
  move: Move;
}

export interface CardEntry {
  cardId: string;
  /** Start spots light as soon as the card is picked: base marbles are interchangeable (Blake, 2026-12-04). */
  startTargets: Target[];
  /** Marbles the card can move other than by starting, in legalMoves order. */
  marbles: string[];
  targetsByMarble: Record<string, Target[]>;
  /** R-10.1: the Joker's "Do nothing". */
  doNothing: Move | null;
  /** A 7: its splits are picked part by part (11 Seven split). */
  sevens: Extract<Move, { type: 'split7' }>[];
}

export interface MoveIndex {
  playable(cardId: string): boolean;
  card(cardId: string): CardEntry | null;
  /** previewMove for this board (the 7 picker reads kills and end spots per part). */
  preview(m: Move): MovePreview | null;
  /** Every legal move the index was built from. */
  legal: readonly Move[];
}

export const ownerOf = (marbleId: string): number => Number(/^m(\d+)-/.exec(marbleId)?.[1] ?? -1);

const locKey = (l: Location, owner: number | null) => (l.kind === 'track' ? `t${l.index}` : l.kind === 'home' ? `h${owner}-${l.slot}` : `b`);

export function buildMoveIndex(legal: readonly Move[], preview: (m: Move) => MovePreview | null): MoveIndex {
  const cards = new Map<string, CardEntry>();
  const entry = (cardId: string): CardEntry => {
    let e = cards.get(cardId);
    if (!e) {
      e = { cardId, startTargets: [], marbles: [], targetsByMarble: {}, doNothing: null, sevens: [] };
      cards.set(cardId, e);
    }
    return e;
  };
  // A card with more than one kind of use labels its spots (A/K: Start + "+1"/"+13"; J: "+11" + switch).
  const kinds = new Map<string, Set<string>>();
  for (const m of legal) {
    const k = kinds.get(m.cardId) ?? new Set<string>();
    k.add(m.type);
    kinds.set(m.cardId, k);
  }
  // Owners whose marbles this seat moves; a switch between two of them is listed once by the engine.
  const controlled = new Set(legal.flatMap((m) => ('marbleId' in m ? [ownerOf(m.marbleId)] : [])));

  const add = (e: CardEntry, marbleId: string, t: Omit<Target, 'key'>) => {
    const list = (e.targetsByMarble[marbleId] ??= []);
    if (!e.marbles.includes(marbleId)) e.marbles.push(marbleId);
    list.push({ ...t, key: `${locKey(t.loc, t.homeOwner)}:${t.label ?? ''}:${list.length}` });
  };

  for (const m of legal) {
    const e = entry(m.cardId);
    if (m.type === 'jokerNothing') {
      e.doNothing = m;
      continue;
    }
    if (m.type === 'split7') {
      e.sevens.push(m);
      continue;
    }
    const p = preview(m);
    if (!p || p.marbles.length === 0) continue;
    const to = p.marbles[0]!.to;
    const homeOwner = to.kind === 'home' ? ownerOf(m.marbleId) : null;
    const kill = p.kills.length > 0;
    const victims = p.kills.map((k) => k.victimSeat);
    const multi = (kinds.get(m.cardId)?.size ?? 0) > 1;
    if (m.type === 'start') {
      e.startTargets.push({ key: `${locKey(to, null)}:Start:${e.startTargets.length}`, loc: to, homeOwner: null, step: null, marbleId: m.marbleId, label: 'Start', kill, victims, move: m });
    } else if (m.type === 'switch') {
      add(e, m.marbleId, { loc: to, homeOwner: null, step: null, marbleId: m.marbleId, label: 'switch', kill, victims, move: m });
      // R-10.5: the same swap, picked from the other marble when this seat moves it too.
      if (controlled.has(ownerOf(m.targetId))) {
        add(e, m.targetId, { loc: p.marbles[0]!.from, homeOwner: null, step: null, marbleId: m.targetId, label: 'switch', kill, victims, move: m });
      }
    } else {
      const label: Target['label'] =
        m.type === 'forward' && m.goHome === true ? 'Home'
        : m.type === 'forward' && m.goHome === false ? 'Keep going'
        : m.type === 'forward' && multi ? `+${m.steps}`
        : null;
      add(e, m.marbleId, { loc: to, homeOwner, step: null, marbleId: m.marbleId, label, kill, victims, move: m });
    }
  }

  return {
    playable: (id) => cards.has(id),
    card: (id) => cards.get(id) ?? null,
    preview,
    legal,
  };
}
