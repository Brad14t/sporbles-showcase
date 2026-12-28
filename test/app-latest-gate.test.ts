// Backlog (later.md): Try again and the post-save refresh could be overwritten by an older, slower answer.
// Leaderboard §5, §11.1. Pure gate + deferred promises: no network, no DOM, no games.
import { describe, expect, it } from 'vitest';
import { latestGate } from '../src/app/latestGate';

/** A promise the test settles by hand, to make one answer arrive late. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/** The App's pattern: take a ticket, ask, and apply the answer only if the ticket is still the newest. */
function request<T>(gate: ReturnType<typeof latestGate>, ask: Promise<T>, apply: (v: T) => void): Promise<void> {
  const current = gate.begin();
  return ask.then((v) => {
    if (current()) apply(v);
  });
}

describe('latest-answer gate (leaderboard §5, §11.1)', () => {
  it('lb §5: a late answer to an older request does not overwrite the newer answer (Try again after a slow load)', async () => {
    const gate = latestGate();
    const shown: string[] = [];
    const slow = deferred<string>();
    const fast = deferred<string>();
    const first = request(gate, slow.promise, (v) => shown.push(v));
    const retry = request(gate, fast.promise, (v) => shown.push(v));
    fast.resolve('new');
    await retry;
    slow.resolve('old');
    await first;
    expect(shown).toEqual(['new']);
  });

  it('lb §11.1: a refresh after a save is not overwritten by the load that was still running', async () => {
    const gate = latestGate();
    const shown: string[] = [];
    const screenLoad = deferred<string>();
    const afterSave = deferred<string>();
    const a = request(gate, screenLoad.promise, (v) => shown.push(v));
    const b = request(gate, afterSave.promise, (v) => shown.push(v));
    afterSave.resolve('saved');
    await b;
    screenLoad.resolve('before the save');
    await a;
    expect(shown).toEqual(['saved']);
  });

  it('lb §5: answers in order are all applied, and an answer after the screen was left (cancel) is dropped', async () => {
    const gate = latestGate();
    const shown: string[] = [];
    await request(gate, Promise.resolve('one'), (v) => shown.push(v));
    await request(gate, Promise.resolve('two'), (v) => shown.push(v));
    const late = deferred<string>();
    const p = request(gate, late.promise, (v) => shown.push(v));
    gate.cancel();
    late.resolve('after leaving');
    await p;
    expect(shown).toEqual(['one', 'two']);
  });
});
