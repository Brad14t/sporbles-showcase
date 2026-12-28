// Q12 (Blake, 2026-12-07): Create a game while already in one: "Rejoin game" or "Create new game", a small ✕ below the box,
// and a tap outside or on ✕ goes back to the Main Menu.
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CreateChoice } from '../src/ui/components/Modal/CreateChoice';

/** The element tree's clickable nodes (no DOM in these tests). */
function clickables(n: unknown, out: { cls: string; label: string; onClick: () => void }[] = []) {
  if (!n || typeof n !== 'object') return out;
  const e = n as ReactElement<{ className?: string; children?: unknown; onClick?: () => void; 'aria-label'?: string }>;
  if (e.props?.onClick) out.push({ cls: e.props.className ?? '', label: e.props['aria-label'] ?? String(e.props.children ?? ''), onClick: e.props.onClick });
  const c = e.props?.children;
  if (Array.isArray(c)) c.forEach((x) => clickables(x, out));
  else clickables(c, out);
  return out;
}

describe('Q12: Create while in a game', () => {
  it('Q12: the box offers Rejoin game and Create new game; ✕ below it and a tap outside go back to the Main Menu', () => {
    const calls: string[] = [];
    const node = CreateChoice({ code: 'KQWZ', onRejoin: () => calls.push('rejoin'), onCreate: () => calls.push('create'), onClose: () => calls.push('close') });
    const html = renderToStaticMarkup(node);
    expect(html).toContain('Rejoin game');
    expect(html).toContain('Create new game');
    expect(html).toContain('KQWZ');
    // The ✕ sits after (below) the box, not inside it.
    expect(html.indexOf('cc-close')).toBeGreaterThan(html.indexOf('Create new game'));
    const c = clickables(node);
    c.find((x) => x.label === 'Rejoin game')!.onClick();
    c.find((x) => x.label === 'Create new game')!.onClick();
    c.find((x) => x.label === 'Close')!.onClick();
    c.find((x) => x.cls.includes('cc-scrim'))!.onClick();
    expect(calls).toEqual(['rejoin', 'create', 'close', 'close']);
  });
});
