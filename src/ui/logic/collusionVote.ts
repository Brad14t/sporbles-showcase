// What a phone shows for a collusion vote (phase-4-online §8.2; R-15.4, C-182, C-183, Q14). Pure; the board owns the state.
import type { CollusionShown } from '../../session/local/types';

export type OpenVote = Extract<CollusionShown, { kind: 'open' }>;

export interface VoteUi {
  /** The vote on screen (banner + ✓ ✗), or null. */
  open: OpenVote | null;
  /** This phone has tapped ✓ or ✗ (R-15.4: one vote per player, final). */
  voted: boolean;
  /** A passed vote's accused seats: the red message shows (C-183). Failed or timed out shows nothing. */
  passed: number[] | null;
}

export const initialVote = (): VoteUi => ({ open: null, voted: false, passed: null });

/** Follows what the server says. `closed` is silent (Blake, 2026-12-06): it only takes the banner away. */
export function showVote(ui: VoteUi, c: CollusionShown): VoteUi {
  if (c.kind === 'open') return { open: c, voted: false, passed: null };
  if (c.kind === 'passed') return { open: null, voted: false, passed: c.accused };
  return initialVote();
}

/** The starter's yes is automatic (§8.2); everyone else votes once. */
export const canVote = (ui: VoteUi, viewer: number): boolean => ui.open !== null && !ui.voted && ui.open.starter !== viewer;

export const voted = (ui: VoteUi): VoteUi => ({ ...ui, voted: true });

/** R-15.4: what ✓ and ✗ do. A tap marks the phone as voted first (a vote is final), then sends the answer. Null = no button. */
export function voteTaps(ui: VoteUi, viewer: number, send: (yes: boolean) => unknown, markVoted: () => void): { onYes: (() => void) | null; onNo: (() => void) | null } {
  if (!canVote(ui, viewer)) return { onYes: null, onNo: null };
  const tap = (yes: boolean) => () => {
    markVoted();
    void send(yes);
  };
  return { onYes: tap(true), onNo: tap(false) };
}

/** C-183: whole seconds to the 20 s deadline, never below 0. */
export const secondsLeft = (deadline: number, now: number): number => Math.max(0, Math.ceil((deadline - now) / 1000));
