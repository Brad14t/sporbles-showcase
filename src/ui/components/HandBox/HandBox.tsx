// 09 hand box: title, the viewer's cards and the turn-timer bar (R-5.4, R-6.4.4, C-163; Step 3 F14 dim).
import type { CSSProperties, ReactNode } from 'react';
import type { Card as EngineCard, Color } from '../../../session/local/types';
import type { HandBox as Box } from '../../logic/turnBar';
import { BOARD_ART } from '../Board/art';
import { Card } from '../Card/Card';
import './hand-box.css';

export interface HandBoxProps {
  title: string;
  box: Box;
  color: Color;
  /** Fraction of the viewer's turn time left, or null (TURN_TIMER OFF or not the viewer's turn). */
  timer: number | null;
  /** 🚨 collusion vote (Step 6: opens the placeholder for now). */
  onCollusion(): void;
  /** Second title line (10: "Red = this move kills a marble", "Start, or do nothing"). */
  subtitle?: string | null;
  /** The picked card: bold border, a little bigger (§6.F). */
  selected?: string | null;
  /** ⓧ cancels the picked card (C-160). */
  onCancel?: (() => void) | null;
  /** R-10.1: the Joker's Do nothing pill. */
  onDoNothing?: (() => void) | null;
  /** Card taps; absent while watching. */
  onCard?: ((cardId: string) => void) | null;
  /** 13: how the title is drawn — burn/blockaded/fold titles are centred and bigger; Retro and Christmas draw signs. */
  titleKind?: 'normal' | 'burn' | 'blocked' | 'fold';
  /** §14.3: the hand being folded: cards flip face-down one after another over 2 s, then dissolve over 1 s. */
  folding?: readonly EngineCard[] | null;
  /** R-6.2.1: a received card shows in the sender's colour. */
  colorOf?: ((cardId: string) => Color | null) | null;
  /** 14: cards hidden while their pass is pending (the pass-waiting frame). */
  hidden?: ReadonlySet<string> | null;
  /** 14 pass-timeout: the card a timeout picked, greyed and tagged "Passed". */
  passed?: string | null;
  /** 14 pass phase, nothing picked yet: the heading flashes (spec pass-heading.md). */
  titleFlash?: boolean;
  /** R-5.4 OPEN_HANDS: the 🃏 Hands pill (16 open-hands-button); null when the rule is off. */
  onHands?: (() => void) | null;
  /** C-182: 🚨 greyed out once the viewer has started a vote this round. */
  alarmUsed?: boolean;
  /** §14.7 voting (17 vote frame, gallery only in Phase 3): the banner replaces the title; ✓ ✗ and the countdown
   *  sit top right, left of a greyed 🚨. */
  vote?: { title: ReactNode; buttons: ReactNode } | null;
}

export function HandBox({ title, box, color, timer, onCollusion, subtitle = null, selected = null, onCancel = null, onDoNothing = null, onCard = null, titleKind = 'normal', folding = null, colorOf = null, hidden = null, passed = null, onHands = null, alarmUsed = false, vote = null, titleFlash = false }: HandBoxProps) {
  return (
    <div className="gb-hand" role="group" aria-label="Your hand" data-waiting={box.waiting || undefined}>
      <div className="gb-garland" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BOARD_ART.xmasGarland }} />
      <span className="gb-screw" aria-hidden="true" />
      <span className="gb-screw" aria-hidden="true" />
      <span className="gb-screw" aria-hidden="true" />
      <span className="gb-screw" aria-hidden="true" />
      {timer !== null ? (
        <div className="gb-bar" aria-hidden="true">
          <span style={{ width: `${Math.round(timer * 100)}%` } as CSSProperties} />
        </div>
      ) : null}
      {onCancel ? (
        <button type="button" className="gb-cancel" aria-label="Cancel selected card" onClick={onCancel}>
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" strokeWidth="3.5" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      ) : null}
      {onDoNothing ? (
        <button type="button" className="gb-nothing" onClick={onDoNothing}>
          Do nothing
        </button>
      ) : null}
      {vote ? <span className="gb-vote">{vote.buttons}</span> : null}
      {onHands ? (
        // Blake, 2026-12-05: with a card picked the row is 🚨 · Hands · ⓧ.
        <button type="button" className="gb-hands" data-shift={onCancel ? true : undefined} onClick={onHands}>
          🃏 Hands
        </button>
      ) : null}
      <button
        type="button"
        className="gb-alarm"
        data-shift={onCancel ? true : undefined}
        data-hands={onHands ? true : undefined}
        data-used={alarmUsed || vote ? true : undefined}
        data-vote={vote ? true : undefined}
        disabled={alarmUsed || vote !== null}
        hidden={onDoNothing ? true : undefined}
        aria-label={alarmUsed ? 'Collusion vote already called this round' : 'Call a collusion vote'}
        onClick={onCollusion}
      >
        <span className="gb-alarm-emoji" aria-hidden="true">🚨</span>
        <span className="gb-alarm-bell" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BOARD_ART.xmasBell }} />
        <span className="gb-alarm-seal" aria-hidden="true" dangerouslySetInnerHTML={{ __html: BOARD_ART.regalSeal }} />
      </button>
      <span className="gb-hazard" aria-hidden="true" />
      <div className="gb-hand-title" data-kind={titleKind} data-flash={titleFlash || undefined}>
        <span className="gb-hand-title-text">{vote ? vote.title : title}</span>
        {subtitle ? <span className="gb-hand-sub">{subtitle}</span> : null}
      </div>
      {folding ? (
        <div className="gb-cards gb-folding" aria-label="Folded hand">
          {folding.map((card, i) => (
            <div key={card.id} className="gb-flip" style={{ animationDelay: `${(i * 2000) / Math.max(1, folding.length)}ms` }}>
              <div className="gb-flip-face">
                <Card card={card} color={color} width={58} />
              </div>
              <div className="gb-flip-face gb-flip-back">
                <Card card={null} color={color} width={58} />
              </div>
            </div>
          ))}
        </div>
      ) : (
      <div className="gb-cards">
        {box.cards.filter(({ card }) => !hidden?.has(card.id)).map(({ card, state }) =>
          onCard ? (
            <button key={card.id} type="button" className="gb-card-btn" onClick={() => onCard(card.id)}>
              <Card card={card} color={colorOf?.(card.id) ?? color} width={58} state={card.id === selected ? 'selected' : state} />
            </button>
          ) : (
            <span key={card.id} className="gb-card-slot">
              {card.id === passed ? <span className="gb-passed-tag">Passed</span> : null}
              <Card card={card} color={colorOf?.(card.id) ?? color} width={58} state={card.id === passed ? 'cantPlay' : card.id === selected ? 'selected' : state} />
            </span>
          ),
        )}
      </div>
      )}
    </div>
  );
}
