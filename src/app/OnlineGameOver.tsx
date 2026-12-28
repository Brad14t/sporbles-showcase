// 20 Game over for an online game (phase-4-online Q17, Q17a): the room stays open so the host's rematch reaches everyone.
import { useEffect, useReducer } from 'react';
import { GameOver } from '../ui/screens/20-game-over/GameOver';
import type { GameOverView } from '../ui/logic/gameOver';
import type { OnlineRoom } from './online';

export interface OnlineGameOverProps {
  room: OnlineRoom;
  view: GameOverView;
  /** The host started the rematch: this is its room's code. */
  onRematchCode(code: string): void;
  onMenu(): void;
}

export function OnlineGameOver({ room, view, onRematchCode, onMenu }: OnlineGameOverProps) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const { client } = room;
  useEffect(() => client.on(bump), [client]);
  const code = client.rematch();
  useEffect(() => {
    if (code !== null) onRematchCode(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);
  const seat = room.session()?.you();
  const host = seat !== undefined && client.host() === seat;
  return <GameOver view={view} local={false} online={{ host }} onRematch={() => client.send({ t: 'rematch' })} onMenu={onMenu} />;
}
