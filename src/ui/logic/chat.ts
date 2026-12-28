// 15 Chat (DESIGN-SPEC §6.F Chat, C-187): the quick phrases and emoji, the log, and custom messages (40
// characters, Blake 2026-12-05). Pure.
import type { ChatMessage } from '../../session/local/types';

export const CHAT_PHRASES = ['Good game!', 'Nice move!', 'Suck it!', 'You suck!', 'F*** you!', 'Hello! 👋', 'Die! 💀', 'Hurry up 🐢'] as const;
export const CHAT_EMOJI = ['👍', '😂', '😭', '🔥', '🗑️', '💩'] as const;
/** Blake, 2026-12-05: a custom message stops at 40 characters (fits 2 lines in the kept bubble space). */
export const CHAT_MAX = 40;
/** §6.F: the log shows the last 5, newest at the bottom. */
export const CHAT_LOG = 5;

export const addChat = (log: readonly ChatMessage[], m: ChatMessage): ChatMessage[] => [...log, m].slice(-CHAT_LOG);

/** What you see as one character (an emoji with its skin tone, a flag, a joined family): Intl.Segmenter graphemes. */
const graphemes = (text: string): string[] => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((g) => g.segment);

/** The field as typed, cut at 40 characters as you see them (Blake, 2026-12-05: an emoji counts as 1). */
export const clampChat = (text: string): string => graphemes(text).slice(0, CHAT_MAX).join('');

/** A custom message as sent: trimmed, at most 40 characters; null when there is nothing to send. */
export function customChat(text: string): string | null {
  const t = clampChat(text.trim());
  return t.length ? t : null;
}

/** One emoji with its modifiers (variation selector, skin tone, joined sequences). */
const EMOJI = /\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?)*/gu;

/** A message split into text and emoji runs: emoji bounce once when they arrive (Blake, 2026-12-05). */
export function splitEmoji(text: string): { text: string; emoji: boolean }[] {
  const out: { text: string; emoji: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(EMOJI)) {
    if (m.index! > at) out.push({ text: text.slice(at, m.index), emoji: false });
    out.push({ text: m[0], emoji: true });
    at = m.index! + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), emoji: false });
  return out;
}

/** Blake, 2026-12-05: a message of emoji alone shows as dot · name · emoji on one line, the emoji bigger. */
export function emojiOnly(text: string): boolean {
  const parts = splitEmoji(text.trim());
  return parts.length > 0 && parts.every((p) => p.emoji || p.text.trim() === '');
}
