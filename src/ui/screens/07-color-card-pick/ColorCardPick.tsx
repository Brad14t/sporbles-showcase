// 07 Colour fight / card pick (DESIGN-SPEC §6.E Fight; R-2.3 per §19, C-176, C-177). Gallery / fixtures only.
// Cards are the theme's real deck (Task 3.1; Blake, 2026-12-04: swap the stand-ins now).
import type { CSSProperties, ReactNode } from 'react';
import { useTheme } from '../../../app/theme/ThemeProvider';
import { COLORS, type Color } from '../../../session/local/types';
import { Card } from '../../components/Card/Card';
import type { CardRank } from '../../logic/cardFace';
import { FIGHT_COPY } from '../copy';
import { Marble, ThemeBackdrop } from '../shared';
import './color-card-pick.css';

export interface FightDraw {
  name: string;
  rank: number | null;
}

/** Live handlers (phase-4-online §4.5): gallery frames leave them out. */
export interface FightLiveHandlers {
  canDraw: boolean;
  canPick: boolean;
  onDraw(): void;
  onPick(color: Color): void;
  /** "Auto-draw in 12s" / "Auto-pick in 7s" (C-188, C-189). */
  clock: string | null;
}

export interface ColorCardPickProps {
  live?: FightLiveHandlers;
  color: Color;
  draws: readonly FightDraw[];
  /** Set once every card is drawn (C-176): who keeps the colour and who must pick again, in draw order. */
  result: { keeper: string; repick: string; free: readonly Color[] } | null;
}

const tint = (c: Color) => ({ '--m': `var(--sp-marble-${c.toLowerCase()})` }) as CSSProperties;

/** Christmas result: snowflakes, stars and presents burst from the deck (07 result frame: [dx, dy, size px,
 *  duration s, delay s, glyph]). Fixed values, so the gallery looks the same on every open. */
const XMAS_BURST: readonly [number, number, number, number, number, string][] = [
  [-90, -140, 20, 2.3, 0.1, '❄️'], [-33, 96, 14, 2.0, 0.9, '❄️'], [95, 70, 18, 2.0, 1.5, '❄️'], [102, -114, 18, 2.1, 1.4, '❄️'],
  [-141, 6, 20, 2.3, 0.3, '⭐'], [-75, 104, 18, 1.8, 0.5, '❄️'], [118, -23, 20, 2.2, 0.5, '⭐'], [-115, -82, 14, 1.9, 0.7, '❄️'],
  [6, 18, 18, 1.9, 1.1, '❄️'], [-30, -111, 20, 2.1, 0.6, '🎁'], [-61, -8, 18, 1.9, 0.1, '🎁'], [-76, -1, 16, 1.9, 1.5, '❄️'],
  [-14, -158, 14, 2.7, 1.5, '❄️'], [-164, -86, 16, 2.6, 0.7, '🎁'], [61, -147, 16, 2.7, 0.5, '❄️'], [-40, 109, 18, 2.4, 0.6, '⭐'],
  [-112, 57, 18, 2.8, 0.9, '⭐'], [164, -47, 16, 1.9, 0.1, '🎁'], [32, 111, 14, 2.3, 0.9, '❄️'], [169, -135, 18, 2.6, 0.7, '🎁'],
  [-8, -100, 20, 2.3, 0.4, '⭐'], [-85, 88, 16, 2.3, 0.1, '❄️'],
];

/** Colour-fight cards are number cards 2–10 (DESIGN-SPEC §6.E Fight). */
const fightRank = (n: number) => ({ rank: String(n) as CardRank });

/** Blake's online test (2026-12-07): tapping the deck itself draws (§4.5 step 3), as the "Tap the deck" button does.
 *  Null when there is nothing to draw, it isn't your draw, or the screen is a gallery frame. */
export function deckDraw(p: Pick<ColorCardPickProps, 'live' | 'draws' | 'result'>): (() => void) | null {
  if (!p.live || !p.live.canDraw || p.result || !p.draws.some((d) => d.rank === null)) return null;
  return p.live.onDraw;
}

export function ColorCardPick(p: ColorCardPickProps) {
  const { theme } = useTheme();
  const copy = FIGHT_COPY[theme];
  const pending = p.draws.find((d) => d.rank === null);
  const top = Math.max(...p.draws.map((d) => d.rank ?? 0));

  return (
    <div className="sp-screen cp" style={tint(p.color)}>
      <ThemeBackdrop />
      <div className="cp-scrim" />
      <section className="cp-sheet" role="dialog" aria-labelledby="cp-title">
        <h1 className="cp-title" id="cp-title">
          {copy.title} <Marble color={p.color} className="cp-title-marble" />{' '}
          {theme === 'clean' || theme === 'none' || theme === 'regal' ? <span>{p.color}</span> : null}
        </h1>
        {copy.sub ? <p className="cp-sub">{copy.sub}</p> : null}

        <Deck draw={deckDraw(p)} label={`Deck, ${p.color} card backs`}>
          {[0, 1, 2].map((i) => (
            <span key={i} className="cp-back" aria-hidden="true">
              <Card card={null} color={p.color} width={94} />
            </span>
          ))}
          {theme === 'christmas' && p.result
            ? XMAS_BURST.map(([dx, dy, size, dur, delay, glyph], i) => (
                <span
                  key={i}
                  className="cp-burst"
                  aria-hidden="true"
                  style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, fontSize: size, animationDuration: `${dur}s`, animationDelay: `${delay}s` } as CSSProperties}
                >
                  {glyph}
                </span>
              ))
            : null}
        </Deck>

        <div className="cp-draws">
          {p.draws.map((d) => (
            <div key={d.name} className="cp-draw">
              {copy.winner && p.result && d.rank === top ? <span className="cp-winner">{copy.winner}</span> : null}
              {d.rank === null ? <span className="cp-slot">{copy.emptySlot(d.name)}</span> : <Card className="cp-card" card={fightRank(d.rank)} color={p.color} width={90} />}
              {/* Christmas result: a lump of coal by each losing card ("Nice try, Jo", DESIGN-SPEC Pre-Lobby · Christmas). */}
              {theme === 'christmas' && p.result && d.rank !== top ? <span className="cp-coal" aria-hidden="true" /> : null}
              <span className="cp-who">
                <Marble color={p.color} />
                {d.name}
              </span>
            </div>
          ))}
        </div>

        {p.live?.clock ? <p className="cp-clock" role="timer">{p.live.clock}</p> : null}
        {p.result ? (
          <>
            <p className="cp-keeps">{copy.keeps(p.result.keeper, p.color)}</p>
            <p className="cp-repick">{copy.repick(p.result.repick)}</p>
            <div className="cp-colors" role="radiogroup" aria-label="New color">
              {COLORS.map((c) => {
                const free = p.result!.free.includes(c);
                return (
                  <button key={c} type="button" role="radio" aria-checked="false" className="cp-color" disabled={!free || (p.live ? !p.live.canPick : false)} aria-label={free ? c : `${c} (taken)`} onClick={() => p.live?.onPick(c)}>
                    <Marble color={c} />
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            {pending ? (
              <button type="button" className="cp-draw-button" disabled={p.live ? !p.live.canDraw : undefined} onClick={p.live?.onDraw}>
                {copy.draw}
              </button>
            ) : null}
            <p className="cp-footer">{copy.footer}</p>
          </>
        )}
      </section>
    </div>
  );
}

/** The deck: a button while it draws, a picture otherwise. */
function Deck({ draw, label, children }: { draw: (() => void) | null; label: string; children: ReactNode }) {
  return draw ? (
    <button type="button" className="cp-deck" aria-label={`${label}. Tap to draw`} onClick={draw}>
      {children}
    </button>
  ) : (
    <div className="cp-deck" role="img" aria-label={label}>
      {children}
    </div>
  );
}
