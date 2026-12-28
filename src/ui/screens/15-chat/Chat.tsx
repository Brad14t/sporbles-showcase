// 15 Chat (15 frames; DESIGN-SPEC §6.F Chat, C-187): the last 5 messages, quick phrases, quick emoji and a custom
// message (40 characters, an emoji counting as 1; Blake 2026-12-05). Any send closes the sheet so the bubble shows on the board (Blake,
// 2026-12-05). Props only.
import { useState, type CSSProperties } from 'react';
import { Dot } from '../../components/Marble/Marble';
import { Sheet } from '../../components/Sheet/Sheet';
import { CHAT_EMOJI, CHAT_MAX, CHAT_PHRASES, clampChat, customChat, splitEmoji } from '../../logic/chat';
import type { ChatMessage, SeatInfo } from '../../../session/local/types';
import './chat.css';

const EMOJI_NAMES: Record<string, string> = { '👍': 'Thumbs up', '😂': 'Tears of joy', '😭': 'Loudly crying', '🔥': 'Fire', '🗑️': 'Wastebasket', '💩': 'Pile of poo' };

/** A message with its emoji bouncing once as it arrives (Blake, 2026-12-05). */
export function ChatText({ text }: { text: string }) {
  return (
    <>
      {splitEmoji(text).map((p, i) =>
        p.emoji ? (
          <span key={i} className="ct-emoji">
            {p.text}
          </span>
        ) : (
          p.text
        ),
      )}
    </>
  );
}

export function ChatSheet({ log, seats, onSend, onClose }: { log: readonly ChatMessage[]; seats: readonly SeatInfo[]; onSend(text: string): void; onClose(): void }) {
  const [draft, setDraft] = useState('');
  const send = (t: string | null) => {
    if (t === null) return;
    onSend(t);
    setDraft('');
  };
  return (
    <Sheet
      label="Chat"
      title="Chat"
      head={
        log.length ? (
          // §6.F: the log isn't shown until there's a message; newest at the bottom.
          <div className="ct-log" role="log" aria-label="Messages">
            {log.map((m) => (
              <div key={`${m.at}-${m.seat}-${m.text}`} className="ct-line" style={{ '--m': `var(--sp-marble-${seats[m.seat]!.color.toLowerCase()})` } as CSSProperties}>
                <Dot color={seats[m.seat]!.color} size={11} />
                <span className="ct-who">{seats[m.seat]!.name}</span>
                <span className="ct-said">
                  <ChatText text={m.text} />
                </span>
              </div>
            ))}
          </div>
        ) : null
      }
      onClose={onClose}
    >
      <div className="ct-phrases">
        {CHAT_PHRASES.map((p) => (
          <button key={p} type="button" className="ct-phrase" onClick={() => send(p)}>
            {p}
          </button>
        ))}
      </div>
      <div className="ct-emojis">
        {CHAT_EMOJI.map((e) => (
          <button key={e} type="button" className="ct-emoji-btn" aria-label={`Send ${EMOJI_NAMES[e]}`} onClick={() => send(e)}>
            {e}
          </button>
        ))}
      </div>
      <form
        className="ct-custom"
        onSubmit={(ev) => {
          ev.preventDefault();
          send(customChat(draft));
        }}
      >
        <label className="ct-sr" htmlFor="ct-input">
          Custom message
        </label>
        <input id="ct-input" className="ct-input" placeholder="Type a message…" value={draft} enterKeyHint="send" autoComplete="off" aria-description={`Up to ${CHAT_MAX} characters`} onChange={(e) => setDraft(clampChat(e.target.value))} />
        <button type="submit" className="ct-send" aria-label="Send" disabled={customChat(draft) === null}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      </form>
    </Sheet>
  );
}
