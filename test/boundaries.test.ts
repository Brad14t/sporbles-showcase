import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Spec v1.0 §5: the lobby and session modules never import game state, and the engine never imports them.
const root = join(__dirname, '..', 'src');

function tsFiles(dir: string, recursive = true): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => {
    const full = join(dir, f);
    return statSync(full).isDirectory() ? (recursive ? tsFiles(full) : []) : /\.tsx?$/.test(f) ? [full] : [];
  });
}

/** Every module specifier in `from '…'`, `import '…'` and `import('…')`. */
function imports(dir: string, recursive = true): string[] {
  return tsFiles(join(root, dir), recursive).flatMap((f) =>
    [...readFileSync(f, 'utf8').matchAll(/(?:from\s+|import\s*\(?\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]!),
  );
}

describe('module boundaries (spec v1.0 §5)', () => {
  it('spec v1.0 §5: the engine imports nothing from lobby or session', () => {
    expect(imports('engine').filter((s) => /lobby|session/.test(s))).toEqual([]);
  });

  // Top-level session modules only (collusion). src/session/local wraps the engine (phase-3-ui §3.1).
  it('spec v1.0 §5: the session module imports nothing from src', () => {
    expect(tsFiles(join(root, 'session'), false).length).toBeGreaterThan(0);
    expect(imports('session', false).filter((s) => s.startsWith('.'))).toEqual([]);
  });

  it('phase-3-ui §2.1: the local session reaches the engine only through src/engine/index.ts', () => {
    const local = imports(join('session', 'local'));
    expect(local.length).toBeGreaterThan(0);
    // Task 6.3: collusionDriver drives the session-level collusion reducer (phase-3-ui §3.6).
    const allowed = ['../../engine/index', '../../shared/gameCore', '../../shared/due', '../../lobby/colorFight', '../../bots/easy', '../../bots/decide', './types', './saved', './timer', './botDriver', '../collusion', './collusionDriver'];
    expect(local.filter((s) => !allowed.includes(s))).toEqual([]);
  });

  it('bots-easy §2: bots import only src/engine/index.ts, COLORS from src/lobby/colorFight.ts and each other', () => {
    const bots = imports('bots');
    expect(bots.length).toBeGreaterThan(0);
    // bot-levels §7: the levels share score.ts and Easy's BotAction; a sibling import stays inside src/bots.
    expect(bots.filter((s) => !['../engine/index', '../lobby/colorFight'].includes(s) && !/^\.\/[a-z]+$/.test(s))).toEqual([]);
  });

  it('bot-levels §3: medium.ts, hard.ts and their helpers (score, threat) never import State (hidden info, R-5.4)', () => {
    for (const name of ['medium', 'hard', 'score', 'threat']) {
      const src = readFileSync(join(root, 'bots', `${name}.ts`), 'utf8');
      const named = [...src.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from/g)].flatMap((m) => m[1]!.split(',').map((x) => x.replace(/^\s*type\s+/, '').trim().split(/\s+as\s+/)[0]));
      expect(named, name).not.toContain('State');
      expect(src, name).not.toMatch(/import\s*\(\s*['"][^'"]*['"]\s*\)\s*\.\s*State|import\s+\*\s+as/);
    }
  });

  // Plan Task 7.1: decide.ts, the dispatch, also takes the State, and hands it only to Impossible (its own test checks
  // that the other levels get the SeatView alone).
  it('bot-levels §3: in src/bots only impossible.ts and the decide dispatch import State (Impossible alone reads the full state, R-15.5)', () => {
    const importsState = (f: string) =>
      [...readFileSync(f, 'utf8').matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from/g)].some((m) =>
        m[1]!.split(',').some((x) => x.replace(/^\s*type\s+/, '').trim().split(/\s+as\s+/)[0] === 'State'),
      );
    const files = tsFiles(join(root, 'bots')).filter(importsState).map((f) => basename(f));
    expect(files.sort()).toEqual(['decide.ts', 'impossible.ts']);
  });

  it('phase-3-ui §2.1: no Math.random in src/session or src/bots', () => {
    for (const dir of ['session', 'bots']) {
      for (const f of tsFiles(join(root, dir))) expect(readFileSync(f, 'utf8'), f).not.toMatch(/Math\.random/);
    }
  });

  it('phase-3-ui §2.1: UI and app code reach the engine only through the session', () => {
    const files = [...tsFiles(join(root, 'app')), ...tsFiles(join(root, 'ui'))];
    expect(files.some((f) => f.endsWith('.tsx'))).toBe(true); // .tsx screens are scanned
    const engine = ['app', 'ui'].flatMap((d) => imports(d)).filter((s) => /(^|\/)engine(\/|$)/.test(s));
    expect(engine).toEqual([]);
  });

  // R2 M9: also follow imports through other modules, so app → bots → engine is caught too.
  it('phase-3-ui §2.1: UI and app code never reach the engine indirectly, except through the session', () => {
    const session = join(root, 'session');
    const engineDir = join(root, 'engine');
    /** Runtime imports only: `import type` / `export type` are erased and create no path. */
    const runtimeImports = (file: string): string[] =>
      [...readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\s+(?!type\b)[^'"]*?(?:from\s+)?['"](\.[^'"]+)['"]/gm)].map((m) => m[1]!);
    const resolveTs = (from: string, spec: string): string | null => {
      const base = resolve(dirname(from), spec);
      for (const f of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) if (existsSync(f) && statSync(f).isFile() && /\.tsx?$/.test(f)) return f;
      return null;
    };
    const paths: string[] = [];
    for (const start of [...tsFiles(join(root, 'app')), ...tsFiles(join(root, 'ui'))]) {
      const seen = new Set<string>([start]);
      const queue: string[][] = [[start]];
      while (queue.length) {
        const path = queue.shift()!;
        const file = path.at(-1)!;
        if (file.startsWith(engineDir)) {
          paths.push(path.map((p) => p.slice(root.length + 1)).join(' → '));
          continue;
        }
        if (file.startsWith(session)) continue; // the approved way in
        for (const spec of runtimeImports(file)) {
          const next = resolveTs(file, spec);
          if (next && !seen.has(next)) {
            seen.add(next);
            queue.push([...path, next]);
          }
        }
      }
    }
    expect(paths).toEqual([]);
    // Walks every UI file's import graph: slow under the full parallel run (6.5 s seen), so 30 s like the repo's other heavy tests.
  }, 30_000);

  // Phase 4 plan Task 2.1. The Cloudflare adapter (src/server/worker) is the only code allowed to import cloudflare:*.
  it('§2.4: src/server/room, src/server/directory and src/shared import no cloudflare: module, src/ui or src/app', () => {
    for (const dir of [join('server', 'room'), join('server', 'directory'), 'shared']) {
      const bad = imports(dir).filter((s) => /^cloudflare:/.test(s) || /(^|\/)(ui|app)(\/|$)/.test(s));
      expect(bad, dir).toEqual([]);
    }
    // src/shared exists and is scanned.
    expect(tsFiles(join(root, 'shared')).length).toBeGreaterThan(0);
  });

  it('§2.4: src/shared never imports src/session at runtime (types only), so the layers do not loop', () => {
    for (const f of tsFiles(join(root, 'shared'))) {
      const runtime = [...readFileSync(f, 'utf8').matchAll(/^\s*(?:import|export)\s+(?!type\b)[^'"]*?(?:from\s+)?['"]([^'"]*session[^'"]*)['"]/gm)].map((m) => m[1]);
      expect(runtime, f).toEqual([]);
    }
  });

  it('§2.4: src/server imports nothing from src/ui or src/app; src/ui imports nothing from src/server', () => {
    expect(imports('server').filter((s) => /(^|\/)(ui|app)(\/|$)/.test(s))).toEqual([]);
    expect(imports('ui').filter((s) => /(^|\/)server(\/|$)/.test(s))).toEqual([]);
  });

  it('§2.4: no Math.random in src/server or src/shared (server randomness is injected)', () => {
    for (const dir of ['server', 'shared']) {
      for (const f of tsFiles(join(root, dir))) expect(readFileSync(f, 'utf8'), f).not.toMatch(/Math\.random/);
    }
  });

  it('§5.4: the network session reaches the engine only through src/engine/index and imports no server, ui or app code', () => {
    const net = imports(join('session', 'network'));
    expect(net.length).toBeGreaterThan(0);
    expect(net.filter((s) => s.startsWith('.') && !['../../engine/index', '../../shared/protocol', '../local/types', './clockOffset', './session', './socket'].includes(s))).toEqual([]);
  });

  it('spec v1.0 §5: the lobby imports only ../engine/rng', () => {
    expect(tsFiles(join(root, 'lobby')).length).toBeGreaterThan(0);
    expect(imports('lobby').filter((s) => s !== '../engine/rng')).toEqual([]);
  });
});
