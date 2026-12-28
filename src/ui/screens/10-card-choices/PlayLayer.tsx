// 10 Card choices on the board (DESIGN-SPEC §6.F, §14.2; 09 card- and marble-selected, 10, 12 confirm-kill
// frames): lit spots with their action labels, kill spots with "kill?" / "confirm kill?", J switch rings, and
// the crowded-picker callouts. Drawn inside the Board, in its 385 × 385 units. Props only.
import { Fragment, type CSSProperties } from 'react';
import type { Color } from '../../../session/local/types';
import { BOARD_SIZE, homePoint, spacePoint, type Point } from '../../logic/boardGeometry';
import { HOLE_SIZE } from '../../logic/boardLayout';
import type { PathStep, PlayOverlay } from '../../logic/cardChoices';
import { BoardMarble } from '../../components/Marble/Marble';
import './card-choices.css';
import '../11-seven-split/seven-split.css';

type Lit = PlayOverlay['targets'][number];

/** One enlarged copy in the crowded picker (§14.2). */
export interface CalloutCopy {
  id: string;
  kind: 'marble' | 'target';
  /** The spot it stands for. */
  from: Point;
  /** Where the copy is drawn. */
  at: Point;
  /** A marble copy's colour. */
  color: Color | null;
  /** A lit-spot copy's label and kill flag. */
  label: string | null;
  kill: boolean;
}

export interface PlayLayerProps {
  n: number;
  viewer: number;
  targets: readonly Lit[];
  callouts: readonly CalloutCopy[] | null;
  onCallout(c: CalloutCopy): void;
  /** A 7: the picked marble's way, numbered by step (§14.4, Blake 2026-12-05); empty for other cards. */
  path: readonly PathStep[];
}

/** The lit spot is 22 px on a 14 px board space (09 frames): 1.57 × the space. */
const TARGET_K = 22 / 14;
const COPY = 36;

export function targetPoint(n: number, viewer: number, t: Pick<Lit, 'loc' | 'homeOwner'>): Point {
  if (t.loc.kind === 'track') return spacePoint(n, t.loc.index, viewer);
  if (t.loc.kind === 'home') return homePoint(n, t.homeOwner ?? viewer, t.loc.slot, viewer);
  return { x: -100, y: -100 };
}

/** Where a 7 step number sits: beside its spot, across the path (away from the board centre), never on it. */
function stepBadge(points: readonly Point[], i: number, gap: number): Point {
  const p = points[i]!;
  let near: Point | null = null;
  for (const [j, q] of points.entries()) if (j !== i && (!near || Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(near.x - p.x, near.y - p.y))) near = q;
  const c = BOARD_SIZE / 2;
  if (!near) return { x: p.x + gap * Math.SQRT1_2, y: p.y - gap * Math.SQRT1_2 };
  const d = Math.hypot(near.x - p.x, near.y - p.y) || 1;
  let nx = -(near.y - p.y) / d;
  let ny = (near.x - p.x) / d;
  if (nx * (p.x - c) + ny * (p.y - c) < 0) [nx, ny] = [-nx, -ny];
  return { x: p.x + nx * gap, y: p.y + ny * gap };
}

const STEP = 14;

export function PlayLayer({ n, viewer, targets, callouts, onCallout, path }: PlayLayerProps) {
  const size = HOLE_SIZE[n]! * TARGET_K;
  const box = (p: Point, s = size): CSSProperties => ({ left: p.x - s / 2, top: p.y - s / 2, width: s, height: s });
  const pathPoints = path.map((s) => targetPoint(n, viewer, s));
  return (
    <>
      {path.map((s, i) => {
        const p = pathPoints[i]!;
        const b = stepBadge(pathPoints, i, size / 2 + STEP / 2 - 2);
        return (
          <div key={`p${s.step}:${s.loc.kind}`} className="pl-path" data-ring={s.ring} data-kill={s.victims.length > 0 || undefined}>
            {s.ring === 'target' ? null : <span className="pl-ring" style={box(p, s.ring === 'land' ? size : HOLE_SIZE[n]! + 4)} />}
            {s.victims.length ? <span className="pl-halo pl-victim" aria-label="This 7 kills this marble" style={box(p)} /> : null}
            <span className="pl-step" aria-hidden="true" style={box(b, STEP)}>
              {s.step}
            </span>
          </div>
        );
      })}
      {targets.map((t) => {
        // A spot with an enlarged copy open shows its label on the copy only (critique F3).
        const inCallout = callouts?.some((c) => c.id === t.key) ?? false;
        const p = targetPoint(n, viewer, t);
        const kind = t.kill ? 'kill' : t.label === 'switch' ? 'switch' : 'move';
        const text = t.kill ? (t.marked ? 'confirm kill?' : 'kill?') : t.label;
        const aria = t.step ? `Move ${t.step}${t.kill ? ', kills' : ''}` : undefined;
        return (
          <div key={t.key} className="pl-spot" data-kind={kind} data-marked={t.marked || undefined}>
            {t.kill ? <span className="pl-halo" aria-hidden="true" style={box(p)} /> : null}
            <span className="pl-target" aria-label={aria ?? (t.kill ? 'Kill' : kind === 'switch' ? 'Switch with this marble' : 'Move here')} style={box(p)} />
            {text && !inCallout && !t.step ? (
              <span className="pl-label" style={{ left: p.x, top: p.y - size / 2 - 5 }}>
                {text}
              </span>
            ) : null}
          </div>
        );
      })}
      {callouts ? (
        <>
          <div className="pl-dim" aria-hidden="true" />
          <svg className="pl-lines" aria-hidden="true" width="385" height="385">
            {callouts.map((c) => (
              <line key={c.id} x1={c.from.x} y1={c.from.y} x2={c.at.x} y2={c.at.y} />
            ))}
          </svg>
          {callouts.map((c) =>
            c.kind === 'marble' ? (
              <button
                key={c.id}
                type="button"
                className="pl-copy"
                aria-label="Pick this marble"
                style={box(c.at, COPY)}
                onClick={(e) => {
                  e.stopPropagation();
                  onCallout(c);
                }}
              >
                <BoardMarble color={c.color!} size={COPY} at={{ x: COPY / 2, y: COPY / 2 }} />
              </button>
            ) : (
              <Fragment key={c.id}>
                <button
                  type="button"
                  className="pl-copy pl-copy-target"
                  data-kill={c.kill || undefined}
                  aria-label={c.kill ? 'Kill' : 'Move here'}
                  style={box(c.at, COPY)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCallout(c);
                  }}
                />
                {c.label ? (
                  <span className="pl-copy-label" style={{ left: c.at.x, top: c.at.y + COPY / 2 + 4 }}>
                    {c.label}
                  </span>
                ) : null}
              </Fragment>
            ),
          )}
        </>
      ) : null}
    </>
  );
}
