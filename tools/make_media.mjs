// Renders CrazyGames store assets from the real game:
//   store/crazygames/cover-landscape-1920x1080.png, cover-portrait-800x1200.png, cover-square-800x800.png
//   store/crazygames/preview-landscape-1920x1080.mp4, preview-portrait-1080x1620.mp4  (silent, ~18 s)
// Usage: node tools/make_media.mjs [covers|videos|all]
import { chromium } from 'playwright';
import http from 'http'; import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process';
const root = path.resolve('game'); const OUT = path.resolve('store/crazygames');
const mode = process.argv[2] || 'all';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] }); fs.createReadStream(f).pipe(r); }).listen(8770);
const b = await chromium.launch();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const COVER_CSS = `
body.cover .topbar{visibility:hidden}
body.cover .sidebtn,body.cover #toast,body.cover #praise{display:none!important}
body.cover #preview{visibility:hidden}
body.cover .play{padding-bottom:2.5%}
#coverTitle{position:fixed;left:0;right:0;z-index:2;text-align:center;pointer-events:none;transition:opacity .5s}
#coverTitle .logo{font-size:var(--ts)}
#coverTitle .sub{font-size:calc(var(--ts)*.42);font-weight:900;color:#fff;letter-spacing:.05em;text-shadow:0 3px 0 rgba(0,0,0,.18)}
body:not(.cover) #coverTitle{opacity:0}
#hand{display:block!important;transition:transform .12s}
#hand.down{transform:scale(.85)}
`;
async function setup(p, opts) {
  await p.route('**/www.youtube.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await p.addInitScript(() => localStorage.setItem('wordpetals_save_v1', JSON.stringify({ v: 1, level: 60, coins: 340, bonusProg: 3, best: 60, cur: null, tut: 1 })));
  await p.goto('http://localhost:8770/'); await p.waitForSelector('#home.show');
  await p.addStyleTag({ content: COVER_CSS });
  await p.evaluate(({ ts, top }) => {
    const t = document.createElement('div'); t.id = 'coverTitle'; t.style.top = top;
    t.style.setProperty('--ts', ts);
    t.innerHTML = '<div class="logo">Word <span>Petals</span></div><div class="sub">Swipe &amp; Spell</div>';
    document.body.appendChild(t);
    const h = document.getElementById('hand');
    addEventListener('pointermove', (e) => { h.style.left = (e.clientX - 14) + 'px'; h.style.top = (e.clientY - 6) + 'px'; }, true);
    addEventListener('pointerdown', () => h.classList.add('down'), true);
    addEventListener('pointerup', () => h.classList.remove('down'), true);
  }, opts);
}
// pick an attractive level: Twilight Fern chapter (levels 51-60), most words, near-square grid
async function pickLevel(p) {
  return p.evaluate(() => { let best = -1, bi = 50; for (let i = 50; i < 60; i++) { const l = window.LEVELS[i]; const s = l.w.length * 2 - Math.abs(l.r - l.c) - (l.r > 7 ? 3 : 0); if (s > best) { best = s; bi = i; } } return bi; });
}
async function tileXY(p, ch, used) {
  return p.evaluate(([ch, used]) => { const els = [...document.querySelectorAll('.tile')]; const i = els.findIndex((e, k) => e.textContent === ch && !used.includes(k)); const r = els[i].getBoundingClientRect(); return [i, r.left + r.width / 2, r.top + r.height / 2]; }, [ch, used]);
}
async function glide(p, from, to, ms) {
  const n = Math.max(4, Math.round(ms / 16));
  for (let i = 1; i <= n; i++) { const t = i / n; const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; await p.mouse.move(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e); await sleep(16); }
}
let cursor = [0, 0];
async function dragWord(p, word, { hold = false, perLetter = 230 } = {}) {
  const used = []; const pts = [];
  for (const ch of word) { const [i, x, y] = await tileXY(p, ch, used); used.push(i); pts.push([x, y]); }
  await glide(p, cursor, pts[0], 380); await p.mouse.down(); await sleep(90);
  for (let k = 1; k < pts.length; k++) await glide(p, pts[k - 1], pts[k], perLetter);
  cursor = pts[pts.length - 1];
  if (!hold) { await sleep(120); await p.mouse.up(); }
}
async function composeCover(p, idx) {
  await p.evaluate((i) => { document.body.classList.add('cover'); window.__lb.startLevel(i); }, idx);
  await sleep(300);
  const words = await p.evaluate(() => window.__lb.lv.words.map((w) => w.w));
  const base = words[0];
  for (const w of words.slice(1).filter((_, k) => k % 2 === 0)) await p.evaluate((w) => window.__lb.submitWord(w), w);
  await sleep(900);
  cursor = [0, 0];
  await dragWord(p, base.slice(0, Math.min(4, base.length - 1)), { hold: true, perLetter: 40 });
  await sleep(300);
  return base;
}

if (mode === 'covers' || mode === 'all') {
  for (const [name, w, h, dpr, ts, top] of [
    ['cover-landscape-1920x1080', 960, 540, 2, '64px', '3%'],
    ['cover-portrait-800x1200', 400, 600, 2, '50px', '9%'],
    ['cover-square-800x800', 500, 500, 1.6, '52px', '4%'],
  ]) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    await setup(p, { ts, top });
    const idx = await pickLevel(p);
    // make room for the title: push the play area down
    await p.addStyleTag({ content: `body.cover .play{padding-top:calc(${ts} * 1.55)}` });
    await composeCover(p, idx);
    await p.screenshot({ path: `${OUT}/${name}.png` });
    console.log('cover', name, 'level', idx + 1);
    await p.close();
  }
}

async function record(name, w, h, dpr) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const ts = w > h ? '64px' : '56px';
  await setup(p, { ts, top: w > h ? '3%' : '7%' });
  await p.addStyleTag({ content: `body.cover .play{padding-top:calc(${ts} * 1.55)}` });
  const idx = await pickLevel(p);
  const base = await composeCover(p, idx);
  // record with CDP screencast (sharper than built-in video)
  const dir = fs.mkdtempSync('/tmp/claude-1000/s/654820110000/scratchpad/frames-');
  const cdp = await p.context().newCDPSession(p);
  const frames = [];
  cdp.on('Page.screencastFrame', async (f) => {
    const file = path.join(dir, String(frames.length).padStart(5, '0') + '.jpg');
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push([file, f.metadata.timestamp]);
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: w * dpr, maxHeight: h * dpr, everyNthFrame: 1 });
  // keep frames flowing even when static
  await p.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:.01;z-index:9;animation:tick .1s infinite alternate'; document.head.insertAdjacentHTML('beforeend', '<style>@keyframes tick{to{transform:translateX(1px)}}</style>'); document.body.appendChild(d); });
  const t0 = Date.now();
  await sleep(1600); // static cover (first frame)
  // finish the held word -> it is placed
  const used = []; const pts = [];
  for (const ch of base) { const [i, x, y] = await tileXY(p, ch, used); used.push(i); pts.push([x, y]); }
  for (let k = Math.min(4, base.length - 1); k < pts.length; k++) await glide(p, pts[k - 1], pts[k], 230);
  cursor = pts[pts.length - 1];
  await sleep(100); await p.mouse.up();
  await p.evaluate(() => document.body.classList.remove('cover'));
  await sleep(700);
  // solve the remaining words by real swipes
  const rest = await p.evaluate(() => window.__lb.lv.words.filter((w) => !window.__lb.lv.found.has(w.w)).map((w) => w.w));
  for (const w of rest) { await dragWord(p, w); await sleep(420); }
  await p.waitForSelector('#modal.show'); await sleep(1900);
  const nb = await p.evaluate(() => { const r = document.querySelector('#modalBtns .btn.primary').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await glide(p, cursor, nb, 500); cursor = nb; await p.mouse.down(); await sleep(120); await p.mouse.up();
  await sleep(900);
  const next = await p.evaluate(() => window.__lb.lv.words.map((w) => w.w).sort((a, b) => b.length - a.length));
  await dragWord(p, next[0]); await sleep(500);
  if (next[1]) { await dragWord(p, next[1]); }
  while (Date.now() - t0 < 18500) await sleep(100);
  await cdp.send('Page.stopScreencast');
  await sleep(200);
  // build concat list with real frame durations
  let list = '';
  for (let i = 0; i < frames.length; i++) {
    const d = i + 1 < frames.length ? Math.max(0.001, frames[i + 1][1] - frames[i][1]) : 0.1;
    list += `file '${frames[i][0]}'\nduration ${d.toFixed(4)}\n`;
  }
  list += `file '${frames[frames.length - 1][0]}'\n`;
  fs.writeFileSync(path.join(dir, 'list.txt'), list);
  const outW = w * dpr, outH = h * dpr;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', `scale=${outW}:${outH}:flags=lanczos,fps=30,format=yuv420p`, '-t', '19', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-movflags', '+faststart', `${OUT}/${name}.mp4`]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('video', name, frames.length, 'frames');
  await p.close();
}
if (mode === 'videos' || mode === 'all') {
  await record('preview-landscape-1920x1080', 960, 540, 2);
  await record('preview-portrait-1080x1620', 540, 810, 2);
}
await b.close(); srv.close();
