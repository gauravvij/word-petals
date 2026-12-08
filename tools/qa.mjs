import { chromium } from 'playwright';
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('game'); const out = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(8765);
const b = await chromium.launch();
const errs = [];
for (const [name, w, h] of [['portrait', 390, 844], ['landscape', 1280, 720], ['square', 700, 700], ['ultrawide', 1680, 720]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
  p.on('console', m => { if (m.type() === 'error') errs.push(name + ': ' + m.text()); });
  p.on('pageerror', e => errs.push(name + ' PAGEERR: ' + e.message));
  await p.route('**/www.youtube.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await p.goto('http://localhost:8765/');
  await p.waitForSelector('#home.show');
  if (name === 'portrait') await p.screenshot({ path: `${out}/home-${name}.png` });
  await p.evaluate(() => window.__lb.startLevel(45));
  await p.waitForTimeout(300);
  // solve one word by real drag
  const words = await p.evaluate(() => window.__lb.lv.words.map(w => w.w));
  await p.evaluate((w) => window.__lb.submitWord(w), words[1]);
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${out}/game-${name}.png` });
  await p.close();
}
// full drag test + level completion + save persistence
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
p.on('pageerror', e => errs.push('flow PAGEERR: ' + e.message));
await p.route('**/www.youtube.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
await p.goto('http://localhost:8765/'); await p.waitForSelector('#home.show');
await p.click('#playBtn'); await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/tutorial.png` });
// drag across tiles to spell first word
const w0 = await p.evaluate(() => window.__lb.lv.words[0].w);
const pts = await p.evaluate((w) => { const used = []; return [...w].map(ch => { const els = [...document.querySelectorAll('.tile')]; const i = els.findIndex((e, k) => e.textContent === ch && !used.includes(k)); used.push(i); const r = els[i].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); }, w0);
await p.mouse.move(...pts[0]); await p.mouse.down();
for (const pt of pts.slice(1)) await p.mouse.move(...pt, { steps: 6 });
await p.mouse.up(); await p.waitForTimeout(500);
console.log('drag found', w0, await p.evaluate(() => [...window.__lb.lv.found]));
for (let lvl = 0; lvl < 3; lvl++) {
  const ws = await p.evaluate(() => window.__lb.lv.words.filter(w => !window.__lb.lv.found.has(w.w)).map(w => w.w));
  for (const w of ws) { await p.evaluate((w) => window.__lb.submitWord(w), w); await p.waitForTimeout(80); }
  await p.waitForSelector('#modal.show');
  if (lvl === 0) await p.waitForTimeout(250);
  if (lvl === 0) await p.screenshot({ path: `${out}/complete.png` });
  await p.click('#modalBtns .btn.primary'); await p.waitForTimeout(200);
}
await p.reload(); await p.waitForSelector('#home.show');
console.log('after reload', JSON.stringify(await p.evaluate(() => window.__lb.state)), await p.textContent('#playBtn'));
// bonus + hint
await p.click('#playBtn'); await p.waitForTimeout(200);
const bonus = await p.evaluate(() => window.__lb.lv.data.b[0]);
if (bonus) { await p.evaluate((w) => window.__lb.submitWord(w), bonus); }
await p.click('#hintBtn'); await p.waitForTimeout(700);
console.log('web prices (expect 25,60,80):', await p.evaluate(() => [window.__lb.price('hint'), window.__lb.price('word'), window.__lb.price('spot')]).then(String), 'free coins visible (expect false):', await p.evaluate(() => getComputedStyle(document.getElementById('freeBtn')).display !== 'none'));
console.log('bonus', bonus, JSON.stringify(await p.evaluate(() => window.__lb.state)));
// last level completion
await p.evaluate(() => window.__lb.startLevel(249)); 
const ws = await p.evaluate(() => window.__lb.lv.words.map(w => w.w));
for (const w of ws) await p.evaluate((w) => window.__lb.submitWord(w), w);
await p.waitForSelector('#modal.show'); console.log('final modal:', await p.textContent('#modalTitle'));
await p.screenshot({ path: `${out}/final.png` });
await b.close(); srv.close();
console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
