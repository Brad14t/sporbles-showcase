// In-app screen-stack router (phase-3-ui §2.2). Pure: no React, no window.
import { isScreenId, type ScreenId } from './screens';

export type Route = { screen: ScreenId; params: Record<string, string> };
export type RouterAction = { type: 'push' | 'replace' | 'reset'; route: Route } | { type: 'back' };

/** The stack is never empty; back at the root is a no-op. */
export function routerReduce(stack: Route[], a: RouterAction): Route[] {
  switch (a.type) {
    case 'push':
      return [...stack, a.route];
    case 'replace':
      return stack.length === 0 ? [a.route] : [...stack.slice(0, -1), a.route];
    case 'reset':
      return [a.route];
    case 'back':
      return stack.length <= 1 ? stack : stack.slice(0, -1);
  }
}

/** Dev only: '#/09-game-board', '#/new?n=6&seed=42'. Anything else gives null. */
export function routeFromHash(hash: string): Route | null {
  const m = /^#\/([^?]+)(?:\?(.*))?$/.exec(hash);
  if (!m || !isScreenId(m[1]!)) return null;
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(m[2] ?? '')) params[k] = v;
  return { screen: m[1], params };
}

export function hashFromRoute(r: Route): string {
  const q = new URLSearchParams(r.params).toString();
  return `#/${r.screen}${q ? `?${q}` : ''}`;
}
