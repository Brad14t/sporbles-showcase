// Dev gallery card sheet (Task 3.1): `#/gallery?cards=<theme>` lays the theme's deck out like
// docs/design/assets/cards/deck--*.png (every face × 8 colours, backs, hand states), plus the hand states at
// hand size in an iPhone 16 frame. Compared against the PNGs with WebKit screenshots.
import { ThemeProvider } from '../../app/theme/ThemeProvider';
import { themeAssets, type ThemeId } from '../../app/theme/themes';
import { COLORS, type Card as EngineCard, type Color } from '../../session/local/types';
import { Card } from '../components/Card/Card';
import { DECKS } from '../components/Card/render';
import { CARD_RANKS, type HandState } from '../logic/cardFace';
import './card-sheet.css';

const STATES: readonly HandState[] = ['normal', 'selected', 'cantPlay', 'burn', 'received'];
const STATE_NAMES: Record<HandState, string> = { normal: 'Normal', selected: 'Selected', cantPlay: "Can't play", burn: 'Burn', received: 'Received' };
/** The sheets' hand-state examples (Retro: all Lime 7s; Christmas: K, 9, 5, Q; No theme / Clean frames: Lime). */
const EXAMPLES: Record<string, readonly EngineCard['rank'][]> = {
  'none-clean': ['9', '9', '9', '9', 'K'],
  retro: ['7', '7', '7', '7', '7'],
  christmas: ['K', 'K', '9', '5', 'Q'],
  regal: ['9', '9', '9', '9', 'K'],
};
/** The sheet's own state widths; the hand uses 58 px (09 frames). */
const SHEET_STATE_WIDTH: Record<string, number> = { 'none-clean': 120, retro: 90, christmas: 150, regal: 104 };
const HAND_WIDTH = 58;

const rank = (r: EngineCard['rank']) => ({ rank: r });

function Row({ color, width, withBack }: { color: Color; width: number; withBack: boolean }) {
  return (
    <div className="cs-row">
      <span className="cs-label">{color}</span>
      {CARD_RANKS.map((r) => (
        <Card key={r} card={rank(r)} color={color} width={width} />
      ))}
      {withBack ? <Card card={null} color={color} width={width} /> : null}
    </div>
  );
}

export function CardSheet({ theme }: { theme: ThemeId }) {
  const deck = themeAssets(theme).deck;
  const d = DECKS[deck];
  const ex = EXAMPLES[deck]!;
  const received: Color = deck === 'none-clean' || deck === 'regal' ? 'Cyan' : 'Lime';
  return (
    <ThemeProvider theme={theme} applyToDocument={false}>
      <div className="cs" data-theme={theme}>
        <h1 className="cs-title">Cards · {theme}</h1>
        <div className="cs-rows">
          {COLORS.map((c) => (
            <Row key={c} color={c} width={d.size.w} withBack={deck === 'none-clean' || deck === 'regal'} />
          ))}
        </div>
        <div className="cs-bottom">
          {deck !== 'none-clean' && deck !== 'regal' ? (
            <section>
              <h2 className="cs-h2">Back</h2>
              <Card card={null} color="Lime" width={d.backSize.w} />
            </section>
          ) : null}
          <section>
            <h2 className="cs-h2">Hand states</h2>
            <div className="cs-states">
              {STATES.map((s, i) => (
                <figure key={s} className="cs-state">
                  <Card card={rank(ex[i]!)} color={s === 'received' ? received : 'Lime'} width={SHEET_STATE_WIDTH[deck]!} state={s} />
                  <figcaption>{STATE_NAMES[s]}</figcaption>
                </figure>
              ))}
            </div>
          </section>
          <section>
            <h2 className="cs-h2">In the hand · iPhone 16</h2>
            <div className="gallery-frame cs-phone" data-theme={theme}>
              {STATES.map((s) => (
                <div key={s} className="cs-hand">
                  <span className="cs-hand-name">{STATE_NAMES[s]}</span>
                  <div className="cs-hand-cards">
                    {(['A', '5', '7', '9', 'J'] as const).map((r, i) => (
                      <Card key={r} card={rank(r)} color={s === 'received' && i === 2 ? 'Cyan' : 'Lime'} width={HAND_WIDTH} state={s === 'received' && i !== 2 ? 'normal' : s === 'selected' && i !== 3 ? 'normal' : s} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </ThemeProvider>
  );
}
