// Who must act now (phase-3-ui §3.4; C-163, C-174, C-175). Pure. Shared by the phone's session and the server's game core.

/** The public parts of a view this reads (a SeatView or a State both have them). */
export interface DueShape {
  phase: string;
  result: unknown;
  turn: { seat: number; number: number };
  round: { number: number; folded: boolean[] };
}

/** One decision that is due: `key` changes whenever a new decision starts, so a timer is never restarted by mistake. */
export interface Due {
  seat: number;
  key: string;
  /** bots-easy §5 phaseCode: 0 pass, 1 play. */
  phaseCode: 0 | 1;
}

/**
 * Every seat with a decision now. Play: the seat to act (R-6.4). Pass: every seat that hasn't picked
 * (R-6.2.1: picks are made at the same time). `actions` = accepted actions so far: a play turn
 * starts after the last one.
 */
export function dueSeats(v: DueShape, passLocked: readonly boolean[], actions: number): Due[] {
  if (v.result || v.phase === 'over') return [];
  if (v.phase === 'pass') {
    return passLocked.flatMap((locked, seat) =>
      locked || v.round.folded[seat] ? [] : [{ seat, key: `p:${v.round.number}:${seat}`, phaseCode: 0 as const }],
    );
  }
  if (v.phase !== 'play') return [];
  const seat = v.turn.seat;
  return [{ seat, key: `t:${v.round.number}:${v.turn.number}:${actions}:${seat}`, phaseCode: 1 }];
}
