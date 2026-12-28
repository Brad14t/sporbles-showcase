// 10 Card choices: what the hand box and the board show for a tap state (DESIGN-SPEC §6.F; the 09
// card-selected / marble-selected, 10 and 12 confirm-kill frames, whose copy is the same in every theme). Pure.
import type { Card } from '../../session/local/types';
import type { MoveIndex, Target } from './moveIndex';
import { sevenPath, type PathSpot } from './sevenPicker';
import { litMarbles, litTargets, sevenLeft, sevenOptions, sevenUsesPanel, type TapState } from './tapMachine';

/** One chip in the "7 · how far?" panel (11 seven-split). */
export interface SevenChip {
  key: string;
  steps: number;
  kill: boolean;
  home: boolean;
  marked: boolean;
}

export interface PlayOverlay {
  /** Hand title while a card is picked; null = the board's own title (09). */
  title: string | null;
  subtitle: string | null;
  /** The picked card: bold border, a little bigger (§6.F step 1). */
  selectedCard: string | null;
  /** Marbles with the pick ring: every movable one before a marble is picked, then the picked one. */
  rings: string[];
  /** The picked marble (a heavier ring than the movable ones, 09 marble-selected). */
  picked: string | null;
  targets: (Target & { marked: boolean })[];
  /** ⓧ cancels the picked card (C-160). */
  cancel: boolean;
  /** R-10.1: the Joker's Do nothing pill. */
  doNothing: boolean;
  /** The 7's chip panel, when the picked marble could also go home (Blake, 2026-12-04); else null. */
  panel: { left: number; keep: SevenChip[]; home: SevenChip[] } | null;
  /** A 7: every space the picked marble passes or lands on, with its step number and the marbles killed
   *  there (§14.4, R-10.7.3, Blake 2026-12-05). */
  sevenPath: PathStep[];
}

/** A path spot as drawn: 'target' = a lit, tappable spot draws it; 'land' = a landing spot while the chip panel
 *  picks (solid ring, stronger than 'pass'; R3, Blake 2026-12-05); 'pass' = only passed (faint dashed ring). */
export type PathStep = PathSpot & { ring: 'target' | 'land' | 'pass' };

const NONE: PlayOverlay = { title: null, subtitle: null, selectedCard: null, rings: [], picked: null, targets: [], cancel: false, doNothing: false, panel: null, sevenPath: [] };
const KILLS = 'Red = this move kills a marble';

export function playOverlay(st: TapState, ix: MoveIndex, rankOf: (cardId: string) => Card['rank'], nameOf: (seat: number) => string): PlayOverlay {
  if (st.kind === 'idle') return NONE;
  const e = ix.card(st.cardId);
  if (!e) return NONE;
  const rank = rankOf(st.cardId);
  const r = rank === 'JOKER' ? 'Joker' : rank;
  const marked = st.kind === 'confirmKill' ? st.target : st.kind === 'seven' ? st.marked : null;
  const targets = litTargets(st, ix).map((t) => ({ ...t, marked: t.key === marked }));
  const rings = st.kind === 'card' ? litMarbles(st, ix) : st.marbleId ? [st.marbleId] : [];
  const picked = st.kind === 'card' ? null : st.marbleId;
  const base = { selectedCard: st.cardId, rings, picked, targets, cancel: true, doNothing: e.doNothing !== null, panel: null, sevenPath: [] as PathStep[] };
  const anyKill = targets.some((t) => t.kill);

  if (st.kind === 'seven') {
    const opts = sevenOptions(st, ix);
    const left = sevenLeft(st);
    const chips = sevenUsesPanel(opts) ? opts.map((o) => ({ key: o.key, steps: o.steps, kill: o.kill, home: o.goHome === true, marked: o.key === st.marked })) : null;
    const panel = chips ? { left, keep: chips.filter((c) => !c.home), home: chips.filter((c) => c.home) } : null;
    const spots = st.marbleId ? sevenPath(ix.legal, st.cardId, st.parts, st.marbleId, ix.preview).spots : [];
    const path = spots.map((x): PathStep => ({ ...x, ring: !x.landing ? 'pass' : panel ? 'land' : 'target' }));
    const seven = { ...base, rings: st.marbleId ? [st.marbleId] : litMarbles(st, ix), picked: st.marbleId, panel, sevenPath: path };
    const m = opts.find((o) => o.key === st.marked);
    if (m) return { ...seven, title: `Tap the red spot again to kill ${m.victims[0] === undefined ? 'this marble' : nameOf(m.victims[0])}`, subtitle: null };
    const sub = opts.some((o) => o.kill) ? KILLS : null;
    if (st.marbleId === null) return { ...seven, title: left === 7 ? '7 · tap a marble to move' : `7 · ${left} left · tap a marble`, subtitle: null };
    if (panel) return { ...seven, title: '7 · pick how far to move this marble', subtitle: sub };
    return { ...seven, title: left === 7 ? '7 · tap how far to move' : `7 · ${left} left for this marble`, subtitle: sub };
  }

  if (st.kind === 'confirmKill') {
    const t = targets.find((x) => x.marked);
    const victim = t?.victims[0];
    return { ...base, title: `Tap the red spot again to kill ${victim === undefined ? 'this marble' : nameOf(victim)}`, subtitle: null };
  }
  if (rank === 'JOKER') return { ...base, title: 'Joker', subtitle: 'Start, or do nothing' };

  const sub = anyKill ? KILLS : null;
  const has = (label: string) => targets.some((t) => t.label === label);
  if (has('Home')) return { ...base, title: `${r} · go home or keep going`, subtitle: sub };
  if (has('switch')) return { ...base, title: has('+11') ? 'J · move 11 or tap a marble to switch with' : 'J · tap a marble to switch with', subtitle: sub };
  const starts = e.startTargets.length > 0;
  if (st.kind === 'card') {
    if (rings.length === 0) return { ...base, title: `${r} · tap where to go`, subtitle: sub };
    return { ...base, title: starts ? `${r} · tap Start or a marble` : `${r} · tap a marble to move`, subtitle: sub };
  }
  return { ...base, title: starts ? `${r} · tap where to go` : `${r} · tap where to move`, subtitle: sub };
}
