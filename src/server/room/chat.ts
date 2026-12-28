// Chat on the server (phase-4-online §8.1; R-15.6, C-187, Q15). Pure. Chat never touches the game State (C-187): it
// lives in the room record next to the timers, and the stored game does not change when anyone chats.
import type { ChatMessage } from '../../session/local/types';
import { CHAT_MAX } from '../../shared/protocol';

/** Q15: the modal shows 5 at most, so the server keeps 5 and sends them in a rejoin snapshot. */
export const CHAT_KEEP = 5;
/** Q15: 1 message a second, in bursts of up to 5. */
export const CHAT_BURST = 5;
export const CHAT_REFILL_MS = 1_000;

export interface ChatState {
  /** The last CHAT_KEEP messages, oldest first. */
  messages: ChatMessage[];
  /** Per seat: tokens left and when they were last counted. */
  buckets: Record<string, { tokens: number; at: number }>;
}

export const emptyChat = (): ChatState => ({ messages: [], buckets: {} });

/**
 * One chat message from `seat` (the seat of the socket, never named by the message, §5.1). `relay` is what every seat is
 * sent, or null when the message is dropped (empty, too long, or over the rate limit): the sender is told nothing (Q15).
 */
export function postChat(c: ChatState, seat: number, text: string, now: number): { c: ChatState; relay: ChatMessage | null } {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (clean.length === 0 || clean.length > CHAT_MAX) return { c, relay: null };
  const old = c.buckets[seat] ?? { tokens: CHAT_BURST, at: now };
  const tokens = Math.min(CHAT_BURST, old.tokens + Math.max(0, now - old.at) / CHAT_REFILL_MS);
  if (tokens < 1) return { c, relay: null }; // dropped: the bucket is not touched, so a spammer does not delay their own refill
  const m: ChatMessage = { seat, text: clean, at: now };
  return {
    c: { messages: [...c.messages, m].slice(-CHAT_KEEP), buckets: { ...c.buckets, [seat]: { tokens: tokens - 1, at: now } } },
    relay: m,
  };
}
