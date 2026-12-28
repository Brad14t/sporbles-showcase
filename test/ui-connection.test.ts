// Task 9.3: 19 Connection logic and cards (phase-4-online §7.1, §7.3; DESIGN-SPEC §6.F Connection).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../src/app/theme/ThemeProvider';
import { THEMES, type ThemeId } from '../src/app/theme/themes';
import { connectionBanner, markOffline, offlineNote } from '../src/ui/logic/connection';
import { ConnectionOverlay, OfflineNote } from '../src/ui/screens/19-connection/ConnectionOverlay';

const html = (node: React.ReactElement, theme: ThemeId = 'clean') => renderToStaticMarkup(createElement(ThemeProvider, { theme, applyToDocument: false, children: node }));

describe('§7.3: the connection banner', () => {
  it("§7.3: Reconnecting… shows after 3 s, Can't reach after 60 s", () => {
    expect(connectionBanner('connected', 0)).toBe('none');
    expect(connectionBanner('connected', 90_000)).toBe('none'); // a live link never shows a banner
    expect(connectionBanner('reconnecting', 0)).toBe('none');
    expect(connectionBanner('reconnecting', 2_999)).toBe('none');
    expect(connectionBanner('reconnecting', 3_000)).toBe('reconnecting');
    expect(connectionBanner('reconnecting', 59_999)).toBe('reconnecting');
    expect(connectionBanner('reconnecting', 60_000)).toBe('unreachable');
    expect(connectionBanner('unreachable', 0)).toBe('unreachable');
  });

  it("§7.3: Can't reach the server has Try again and Back to main menu, and they act", () => {
    const calls: string[] = [];
    const node = ConnectionOverlay({ kind: 'unreachable', theme: 'clean', onRetry: () => calls.push('retry'), onMenu: () => calls.push('menu') });
    const out = html(node);
    expect(out).toContain('Can&#x27;t reach the server');
    expect(out).toContain('Try again');
    expect(out).toContain('Back to main menu');
    expect(out).toContain('Your game is saved and we&#x27;ll keep trying.');
    // The buttons are wired: find them in the element tree.
    const buttons: { props: { children: string; onClick(): void } }[] = [];
    const walk = (n: unknown): void => {
      if (!n || typeof n !== 'object') return;
      const e = n as { type?: unknown; props?: { children?: unknown; onClick?: () => void } };
      if (e.type === 'button') buttons.push(e as never);
      const c = e.props?.children;
      if (Array.isArray(c)) c.forEach(walk);
      else walk(c);
    };
    walk(node);
    buttons.find((b) => b.props.children === 'Try again')!.props.onClick();
    buttons.find((b) => b.props.children === 'Back to main menu')!.props.onClick();
    expect(calls).toEqual(['retry', 'menu']);
  });

  it('§7.3: Reconnecting… says the seat is kept, in every theme', () => {
    for (const t of THEMES) {
      const out = html(ConnectionOverlay({ kind: 'reconnecting', theme: t, onRetry() {}, onMenu() {} }), t);
      expect(out, t).toMatch(/Reconnecting|PLEASE WAIT|Riding back to court/);
      expect(out, t).toContain('Your game is saved.');
      expect(out, t).not.toContain('Try again'); // the spinner card has no buttons
    }
  });
});

describe('§7.1: an offline player', () => {
  it('§7.1: the ⌛ pill shows for an offline seat with the countdown when the timer is ON', () => {
    const pill = { seat: 2, offline: undefined as boolean | undefined };
    const presence = (seat: number) => (seat === 2 ? ('offline' as const) : ('online' as const));
    expect(markOffline(pill, presence)).toEqual({ seat: 2, offline: true });
    expect(markOffline({ seat: 1 }, presence)).toEqual({ seat: 1 }); // online: untouched
    expect(markOffline(null, presence)).toBeNull();
    // Timer ON: the note says what happens at 0:00 (C-165); timer OFF: the game just waits (C-164), no note.
    expect(offlineNote('Jo', true)).toBe('Jo is offline · at 0:00 a random card burns');
    expect(offlineNote('Jo', false)).toBeNull();
    expect(html(createElement(OfflineNote, { text: 'Jo is offline · at 0:00 a random card burns' }))).toContain('a random card burns');
  });
});
