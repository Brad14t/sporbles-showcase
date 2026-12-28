#!/usr/bin/env node
// Leak check for this showcase repo: nothing here may point at the live deployment or at real people.
//
// Three passes over every file that would be committed (tracked + untracked-not-ignored, or a plain walk outside git):
//   1. text     every line of every text file;
//   2. names    every path (file and folder names);
//   3. images   PNG / JPEG / WebP / GIF metadata (text chunks, EXIF, XMP, comments) plus a byte scan of every binary.
//
// Two rule sets:
//   - Generic patterns, committed below. They hold no real values: any *.workers.dev host, e-mail addresses, Cloudflare
//     account IDs in API paths, user-profile paths, secrets files, and files the showcase must never contain.
//   - A private denylist of real values (live host, subdomain, Worker name, account ID, people's names, local paths).
//     It is read from OUTSIDE the repo and is never committed: --denylist <file>, else $LEAK_DENYLIST, else
//     ~/.sporbles-leak-denylist.txt. A denylist inside the repo is refused. Findings name the denylist entry by its line
//     number, never by its value, so the output is safe to paste.
//
// Exit codes: 0 clean, 1 findings, 2 setup error (no denylist, denylist inside the repo). --no-denylist runs the generic
// rules only and still exits 2 at the end, so it can never be mistaken for a full pass.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const argOf = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const root = resolve(argOf('--root') ?? ROOT);

// ---------- denylist ----------
function loadDenylist() {
  if (args.includes('--no-denylist')) return { rules: [], path: null };
  const path = resolve(argOf('--denylist') ?? process.env.LEAK_DENYLIST ?? join(homedir(), '.sporbles-leak-denylist.txt'));
  const inside = relative(root, path);
  if (!inside.startsWith('..') && !isAbsolute(inside)) fail(2, `denylist must live outside the repo (got ${inside})`);
  if (!existsSync(path)) fail(2, `no denylist at ${path}. Pass --denylist <file> or set LEAK_DENYLIST.`);
  const rules = [];
  readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const line = raw.trim();
      if (line === '' || line.startsWith('#')) return;
      const id = `denylist line ${i + 1}`;
      if (line.startsWith('re:')) rules.push({ id, re: new RegExp(line.slice(3), 'i') });
      else if (line.startsWith('word:')) rules.push({ id, re: new RegExp(`(?<![A-Za-z0-9_])${esc(line.slice(5))}(?![A-Za-z0-9_])`) });
      else rules.push({ id, re: new RegExp(esc(line), 'i') });
    });
  if (rules.length === 0) fail(2, `denylist ${path} has no entries`);
  return { rules, path };
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- generic rules (no real values) ----------
const ALLOWED_EMAILS = new Set([
  'i@izs.me', // package-lock.json: a deprecation notice in a third-party package
  'cody@zone38.net', // src/app/fonts/LICENSES/PressStart2P.txt: the font author's published contact
]);
const GENERIC = [
  { id: 'workers.dev host', re: /[A-Za-z0-9-]+\.workers\.dev\b/ },
  { id: 'pages.dev host', re: /[A-Za-z0-9-]+\.pages\.dev\b/ },
  {
    id: 'e-mail address',
    re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g,
    allow: (m) => ALLOWED_EMAILS.has(m) || /@example\.(com|org|net|dev)$/i.test(m),
  },
  { id: 'Cloudflare account ID', re: /(accounts\/|account[_-]?id["'\s:=]+)[0-9a-f]{32}\b/i },
  { id: 'Cloudflare API token', re: /CLOUDFLARE_API_TOKEN\s*[=:]\s*\S{8,}/ },
  { id: 'Windows user path', re: /\b[A-Za-z]:[\\/]{1,2}Users[\\/]{1,2}[A-Za-z0-9._-]+/i },
  { id: 'Unix home path', re: /(^|[\s'"`(=])\/(Users|home)\/[A-Za-z0-9._-]+/ },
];

/** Paths that must not exist in this repo at all. */
const FORBIDDEN_PATHS = [
  { id: 'secrets file (.dev.vars / .env)', re: /(^|\/)(\.dev\.vars|\.env)(\..*)?$/ },
  { id: 'agent notes (CLAUDE.md)', re: /(^|\/)CLAUDE\.md$/ },
  { id: 'real legacy scores', re: /(^|\/)legacy-scores\.md$/ },
  { id: 'design handoff', re: /handoff/i },
  { id: 'design export', re: /^docs\/design\// },
  { id: 'Wrangler state', re: /(^|\/)\.wrangler\// },
];

// ---------- file list ----------
function listFiles() {
  try {
    const out = execFileSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const files = out.split('\0').filter(Boolean);
    if (files.length > 0) return files.filter((f) => existsSync(join(root, f)));
  } catch {
    // not a git repo yet: walk instead
  }
  const skip = new Set(['node_modules', '.git', 'dist', '.wrangler-skip']);
  const files = [];
  (function walk(d) {
    for (const n of readdirSync(d)) {
      if (skip.has(n)) continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else files.push(relative(root, p).split(sep).join('/'));
    }
  })(root);
  return files;
}

// ---------- image metadata ----------
const IMAGE = /\.(png|jpe?g|webp|gif)$/i;
function imageMetadata(buf, name) {
  const found = [];
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) {
    let o = 8;
    while (o + 8 <= buf.length) {
      const len = buf.readUInt32BE(o);
      const type = buf.toString('latin1', o + 4, o + 8);
      if (['tEXt', 'zTXt', 'iTXt', 'eXIf'].includes(type)) found.push(`PNG ${type} chunk`);
      o += 12 + len;
    }
  } else if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let o = 2;
    while (o + 4 <= buf.length && buf[o] === 0xff) {
      const marker = buf[o + 1];
      if (marker === 0xda || marker === 0xd9) break; // image data starts / ends
      const len = buf.readUInt16BE(o + 2);
      if (marker === 0xe1) found.push(/^Exif/.test(buf.toString('latin1', o + 4, o + 8)) ? 'JPEG EXIF' : 'JPEG XMP/APP1');
      if (marker === 0xed) found.push('JPEG IPTC (APP13)');
      if (marker === 0xfe) found.push('JPEG comment');
      o += 2 + len;
    }
  } else if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    for (const tag of ['EXIF', 'XMP ']) if (buf.includes(Buffer.from(tag, 'latin1'), 12)) found.push(`WebP ${tag.trim()} chunk`);
  } else if (/\.gif$/i.test(name) && buf.includes(Buffer.from([0x21, 0xfe]))) {
    found.push('GIF comment');
  }
  return found;
}

/** Does rule r fire on s? Rules with an allow-list use a global regex and check each match. */
const hits = (r, s) => (r.allow ? (s.match(r.re) ?? []).some((m) => !r.allow(m)) : r.re.test(s));

// ---------- run ----------
const findings = [];
const add = (file, line, rule, where) => findings.push({ file, line, rule, where });
const { rules: deny, path: denyPath } = loadDenylist();
const files = listFiles();
const SELF = 'scripts/leak-check.mjs';
const TEXT_MAX = 8 * 1024 * 1024;

for (const file of files) {
  // names
  for (const r of FORBIDDEN_PATHS) if (r.re.test(file)) add(file, 0, r.id, 'path');
  for (const r of deny) if (r.re.test(file)) add(file, 0, r.id, 'path');
  for (const r of GENERIC) if (hits(r, file)) add(file, 0, r.id, 'path');

  const abs = join(root, file);
  const buf = readFileSync(abs);
  const binary = buf.subarray(0, 8000).includes(0);

  if (IMAGE.test(file) || binary) {
    for (const m of imageMetadata(buf, file)) add(file, 0, `image metadata: ${m}`, 'metadata');
    const bytes = buf.toString('latin1');
    for (const r of deny) if (r.re.test(bytes)) add(file, 0, r.id, 'bytes');
    for (const r of GENERIC) if (hits(r, bytes)) add(file, 0, r.id, 'bytes');
    continue;
  }
  if (buf.length > TEXT_MAX) {
    add(file, 0, 'text file too large to scan', 'size');
    continue;
  }
  const lines = buf.toString('utf8').split(/\r?\n/);
  lines.forEach((text, i) => {
    for (const r of deny) if (r.re.test(text)) add(file, i + 1, r.id, 'text');
    if (file === SELF) return; // the generic patterns are written out here on purpose
    for (const r of GENERIC) if (hits(r, text)) add(file, i + 1, r.id, 'text');
  });
}

const dedup = [...new Map(findings.map((f) => [`${f.file}:${f.line}:${f.rule}:${f.where}`, f])).values()];
for (const f of dedup) console.log(`LEAK  ${f.file}${f.line ? ':' + f.line : ''}  [${f.where}] ${f.rule}`);
console.log(`leak-check: ${files.length} files, ${GENERIC.length + FORBIDDEN_PATHS.length} generic rules, ${deny.length} denylist entries${denyPath ? '' : ' (DENYLIST SKIPPED)'}: ${dedup.length === 0 ? 'clean' : dedup.length + ' finding(s)'}`);
if (dedup.length > 0) process.exit(1);
if (!denyPath) fail(2, 'generic rules only: not a full pass');

function fail(code, msg) {
  console.error(`leak-check: ${msg}`);
  process.exit(code);
}
