// 14 Pass phase (DESIGN-SPEC §6.F "Card pass", §20; 14 frames): the "Pass 9 to [dot] Jo" button and the private
// timeout note (C-174, shown only to the player whose card was passed). Props only.
import type { SeatInfo } from '../../../session/local/types';
import { Dot } from '../../components/Marble/Marble';
import './pass-phase.css';

export function PassButton({ label, to, onPass }: { label: string; to: SeatInfo; onPass(): void }) {
  return (
    <button type="button" className="ps-button" onClick={onPass}>
      {label} <Dot color={to.color} size={12} />
      {to.name}
    </button>
  );
}

export function PassNote({ text }: { text: string }) {
  return (
    <div className="ps-note" role="status">
      ⏰ {text}
    </div>
  );
}
