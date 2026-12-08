// Daily puzzle + streak test using a controllable clock. Usage: node tools/qa_daily.mjs <outdir>
import { chromium } from 'playwright';
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('game'); const out = process.argv[2] || '.';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] }); fs.createReadStream(f).pipe(r); }).listen(8767);
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route('**/www.youtube.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
// old-format save (no daily/streak fields) must load
await p.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('wordpetals_save_v1', JSON.stringify({ v: 1, level: 5, coins: 200, bonusProg: 2, best: 5, cur: null, tut: 1 })); } });
async function at(date) { await p.clock.setFixedTime(new Date(date + 'T10:00:00')); await p.goto('http://localhost:8767/'); await p.waitForSelector('#home.show'); }
async function solveDaily() {
  await p.click('#dailyBtn'); await p.waitForTimeout(200);
  const ws = await p.evaluate(() => window.__lb.lv.words.map(w => w.w));
  for (const w of ws) await p.evaluate(w => window.__lb.submitWord(w), w);
  await p.waitForSelector('#modal.show'); await p.waitForTimeout(300);
}
const st = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__lb.state)));
await at('2026-12-08');
let s = await st(); ok(s.level === 5 && s.coins === 200 && s.streak.n === 0, 'old save loads (level 6, 200 coins, no streak)');
ok(await p.isVisible('#dailyDot.on'), 'unsolved daily shows red dot');
await p.screenshot({ path: `${out}/daily-home.png` });
// partial progress persists
await p.click('#dailyBtn'); await p.waitForTimeout(200);
const header = await p.textContent('#lvlNum'); ok(/Dec 8/.test(header), 'daily header shows date: ' + header);
const first = await p.evaluate(() => window.__lb.lv.words[0].w);
await p.evaluate(w => window.__lb.submitWord(w), first);
await at('2026-12-08'); s = await st(); ok(s.daily && s.daily.found.includes(first) && !s.daily.done, 'partial daily progress saved');
await solveDaily(); s = await st();
ok(s.streak.n === 1 && s.coins === 220, 'day 1 solved: streak 1, +20 coins (' + s.coins + ')');
await p.screenshot({ path: `${out}/daily-done.png` });
await at('2026-12-08'); ok((await p.textContent('#dailySub')).startsWith('Solved'), 'home says solved today');
await p.click('#dailyBtn'); ok((await p.textContent('#modalTitle')).includes('done'), 'replaying same day opens summary, not puzzle');
await at('2026-12-09'); ok(await p.textContent('#dailyStreak') === '1', 'next day streak still alive');
const l1 = await p.evaluate(() => window.DAILY.indexOf(window.__lb.lv?.data));
await solveDaily(); s = await st(); ok(s.streak.n === 2 && s.coins === 245, 'day 2: streak 2, +25 (' + s.coins + ')');
await at('2026-12-11'); ok(await p.textContent('#dailyStreak') === '0', 'missed a day: streak shows 0');
await solveDaily(); s = await st(); ok(s.streak.n === 1 && s.streak.best === 2 && s.coins === 265, 'streak resets to 1, best kept 2, +20');
// different days give different puzzles
await at('2026-12-12'); await p.click('#dailyBtn'); const a = await p.evaluate(() => window.__lb.lv.data.l);
await at('2026-12-13'); await p.click('#dailyBtn'); const c = await p.evaluate(() => window.__lb.lv.data.l);
ok(a !== c, 'different puzzle each day (' + a + ' vs ' + c + ')');
// main levels unaffected
await p.click('#homeBtn'); ok((await p.textContent('#playBtn')) === 'Level 6', 'main progress untouched');
await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/daily-home-landscape.png` });
ok(errs.length === 0, 'no page errors ' + errs.join('; '));
await b.close(); srv.close();
