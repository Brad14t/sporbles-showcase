// Blake's 2026-12-07 crash: tapping a mode in the lobby crashed every phone. An effect written `useEffect(() => onScreen(id))`
// returned the callback's value (`false`), and React called it as the clean-up on the next run ("l is not a function").
// No DOM in these tests, so this guards the whole class in the source: an effect may return only a clean-up function.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', 'src');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });

describe('§4 lobby crash (Blake, 2026-12-07)', () => {
  it('§4: no effect returns the value of a callback prop (it would become the clean-up and crash on the next render)', () => {
    const bad: string[] = [];
    for (const f of files(root)) {
      const src = readFileSync(f, 'utf8');
      // An expression-bodied effect that calls a bare `onX(...)`: its return value is whatever the caller's handler returns.
      for (const m of src.matchAll(/useEffect\(\s*\(\)\s*=>\s*(on[A-Z]\w*)\(/g)) bad.push(`${f.slice(root.length)}: ${m[1]}`);
    }
    expect(bad).toEqual([]);
  });
});
