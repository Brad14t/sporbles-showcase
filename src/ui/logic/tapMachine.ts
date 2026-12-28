// Tap card → tap marble → tap a lit space (R-6.4.3), with a second tap only for kills (C-180, C-181) and
// changes or ⓧ allowed until a space is tapped (C-160). Pure: no move is played that isn't in the index.
import type { Move } from '../../session/local/types';
import type { MoveIndex, Target } from './moveIndex';
import { nextParts, sevenSteps, type SevenStep } from './sevenPicker';

type SplitPart = Extract<Move, { type: 'split7' }>['parts'][number];

export type TapState =
  | { kind: 'idle' }
  | { kind: 'card'; cardId: string }
  | { kind: 'marble'; cardId: string; marbleId: string }
  /** C-181: a kill target marked "confirm kill?"; `marbleId` is the marble picked before (null for a Start). */
  | { kind: 'confirmKill'; cardId: string; marbleId: string | null; target: string; move: Move }
  /** R-10.7: a 7 being split part by part; nothing is sent until the last part (ⓧ cancels until then, Blake 2026-12-04). */
  | { kind: 'seven'; cardId: string; parts: SplitPart[]; marbleId: string | null; marked: string | null };

export type TapEvent =
  | { kind: 'card'; id: string }
  | { kind: 'marble'; id: string }
  | { kind: 'target'; id: string }
  /** ⓧ in the hand box. */
  | { kind: 'cancel' }
  /** R-10.1: the Joker's Do nothing pill. */
  | { kind: 'doNothing' }
  /** A tap on the board that hits nothing lit. */
  | { kind: 'elsewhere' };

export const initialTap = (): TapState => ({ kind: 'idle' });

const IDLE: TapState = { kind: 'idle' };

const used = (parts: readonly SplitPart[]) => parts.reduce((a, p) => a + p.steps, 0);
/** Marbles that can take the next part of the 7. */
function sevenMarbles(ix: MoveIndex, cardId: string, parts: readonly SplitPart[]): string[] {
  return [...new Set(nextParts(ix.legal, cardId, parts).map((p) => p.marbleId))];
}
/** The 7 with `parts` chosen: a lone marble for the next part is picked for the player. */
function sevenState(ix: MoveIndex, cardId: string, parts: SplitPart[]): TapState {
  const ms = sevenMarbles(ix, cardId, parts);
  return { kind: 'seven', cardId, parts, marbleId: ms.length === 1 ? ms[0]! : null, marked: null };
}
const stepKey = (s: Pick<SevenStep, 'marbleId' | 'steps' | 'goHome'>) => `7:${s.marbleId}:${s.steps}:${s.goHome}`;

/** The picked marble's next parts (board numbers and chips), with kills and end spots (R-10.7.3). */
export function sevenOptions(st: TapState, ix: MoveIndex): (SevenStep & { key: string })[] {
  if (st.kind !== 'seven' || st.marbleId === null) return [];
  return sevenSteps(ix.legal, st.cardId, st.parts, ix.preview)
    .filter((x) => x.marbleId === st.marbleId)
    .map((x) => ({ ...x, key: stepKey(x) }))
    .sort((a, b) => a.steps - b.steps || Number(a.goHome) - Number(b.goHome));
}
/** Blake, 2026-12-04: a marble that could also go home picks from the chip panel, not board numbers. */
export const sevenUsesPanel = (opts: readonly SevenStep[]) => opts.some((o) => o.goHome === true);
export const sevenLeft = (st: Extract<TapState, { kind: 'seven' }>) => 7 - used(st.parts);

/** After a card tap: a lone marble the card moves (other than by starting) is picked for the player (Blake, 2026-12-04). */
function pickCard(cardId: string, ix: MoveIndex): TapState {
  const e = ix.card(cardId)!;
  if (e.sevens.length > 0) return sevenState(ix, cardId, []);
  return e.marbles.length === 1 && e.sevens.length === 0 ? { kind: 'marble', cardId, marbleId: e.marbles[0]! } : { kind: 'card', cardId };
}

/** The selection a confirmKill sits on. */
function base(st: Extract<TapState, { kind: 'confirmKill' }>): TapState {
  return st.marbleId === null ? { kind: 'card', cardId: st.cardId } : { kind: 'marble', cardId: st.cardId, marbleId: st.marbleId };
}

/** Marbles that get a ring: the ones the picked card can move (C-162; DESIGN-SPEC §6.F). */
export function litMarbles(st: TapState, ix: MoveIndex): string[] {
  if (st.kind === 'idle') return [];
  if (st.kind === 'seven') return sevenMarbles(ix, st.cardId, st.parts);
  const e = ix.card(st.cardId);
  return e ? [...e.marbles] : [];
}

/** Spaces that light: the card's Start spots, then the picked marble's targets. */
export function litTargets(st: TapState, ix: MoveIndex): Target[] {
  if (st.kind === 'idle') return [];
  if (st.kind === 'seven') {
    const opts = sevenOptions(st, ix);
    if (sevenUsesPanel(opts)) return [];
    return opts.map((o) => ({ key: o.key, step: o.steps, loc: o.to, homeOwner: o.homeOwner, marbleId: o.marbleId, label: null, kill: o.kill, victims: o.victims, move: o.complete ?? { type: 'jokerNothing', cardId: st.cardId } }));
  }
  const e = ix.card(st.cardId);
  if (!e) return [];
  const marbleId = st.kind === 'card' ? null : st.marbleId;
  return [...e.startTargets, ...(marbleId ? (e.targetsByMarble[marbleId] ?? []) : [])];
}

export function tap(st: TapState, ev: TapEvent, ix: MoveIndex): { state: TapState; play: Move | null } {
  const stay = { state: st, play: null };
  if (st.kind === 'seven' && ev.kind !== 'cancel' && ev.kind !== 'card') return tapSeven(st, ev, ix);
  switch (ev.kind) {
    case 'cancel':
      return { state: IDLE, play: null };
    case 'card':
      // R-6.4.4: a card with no legal move can't be picked.
      if (!ix.playable(ev.id)) return stay;
      return { state: pickCard(ev.id, ix), play: null };
    case 'doNothing': {
      if (st.kind === 'idle') return stay;
      const m = ix.card(st.cardId)?.doNothing ?? null;
      return m ? { state: IDLE, play: m } : stay;
    }
    case 'elsewhere':
      return st.kind === 'confirmKill' ? { state: base(st), play: null } : stay;
    case 'marble': {
      if (st.kind === 'idle') return stay;
      const e = ix.card(st.cardId);
      if (!e || !e.marbles.includes(ev.id)) return st.kind === 'confirmKill' ? { state: base(st), play: null } : stay;
      return { state: { kind: 'marble', cardId: st.cardId, marbleId: ev.id }, play: null };
    }
    case 'target': {
      if (st.kind === 'idle') return stay;
      if (st.kind === 'confirmKill') {
        // C-181: a second tap on the marked space plays it; any other tap only unmarks.
        return ev.id === st.target ? { state: IDLE, play: st.move } : { state: base(st), play: null };
      }
      const t = litTargets(st, ix).find((x) => x.key === ev.id);
      if (!t) return stay;
      if (t.kill) return { state: { kind: 'confirmKill', cardId: st.cardId, marbleId: st.kind === 'marble' ? st.marbleId : null, target: t.key, move: t.move }, play: null };
      return { state: IDLE, play: t.move };
    }
  }
}

function tapSeven(st: Extract<TapState, { kind: 'seven' }>, ev: TapEvent, ix: MoveIndex): { state: TapState; play: Move | null } {
  const stay = { state: st, play: null };
  switch (ev.kind) {
    case 'elsewhere':
    case 'doNothing':
      return st.marked ? { state: { ...st, marked: null }, play: null } : stay;
    case 'marble':
      if (!sevenMarbles(ix, st.cardId, st.parts).includes(ev.id)) return st.marked ? { state: { ...st, marked: null }, play: null } : stay;
      return { state: { ...st, marbleId: ev.id, marked: null }, play: null };
    case 'target': {
      const o = sevenOptions(st, ix).find((x) => x.key === ev.id);
      if (!o) return st.marked ? { state: { ...st, marked: null }, play: null } : stay;
      // C-181 / R-10.7.3: a part that kills is marked first; a second tap on it goes on.
      if (o.kill && st.marked !== o.key) return { state: { ...st, marked: o.key }, play: null };
      if (o.complete) return { state: IDLE, play: o.complete };
      const part: SplitPart = o.goHome === null ? { marbleId: o.marbleId, steps: o.steps } : { marbleId: o.marbleId, steps: o.steps, goHome: o.goHome };
      return { state: sevenState(ix, st.cardId, [...st.parts, part]), play: null };
    }
    default:
      return stay;
  }
}
