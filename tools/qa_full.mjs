// Plays every main level and every daily puzzle to completion; measures load time on a throttled connection.
// Usage: node tools/qa_full.mjs   (run tools/build.sh first)
import { chromium } from 'playwright';
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('dist/crazygames/word-petals');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] }); fs.createReadStream(f).pipe(r); }).listen(8771);
const b = await chromium.launch();
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
// 1) load time on "Fast 3G"-like throttling, real CrazyGames SDK (local mode)
{
  const p = await b.newPage({ viewport: { width: 1077, height: 606 } });
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
  const t0 = Date.now(); await p.goto('http://localhost:8771/'); await p.waitForSelector('#home.show', { timeout: 20000 });
  const t = (Date.now() - t0) / 1000; ok(t < 20, `playable home screen in ${t.toFixed(1)} s on a throttled 1.6 Mbps connection`);
  await p.close();
}
// 2) every level and daily solvable
const p = await b.newPage({ viewport: { width: 1077, height: 606 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:8771/'); await p.waitForSelector('#home.show', { timeout: 20000 });
const res = await p.evaluate(async () => {
  const lb = window.__lb; const bad = []; let n = 0;
  const run = (idx, daily) => {
    lb.startLevel(idx, daily);
    for (const w of lb.lv.words.map((x) => x.w)) { if (!lb.submitWord(w)) bad.push(`${daily || idx + 1}: cannot spell ${w} from ${lb.lv.data.l}`); }
    const done = [...lb.lv.cells.values()].every((c) => c.on);
    if (!done) bad.push(`${daily || idx + 1}: grid not complete`);
    const letters = lb.lv.data.l.length; if (letters < 3 || letters > 7) bad.push(`${daily || idx + 1}: ${letters} letters`);
    n++;
  };
  for (let i = 0; i < window.LEVELS.length; i++) run(i);
  for (let d = 0; d < window.DAILY.length; d++) {
    const dt = new Date(2026, 0, 1 + d); const ds = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
    run(-1, ds);
  }
  return { n, bad: bad.slice(0, 20), nbad: bad.length };
});
ok(res.nbad === 0, `${res.n} puzzles played to completion (250 levels + 365 dailies)` + (res.nbad ? ' ' + JSON.stringify(res.bad) : ''));
// overlapping words in a grid must agree on shared letters (no contradictory crossings)
const clash = await p.evaluate(() => { const out = []; [...window.LEVELS, ...window.DAILY].forEach((l, i) => { const m = {}; for (const [w, r, c, d] of l.w) for (let k = 0; k < w.length; k++) { const key = d === 'H' ? r + ',' + (c + k) : (r + k) + ',' + c; if (m[key] && m[key] !== w[k]) out.push(i); m[key] = w[k]; } }); return out.length; });
ok(clash === 0, 'no contradictory letter crossings in any grid');
const dups = await p.evaluate(() => { const k = (l) => l.l.split('').sort().join(''); const seen = new Set(); let n = 0; for (const l of [...window.LEVELS, ...window.DAILY]) { if (seen.has(k(l))) n++; seen.add(k(l)); } return n; });
ok(dups === 0, 'no two puzzles (levels or dailies) share the same letter set');
ok(errs.length === 0, 'no page errors during the full playthrough');
await b.close(); srv.close();
