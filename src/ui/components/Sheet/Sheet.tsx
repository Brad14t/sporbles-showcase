// The bottom sheet of 15 Chat, 16 Game info and 17 Collusion (the 15–17 frames): title, content, full-width Close
// bar. It rises over the board from the hand box's bottom edge, at most to just under the turn bar; only its
// `scroll` part scrolls (Blake, 2026-12-05), and the board keeps running behind it (flows.md).
import { useEffect, useRef, type ReactNode } from 'react';
import './sheet.css';

export interface SheetProps {
  title: ReactNode;
  label: string;
  /** Content above the scrolling part (tabs). */
  head?: ReactNode;
  /** The part that scrolls when it doesn't fit. */
  children: ReactNode;
  /** Content between the list and the Close bar (a note). */
  foot?: ReactNode;
  onClose(): void;
  /** The bottom button's word: "Close", or "Cancel" where the frame says so (17 pick-players). */
  closeLabel?: string;
}

export function Sheet({ title, label, head, children, foot, onClose, closeLabel = 'Close' }: SheetProps) {
  const box = useRef<HTMLDivElement>(null);
  // Critique F5: focus moves into the sheet when it opens and back to what opened it when it closes.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div ref={box} className="sh" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
      <h2 className="sh-title">{title}</h2>
      {head}
      <div className="sh-scroll">{children}</div>
      {foot}
      <button type="button" className="sh-close" onClick={onClose}>
        {closeLabel}
      </button>
    </div>
  );
}
