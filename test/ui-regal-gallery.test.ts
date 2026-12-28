// Regal plan Task 7: the gallery renders every Regal state of every screen (117 frames, handoff §7) under data-theme="regal",
// with that screen's own Regal words where the screen has them.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { galleryFrames } from '../src/ui/gallery/catalog';
import { galleryScreen } from '../src/ui/gallery/screens';

const frames = galleryFrames().filter((f) => f.theme === 'regal');
const html = (screen: string, state: string) => renderToStaticMarkup(createElement(ThemeProvider, { theme: 'regal', applyToDocument: false, children: galleryScreen(screen as never, state, 'regal') }));

describe('Regal gallery frames (plan Task 7)', () => {
  it('there is a Regal frame for every one of the 117 states', () => expect(frames).toHaveLength(117));
  it.each(frames.map((f) => [f.id, f.screen, f.state] as const))('%s renders', (_id, screen, state) => {
    expect(html(screen, state).length).toBeGreaterThan(100);
  });
  it('the words that name Regal show: Hall of Fame (21), Hear ye! (08), BANISHED! (12), TREASON! (17)', () => {
    expect(html('21-leaderboard', 'default')).toContain('Hall of Fame');
    expect(html('08-game-starting', 'default')).toContain('Hear ye!');
    expect(html('12-kills-and-home', 'kill')).toContain('BANISHED!');
    expect(html('17-collusion', 'passed')).toContain('TREASON!');
    expect(html('13-discard-and-fold', 'blockaded')).toContain('BESIEGED!');
    expect(html('13-discard-and-fold', 'folded')).toContain('Abdicated');
    expect(html('19-connection', 'no-server')).toContain('The messenger is lost');
    expect(html('20-game-over', 'everyone-else')).toContain('Dethroned.');
  });
});
