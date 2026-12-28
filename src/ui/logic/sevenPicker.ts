// The 7 picker (R-10.7.1–R-10.7.9, C-080–C-094; DESIGN-SPEC §6.F "7 picker", §14.4). Options come from the
// legal splits that start with the parts chosen so far (addendum Q6: prefix filter). Pure.
import type { Move, MovePreview } from '../../session/local/types';

type Split = Extract<Move, { type: 'split7' }>;
type SplitPart = Split['parts'][number];
type Location = MovePreview['marbles'][number]['to'];

/** One part that can come next. goHome: true = into home, false = past home, null = no choice there. */
export interface NextPart {
  marbleId: string;
  steps: number;
  goHome: boolean | null;
}

const same = (a: SplitPart, b: SplitPart) => a.marbleId === b.marbleId && a.steps === b.steps && (a.goHome ?? null) === (b.goHome ?? null);

/** The legal splits for this 7 that start with `parts`. */
function matching(legal: readonly Move[], cardId: string, parts: readonly SplitPart[]): Split[] {
  return legal.filter(
    (m): m is Split => m.type === 'split7' && m.cardId === cardId && m.parts.length >= parts.length && parts.every((p, i) => same(m.parts[i]!, p)),
  );
}

/** Every distinct part that can come next after `partsSoFar` (prefix filter over legalMoves). */
export function nextParts(legal: readonly Move[], cardId: string, partsSoFar: readonly SplitPart[]): NextPart[] {
  const out = new Map<string, NextPart>();
  for (const m of matching(legal, cardId, partsSoFar)) {
    const p = m.parts[partsSoFar.length];
    if (!p) continue;
    const n = { marbleId: p.marbleId, steps: p.steps, goHome: p.goHome ?? null };
    out.set(`${n.marbleId}:${n.steps}:${n.goHome}`, n);
  }
  return [...out.values()];
}

/** A next part with what the board shows for it. */
export interface SevenStep extends NextPart {
  /** R-10.7.3: this part passes or lands on a marble (red box). */
  kill: boolean;
  /** Seats it kills, in order (12 confirm-kill names the first). */
  victims: number[];
  /** Where the marble ends this part. */
  to: Location;
  /** Whose home lane `to` is in (home spots only). */
  homeOwner: number | null;
  /** The whole move when this part uses the last of the 7; else null (the rest carries on). */
  complete: Split | null;
}

const ownerOf = (marbleId: string): number => Number(/^m(\d+)-/.exec(marbleId)?.[1] ?? -1);

/** nextParts with each part's kills and end spot, read from previewMove on a legal split that contains it. */
export function sevenSteps(legal: readonly Move[], cardId: string, partsSoFar: readonly SplitPart[], preview: (m: Move) => MovePreview | null): SevenStep[] {
  const k = partsSoFar.length;
  const used = partsSoFar.reduce((a, p) => a + p.steps, 0);
  const splits = matching(legal, cardId, partsSoFar);
  return nextParts(legal, cardId, partsSoFar).flatMap((n) => {
    const part: SplitPart = n.goHome === null ? { marbleId: n.marbleId, steps: n.steps } : { marbleId: n.marbleId, steps: n.steps, goHome: n.goHome };
    const example = splits.find((m) => same(m.parts[k]!, part))!;
    const p = preview(example);
    if (!p) return [];
    const mover = p.marbles.find((x) => x.part === k);
    if (!mover) return [];
    const kills = p.kills.filter((x) => x.part === k);
    const done = used + n.steps === 7;
    return [
      {
        ...n,
        kill: kills.length > 0,
        victims: kills.map((x) => x.victimSeat),
        to: mover.to,
        homeOwner: mover.to.kind === 'home' ? ownerOf(n.marbleId) : null,
        complete: done ? example : null,
      },
    ];
  });
}

/**
 * The board while a 7 is being split (11 seven-split-parts): the parts chosen so far already moved, and
 * marbles they kill back in base. Read from previewMove on a legal split that starts with them.
 */
export function sevenBoard<M extends { id: string; loc: Location }>(
  marbles: readonly M[],
  legal: readonly Move[],
  cardId: string,
  partsSoFar: readonly SplitPart[],
  preview: (m: Move) => MovePreview | null,
): M[] {
  if (partsSoFar.length === 0) return [...marbles];
  const example = matching(legal, cardId, partsSoFar)[0];
  const p = example ? preview(example) : null;
  if (!p) return [...marbles];
  const k = partsSoFar.length;
  const at = new Map<string, Location>();
  for (const x of p.marbles) if (x.part !== null && x.part < k) at.set(x.marbleId, x.to);
  for (const x of p.kills) if (x.part !== null && x.part < k) at.set(x.marbleId, { kind: 'base' });
  return marbles.map((m) => (at.has(m.id) ? { ...m, loc: at.get(m.id)! } : m));
}

/** One space on the picked marble's way (DESIGN-SPEC §14.4, Blake 2026-12-05). */
export interface PathSpot {
  /** Steps from where the marble stands (1–7, counting what is left of the 7). */
  step: number;
  loc: Location;
  /** Whose home lane `loc` is in (home spots only). */
  homeOwner: number | null;
  /** Some legal next part ends here: the spot can be tapped. Otherwise the marble only passes it. */
  landing: boolean;
  /** R-10.7.3: marbles a part through or onto this spot kills (they sit here now). */
  victims: string[];
}

/**
 * Every space the picked marble passes or lands on over its legal next parts, numbered by step, with every
 * marble those parts kill on the way (R-10.7.3: passed or landed on). Read from previewMove paths on legal
 * splits only (R-6.4.4); a fork at Home Entry shows both ways.
 */
export function sevenPath(
  legal: readonly Move[],
  cardId: string,
  partsSoFar: readonly SplitPart[],
  marbleId: string,
  preview: (m: Move) => MovePreview | null,
): { spots: PathSpot[]; victims: string[] } {
  const k = partsSoFar.length;
  const owner = ownerOf(marbleId);
  const tried = new Set<string>();
  const spots = new Map<string, PathSpot>();
  for (const m of matching(legal, cardId, partsSoFar)) {
    const part = m.parts[k];
    if (!part || part.marbleId !== marbleId) continue;
    const key = `${part.steps}:${part.goHome ?? null}`;
    if (tried.has(key)) continue;
    tried.add(key);
    const p = preview(m);
    const mover = p?.marbles.find((x) => x.part === k);
    if (!p || !mover) continue;
    const kills = p.kills.filter((x) => x.part === k);
    mover.path.forEach((loc, i) => {
      const id = loc.kind === 'track' ? `t${loc.index}` : loc.kind === 'home' ? `h${loc.slot}` : 'b';
      const s = spots.get(id) ?? { step: i + 1, loc, homeOwner: loc.kind === 'home' ? owner : null, landing: false, victims: [] };
      if (i === mover.path.length - 1) s.landing = true;
      for (const x of kills) if (loc.kind === 'track' && x.index === loc.index && !s.victims.includes(x.marbleId)) s.victims.push(x.marbleId);
      spots.set(id, s);
    });
  }
  const list = [...spots.values()].sort((a, b) => a.step - b.step || Number(a.loc.kind === 'home') - Number(b.loc.kind === 'home'));
  return { spots: list, victims: list.flatMap((s) => s.victims) };
}
