import { describe, expect, it } from 'vitest';
import { hashFromRoute, routeFromHash, routerReduce, type Route } from '../src/app/router';
import { SCREEN_IDS } from '../src/app/screens';

const menu: Route = { screen: '01-main-menu', params: {} };
const settings: Route = { screen: '03-settings', params: {} };
const join: Route = { screen: '02-join-game', params: {} };

describe('screen router (phase-3-ui §2.2)', () => {
  it('router: push, replace and back', () => {
    let stack = [menu];
    stack = routerReduce(stack, { type: 'push', route: settings });
    expect(stack).toEqual([menu, settings]);
    stack = routerReduce(stack, { type: 'replace', route: join });
    expect(stack).toEqual([menu, join]);
    stack = routerReduce(stack, { type: 'back' });
    expect(stack).toEqual([menu]);
  });

  it('router: back at the root keeps Main Menu', () => {
    expect(routerReduce([menu], { type: 'back' })).toEqual([menu]);
  });

  it('router: hash round-trips for every ScreenId', () => {
    expect(SCREEN_IDS.length).toBe(24); // 01 … 21 plus gallery, new and seven-bench
    for (const screen of SCREEN_IDS) {
      const r: Route = { screen, params: {} };
      expect(routeFromHash(hashFromRoute(r))).toEqual(r);
    }
    const withParams: Route = { screen: 'new', params: { n: '6', mode: '3v3', seed: '42', open: '1' } };
    expect(hashFromRoute(withParams)).toBe('#/new?n=6&mode=3v3&seed=42&open=1');
    expect(routeFromHash(hashFromRoute(withParams))).toEqual(withParams);
  });

  it('router: an unknown hash gives null', () => {
    expect(routeFromHash('')).toBeNull();
    expect(routeFromHash('#/')).toBeNull();
    expect(routeFromHash('#/99-nope')).toBeNull();
    expect(routeFromHash('09-game-board')).toBeNull();
  });

  it('router: reset leaves only the given screen (Leave game → Main Menu, Q15)', () => {
    const menu = { screen: '01-main-menu' as const, params: {} };
    const stack = [menu, { screen: '04-play-vs-ai' as const, params: {} }, { screen: '09-game-board' as const, params: {} }];
    expect(routerReduce(stack, { type: 'reset', route: menu })).toEqual([menu]);
  });
});
