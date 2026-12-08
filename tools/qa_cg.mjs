// CrazyGames build test against the real SDK in its localhost "local" mode (demo ads).
// Usage: node tools/qa_cg.mjs <outdir>   (run tools/build.sh first)
import { chromium } from 'playwright';
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('dist/crazygames/word-petals'); const out = process.argv[2] || '.';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] }); fs.createReadStream(f).pipe(r); }).listen(8768);
const b = await chromium.launch();
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const p = await b.newPage({ viewport: { width: 1077, height: 606 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
// the SDK logs each call in local mode; use that to verify lifecycle events
const sdkLog = []; p.on('console', m => { const t = m.text(); if (t.includes('HTML5 SDK')) sdkLog.push(t.replace(/%c|background-color[^;]*;|border-radius[^;]*;|padding[^;]*;|color:[^;]*;/g, '')); });
const logged = (re) => sdkLog.some(l => re.test(l));
// spy on SDK calls (wraps the real SDK once it exists)
await p.addInitScript(() => {
  window.__calls = [];
  const iv = setInterval(() => {
    const S = window.CrazyGames && window.CrazyGames.SDK; if (!S) return;
    try { if (S.environment === 'uninitialized') return; } catch (_) { return; } // modules throw before init
    clearInterval(iv);
    for (const [mod, fns] of [['ad', ['requestAd']], ['data', ['setItem', 'getItem']]]) {
      for (const fn of fns) { const orig = S[mod][fn].bind(S[mod]); S[mod][fn] = (...a) => { window.__calls.push(mod + '.' + fn + (fn === 'requestAd' ? ':' + a[0] : '')); return orig(...a); }; }
    }
  }, 1);
});
await p.goto('http://localhost:8768/'); await p.waitForSelector('#home.show', { timeout: 20000 });
const env = await p.evaluate(() => window.CrazyGames && window.CrazyGames.SDK.environment);
ok(env === 'local', 'SDK loaded in local mode: ' + env);
const calls = () => p.evaluate(() => window.__calls.slice());
let c = await calls();
ok(logged(/loading start/i) && logged(/loading stop/i), 'loadingStart/loadingStop called');
ok(logged(/DATA.*Get "wordpetals_save_v1"/), 'save loaded via Data Module');
await p.screenshot({ path: `${out}/cg-home.png` });
await p.click('#playBtn'); await p.waitForTimeout(300);
ok(sdkLog.filter(l => /gameplay start/i.test(l)).length === 1, 'gameplayStart once on level start');
async function solve() { const ws = await p.evaluate(() => window.__lb.lv.words.filter(w => !window.__lb.lv.found.has(w.w)).map(w => w.w)); for (const w of ws) await p.evaluate(w => window.__lb.submitWord(w), w); await p.waitForSelector('#modal.show'); await p.waitForTimeout(200); }
await solve();
ok(logged(/gameplay stop/i), 'gameplayStop at level end');
ok(await p.isVisible('#modalBtns .btn.video'), 'rewarded "Double coins" button shown');
await p.screenshot({ path: `${out}/cg-complete.png` });
// rewarded double
const coins0 = await p.evaluate(() => window.__lb.state.coins);
await p.click('#modalBtns .btn.video');
await p.waitForFunction(() => !document.querySelector('#modalBtns .btn.video'), null, { timeout: 30000 });
const coins1 = await p.evaluate(() => window.__lb.state.coins);
ok((await calls()).includes('ad.requestAd:rewarded') && coins1 > coins0, `rewarded ad doubled coins ${coins0} -> ${coins1}`);
// Next after rewarded: no midgame (rule: no midgame+rewarded between same two levels)
await p.click('#modalBtns .btn.primary'); await p.waitForTimeout(500);
ok(!(await calls()).includes('ad.requestAd:midgame'), 'no midgame right after a rewarded video');
// levels 2,3 -> Next after level 3 should request midgame
await solve(); await p.click('#modalBtns .btn.primary'); await p.waitForTimeout(300);
await solve(); await p.click('#modalBtns .btn.primary');
await p.waitForFunction(() => window.__calls.includes('ad.requestAd:midgame'), null, { timeout: 10000 });
ok(true, 'midgame ad requested between levels');
await p.waitForTimeout(800); await p.screenshot({ path: `${out}/cg-midgame.png` });
await p.waitForFunction(() => window.__lb.lv && window.__lb.lv.idx === 3 && document.querySelector('#game.show'), null, { timeout: 40000 });
ok(true, 'game continued to level 4 after the ad');
// out of coins -> rewarded free hint
await p.evaluate(() => { window.__lb.state.coins = 0; });
await p.click('#hintBtn'); await p.waitForSelector('#modal.show'); await p.waitForTimeout(400);
ok((await p.textContent('#modalTitle')) === 'Out of coins', 'out-of-coins modal offers video');
await p.screenshot({ path: `${out}/cg-outofcoins.png` });
const hints0 = await p.evaluate(() => window.__lb.lv.hints.size);
await p.click('#modalBtns .btn.big');
await p.waitForFunction((h) => window.__lb.lv.hints.size > h, hints0, { timeout: 40000 });
ok((await p.evaluate(() => window.__lb.state.coins)) === 0, 'free hint given after video without spending coins');
c = await calls();
ok(c.includes('data.setItem'), 'progress saved via Data Module');
ok(logged(/game complet/i), 'completion percentage reported');
// reload: save restored from Data Module
await p.reload(); await p.waitForSelector('#home.show', { timeout: 20000 });
ok((await p.textContent('#playBtn')) === 'Level 4', 'progress restored after reload');
// economy: tight prices where rewarded ads exist
ok(JSON.stringify(await p.evaluate(() => [window.__lb.price('hint'), window.__lb.price('word'), window.__lb.price('spot')])) === '[75,150,200]', 'tight prices with ads: hint 75, word 150, spotlight 200');
// home free-coins video: shown, pays 50, then hidden for the cooldown
ok(await p.isVisible('#freeBtn'), 'Free coins video offered on home screen');
const fc0 = await p.evaluate(() => window.__lb.state.coins);
await p.click('#freeBtn');
await p.waitForFunction((c) => window.__lb.state.coins === c + 50, fc0, { timeout: 40000 });
await p.waitForTimeout(300);
ok(!(await p.isVisible('#freeBtn')), 'free coins granted (+50) and button hidden during cooldown');
// power-ups with coins
await p.click('#playBtn'); await p.waitForTimeout(300);
await p.evaluate(() => { window.__lb.state.coins = 1000; });
const before = await p.evaluate(() => [...window.__lb.lv.cells.values()].filter((c) => c.on).length);
await p.click('#spotBtn'); await p.waitForTimeout(300);
const afterSpot = await p.evaluate(() => [...window.__lb.lv.cells.values()].filter((c) => c.on).length);
ok(afterSpot > before && (await p.evaluate(() => window.__lb.state.coins)) === 800, `spotlight revealed ${afterSpot - before} letters for 200 coins`);
const foundBefore = await p.evaluate(() => window.__lb.lv.found.size);
await p.click('#wordBtn'); await p.waitForTimeout(1500);
const st2 = await p.evaluate(() => ({ found: window.__lb.lv ? window.__lb.lv.found.size : 0, coins: window.__lb.state.coins, modal: !!document.querySelector('#modal.show') }));
ok((st2.found > foundBefore || st2.modal) && st2.coins >= 650, 'reveal word filled a whole word for 150 coins');
await p.screenshot({ path: `${out}/cg-powerups.png` });
if (st2.modal) { await p.click('#modalBtns .btn.ghost'); } else { await p.click('#homeBtn'); }
await p.waitForTimeout(300);
// small CrazyGames iframe size + fullscreen size screenshots
for (const [w, h] of [[821, 462], [1920, 1080], [800, 450]]) { await p.setViewportSize({ width: w, height: h }); await p.click('#playBtn'); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/cg-${w}x${h}.png` }); await p.click('#homeBtn'); }
ok(errs.length === 0, 'no page errors ' + errs.join('; '));
fs.writeFileSync(`${out}/cg-sdk-log.txt`, sdkLog.join('\n'));
await b.close(); srv.close();
