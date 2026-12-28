import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'src', 'engine');
const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));

describe('engine boundary (Global Constraints)', () => {
  it('boundary: src/engine has only relative imports and no Math.random', () => {
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const text = readFileSync(join(dir, f), 'utf8');
      const specifiers = [...text.matchAll(/\bfrom\s+'([^']+)'/g)].map((m) => m[1]!);
      for (const spec of specifiers) expect(spec.startsWith('./'), `${f} imports ${spec}`).toBe(true);
      expect(text.includes('Math.random'), `${f} uses Math.random`).toBe(false);
    }
  });
});
