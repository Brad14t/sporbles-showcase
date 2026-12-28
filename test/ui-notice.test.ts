// Patch-2 task 5: screen 23 Notice (docs/design/screens/23-notice). No game is played: static markup only.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { Notice } from '../src/ui/components/Notice/Notice';
import { NOTICE_WORDS } from '../src/ui/components/Notice/words';

const html = (props: Partial<Parameters<typeof Notice>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(ThemeProvider, { theme: 'clean', applyToDocument: false, children: createElement(Notice, { title: 'Can\'t join', text: 'No game with that code', button: 'Back to main menu', onButton: () => {}, ...props }) }),
  );

describe('23 Notice', () => {
  it('23: title, line and button render with the given words', () => {
    const out = html();
    expect(out).toContain('>Can&#x27;t join</h1>');
    expect(out).toContain('>No game with that code</p>');
    expect(out).toMatch(/<button[^>]*>Back to main menu<\/button>/);
    expect(out).toContain('role="alert"');
  });
  it('23: spinner only when asked (Connecting, Updating)', () => {
    expect(html()).not.toContain('aria-label="Loading"');
    expect(html({ spinner: true })).toContain('aria-label="Loading"');
  });
  it('23: a quiet button is drawn as the outline button, the main one is filled', () => {
    expect(html()).toContain('sp-notice-button');
    expect(html()).not.toContain('sp-notice-quiet');
    expect(html({ quiet: true })).toContain('sp-notice-quiet');
  });
  it('23: words unchanged from the build (the five strings, verbatim)', () => {
    expect(NOTICE_WORDS.updating).toEqual({ title: 'Updating...', text: "A newer version of Sporbles is loading. You'll be back in your seat in a moment.", button: 'Back to main menu' });
    expect(NOTICE_WORDS.ended.title).toBe('Game ended');
    expect(NOTICE_WORDS.ended.button).toBe('Back to main menu');
    expect(NOTICE_WORDS.cantJoin).toEqual({ title: "Can't join", button: 'Back to main menu' });
    expect(NOTICE_WORDS.connecting('4821')).toEqual({ title: 'Connecting...', text: 'Joining game 4821.', button: 'Cancel' });
    expect(NOTICE_WORDS.rematch).toEqual({ title: 'Rematch', text: "Starts when everyone's back, or after 30 seconds if at least 2 people are back.", button: 'Leave rematch' });
  });
  it('23: no .crash class is left outside the real crash screen and the not-built stand-in', () => {
    for (const f of ['src/app/OnlineGame.tsx', 'src/app/App.tsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/className="crash/);
    }
  });
});
