// online-bots §6.D: the bots' names in seat order, for the Game info line "Easy bots: Pip, Dot". Empty with no bots.
import type { SeatInfo } from '../../session/local/types';

export const botNames = (seats: readonly Pick<SeatInfo, 'name' | 'controller'>[]): string[] => seats.filter((s) => s.controller === 'bot').map((s) => s.name);
