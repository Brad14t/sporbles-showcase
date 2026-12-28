// Q12 (Blake, 2026-12-07): "Create a game" while already in a lobby or game. Rejoin it, or create a new one (the old lobby seat
// is freed; a started game keeps the seat and the others wait, C-164). ✕ below the box, or a tap outside, is the Main Menu.
import './modal.css';

export interface CreateChoiceProps {
  code: string;
  onRejoin(): void;
  onCreate(): void;
  onClose(): void;
}

export function CreateChoice({ code, onRejoin, onCreate, onClose }: CreateChoiceProps) {
  return (
    <>
      <div className="sp-scrim cc-scrim" aria-hidden="true" onClick={onClose} />
      <div className="cc-wrap">
        <div className="sp-confirm cc-box" role="dialog" aria-modal="true" aria-labelledby="cc-title">
          <h2 id="cc-title">You're in game {code}</h2>
          <button type="button" className="cc-rejoin" onClick={onRejoin}>
            Rejoin game
          </button>
          <button type="button" className="sp-confirm-safe cc-create" onClick={onCreate}>
            Create new game
          </button>
        </div>
        <button type="button" className="cc-close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
    </>
  );
}
