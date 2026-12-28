// The text of the existing "Game ended" notice (§7.5). `over`: the game finished and was purged (Q13); `abandoned`: nobody came back (C-190).
import type { ServerMsg } from '../shared/protocol';

export function endedText(m: Extract<ServerMsg, { t: 'ended' }>): string {
  if (m.reason === 'noRematch') return 'The rematch was cancelled: not enough players came back.';
  return m.reason === 'over' ? 'This game has ended.' : `Game #${m.code} ended while you were away.`;
}
