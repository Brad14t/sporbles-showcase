// Task 5.2: 10 Card choices — what the hand box and board show for each tap state (DESIGN-SPEC §6.F; 09, 10, 12 frames).
import { describe, expect, it } from 'vitest';
import { listLegalMoves, previewMove, type State } from '../src/engine/index';
import { playOverlay } from '../src/ui/logic/cardChoices';
import { buildMoveIndex } from '../src/ui/logic/moveIndex';
import { initialTap, litTargets, tap, type TapEvent, type TapState } from '../src/ui/logic/tapMachine';
import { scenario } from './helpers/scenario';

const NAMES = ['Blake', 'Sam', 'Ana', 'Max', 'Jo', 'Kai'];
function setup(s: State) {
  const ix = buildMoveIndex(listLegalMoves(s, 0), (m) => previewMove(s, 0, m));
  const rank = (id: string) => s.hands[0]!.find((c) => c.id === id)!.rank;
  const card = (r: string) => s.hands[0]!.find((c) => c.rank === r)!.id;
  const go = (evs: TapEvent[]): TapState => evs.reduce((st, ev) => tap(st, ev, ix).state, initialTap());
  const over = (st: TapState) => playOverlay(st, ix, rank, (seat) => NAMES[seat]!);
  return { ix, card, go, over };
}

describe('10 card choices: hand title, rings and targets', () => {
  it('09 card-selected: "9 · tap a marble to move", the movable marbles ringed, ⓧ shown', () => {
    const { card, go, over } = setup(scenario({ n: 4, marbles: { 0: [3, 20] }, hands: { 0: ['9', '5'] } }));
    const o = over(go([{ kind: 'card', id: card('9') }]));
    expect(o).toMatchObject({ title: '9 · tap a marble to move', subtitle: null, selectedCard: card('9'), picked: null, cancel: true, doNothing: false });
    expect(o.rings.sort()).toEqual(['m0-0', 'm0-1']);
    expect(o.targets).toEqual([]);
  });

  it('09 marble-selected: "9 · tap where to move" + "Red = this move kills a marble" when a lit spot kills', () => {
    const { card, go, over } = setup(scenario({ n: 4, marbles: { 0: [3, 20], 1: [12] }, hands: { 0: ['9'] } }));
    const o = over(go([{ kind: 'card', id: card('9') }, { kind: 'marble', id: 'm0-0' }]));
    expect(o).toMatchObject({ title: '9 · tap where to move', subtitle: 'Red = this move kills a marble', rings: ['m0-0'], picked: 'm0-0' });
    expect(o.targets.map((t) => [t.kill, t.marked])).toEqual([[true, false]]);
    // No kill: no subtitle.
    expect(over(go([{ kind: 'card', id: card('9') }, { kind: 'marble', id: 'm0-1' }])).subtitle).toBeNull();
  });

  it('12 confirm-kill: "Tap the red spot again to kill Max", the spot marked', () => {
    const { ix, card, go, over } = setup(scenario({ n: 4, marbles: { 0: [3, 20], 3: [12] }, hands: { 0: ['9'] } }));
    const st = go([{ kind: 'card', id: card('9') }, { kind: 'marble', id: 'm0-0' }]);
    const t = litTargets(st, ix)[0]!;
    const o = over(tap(st, { kind: 'target', id: t.key }, ix).state);
    expect(o).toMatchObject({ title: 'Tap the red spot again to kill Max', subtitle: null });
    expect(o.targets.map((x) => x.marked)).toEqual([true]);
  });

  it('10 ace-or-king: "A · tap where to go" with Start and +1', () => {
    const { card, go, over } = setup(scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['A'] } }));
    const o = over(go([{ kind: 'card', id: card('A') }]));
    expect(o.title).toBe('A · tap where to go');
    expect(o.targets.map((t) => t.label)).toEqual(['Start', '+1']);
  });

  it('10 ace-or-king with two track marbles: Start lit, "K · tap Start or a marble"', () => {
    const { card, go, over } = setup(scenario({ n: 4, marbles: { 0: [3, 30] }, hands: { 0: ['K'] } }));
    const o = over(go([{ kind: 'card', id: card('K') }]));
    expect(o.title).toBe('K · tap Start or a marble');
    expect(o.targets.map((t) => t.label)).toEqual(['Start']);
    expect(o.rings.sort()).toEqual(['m0-0', 'm0-1']);
  });

  it('10 jack: "J · move 11 or tap a marble to switch with"', () => {
    const { card, go, over } = setup(scenario({ n: 4, marbles: { 0: [3], 1: [30] }, hands: { 0: ['J'] } }));
    expect(over(go([{ kind: 'card', id: card('J') }])).title).toBe('J · move 11 or tap a marble to switch with');
  });

  it('10 joker-do-nothing: "Joker" / "Start, or do nothing", Do nothing pill', () => {
    const { card, go, over } = setup(scenario({ n: 4, mode: '2v2', hands: { 0: ['JOKER'] } }));
    const o = over(go([{ kind: 'card', id: card('JOKER') }]));
    expect(o).toMatchObject({ title: 'Joker', subtitle: 'Start, or do nothing', doNothing: true });
  });

  it('10 home-choice: "5 · go home or keep going"', () => {
    for (let i = 50; i < 72; i++) {
      const s = scenario({ n: 4, marbles: { 0: [i] }, hands: { 0: ['5'] } });
      if (!listLegalMoves(s, 0).some((m) => m.type === 'forward' && m.goHome === true)) continue;
      const { card, go, over } = setup(s);
      expect(over(go([{ kind: 'card', id: card('5') }])).title).toBe('5 · go home or keep going');
      return;
    }
    throw new Error('no home-choice position found');
  });

  it('idle: no overlay title, nothing ringed, no ⓧ', () => {
    const { go, over } = setup(scenario({ n: 4, marbles: { 0: [3] }, hands: { 0: ['5'] } }));
    expect(over(go([]))).toEqual({ title: null, subtitle: null, selectedCard: null, rings: [], picked: null, targets: [], cancel: false, doNothing: false, panel: null, sevenPath: [] });
  });
});
