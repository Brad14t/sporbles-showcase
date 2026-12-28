// The 09 board (DESIGN-SPEC §6.D–F; board-geometry-3-to-8.json). Drawn from the viewer's seat; marbles fly
// straight between spots (the 7's per-spot walk comes in Step 5). Theme art comes from the frames (art.ts).
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import type { Card as EngineCard, Color, SeatInfo, SeatView } from '../../../session/local/types';
import { spacePoint, homePoint, basePoint, trackLength, BOARD_SIZE } from '../../logic/boardGeometry';
import { baseBoxes, HOLE_SIZE, marblePoints, type BaseSlot, type TrailSpot } from '../../logic/boardLayout';
import { Card } from '../Card/Card';
import { BoardMarble } from '../Marble/Marble';
import { BOARD_ART } from './art';
import './board.css';

const SPACES_PER_SEAT = 18; // R-2.1, R-2.2: seat k's Starter Spot is 18k

export interface BoardProps {
  view: Pick<SeatView, 'settings' | 'marbles'>;
  viewer: number;
  seats: readonly SeatInfo[];
  slots: Readonly<Record<string, BaseSlot>>;
  /** Empty when "Highlight last move" is OFF. */
  trail: readonly TrailSpot[];
  /** The card in the middle: the last one played or burned this round. */
  centre: { card: Pick<EngineCard, 'rank'>; color: Color } | null;
  /** A tap on the board, in board units (385 × 385). */
  onTap?(at: { x: number; y: number }): void;
  /** Marbles with the pick ring (10 Card choices). */
  rings?: ReadonlySet<string>;
  /** The picked marble: the heavier ring. */
  picked?: string | null;
  /** Marbles drawn away from their spot while they animate (a 7's walk, the fly-back arc). */
  walk?: Readonly<Record<string, { x: number; y: number }>>;
  /** Marbles not drawn for now: an elimination draws its own enlarged copies (18). */
  hidden?: ReadonlySet<string>;
  /** Lit spots, labels and callouts, drawn above the marbles. */
  overlay?: ReactNode;
}

const mvar = (c: Color) => ({ '--m': `var(--sp-marble-${c.toLowerCase()})` }) as CSSProperties;

export function Board({ view, viewer, seats, slots, trail, centre, onTap, rings, picked, overlay, walk, hidden }: BoardProps) {
  const { theme } = useTheme();
  const n = view.settings.playerCount;
  const h = HOLE_SIZE[n]!;
  const at = (p: { x: number; y: number }, size = h): CSSProperties => ({ left: p.x - size / 2, top: p.y - size / 2 });
  const color = (seat: number) => seats[seat]!.color;
  const starters = new Set(Array.from({ length: n }, (_, k) => SPACES_PER_SEAT * k));
  const points = marblePoints(view, viewer, slots);
  const cardWidth = n === 3 ? 51.9 : 54;

  return (
    <div
      className="gb-board"
      role="img"
      aria-label={`Board, ${n} players`}
      data-n={n}
      style={{ '--h': `${h}px`, width: BOARD_SIZE, height: BOARD_SIZE } as CSSProperties}
      onClick={onTap ? (e: MouseEvent<HTMLDivElement>) => {
        const r = e.currentTarget.getBoundingClientRect();
        onTap({ x: ((e.clientX - r.left) * BOARD_SIZE) / r.width, y: ((e.clientY - r.top) * BOARD_SIZE) / r.height });
      } : undefined}
    >
      <div className="gb-art" dangerouslySetInnerHTML={{ __html: BOARD_ART.backdrop[theme] }} />
      {theme === 'christmas' && centre ? <div className="gb-art" dangerouslySetInnerHTML={{ __html: BOARD_ART.xmasStar }} /> : null}
      {theme === 'regal' && centre ? <div className="gb-art" dangerouslySetInnerHTML={{ __html: BOARD_ART.regalMedallion }} /> : null}

      {baseBoxes(n, viewer).map((b) => (
        <span
          key={`b${b.seat}`}
          className="gb-base"
          style={{ ...mvar(color(b.seat)), left: b.x - b.size / 2, top: b.y - b.size / 2, width: b.size, height: b.size, transform: `rotate(${b.angle}deg)` }}
        />
      ))}

      {Array.from({ length: trackLength(n) }, (_, i) => {
        const start = starters.has(i);
        const owner = i / SPACES_PER_SEAT;
        return (
          <span key={`t${i}`} className={start ? 'gb-ring' : 'gb-hole'} style={{ ...(start ? mvar(color(owner)) : null), ...at(spacePoint(n, i, viewer)) }} />
        );
      })}
      {seats.flatMap((s) => [
        ...([1, 2, 3, 4] as const).map((slot) => <span key={`h${s.seat}-${slot}`} className="gb-ring" style={{ ...mvar(s.color), ...at(homePoint(n, s.seat, slot, viewer)) }} />),
        ...([0, 1, 2, 3] as const).map((slot) => <span key={`s${s.seat}-${slot}`} className="gb-ring" style={{ ...mvar(s.color), ...at(basePoint(n, s.seat, slot, viewer)) }} />),
      ])}

      {trail.map((t, i) => (
        <span
          key={`tr${i}`}
          aria-hidden="true"
          className="gb-trail"
          style={{ ...mvar(color(t.owner)), ...at(t.kind === 'track' ? spacePoint(n, t.index, viewer) : homePoint(n, t.owner, t.slot as 1 | 2 | 3 | 4, viewer)), animationDelay: `${(i % 4) * 0.17}s` }}
        />
      ))}

      {centre ? (
        <div className="gb-centre" style={{ left: BOARD_SIZE / 2 - cardWidth / 2, top: BOARD_SIZE / 2 - (cardWidth * 1.4) / 2 }}>
          <Card card={centre.card} color={centre.color} width={cardWidth} />
        </div>
      ) : null}

      {view.marbles.map((m) => (
        <BoardMarble key={m.id} color={color(m.owner)} size={h} at={walk?.[m.id] ?? points.get(m.id)!} stepping={walk?.[m.id] !== undefined} hidden={hidden?.has(m.id) ?? false} ring={m.id === picked ? 'picked' : rings?.has(m.id) ? 'pick' : null} />
      ))}
      {overlay}
    </div>
  );
}
