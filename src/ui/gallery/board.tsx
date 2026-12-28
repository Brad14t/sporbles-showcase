// 09 frames in the dev gallery: the real board screen, drawn from the positions each frame shows.
import type { ThemeId } from '../../app/theme/themes';
import type { Card, SeatInfo, SeatView } from '../../session/local/types';
import { BOARD_FIXTURES } from '../fixtures/board';
import type { BaseSlot } from '../logic/boardLayout';
import type { Pill } from '../logic/turnBar';
import type { BoardFixture, FxFixture, PlayFixture } from '../fixtures/board';
import type { BoardFx } from '../screens/09-game-board/GameBoardView';
import { BOARD_SIZE, homePoint, spacePoint } from '../logic/boardGeometry';
import { HOLE_SIZE } from '../logic/boardLayout';
import { effectWords, wordKind } from '../logic/killMarkers';
import { burnTitle, foldTitle } from '../logic/burn';
import type { PlayInput } from '../screens/09-game-board/GameBoardView';
import { GameBoardView } from '../screens/09-game-board/GameBoardView';

const noop = () => {};

/** A 09 state ("default"), or a Step 5 frame drawn on the board ("10-card-choices/jack"). */
export function galleryBoard(state: string, theme: ThemeId, extra: Partial<Parameters<typeof GameBoardView>[0]> = {}, base: BoardFixture | null = null, handsButton = false) {
  const f = base ?? BOARD_FIXTURES[state] ?? BOARD_FIXTURES[`09-game-board/${state}`];
  if (!f) return null;
  const seats: SeatInfo[] = f.seats.map((s) => ({ ...s, controller: s.seat === 0 ? 'human' : 'bot', team: null }));
  const tag = (seat: number) => ({ seat, name: seats[seat]!.name, color: seats[seat]!.color });
  const bar = f.bar;
  const pill = (seat: number | null): Pill | null => (seat === null || bar.kind !== 'pills' ? null : { ...tag(seat), dealer: bar.dealer === seat, you: seat === 0 });
  const slots: Record<string, BaseSlot> = Object.fromEntries(f.marbles.filter((m) => m.baseSlot !== null).map((m) => [m.id, m.baseSlot!]));
  const card = (rank: string, i: number): Card => ({ id: `g${i}`, rank: rank as Card['rank'], suit: null, deck: 0 });
  const screen13 = state.startsWith('13-');
  return (
    <GameBoardView
      mode="human"
      theme={theme}
      n={f.n}
      viewer={0}
      seats={seats}
      marbles={f.marbles.map(({ id, owner, loc }) => ({ id, owner, loc })) as SeatView['marbles']}
      slots={slots}
      trail={f.trail}
      centre={f.centre ? { card: { rank: f.centre.rank as Card['rank'] }, color: f.centre.color } : null}
      bar={bar.kind === 'strip' ? { kind: 'strip', round: bar.round, starter: tag(bar.seat), label: bar.label } : { kind: 'pills', previous: pill(bar.previous), current: pill(bar.current)!, next: pill(bar.next) }}
      pillTimer={f.pass?.ring ? { label: '0:00', fraction: 0 } : f.timer}
      startingNext={f.startingNext === null ? null : tag(f.startingNext)}
      // The frames animate the dots after "is playing" / "Dealing". 13: each theme's own burn / fold words.
      title={screen13 ? (state.endsWith('blockaded') ? burnTitle(theme, 'blockaded') : state.endsWith('discard') ? burnTitle(theme, 'other') : foldTitle(theme)) : f.waiting ? `${f.title}.` : f.title}
      box={{ cards: f.hand.map((h, i) => ({ card: card(h.rank, i), state: h.state === 'cantPlay' && f.waiting ? 'normal' : h.state })), waiting: f.waiting, handsButton }}
      handTimer={f.timer?.fraction ?? null}
      leaving={f.leaving}
      placeholder={null}
      onMenu={noop}
      onLeave={noop}
      onStay={noop}
      onPlaceholder={noop}
      play={f.play ? playInput(f.play, f.title) : null}
      banner={state === 'new-round' && bar.kind === 'strip' ? bar.round : null}
      titleKind={screen13 ? (state.endsWith('blockaded') ? 'blocked' : state.endsWith('discard') ? 'burn' : 'fold') : 'normal'}
      folding={f.folded ? f.folded.map((r, i) => card(r, 100 + i)) : null}
      pass={
        f.pass || f.hand.some((h) => h.color !== seats[0]!.color)
          ? {
              selected: f.pass?.selected !== null && f.pass?.selected !== undefined ? `g${f.pass.selected}` : null,
              onCard: null,
              button: f.pass && f.pass.selected !== null && f.pass.to !== null ? { label: `Pass ${f.hand[f.pass.selected]!.rank === 'JOKER' ? 'Joker' : f.hand[f.pass.selected]!.rank} to`, to: seats[f.pass.to]!, onPass: noop } : null,
              colorOf: (id) => {
                const h = f.hand[Number(id.slice(1))];
                return h && h.color !== seats[0]!.color ? (h.color as SeatInfo['color']) : null;
              },
              hidden: new Set(),
              passed: f.pass?.ring ? `g${f.hand.findIndex((h) => h.state === 'cantPlay')}` : null,
              // Blake, 2026-12-15: the pass-pick frame (nothing picked) shows the flashing heading.
              flash: !!f.pass && f.pass.selected === null && !f.pass.note && !f.pass.ring,
              note: f.pass?.note ?? null,
            }
          : null
      }
      fx={f.fx ? fxInput(f.fx, f.n, theme, seats) : null}
      {...extra}
    />
  );
}

/** The frame's selection, as the 10 Card choices overlay draws it. */
function playInput(p: PlayFixture, title: string): PlayInput {
  return {
    overlay: {
      title,
      subtitle: p.subtitle,
      selectedCard: `g${p.selected}`,
      rings: p.rings,
      picked: p.picked,
      targets: p.targets.map((t, i) => ({
        key: `f${i}`,
        loc: t.loc,
        homeOwner: t.homeOwner,
        marbleId: '',
        label: t.label as PlayInput['overlay']['targets'][number]['label'],
        kill: t.kill,
        victims: [],
        move: { type: 'jokerNothing', cardId: '' },
        marked: t.marked,
        step: t.step,
      })),
      cancel: p.cancel,
      doNothing: p.doNothing,
      panel: p.panel
        ? {
            left: p.panel.left,
            keep: p.panel.keep.map((c) => ({ ...c, key: `k${c.steps}`, marked: false })),
            home: p.panel.home.map((c) => ({ ...c, key: `h${c.steps}`, marked: false })),
          }
        : null,
      // The 11 frames number only the landing spots; the gallery draws those as the path.
      sevenPath: p.targets.flatMap((t) => (t.step ? [{ step: t.step, loc: t.loc, homeOwner: t.homeOwner, landing: true, victims: [], ring: 'target' as const }] : [])),
    },
    callouts: p.callouts.length ? p.callouts.map((c, i) => ({ id: `c${i}`, kind: c.kind, from: c.from, at: c.at, color: c.color, label: c.label, kill: false })) : null,
    onCard: noop,
    onCancel: noop,
    onDoNothing: noop,
    onCallout: noop,
    onStep: noop,
  };
}

/** The frame's kill markers, bubbles and home effects, drawn by the 12 effects layer. */
function fxInput(f: FxFixture, n: number, theme: ThemeId, seats: SeatInfo[]): BoardFx {
  const c = BOARD_SIZE / 2;
  const markers = f.markers.map((m, i) => {
    const p = spacePoint(n, m.index, 0);
    const d = Math.hypot(p.x - c, p.y - c) || 1;
    const off = m.outside ? HOLE_SIZE[n]! * 1.15 : 0;
    return { key: `m${i}`, at: { x: p.x + ((p.x - c) / d) * off, y: p.y + ((p.y - c) / d) * off }, color: m.color };
  });
  const bursts = f.bursts.map((b, i) => ({ key: `b${i}`, at: homePoint(n, b.seat, b.slot as 1 | 2 | 3 | 4, 0), color: b.color }));
  const glows = f.glows.map((g, i) => ({ key: `g${i}`, at: homePoint(n, g.seat, g.slot as 1 | 2 | 3 | 4, 0), color: g.color }));
  const spot = markers[0]?.at ?? bursts[0]?.at ?? { x: c, y: c };
  const words = effectWords(theme, { kills: f.markers.length, homes: f.bursts.length, allHome: f.glows.length > 0 }).map((text, i) => ({
    key: `w${i}`,
    text,
    kind: wordKind(text),
    color: wordKind(text) === 'kill' || wordKind(text) === 'double' ? null : (bursts[0]?.color ?? null),
    at: wordKind(text) === 'allhome' ? { x: BOARD_SIZE / 2, y: BOARD_SIZE / 2 } : { x: BOARD_SIZE / 2, y: Math.min(BOARD_SIZE - 60, Math.max(60, spot.y + i * 44)) },
  }));
  const bubbles = f.bubbles.map((b, i) => ({ key: `bb${i}`, seat: seats.find((s) => s.color === b.color)?.seat ?? 0, name: b.name, color: b.color, text: b.text, icon: b.icon, kind: b.icon === '🏠' ? ('home' as const) : ('kill' as const) }));
  return { markers, bursts, glows, words, bubbles, gifts: (theme === 'christmas' || theme === 'regal') && f.glows.length > 0 };
}
