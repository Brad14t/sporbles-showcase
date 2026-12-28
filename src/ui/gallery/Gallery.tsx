// Dev-only gallery (phase-3-ui §2.4): every screen × state × theme from INDEX.md, in iPhone 16 frames.
// `#/gallery?only=<screen>/<state>/<theme>` shows one frame alone, at 393×852, for Playwright screenshots.
// `#/gallery?screen=<screen>` shows one screen's states. `#/gallery?cards=<theme>` shows that theme's card sheet.
import { ThemeProvider } from '../../app/theme/ThemeProvider';
import { parseTheme, THEMES } from '../../app/theme/themes';
import { CardSheet } from './CardSheet';
import { galleryFrames } from './catalog';
import './gallery.css';
import { galleryScreen } from './screens';
import { BOT_FRAMES, galleryBots } from './bots';

export default function Gallery({ params }: { params: Record<string, string> }) {
  const all = galleryFrames();
  if (params.cards) return <CardSheet theme={parseTheme(params.cards)} />;
  // online-bots Task 2.4: `?bots=<state>/<theme>` shows a bot frame that has no design file (dev only).
  if (params.bots) {
    const [state, theme] = params.bots.split('/');
    const t = parseTheme(theme);
    if (state === 'all') {
      return (
        <div>
          {BOT_FRAMES.map((b) => (
            <div key={b} className="gallery-frame" data-theme={t} aria-label={`bots/${b}/${t}`} style={{ margin: 8 }}>
              <ThemeProvider theme={t} applyToDocument={false}>
                {galleryBots(b, t)}
              </ThemeProvider>
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="gallery-solo gallery-frame" data-theme={t} aria-label={`bots/${params.bots}`}>
        <ThemeProvider theme={t} applyToDocument={false}>
          {galleryBots(state ?? '', t)}
        </ThemeProvider>
      </div>
    );
  }
  if (params.only) {
    const f = all.find((x) => x.id === params.only);
    if (!f) return <p className="gallery-title">No frame {params.only}</p>;
    return (
      <div className="gallery-solo gallery-frame" data-theme={f.theme} aria-label={f.id}>
        <ThemeProvider theme={f.theme} applyToDocument={false}>
          {galleryScreen(f.screen, f.state, f.theme)}
        </ThemeProvider>
      </div>
    );
  }
  const frames = params.screen ? all.filter((f) => f.screen === params.screen) : all;
  return (
    <div className="gallery">
      <h1 className="gallery-title">Gallery · {frames.length} frames</h1>
      <p className="gallery-title">
        Card sheets:{' '}
        {THEMES.map((t) => (
          <a key={t} href={`#/gallery?cards=${t}`} style={{ marginRight: 12 }}>
            {t}
          </a>
        ))}
      </p>
      <div className="gallery-grid">
        {frames.map((f) => (
          <figure key={f.id} className="gallery-item">
            <div className="gallery-frame" data-theme={f.theme} aria-label={f.id}>
              <ThemeProvider theme={f.theme} applyToDocument={false}>
                {galleryScreen(f.screen, f.state, f.theme)}
              </ThemeProvider>
            </div>
            <figcaption>{f.screen} · {f.state} · {f.theme}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
