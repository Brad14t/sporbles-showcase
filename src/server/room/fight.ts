// The colour fight (RULES R-2.3, C-176, C-177, C-188, C-189; phase-4-online §4.5). Pure: runColorFight settles every
// shared colour up front with the server's own rng; the players then reveal their cards one tap at a time, losers pick
// colours in draw order, and the clock only decides who is auto-drawn or auto-picked. The result is never sent.
import type { Rng } from '../../engine/index';
import { COLORS, runColorFight, type Color, type FightResult, type LobbyPlayer } from '../../lobby/colorFight';
import type { FightView } from '../../shared/protocol';

/** C-188: a player who hasn't drawn after this long draws automatically. */
export const DRAW_MS = 15_000;
/** C-189: a player who hasn't picked after this long gets the first unused colour. */
export const PICK_MS = 20_000;

export interface FightState {
  /** SERVER ONLY: every card of every round, and the losers' pick order. Never in a message. */
  result: FightResult;
  /** Players who have drawn in the current round. */
  revealed: string[];
  /** Everyone's first tap on the deck, in order (R-2.3, C-177: losers pick in draw order). */
  taps: string[];
  /** The round now open (0 = everyone in each conflict). Past the last round the draws are done. */
  round: number;
  /** When the open round auto-draws; 0 once the draws are done. */
  drawDeadline: number;
  picks: Record<string, Color>;
  /** Losers still to pick, first to pick first. */
  pickOrder: string[];
  pickDeadline: number | null;
}

const rounds = (f: FightState): number => Math.max(0, ...f.result.fights.map((x) => x.rounds.length));
export const drawsDone = (f: FightState): boolean => f.round >= rounds(f);

/** Who draws in the open round, across every conflict. */
function inRound(f: FightState): string[] {
  return f.result.fights.flatMap((x) => (x.rounds[f.round] ?? []).map((d) => d.playerId));
}

/** null = no shared colours, so the game starts at once (R-2.3). `players` come in seat order. */
export function startFight(players: LobbyPlayer[], rng: Rng, now: number): FightState | null {
  const result = runColorFight(players, rng);
  if (result.fights.length === 0) return null;
  return { result, revealed: [], taps: [], round: 0, drawDeadline: now + DRAW_MS, picks: {}, pickOrder: [], pickDeadline: null };
}

/** The open round is complete: open the next one (15 s from now, C-188), or start the picks (20 s, C-189). */
function advance(f: FightState, now: number): FightState {
  if (inRound(f).some((id) => !f.revealed.includes(id))) return f;
  const next = { ...f, round: f.round + 1, revealed: [] as string[] };
  if (!drawsDone(next)) return { ...next, drawDeadline: now + DRAW_MS };
  return { ...next, drawDeadline: 0, pickOrder: pickOrderOf(f), pickDeadline: now + PICK_MS };
}

/** C-177: losers pick in draw (tap) order; conflicts go in COLORS order, as runColorFight lists them. */
function pickOrderOf(f: FightState): string[] {
  const at = (id: string) => f.taps.indexOf(id);
  return f.result.fights.flatMap((x) => [...x.mustRepick].sort((a, b) => at(a) - at(b)));
}

/** Reveals this player's card in the open round. Anyone not in it, or already drawn, changes nothing. */
export function draw(f: FightState, playerId: string, now: number): FightState {
  if (drawsDone(f) || !inRound(f).includes(playerId) || f.revealed.includes(playerId)) return f;
  return advance({ ...f, revealed: [...f.revealed, playerId], taps: f.taps.includes(playerId) ? f.taps : [...f.taps, playerId] }, now);
}

/** C-188: at the deadline every player still to draw in the open round draws. */
export function autoDraw(f: FightState, now: number): FightState {
  if (drawsDone(f)) return f;
  // Players who never tapped draw in seat order.
  const late = inRound(f).filter((id) => !f.revealed.includes(id));
  return advance({ ...f, revealed: [...new Set([...f.revealed, ...inRound(f)])], taps: [...f.taps, ...late.filter((id) => !f.taps.includes(id))] }, now);
}

/** Colours nobody may take now: held by everyone not still to pick, and by every pick already made. */
export function takenColors(base: readonly LobbyPlayer[], f: FightState): Color[] {
  const held = new Set<Color>();
  for (const p of base) if (!f.result.mustRepick.includes(p.id)) held.add(p.color);
  for (const c of Object.values(f.picks)) held.add(c);
  return COLORS.filter((c) => held.has(c));
}

const afterPick = (f: FightState, playerId: string, color: Color, now: number): FightState => {
  const pickOrder = f.pickOrder.slice(1);
  return { ...f, picks: { ...f.picks, [playerId]: color }, pickOrder, pickDeadline: pickOrder.length > 0 ? now + PICK_MS : null };
};

/** R-2.3: only the player whose turn it is, and only a colour nobody holds. */
export function pick(f: FightState, playerId: string, color: Color, taken: readonly Color[], now: number): { ok: boolean; f: FightState } {
  if (!drawsDone(f) || f.pickOrder[0] !== playerId || taken.includes(color) || !COLORS.includes(color)) return { ok: false, f };
  return { ok: true, f: afterPick(f, playerId, color, now) };
}

/** C-189: the first unused colour in COLORS order; the next picker's 20 s starts now. */
export function autoPick(f: FightState, taken: readonly Color[], now: number): FightState {
  const who = f.pickOrder[0];
  const color = COLORS.find((c) => !taken.includes(c));
  if (!drawsDone(f) || who === undefined || color === undefined) return f;
  return afterPick(f, who, color, now);
}

export const picksDone = (f: FightState): boolean => drawsDone(f) && f.pickOrder.length === 0;

/** What the phones see: ranks only once revealed, and only rounds that have opened (a tie not yet drawn isn't hinted at). */
export function fightView(f: FightState, taken: readonly Color[]): FightView {
  const done = drawsDone(f);
  return {
    fights: f.result.fights.map((x) => {
      const opened = x.rounds.slice(0, f.round + 1);
      const shown = opened.map((round, r) =>
        round.map((d) => ({ playerId: d.playerId, rank: r < f.round || f.revealed.includes(d.playerId) ? d.rank : null })),
      );
      // The keeper is known once this conflict's last round is fully revealed.
      const settled = x.rounds.length <= f.round;
      return { color: x.color, shown, keeper: settled ? x.keeper : null };
    }),
    picking: f.pickOrder[0] ?? null,
    pickDeadline: f.pickDeadline,
    drawDeadline: done ? null : f.drawDeadline,
    taken: [...taken],
  };
}

/** Everyone's colour after the fight: the lobby colours, with each loser's pick (R-2.3). */
export function settledColors(base: readonly LobbyPlayer[], f: FightState): Record<string, Color> {
  const out: Record<string, Color> = {};
  for (const p of base) out[p.id] = f.picks[p.id] ?? p.color;
  return out;
}
