import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Spec §6/§7: every conditional is tested by name, or explicitly deferred to a later phase.
// Empty since Phase 4 Task 7.3 (C-190, C-168 were the last).
const DEFERRED: string[] = [];

const range = (prefix: string, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);

/** Spec §6 "Rules without their own C-id": each needs a test titled with it. §10.x cards are titled R-10.x. */
const REQUIRED_R = [
  'R-2.1', 'R-2.2', // board
  'R-3.1', 'R-3.2', ...range('R-4.', 1, 3), // setup
  'R-5.1', 'R-5.2', 'R-5.3', // deal
  'R-5.4', // visibility
  ...range('R-6.2.', 1, 6), // pass
  'R-6.3.7', 'R-6.5', // round
  ...range('R-10.', 1, 9), // cards
  'R-7.8', 'R-7.9', ...range('R-11.', 1, 5), // home
  ...range('R-9.', 1, 6), // control
  ...range('R-12.', 1, 3), // win
  'R-15.1', // eliminations (v1.0 E1)
  'R-15.3', // kills and deaths (v1.0 E2)
  'R-2.3', // color fight (v1.0 L1)
  'R-15.4', // collusion vote (v1.0 S1)
  'R-6.4.1', 'R-6.4.3', 'R-8.1', // phase-3 addendum A2, A4
  'R-15.5', // Easy bot (bots-easy §7)
];

const root = join(__dirname, '..');
const rulebook = readFileSync(join(root, 'docs', 'RULES.md'), 'utf8');
const rulebookIds = [...new Set(rulebook.match(/C-\d{3}/g) ?? [])].sort();

/** Removes // and /* *\/ comments, so a commented-out test doesn't count. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Rule ids named before the first ': ' of each live test title, e.g. 'R-6.5 / C-009: …'. */
function testedIds(): Set<string> {
  const ids = new Set<string>();
  const dir = join(root, 'test');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.test.ts'))) {
    const text = stripComments(readFileSync(join(dir, f), 'utf8'));
    for (const m of text.matchAll(/\bit\(\s*'((?:\\.|[^'\\])*)'/g)) {
      const prefix = m[1]!.split(': ')[0]!;
      for (const id of prefix.match(/C-\d{3}|R-\d+(?:\.\d+)+/g) ?? []) ids.add(id);
    }
  }
  return ids;
}

describe('rule coverage (spec §7.1)', () => {
  it('coverage: every C-id in docs/RULES.md has a test title starting with it, or is in DEFERRED', () => {
    expect(rulebookIds).toHaveLength(108);
    const tested = testedIds();
    const missing = rulebookIds.filter((id) => !tested.has(id) && !DEFERRED.includes(id));
    expect(missing).toEqual([]);
  });

  it('coverage: DEFERRED ids have no engine test (keeps the list honest)', () => {
    const tested = testedIds();
    expect(DEFERRED.filter((id) => tested.has(id))).toEqual([]);
    expect(DEFERRED.every((id) => rulebookIds.includes(id))).toBe(true);
  });

  it('coverage: every R-rule spec §6 lists has a test title starting with it', () => {
    const tested = testedIds();
    expect(REQUIRED_R.filter((id) => !tested.has(id))).toEqual([]);
    // Each id must exist in the rulebook, as an R- id or as a section heading (§6.5 and the §10 cards have no R- prefix).
    expect(REQUIRED_R.filter((id) => !rulebook.includes(id) && !rulebook.includes(`### ${id.slice(2)} `))).toEqual([]);
  });

  it('coverage: a commented-out test title does not count', () => {
    const sample = "// it('C-999: gone', () => {});\n/* it('C-998: gone', () => {}); */\nit('C-997: live', () => {});";
    const live = [...stripComments(sample).matchAll(/\bit\(\s*'((?:\\.|[^'\\])*)'/g)].map((m) => m[1]);
    expect(live).toEqual(['C-997: live']);
  });
});
