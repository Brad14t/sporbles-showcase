// 12 Kills & home (DESIGN-SPEC §6.F, §14.1; 12 frames): kill markers, home bursts, all-home glow, theme words
// (drawn inside the Board, in its units) and the top message bubbles. Props only.
import { ChatText } from '../15-chat/Chat';
import { emojiOnly } from '../../logic/chat';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { ThemeId } from '../../../app/theme/themes';
import type { Color } from '../../../session/local/types';
import type { Point } from '../../logic/boardGeometry';
import { bubblesThatFit, type Bubble } from '../../logic/killMarkers';
import './kills-and-home.css';

const mvar = (c: Color) => ({ '--m': `var(--sp-marble-${c.toLowerCase()})` }) as CSSProperties;

export interface MarkerDraw {
  key: string;
  at: Point;
  color: Color;
}
export interface BurstDraw {
  key: string;
  at: Point;
  color: Color;
}
export interface WordDraw {
  key: string;
  at: Point;
  text: string;
  kind: 'kill' | 'double' | 'home' | 'allhome';
  /** Home words take the player's colour (Retro +1 HOME). */
  color: Color | null;
}
export interface GlowDraw {
  key: string;
  at: Point;
  color: Color;
}

/** The theme's marker art (12 kill-marker frames): a gravestone, pixel-art in Retro, a present in Christmas, a cracked gold crown in Regal. */
function MarkerArt() {
  return (
    <>
      <svg className="km-art km-stone" viewBox="0 0 20 25" aria-hidden="true">
        <path d="M2 24 L2 9 C2 3 6 1 10 1 C14 1 18 3 18 9 L18 24 Z" className="km-fill km-edge" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M10 6 L10 15 M6.5 9 L13.5 9" className="km-edge" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        <path d="M0 24.2 L20 24.2" className="km-edge" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <svg className="km-art km-crown" viewBox="0 0 20 25" aria-hidden="true">
        <path d="M2 21 L2 9 L6.5 14 L10 6 L13.5 14 L18 9 L18 21 Z" fill="#E3B43C" stroke="#9A7420" strokeWidth="1.2" strokeLinejoin="round" />
        <rect x="2" y="19" width="16" height="3.5" fill="#F8C42E" stroke="#9A7420" strokeWidth="0.8" />
        <circle className="km-gem" cx="10" cy="16" r="2.4" stroke="#FFFFFF" strokeWidth="0.6" />
        <path d="M11 6.5 L9 11 L11.5 13 L9.5 18" fill="none" stroke="#062419" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
      <svg className="km-art km-pixel" viewBox="0 0 20 25" shapeRendering="crispEdges" aria-hidden="true">
        <rect x="6" y="2" width="8" height="2" className="km-fill" />
        <rect x="4" y="4" width="12" height="3" className="km-fill" />
        <rect x="2" y="7" width="16" height="16" className="km-fill" />
        <rect x="9" y="8" width="2" height="9" className="km-cross" />
        <rect x="6" y="10" width="8" height="2" className="km-cross" />
        <rect x="0" y="22" width="20" height="3" className="km-plinth" />
      </svg>
      <svg className="km-art km-present" viewBox="0 0 20 25" aria-hidden="true">
        <rect x="2" y="10" width="16" height="14" rx="1.5" className="km-fill km-box" strokeWidth="1" />
        <rect x="1" y="7" width="18" height="5" rx="1.2" className="km-fill km-lid" strokeWidth="0.8" />
        <rect x="8.5" y="7" width="3" height="17" className="km-ribbon" />
        <path d="M10 7 Q4 0 2.5 4 Q2.5 8 10 7 Q16 0 17.5 4 Q17.5 8 10 7" className="km-ribbon km-bow" strokeWidth="0.8" />
      </svg>
    </>
  );
}

export function BoardEffects({ h, markers, bursts, glows, words }: { h: number; markers: readonly MarkerDraw[]; bursts: readonly BurstDraw[]; glows: readonly GlowDraw[]; words: readonly WordDraw[] }) {
  const w = h * 1.05;
  const hh = h * 1.31;
  const burst = h * 2;
  return (
    <>
      {markers.map((m) => (
        <div key={m.key} className="km-marker" role="img" aria-label="Kill marker" style={{ ...mvar(m.color), left: m.at.x - w / 2, top: m.at.y - hh / 2, width: w, height: hh }}>
          <MarkerArt />
        </div>
      ))}
      {glows.map((g) => (
        <div key={g.key} className="hm-glow" aria-hidden="true" style={{ ...mvar(g.color), left: g.at.x - h / 2, top: g.at.y - h / 2, width: h, height: h }} />
      ))}
      {bursts.map((b) => (
        <div key={b.key} className="hm-burst" aria-hidden="true" style={{ ...mvar(b.color), left: b.at.x, top: b.at.y }}>
          <span className="hm-ring" style={{ width: burst, height: burst, left: -burst / 2, top: -burst / 2 }} />
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="hm-ray" style={{ '--a': `${i * 45}deg` } as CSSProperties} />
          ))}
          <span className="hm-house">🏠</span>
        </div>
      ))}
      {words.map((wd) => (
        <div key={wd.key} className="fx-word" data-kind={wd.kind} aria-hidden="true" style={{ ...(wd.color ? mvar(wd.color) : null), left: wd.at.x, top: wd.at.y }}>
          {/* Retro's banner: "STAGE CLEAR!" over a smaller "4 / 4 HOME" in the player's colour. */}
          {wd.text.startsWith('STAGE CLEAR! ') ? (
            <>
              <span>STAGE CLEAR!</span>
              <span className="fx-sub">{wd.text.slice('STAGE CLEAR! '.length)}</span>
            </>
          ) : (
            <span>{wd.text}</span>
          )}
        </div>
      ))}
    </>
  );
}

/** Regal all-home: 22 gold coins, each falling for 2.2–3.4 s (12 all-home --regal frame). */
const COINS = Array.from({ length: 22 }, (_, i) => ({ left: (i * 29 + 7) % 96, duration: 2.2 + ((i * 7) % 13) / 13 * 1.2, delay: ((i * 5) % 11) * 0.12 }));

/** All-home celebration: presents fall over the screen in Christmas (12 all-home frame), gold coins in Regal. */
export function GiftRain({ theme = 'christmas' }: { theme?: ThemeId }) {
  if (theme === 'regal') {
    return (
      <div className="hm-gifts" aria-hidden="true">
        {COINS.map((c, i) => (
          <span key={i} className="hm-coin" style={{ left: `${c.left}%`, animationDuration: `${c.duration.toFixed(2)}s`, animationDelay: `${c.delay.toFixed(2)}s` }} />
        ))}
      </div>
    );
  }
  return (
    <div className="hm-gifts" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.28}s` }}>
          🎁
        </span>
      ))}
    </div>
  );
}

/** The top message area: newest at the right, older ones pushed left, at most 3 (§6.F). */
export function Bubbles({ items }: { items: readonly (Bubble & { key: string })[] }) {
  // Blake, 2026-12-05: bubbles keep their natural width; when the row is full the oldest are pushed off early.
  const anchor = useRef<HTMLSpanElement>(null);
  const last = items.slice(-3);
  const sig = last.map((b) => b.key).join('|');
  const [fit, setFit] = useState({ sig: '', n: 3 });
  const n = fit.sig === sig ? fit.n : 3;
  useLayoutEffect(() => {
    const row = anchor.current?.parentElement;
    if (!row || fit.sig === sig) return;
    const els = [...row.querySelectorAll<HTMLElement>(':scope > .bb')];
    const cs = getComputedStyle(row);
    const width = row.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
    // Final review M4: the pass note (and anything else in the row) takes its room first.
    const others = [...row.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.classList.contains('bb') && !c.hidden);
    const gap = parseFloat(cs.columnGap || '0') || 0;
    const taken = others.reduce((a, c, i) => a + c.offsetWidth + (i ? gap : 0), 0);
    setFit({ sig, n: bubblesThatFit(els.map((e) => e.offsetWidth), width, gap, taken) });
  }, [sig, fit.sig]);
  return (
    <>
      <span ref={anchor} hidden />
      {last.map((b, i) => (
        // Blake, 2026-12-05: an emoji-only chat shows dot · name · emoji on one line, the emoji bigger.
        <div key={b.key} className="bb" data-emoji={(b.kind === 'chat' && emojiOnly(b.text)) || undefined} hidden={i < last.length - n || undefined} style={mvar(b.color)}>
          <span className="bb-stripe" aria-hidden="true" />
          <span className="bb-name">
            <span className="bb-dot" aria-hidden="true" />
            {b.name}
          </span>
          <span className="bb-text">
            {b.kind === 'chat' ? <ChatText text={b.text} /> : b.text}
            <span className="bb-icon" aria-hidden="true">
              {b.icon}
            </span>
          </span>
        </div>
      ))}
    </>
  );
}
