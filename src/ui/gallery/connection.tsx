// 19 Connection in the dev gallery (gallery only: Phase 3 has no network, phase-3-ui §1). Drawn over the 09
// default board from fixtures: a waiting player (C-164), a waiting player with the turn timer on (C-165),
// "Reconnecting…" and "Can't reach the server" (C-166). Copy from docs/design/screens/19-connection.
import type { ThemeId } from '../../app/theme/themes';
import { BOARD_FIXTURES, type BoardFixture } from '../fixtures/board';
import type { Pill } from '../logic/turnBar';
import { galleryBoard } from './board';
import { ConnectionOverlay, OfflineNote } from '../screens/19-connection/ConnectionOverlay';

const base = BOARD_FIXTURES['default']!;
const noop = () => {};
const pill = (seat: number, over: Partial<Pill> = {}): Pill => ({ seat, name: base.seats[seat]!.name, color: base.seats[seat]!.color, dealer: false, you: seat === 0, ...over });

export function GalleryConnection({ state, theme }: { state: string; theme: ThemeId }) {
  const fixture = (over: Partial<BoardFixture>): BoardFixture => ({ ...base, ...over });
  switch (state) {
    case 'player-offline':
      // Sam is playing; Jo, next, is offline (timer OFF: the game waits, C-164).
      return galleryBoard('default', theme, { bar: { kind: 'pills', previous: pill(0), current: pill(1), next: pill(2, { offline: true, dealer: true }) } }, fixture({}));
    case 'player-offline-timer':
      // Timer ON (C-165): Jo's pill counts down and a random card burns at 0:00.
      return galleryBoard(
        'default',
        theme,
        {
          bar: { kind: 'pills', previous: pill(1), current: pill(2, { offline: true }), next: pill(3, { dealer: true }) },
          pillTimer: { label: '0:12', fraction: 0.4 },
          title: "Jo's turn · waiting..",
          overlayExtra: <OfflineNote text="Jo is offline · at 0:00 a random card burns" />,
        },
        fixture({}),
      );
    case 'reconnecting':
      return galleryBoard(
        'default',
        theme,
        {
          overlayExtra: <ConnectionOverlay kind="reconnecting" theme={theme} onRetry={noop} onMenu={noop} />,
        },
        fixture({}),
      );
    case 'no-server':
      return galleryBoard(
        'default',
        theme,
        {
          overlayExtra: <ConnectionOverlay kind="unreachable" theme={theme} onRetry={noop} onMenu={noop} />,
        },
        fixture({}),
      );
    default:
      return null;
  }
}
