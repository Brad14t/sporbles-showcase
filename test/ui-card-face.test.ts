import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COLORS } from '../src/lobby/colorFight';
import { DECKS, HAND_CANT_PLAY, cardLook, faceHtml, overlayHtml } from '../src/ui/components/Card/render';
import { extractDeck, type DeckId } from '../src/ui/components/Card/extractDeck';
import { CARD_RANKS, cardFace, cardLabel } from '../src/ui/logic/cardFace';
import { themeAssets } from '../src/app/theme/themes';
import { itDesign } from './helpers/designExport';

const root = join(__dirname, '..');
const DECK_IDS: readonly DeckId[] = ['none-clean', 'retro', 'christmas']; // Regal has its own describe below
const sheet = (d: DeckId) => readFileSync(join(root, 'docs', 'design', 'assets', 'cards', `deck--${d}.html`), 'utf8');
const frame = (p: string) => readFileSync(join(root, 'docs', 'design', 'screens', p), 'utf8');
const DISCARD_FRAME: Record<DeckId, string> = { 'none-clean': 'clean', retro: 'retro', christmas: 'christmas', regal: 'regal' };
const extracted = (d: DeckId) => extractDeck(d, sheet(d), frame(`13-discard-and-fold/discard-and-fold--discard--${DISCARD_FRAME[d]}.html`));
const text = (html: string) =>
  html
    .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

describe('card faces', () => {
  it('R-10.9: every rank maps to a face, Joker included', () => {
    expect(CARD_RANKS).toHaveLength(14);
    expect(CARD_RANKS).toContain('JOKER');
    for (const deck of DECK_IDS) {
      for (const rank of CARD_RANKS) {
        const f = cardFace({ rank }, 'Lime', deck);
        expect(f.corner, `${deck} ${rank}`).not.toBe('');
        expect(f.center, `${deck} ${rank}`).not.toBe('');
        expect(DECKS[deck].faces[rank], `${deck} ${rank}`).toBeTruthy();
      }
      expect(DECKS[deck].faces.back, `${deck} back`).toBeTruthy();
    }
    // Every rank has its own centre art within a deck.
    for (const deck of DECK_IDS) {
      expect(new Set(CARD_RANKS.map((rank) => cardFace({ rank }, 'Red', deck).center)).size).toBe(14);
    }
  });

  it('cards: badges (J ⇄ switch, Joker ★ any, 4 ↩ back, 7 ✂ split) per deck', () => {
    const badges = (deck: DeckId) => Object.fromEntries(CARD_RANKS.map((rank) => [rank, cardFace({ rank }, 'Red', deck).badge]));
    expect(badges('christmas')).toEqual({
      A: null, '2': null, '3': null, '4': '↩ back', '5': null, '6': null, '7': '✂ split',
      '8': null, '9': null, '10': null, J: '⇄ switch', Q: null, K: null, JOKER: '★ any',
    });
    // The No theme / Clean and Retro sheets draw no badges.
    for (const deck of ['none-clean', 'retro'] as const) expect(Object.values(badges(deck)).every((b) => b === null)).toBe(true);
  });

  itDesign("cards: corner and badge text appear on each deck sheet's face", () => {
    for (const deck of DECK_IDS) {
      const x = extracted(deck);
      for (const rank of CARD_RANKS) {
        const f = cardFace({ rank }, 'Red', deck);
        const t = text(x.cards.get(`${rank}|Red`)!);
        // The No theme / Clean Joker spells JOKER down the corner, one letter per line.
        const corner = deck === 'none-clean' && rank === 'JOKER' ? 'J O K E R' : f.corner;
        expect(t, `${deck} ${rank}`).toContain(corner);
        if (f.badge) expect(t, `${deck} ${rank}`).toContain(f.badge);
      }
    }
  });

  itDesign('cards: every face and back in every colour rebuilds its deck sheet exactly', () => {
    for (const deck of DECK_IDS) {
      const x = extracted(deck);
      expect(x.cards.size, deck).toBe(COLORS.length * (CARD_RANKS.length + (deck === 'none-clean' ? 1 : 0)));
      for (const color of COLORS) {
        for (const rank of CARD_RANKS) {
          // The one decided difference from the sheets (Blake, 2026-12-05): the Retro Joker's corner star is 20 px.
          const sheet = x.cards.get(`${rank}|${color}`)!;
          const want = deck === 'retro' && rank === 'JOKER' ? sheet.replace(/font-size: 12px; line-height: 1; (color: [^"]*">★)/g, 'font-size: 20px; line-height: 1; $1') : sheet;
          expect(faceHtml(deck, rank, color, color), `${deck} ${rank} ${color}`).toBe(want);
        }
        const back = x.cards.get(`back|${color}`) ?? x.back;
        expect(faceHtml(deck, 'back', color, color), `${deck} back ${color}`).toBe(back);
      }
    }
  });

  itDesign('cards: large-card state art matches the Retro and Christmas sheets', () => {
    for (const deck of DECK_IDS) {
      const x = extracted(deck);
      for (const [state, html] of Object.entries(x.overlays.large.html)) expect(overlayHtml(deck, 'large', state as 'burn'), `${deck} ${state}`).toBe(html);
    }
    expect(Object.keys(extracted('retro').overlays.large.html)).toEqual(['burn']);
    expect(Object.keys(extracted('christmas').overlays.large.html).sort()).toEqual(['burn', 'cantPlay', 'received']);
  });

  itDesign("cards: hand-size burn art is each theme's 13 Discard frame (Blake, 2026-12-04: frames win in the hand)", () => {
    for (const deck of DECK_IDS) {
      const x = extracted(deck);
      expect(x.overlays.hand.size, deck).toEqual({ w: 58, h: 81.1 });
      expect(overlayHtml(deck, 'hand', 'burn'), deck).toBe(x.overlays.hand.html.burn);
      expect(overlayHtml(deck, 'hand', 'burn'), deck).toContain('card-spark');
    }
    // States the frames don't show at hand size fall back to the sheet's art, scaled.
    // Can't play is drawn by the 09 frames, so at hand size it has no overlay (see the next test).
    expect(overlayHtml('christmas', 'hand', 'cantPlay')).toBeNull();
    expect(overlayHtml('christmas', 'large', 'cantPlay')).not.toBeNull();
    expect(overlayHtml('christmas', 'hand', 'received')).toBe(overlayHtml('christmas', 'large', 'received'));
    expect(overlayHtml('none-clean', 'hand', 'received')).toBeNull();
  });

  it('cards: cards up to hand size use the hand look, bigger cards the sheet look', () => {
    expect(cardLook(58)).toBe('hand');
    expect(cardLook(72)).toBe('hand');
    expect(cardLook(90)).toBe('large');
    expect(cardLook(150)).toBe('large');
  });

  it('cards: a face never repeats an id from another copy of the same card', () => {
    const a = faceHtml('none-clean', '9', 'Lime', 'u1');
    const b = faceHtml('none-clean', '9', 'Lime', 'u2');
    const ids = (h: string) => [...h.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids(a).length).toBeGreaterThan(0);
    expect(ids(a).filter((i) => ids(b).includes(i))).toEqual([]);
  });

  it('cards: the accessible name says the rank, colour and hand state', () => {
    expect(cardLabel({ rank: '9' }, 'Lime', 'cantPlay')).toBe("9, Lime, can't play");
    expect(cardLabel({ rank: '9' }, 'Lime', 'selected')).toBe('9, Lime, selected');
    expect(cardLabel({ rank: '9' }, 'Lime', 'burn')).toBe('9, Lime, burn');
    expect(cardLabel({ rank: 'K' }, 'Cyan', 'received')).toBe('King, Cyan, passed to you');
    expect(cardLabel({ rank: '7' }, 'Lime', 'normal')).toBe('7, Lime');
    expect(cardLabel({ rank: '7' }, 'Lime')).toBe('7, Lime');
    expect(cardLabel({ rank: 'JOKER' }, 'Red')).toBe('Joker, Red');
    expect(cardLabel({ rank: 'K' }, 'Cyan')).toBe('King, Cyan');
    expect(cardLabel({ rank: 'A' }, 'Brown')).toBe('Ace, Brown');
  });

  itDesign("R-6.4.4: a hand card that can't be played looks as in each theme's 09 frame (Blake, 2026-12-04)", () => {
    const deckOf = { none: 'none-clean', clean: 'none-clean', retro: 'retro', christmas: 'christmas' } as const;
    for (const theme of ['none', 'clean', 'retro', 'christmas'] as const) {
      const html = readFileSync(`docs/design/screens/09-game-board/game-board--default--${theme}.html`, 'utf8');
      const hand = html.slice(html.indexOf('aria-label="Your hand"'));
      const m = /<div style="position: relative; opacity: ([\d.]+); filter: ([^"]+)"><div style="position: relative; width: 58/.exec(hand)!;
      expect(HAND_CANT_PLAY[deckOf[theme]], theme).toEqual({ opacity: Number(m[1]), filter: m[2] });
    }
  });

  it('Blake 2026-12-05: the Retro Joker corner star is bigger (20 px, the sheet has 12 px); every other face is the sheet as drawn', () => {
    const star = (html: string) => [...html.matchAll(/font-size: (\d+)px; line-height: 1; color: [^"]*">★/g)].map((m) => Number(m[1]));
    expect(star(DECKS.retro.faces.JOKER)).toEqual([12, 12]); // the deck data stays equal to the sheet
    for (const color of COLORS) expect(star(faceHtml('retro', 'JOKER', color, 'x'))).toEqual([20, 20]);
    expect(faceHtml('retro', 'A', 'Lime', 'x')).not.toContain('font-size: 20px');
    expect(star(faceHtml('none-clean', 'JOKER', 'Lime', 'x'))).toEqual(star(DECKS['none-clean'].faces.JOKER.replace(/\{\{\w+\}\}/g, '#000')));
  });
});

describe('Regal deck and hand states (docs/themes/regal.md §1, deck--regal.html, 09/13 --regal frames)', () => {
  const regalSheet = () => readFileSync(join(root, 'docs', 'design', 'assets', 'cards', 'deck--regal.html'), 'utf8');
  const regal = () => extractDeck('regal', regalSheet(), frame('13-discard-and-fold/discard-and-fold--discard--regal.html'));
  const cardCss = readFileSync(join(root, 'src', 'ui', 'components', 'Card', 'card.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (sel: string): string =>
    cardCss
      .split('}')
      .map((r) => r.split('{'))
      .filter(([s]) => s !== undefined && s.split(',').some((x) => x.trim() === sel))
      .map(([, d]) => d ?? '')
      .join(';');
  const body = (state: string) => rule(`.card[data-deck='regal'][data-state='${state}'] .card-art > div > div`);

  it('the Regal theme uses the Regal deck', () => {
    expect(themeAssets('regal').deck).toBe('regal');
  });

  /** SVG ids renamed i0, i1, … in order (the sheet numbers them across the sheet; each card gets its own: gen-card-decks idsLocal). */
  const ids = (html: string) => {
    const names = [...new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!))];
    return names.reduce((h, id, k) => h.replaceAll(`id="${id}"`, `id="i${k}"`).replaceAll(`url(#${id})`, `url(#i${k})`).replaceAll(`href="#${id}"`, `href="#i${k}"`), html);
  };

  itDesign('every face and back in every colour rebuilds deck--regal.html exactly, SVG ids aside (15 faces × 8)', () => {
    const x = regal();
    expect(x.cards.size).toBe(COLORS.length * 15);
    for (const color of COLORS) {
      for (const rank of [...CARD_RANKS, 'back' as const]) {
        expect(ids(faceHtml('regal', rank, color, color)), `${rank} ${color}`).toBe(ids(x.cards.get(`${rank}|${color}`)!));
      }
    }
  });

  it('two copies of a Regal card never share an SVG id', () => {
    const svgIds = (h: string) => [...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    for (const rank of ['A', 'J', 'back'] as const) {
      const a = svgIds(faceHtml('regal', rank, 'Lime', 'u1'));
      expect(a.length, rank).toBeGreaterThan(0);
      expect(a.filter((i) => svgIds(faceHtml('regal', rank, 'Lime', 'u2')).includes(i)), rank).toEqual([]);
    }
  });

  itDesign('heraldic faces: crown A, Knight J (⇄ switch), Queen, King, Jester Joker (★ any), 4 ↩ back, 7 ✂ split', () => {
    const x = regal();
    for (const rank of CARD_RANKS) {
      const f = cardFace({ rank }, 'Red', 'regal');
      const t = text(x.cards.get(`${rank}|Red`)!);
      expect(t, rank).toContain(f.corner);
      if (f.badge) expect(t, rank).toContain(f.badge);
    }
    expect(Object.fromEntries(CARD_RANKS.map((rank) => [rank, cardFace({ rank }, 'Red', 'regal').badge]))).toEqual({
      A: null, '2': null, '3': null, '4': '↩ back', '5': null, '6': null, '7': '✂ split',
      '8': null, '9': null, '10': null, J: '⇄ switch', Q: null, K: null, JOKER: '★ any',
    });
    expect(new Set(CARD_RANKS.map((rank) => cardFace({ rank }, 'Red', 'regal').center)).size).toBe(14);
    for (const [rank, word] of [['J', 'Knight'], ['Q', 'Queen'], ['K', 'King'], ['JOKER', 'Jester']] as const) expect(text(x.cards.get(`${rank}|Red`)!)).toContain(word);
  });

  it('chosen: 6 px bright-gold border (3.5 px on the 104 px face) and a "Chosen" tab', () => {
    expect(body('selected')).toMatch(/border:\s*3\.5px solid #F8C42E/);
    expect(body('selected')).toMatch(/box-shadow:\s*0 0 0 1px #9A7420/);
    expect(rule(".card[data-deck='regal'][data-state='selected'] .card-art > div::before")).toMatch(/content:\s*'Chosen'/);
  });

  it("can't play: grey face, ink at 45 %", () => {
    expect(body('cantPlay')).toMatch(/border:\s*1\.7px solid #9E988A/);
    expect(body('cantPlay')).toMatch(/background:\s*#CFCBC0/);
    expect(rule(".card[data-deck='regal'][data-state='cantPlay'] .card-art > div > div > div")).toMatch(/opacity:\s*0\.45/);
  });

  itDesign('burn: orange border; the large card also has the red "Burned" banner (the 13 frame draws none at hand size)', () => {
    expect(body('burn')).toMatch(/border:\s*2\.3px solid #E2571C/);
    expect(rule(".card[data-deck='regal'][data-look='large'][data-state='burn'] .card-art > div::before")).toMatch(/content:\s*'Burned'/);
    expect(frame('13-discard-and-fold/discard-and-fold--discard--regal.html')).not.toContain('Burned');
  });

  it('received is the giver-colour face with no tag; no filter or glow on any Regal card state', () => {
    expect(body('received')).toBe('');
    const regalRules = cardCss.split('}').filter((r) => r.includes("[data-deck='regal']"));
    expect(regalRules.length).toBeGreaterThan(0);
    for (const r of regalRules) expect(r).not.toMatch(/filter|drop-shadow/);
    expect(HAND_CANT_PLAY.regal).toEqual({ opacity: 1, filter: 'none' });
  });
});
