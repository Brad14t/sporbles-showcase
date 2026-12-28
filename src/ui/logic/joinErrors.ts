// Join answers as the player reads them (phase-4-online §4.2). Pure.
import type { JoinError as WireError } from '../../shared/protocol';
import type { JoinError } from './menu';

/** The wire error mapped to the 02 screen's key (its themed copy lives in screens/copy.ts). */
export function joinErrorKey(e: WireError): JoinError {
  switch (e) {
    case 'unknown':
      return 'not-found';
    case 'rateLimited':
      return 'rate-limited';
    case 'otherGame':
      return 'other-game';
    case 'badToken':
      return 'bad-token';
    case 'full':
    case 'started':
    case 'closed':
      return e;
  }
}

/** §4.2 verbatim (clean theme). The two extras are not in the spec's table: Q12 and a failed device check. */
export const JOIN_ERROR_TEXT: Record<JoinError, string> = {
  'not-found': 'No game with that code',
  full: 'Game is full (8 of 8 players)',
  started: 'Game already started',
  closed: 'This lobby closed',
  'rate-limited': 'Try again in a minute',
  'other-game': "You're already in a game. Rejoin it from the main menu.",
  'bad-token': "This device couldn't be checked. Try again.",
  offline: "Can't reach the server. Check your connection.",
  'coming-soon': 'Online games come in a later update. For now, try Play vs AI.',
};

export function joinErrorText(e: WireError): string {
  return JOIN_ERROR_TEXT[joinErrorKey(e)];
}
