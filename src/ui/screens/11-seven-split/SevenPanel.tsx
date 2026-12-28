// 11 Seven split: the "7 · how far?" panel (DESIGN-SPEC §6.F 7 picker; 11 seven-split frames). Number chips,
// a gold-coin chip for a plain move, a red box for a part that passes or lands on a marble (R-10.7.3), and a
// GO HOME row of gold houses. Opens when the picked marble could also go home (Blake, 2026-12-04). Props only.
import { useId } from 'react';
import type { SevenChip } from '../../logic/cardChoices';
import './seven-split.css';

export interface SevenPanelProps {
  left: number;
  keep: readonly SevenChip[];
  home: readonly SevenChip[];
  onChip(key: string): void;
}

export function SevenPanel({ left, keep, home, onChip }: SevenPanelProps) {
  const gid = useId().replace(/[^A-Za-z0-9_-]/g, '');
  return (
    <div className="sv-panel" role="dialog" aria-label="Seven: how far">
      <div className="sv-head">
        <span className="sv-title">7 · how far?</span>
        <span className="sv-left">{left === 7 ? '7 spaces left to split' : `${left} ${left === 1 ? 'space' : 'spaces'} left`}</span>
      </div>
      {keep.length ? (
        <div className="sv-row">
          <span className="sv-row-label">KEEP GOING</span>
          <div className="sv-chips">
            {keep.map((c) => (
              <button
                key={c.key}
                type="button"
                className="sv-chip"
                data-kill={c.kill || undefined}
                data-marked={c.marked || undefined}
                aria-label={`Move ${c.steps}${c.kill ? ', kills' : ''}`}
                onClick={() => onChip(c.key)}
              >
                {c.steps}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {home.length ? (
        <div className="sv-row">
          <span className="sv-row-label">GO HOME</span>
          <div className="sv-houses">
            {home.map((c) => (
              <button key={c.key} type="button" className="sv-house" aria-label={`Move ${c.steps} into home`} onClick={() => onChip(c.key)}>
                <svg aria-hidden="true" width="42" height="42" viewBox="0 0 42 42">
                  <defs>
                    <linearGradient id={`${gid}h${c.steps}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="var(--sp-ui-sv-house-hi)" />
                      <stop offset="0.5" stopColor="var(--sp-ui-sv-house-mid)" />
                      <stop offset="1" stopColor="var(--sp-ui-sv-house-lo)" />
                    </linearGradient>
                  </defs>
                  <path d="M21 3 L39 19 L35 19 L35 39 L7 39 L7 19 L3 19 Z" fill={`url(#${gid}h${c.steps})`} stroke="var(--sp-ui-sv-house-edge)" strokeWidth="2" strokeLinejoin="round" />
                </svg>
                <span>{c.steps}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="sv-legend">
        <span>Gold = move</span>
        <span className="sv-legend-kill">Red = passes / kills</span>
        <span>House = into home</span>
      </div>
    </div>
  );
}
