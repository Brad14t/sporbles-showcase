// 15 Chat and 17 Collusion in the dev gallery, with the 15 / 17 frames' data over the 09 default board.
import type { ThemeId } from '../../app/theme/themes';
import type { ChatMessage, SeatInfo } from '../../session/local/types';
import { BOARD_FIXTURES } from '../fixtures/board';
import { ChatSheet } from '../screens/15-chat/Chat';
import { CallSheet, PassedBubble, RedPulse, VoteBanner, VoteButtons } from '../screens/17-collusion/Collusion';
import { galleryBoard } from './board';

const noop = () => {};
// The 15 / 17 frames call the Cyan player Jo (the 09 default board says Ana).
const seats = (): SeatInfo[] =>
  (BOARD_FIXTURES.default?.seats ?? []).map((s) => ({ ...s, name: s.color === 'Cyan' ? 'Jo' : s.name, controller: s.seat === 0 ? 'human' : 'bot', team: null }));
const seatOf = (name: string) => seats().find((s) => s.name === name)!.seat;
const msg = (name: string, text: string, at: number): ChatMessage => ({ seat: seatOf(name), text, at });
const tag = (name: string) => {
  const s = seats()[seatOf(name)]!;
  return { seat: s.seat, name: s.name, color: s.color };
};

export function GalleryExtras({ screen, state, theme }: { screen: string; state: string; theme: ThemeId }) {
  const S = seats();
  if (screen === '15-chat') {
    // 15 default frame: the last 5, newest at the bottom; empty: no log yet; bubble: three bubbles over the board.
    const log = state === 'default' ? [msg('Max', 'Suck it!', 1), msg('Jo', 'Hurry up 🐢', 2), msg('Sam', '😂', 3), msg('Blake', 'You suck!', 4), msg('Jo', 'Nice move! 👍', 5)] : [];
    if (state === 'bubble') {
      const bubbles = [
        { ...tag('Max'), text: 'Suck it!', icon: '', kind: 'chat' as const },
        { ...tag('Sam'), text: 'lol nice try Max', icon: '', kind: 'chat' as const },
        { ...tag('Jo'), text: 'Nice move! 👍', icon: '', kind: 'chat' as const },
      ];
      return galleryBoard('default', theme, { fx: { markers: [], bubbles: bubbles.map((b, i) => ({ ...b, key: `c${i}` })), bursts: [], glows: [], words: [], gifts: false }, onSheet: noop });
    }
    return galleryBoard('default', theme, { sheet: <ChatSheet log={log} seats={S} onSend={noop} onClose={noop} />, onSheet: noop });
  }
  if (screen === '17-collusion') {
    const accused = [seatOf('Sam'), seatOf('Max')];
    if (state === 'button') return galleryBoard('default', theme, { onSheet: noop });
    if (state === 'button-card-selected') return galleryBoard('09-game-board/card-selected', theme, { onSheet: noop });
    if (state === 'pick-players') return galleryBoard('default', theme, { sheet: <CallSheet seats={S} viewer={0} initial={accused} onStart={noop} onCancel={noop} />, onSheet: noop });
    if (state === 'vote') {
      const started = { ...tag('Jo'), text: 'Started a collusion vote', icon: '🚨', kind: 'chat' as const, key: 'v' };
      return galleryBoard('default', theme, {
        onSheet: noop,
        vote: { title: <VoteBanner seats={S} accused={accused} />, buttons: <VoteButtons seconds={17} onYes={noop} onNo={noop} /> },
        fx: { markers: [], bubbles: [started], bursts: [], glows: [], words: [], gifts: false },
      });
    }
    if (state === 'passed') return galleryBoard('default', theme, { onSheet: noop, bubbleExtra: <PassedBubble seats={S} accused={accused} />, overlayExtra: <RedPulse /> });
  }
  return null;
}
