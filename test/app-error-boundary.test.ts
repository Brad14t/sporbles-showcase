import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CrashScreen, ErrorBoundary } from '../src/app/ErrorBoundary';

describe('error boundary (phase-3-ui §2.2)', () => {
  it('app: a render error switches the boundary to the crash screen', () => {
    expect(ErrorBoundary.getDerivedStateFromError(new Error('boom'))).toEqual({ failed: true });
  });

  it('app: without an error the boundary renders its children', () => {
    const html = renderToString(createElement(ErrorBoundary, null, createElement('p', null, 'menu')));
    expect(html).toContain('menu');
    expect(html).not.toContain('Something went wrong');
  });

  it('app: the crash screen explains and offers a way back to the Main Menu', () => {
    const html = renderToString(createElement(CrashScreen, { onRestart: () => {} }));
    expect(html).toContain('Something went wrong');
    expect(html).toMatch(/<button[^>]*>Back to Main Menu<\/button>/);
  });

  it('app: the crash screen uses the approved words exactly, no full stop (screen 22 patch-1)', () => {
    const html = renderToString(createElement(CrashScreen, { onRestart: () => {} }));
    expect(html).toContain('<h1 class="crash-title">Something went wrong</h1>');
    expect(html).toContain('<p class="crash-text">Your game is saved</p>');
  });
});
