// A two-button confirm card over the screen (09 leave-confirm frames; reused for Q15 on 04, Blake 2026-12-04).
import { useEffect } from 'react';
import './modal.css';

export interface ConfirmProps {
  title: string;
  danger: string;
  safe: string;
  onDanger(): void;
  onSafe(): void;
}

export function Confirm({ title, danger, safe, onDanger, onSafe }: ConfirmProps) {
  // Escape picks the harmless choice.
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onSafe();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onSafe]);
  return (
    <>
      <div className="sp-scrim" aria-hidden="true" onClick={onSafe} />
      <div className="sp-confirm" role="alertdialog" aria-modal="true" aria-labelledby="sp-confirm-title">
        <h2 id="sp-confirm-title">{title}</h2>
        <button type="button" className="sp-confirm-danger" onClick={onDanger}>
          {danger}
        </button>
        <button type="button" className="sp-confirm-safe" onClick={onSafe}>
          {safe}
        </button>
      </div>
    </>
  );
}
