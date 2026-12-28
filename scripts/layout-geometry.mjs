// WebKit geometry check for 09 (Blake, 2026-12-05): with the iPhone 16 safe areas forced (?insets = 59 / 34)
// and three message bubbles showing — one of them the longest custom chat (40 characters, Step 6 check) —
// and three message bubbles showing (?bubbles=3), at 852 and 800 pt tall, in all 4 themes:
//   - the bubble stack (tails included) sits between the turn bar and the board, touching neither;
//   - nothing in the 09 column sits under the status bar or the home bar.
// Run: node scripts/layout-geometry.mjs   (starts its own Vite dev server on 127.0.0.1; stops it at the end)
// GEOMETRY_SHOTS=<folder> also saves a screenshot of each case.
// Needs Playwright's WebKit, which is not a project package (adding it needs Blake's OK). The script looks for
// it in PLAYWRIGHT_MODULES (a node_modules folder), then in npx's cache. Exit code 1 if any check fails.
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createServer } from 'vite';

const THEMES = ['clean', 'none', 'retro', 'christmas', 'regal'];
const HEIGHTS = [852, 800];
const SAFE = { top: 59, bottom: 34 };
const ROUTE = `?insets=${SAFE.top},${SAFE.bottom}&bubbles=3#/new?n=4&mode=2v2&seed=8`;

function findPlaywright() {
  const dirs = [process.env.PLAYWRIGHT_MODULES];
  const npx = join(process.env.LOCALAPPDATA ?? join(process.env.HOME ?? '', '.npm'), 'npm-cache', '_npx');
  if (existsSync(npx)) for (const d of readdirSync(npx)) dirs.push(join(npx, d, 'node_modules'));
  for (const d of dirs) if (d && existsSync(join(d, 'playwright', 'package.json'))) return createRequire(join(d, 'x.js'))('playwright');
  throw new Error('Playwright not found: set PLAYWRIGHT_MODULES to a node_modules folder that has playwright.');
}

const { webkit } = findPlaywright();
const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'silent' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await webkit.launch();
const failures = [];
try {
  for (const height of HEIGHTS) {
    for (const theme of THEMES) {
      const ctx = await browser.newContext({ viewport: { width: 393, height } });
      await ctx.addInitScript((t) => localStorage.setItem('sporbles.settings', JSON.stringify({ version: 1, value: { theme: t, color: 'Lime', sound: false, music: false, lastMove: true, haptics: false } })), theme);
      const page = await ctx.newPage();
      await page.goto(base + ROUTE);
      await page.locator('.gb-bubbles .bb').nth(2).waitFor({ timeout: 15000 });
      await page.waitForTimeout(600); // fonts and the board's scale settle
      const g = await page.evaluate(() => {
        const r = (el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
        const one = (sel) => { const el = document.querySelector(sel); return el ? r(el) : null; };
        const bubbles = [...document.querySelectorAll('.gb-bubbles .bb:not([hidden])')].map((el) => {
          const after = getComputedStyle(el, '::after');
          const tail = after.content !== 'none' && after.display !== 'none' ? Math.max(0, -parseFloat(after.bottom) || 0) : 0;
          const b = r(el);
          return { top: b.top, bottom: b.bottom + tail };
        });
        return {
          head: one('.gb-head'),
          turn: one('.gb-turnbar') ?? one('.gb-strip'),
          board: one('.gb-board'),
          row: one('.gb-row'),
          hand: one('.gb-hand'),
          stack: { top: Math.min(...bubbles.map((b) => b.top)), bottom: Math.max(...bubbles.map((b) => b.bottom)) },
          count: bubbles.length,
          // A bubble cut off at the screen's left edge (the row must drop it instead).
          offLeft: [...document.querySelectorAll('.gb-bubbles .bb:not([hidden])')].some((el) => el.getBoundingClientRect().left < 0),
          k: getComputedStyle(document.querySelector('.gb-board-wrap')).getPropertyValue('--gb-k').trim() || '1',
        };
      });
      const label = `${theme} @${height}`;
      const fail = (msg) => failures.push(`${label}: ${msg}`);
      if (g.offLeft) fail('a bubble runs off the left edge');
      const px = (v) => Math.round(v * 10) / 10;
      // Blake, 2026-12-05: a full row pushes the oldest off early, so 1–3 of the 3 sent may show.
      if (g.count < 1 || g.count > 3) fail(`${g.count} bubbles showing, expected 1–3`);
      if (g.stack.top < g.turn.bottom - 0.5) fail(`bubbles start at ${px(g.stack.top)}, above the turn bar's bottom ${px(g.turn.bottom)}`);
      if (g.stack.bottom > g.board.top + 0.5) fail(`bubbles end at ${px(g.stack.bottom)}, below the board's top ${px(g.board.top)}`);
      for (const [name, b] of Object.entries({ head: g.head, turn: g.turn, bubbles: g.stack, board: g.board, row: g.row, hand: g.hand })) {
        if (b.top < SAFE.top - 0.5) fail(`${name} top ${px(b.top)} is under the status bar (${SAFE.top})`);
        if (b.bottom > height - SAFE.bottom + 0.5) fail(`${name} bottom ${px(b.bottom)} is over the home bar (${height - SAFE.bottom})`);
      }
      console.log(
        `${label.padEnd(16)} turn ${px(g.turn.top)}–${px(g.turn.bottom)}  bubbles(${g.count}) ${px(g.stack.top)}–${px(g.stack.bottom)}  board ${px(g.board.top)}–${px(g.board.bottom)} (×${Number(g.k).toFixed(3)})  hand ${px(g.hand.top)}–${px(g.hand.bottom)}`,
      );
      if (process.env.GEOMETRY_SHOTS) await page.screenshot({ path: join(process.env.GEOMETRY_SHOTS, `09-${theme}-${height}.png`) });
      await ctx.close();
    }
  }

  // 09 Retro hand (device test 2026-12-15): at round start (the first turn, some cards can't be played) and with a
  // card selected, at 393×852: every card sits fully inside the tray, and no dim or glow sits on a card around its
  // scaled face (iPhone Safari drew such cards shifted or in fragments; desktop WebKit draws them fine, so this
  // second check is the part that guards the fix).
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
    await ctx.addInitScript(() => localStorage.setItem('sporbles.settings', JSON.stringify({ version: 1, value: { theme: 'retro', color: 'Lime', sound: false, music: false, lastMove: true, haptics: false } })));
    const page = await ctx.newPage();
    await page.goto(`${base}?insets=${SAFE.top},${SAFE.bottom}#/new?n=3&seed=8`);
    await page.waitForFunction(() => /pick a card/i.test(document.querySelector('.gb-hand-title')?.textContent ?? ''), null, { timeout: 15000 });
    await page.waitForTimeout(400); // fonts settle
    const measure = () => page.evaluate(() => {
      const hand = document.querySelector('.gb-hand').getBoundingClientRect();
      return [...document.querySelectorAll('.gb-hand .card')].map((c) => {
        const out = [];
        for (const el of [c, c.querySelector('.card-art > div')]) {
          const b = el.getBoundingClientRect();
          if (b.left < hand.left - 0.5 || b.right > hand.right + 0.5 || b.top < hand.top - 0.5 || b.bottom > hand.bottom + 0.5) out.push(`${el === c ? 'card' : 'face'} ${Math.round(b.top)}–${Math.round(b.bottom)} outside the tray ${Math.round(hand.top)}–${Math.round(hand.bottom)}`);
        }
        for (let e = c.querySelector('.card-art'); e && !e.classList.contains('gb-cards'); e = e.parentElement) {
          const s = getComputedStyle(e);
          if (s.opacity !== '1' || s.filter !== 'none') out.push(`${e.className.split(' ')[0]} carries opacity ${s.opacity} / filter ${s.filter}`);
        }
        return { state: c.dataset.state, out };
      });
    });
    for (const step of ['round start', 'card selected']) {
      if (step === 'card selected') {
        await page.locator('.gb-card-btn:has(.card[data-state="normal"])').first().click();
        await page.waitForTimeout(400); // the lift settles
      }
      const cards = await measure();
      const label = `retro hand, ${step}`;
      const want = step === 'round start' ? 'cantPlay' : 'selected';
      if (!cards.some((c) => c.state === want)) failures.push(`${label}: no ${want} card, so the check proves nothing`);
      cards.forEach((c, i) => c.out.forEach((m) => failures.push(`${label}: card ${i + 1} (${c.state}) ${m}`)));
      console.log(`${label.padEnd(26)} ${cards.length} cards: ${cards.map((c) => c.state).join(', ')}`);
      if (process.env.GEOMETRY_SHOTS) await page.screenshot({ path: join(process.env.GEOMETRY_SHOTS, `09-retro-hand-${step.replace(' ', '-')}.png`) });
    }
    await ctx.close();
  }

  // 14 pass heading (Blake, 2026-12-15, spec pass-heading.md), 4 themes at 393×852, in the pass phase of a 2v2 game
  // (no full game): the heading reads "Pass a card to [Name]" and flashes; after a card is picked it stops and the
  // heading doesn't move; with Reduce Motion it never animates (Retro and Christmas stay highlighted; No theme and Clean are only the words).
  for (const theme of THEMES) {
    for (const reduce of [false, true]) {
      const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: reduce ? 'reduce' : 'no-preference' });
      await ctx.addInitScript((t) => localStorage.setItem('sporbles.settings', JSON.stringify({ version: 1, value: { theme: t, color: 'Lime', sound: false, music: false, lastMove: true, haptics: false } })), theme);
      const page = await ctx.newPage();
      await page.goto(`${base}#/new?n=4&mode=2v2&seed=8`);
      await page.locator('.gb-hand-title[data-flash]').waitFor({ timeout: 15000 });
      await page.waitForTimeout(400); // fonts settle
      const read = () => page.evaluate(() => {
        const t = document.querySelector('.gb-hand-title');
        const s = t.querySelector('.gb-hand-title-text');
        const cs = getComputedStyle(s);
        const b = t.getBoundingClientRect();
        return { text: s.textContent, flash: t.hasAttribute('data-flash'), anim: cs.animationName, look: [cs.color, cs.backgroundColor, cs.backgroundImage, cs.boxShadow].join('|'), bg: cs.backgroundColor, shadow: cs.boxShadow, top: b.top, height: b.height };
      });
      const before = await read();
      await page.locator('.gb-card-btn').first().click();
      await page.waitForTimeout(400);
      const after = await read();
      const label = `pass heading ${theme}${reduce ? ' (reduced motion)' : ''}`;
      const fail = (msg) => failures.push(`${label}: ${msg}`);
      if (!/^Pass a card to \S/.test(before.text) || /teammate/.test(before.text)) fail(`heading reads "${before.text}"`);
      if (!before.flash) fail('not flashing before a pick');
      if (reduce ? before.anim !== 'none' : before.anim === 'none') fail(`animation is "${before.anim}" before a pick`);
      // Blake, 2026-12-15: No theme and Clean flash the words only: no oval or other background behind them.
      // Retro and Christmas keep a highlight that differs from the plain heading (also with Reduce Motion).
      if (theme === 'none' || theme === 'clean') {
        if (before.bg !== 'rgba(0, 0, 0, 0)' || before.shadow !== 'none') fail(`a background sits behind the words (background ${before.bg}, box-shadow ${before.shadow})`);
      } else if (before.look === after.look) fail('the highlight looks the same as the plain heading');
      if (after.flash || after.anim !== 'none') fail(`still flashing after a pick (data-flash ${after.flash}, animation "${after.anim}")`);
      if (Math.abs(before.top - after.top) > 0.5 || Math.abs(before.height - after.height) > 0.5) fail(`the heading moved: ${before.top}/${before.height} → ${after.top}/${after.height}`);
      console.log(`${label.padEnd(40)} "${before.text}" animation ${before.anim} → ${after.anim}`);
      await ctx.close();
    }
  }

  // 10 crowded picker (device test 2026-12-15, Clean copies looked dim): at 393×852 in all 5 themes, each enlarged
  // marble is drawn in its full marble colour: nothing around it dims it, it stacks above every other board layer
  // (the dim, the lines, the z-6 labels and targets), and it is the top thing at its centre.
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const page = await ctx.newPage();
    await page.goto(`${base}#/gallery?only=10-card-choices/crowded-pick/${theme}`);
    await page.locator('.pl-copy > .gb-marble').first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(400);
    const copies = await page.evaluate(() => {
      // Every other board layer (the dim, lines, board marbles, targets and labels), but not the short effect
      // overlays (12: the KO word, 18: gifts) that are meant to play over everything.
      const others = [...document.querySelectorAll('.gb-board > *:not(.pl-copy, .fx-word, .hm-gifts)')];
      const under = Math.max(...others.map((e) => Number(getComputedStyle(e).zIndex) || 0));
      return [...document.querySelectorAll('.pl-copy > .gb-marble')].map((m) => {
        const out = [];
        const copy = m.parentElement;
        if (!(Number(getComputedStyle(copy).zIndex) > under)) out.push(`z-index ${getComputedStyle(copy).zIndex} is not above every other board layer (up to ${under})`);
        const want = getComputedStyle(m.closest('[data-theme]') ?? document.documentElement).getPropertyValue(`--sp-marble-${m.dataset.color.toLowerCase()}`).trim();
        const got = getComputedStyle(m).getPropertyValue('--m').trim();
        if (want.toLowerCase() !== got.toLowerCase()) out.push(`colour ${got}, the marble colour is ${want}`);
        for (let e = m; e && e !== document.documentElement; e = e.parentElement) {
          const s = getComputedStyle(e);
          if (s.opacity !== '1' || (s.filter !== 'none' && e !== m)) out.push(`${e.className.split(' ')[0] || e.tagName} carries opacity ${s.opacity} / filter ${s.filter}`);
        }
        // Regal (iPhone check 2026-12-15): the 0.86 gem shrink is for board spots; an enlarged copy is drawn full size.
        const scale = new DOMMatrix(getComputedStyle(m).transform).a;
        if (scale < 0.99) out.push(`gem drawn at ${scale.toFixed(2)} of its size`);
        const b = m.getBoundingClientRect();
        const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        if (!top || !copy.contains(top)) out.push(`${top?.className || top?.tagName} is drawn over its centre`);
        return { color: m.dataset.color, out };
      });
    });
    const label = `picker ${theme}`;
    if (!copies.length) failures.push(`${label}: no enlarged marbles`);
    copies.forEach((c, i) => c.out.forEach((msg) => failures.push(`${label}: copy ${i + 1} (${c.color}) ${msg}`)));
    console.log(`${label.padEnd(22)} ${copies.length} enlarged marbles: ${copies.map((c) => c.color).join(', ')}`);
    if (process.env.GEOMETRY_SHOTS) await page.screenshot({ path: join(process.env.GEOMETRY_SHOTS, `10-picker-${theme}.png`) });
    await ctx.close();
  }

  // 03 Settings with the theme picker open (Regal plan Task 10): the picker makes the page taller than the screen (940 pt in
  // every theme), so at 852 and 800 pt the page must scroll, and the last tile (Regal, row 2) must end up fully on screen
  // and at least 44 pt tall (hit area) after scrolling to it.
  for (const theme of THEMES) {
    for (const height of HEIGHTS) {
      const ctx = await browser.newContext({ viewport: { width: 393, height } });
      const page = await ctx.newPage();
      await page.goto(`${base}#/gallery?only=03-settings/theme-picker/${theme}`);
      await page.locator('.st-theme').last().waitFor({ timeout: 15000 });
      await page.waitForTimeout(400);
      const g = await page.evaluate(() => {
        const tile = [...document.querySelectorAll('.st-theme')].at(-1);
        const names = [...document.querySelectorAll('.st-theme-name')].map((n) => n.textContent.trim());
        let scroller = tile.parentElement;
        while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
        const before = tile.getBoundingClientRect();
        tile.scrollIntoView({ block: 'end' });
        const r = tile.getBoundingClientRect();
        return { name: names.at(-1), count: names.length, scrolls: Boolean(scroller), cut: before.bottom > innerHeight, top: r.top, bottom: r.bottom, h: r.height };
      });
      const label = `settings picker ${theme} @${height}`;
      const fail = (msg) => failures.push(`${label}: ${msg}`);
      if (g.count !== 5) fail(`${g.count} theme tiles, expected 5`);
      if (!g.scrolls) fail('the page does not scroll');
      if (g.top < 0 || g.bottom > height + 0.5) fail(`the last tile (${g.name}) is not fully on screen after scrolling: ${g.top.toFixed(1)}–${g.bottom.toFixed(1)} of ${height}`);
      if (g.h < 44) fail(`the last tile is ${g.h.toFixed(1)} pt tall, under the 44 pt hit area`);
      console.log(`${label.padEnd(34)} ${g.count} tiles, last "${g.name}" ${g.top.toFixed(0)}–${g.bottom.toFixed(0)}${g.cut ? ' (was cut off, scrolled into view)' : ''}`);
      await ctx.close();
    }
  }

  // 21 Leaderboard, Most wins (family game 2026-12-13): with one name wrapping to two lines, at 393×852 in all 4
  // themes, every bar ends on one baseline and every name starts on one line, below the bars.
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const page = await ctx.newPage();
    await page.goto(`${base}#/gallery?only=21-leaderboard/default/${theme}`);
    await page.locator('section[aria-labelledby="lbd-wins"] .lbd-stack').first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(400); // fonts settle
    const g = await page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect();
      const cols = [...document.querySelectorAll('section[aria-labelledby="lbd-wins"] .lbd-col')];
      // A 16-character name (NAME_MAX) in the 2nd column, so it wraps; set in the page, not in a design fixture.
      const n = cols[1]?.querySelector('.lbd-col-name');
      if (n) n.textContent = 'Pookie Bear Love';
      return cols.map((c) => {
        const name = c.querySelector('.lbd-col-name');
        const cs = getComputedStyle(name);
        const lines = Math.round(box(name).height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2));
        return { bar: box(c.querySelector('.lbd-stack')).bottom, nameTop: box(name).top, lines, left: box(name).left, right: box(name).right };
      });
    });
    const label = `leaderboard ${theme}`;
    const fail = (msg) => failures.push(`${label}: ${msg}`);
    const px = (v) => Math.round(v * 10) / 10;
    if (g.length < 2) fail(`${g.length} Most wins columns, expected at least 2`);
    if (!g.some((c) => c.lines >= 2)) fail('no name wraps to two lines, so the check proves nothing');
    const bars = g.map((c) => c.bar);
    const tops = g.map((c) => c.nameTop);
    if (Math.max(...bars) - Math.min(...bars) > 0.5) fail(`bar bottoms differ: ${bars.map(px).join(', ')}`);
    if (Math.max(...tops) - Math.min(...tops) > 0.5) fail(`name tops differ: ${tops.map(px).join(', ')}`);
    if (Math.min(...tops) < Math.max(...bars) - 0.5) fail('a name starts above the bars’ baseline');
    for (let i = 1; i < g.length; i++) if (g[i].left < g[i - 1].right - 0.5) fail(`names ${i - 1} and ${i} overlap`);
    console.log(`${label.padEnd(22)} ${g.length} columns, bars end at ${px(Math.max(...bars))}, names at ${px(Math.min(...tops))}, lines ${g.map((c) => c.lines).join('/')}`);
    if (process.env.GEOMETRY_SHOTS) await page.screenshot({ path: join(process.env.GEOMETRY_SHOTS, `21-wins-${theme}.png`), fullPage: true });
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
if (failures.length) {
  console.error(`\nFAIL (${failures.length})\n` + failures.join('\n'));
  process.exit(1);
}
console.log('\nOK: 5 themes × 852 / 800 pt, 3 bubbles sent (one the longest custom chat), those showing sit between the turn bar and the board, nothing under the status bar or home bar. Leaderboard Most wins: 5 themes at 393×852, one baseline for every bar with a 2-line name.');
