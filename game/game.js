/* Word Petals: Swipe & Spell — an original word-connect puzzle (web, YouTube Playables, CrazyGames). */
(function () {
  'use strict';

  // ---------- Platform layer: YouTube Playables, CrazyGames, or plain web ----------
  // The same game code runs everywhere; the build decides which SDK <script> index.html loads.
  const SAVE_KEY = 'wordpetals_save_v1';
  const YT = (typeof ytgame !== 'undefined') ? ytgame : null;
  const CG = (window.CrazyGames && window.CrazyGames.SDK) ? window.CrazyGames.SDK : null;
  let platform = 'web'; // 'youtube' | 'crazygames' | 'web'
  const isYT = () => platform === 'youtube';
  const isCG = () => platform === 'crazygames';

  function logError(e) {
    try { if (isYT()) YT.health.logError(); } catch (_) { /* ignore */ }
    if (typeof console !== 'undefined') console.error(e);
  }
  window.addEventListener('error', (e) => logError(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => logError(e.reason));
  function cg(fn) { if (!isCG()) return undefined; try { return fn(CG); } catch (e) { logError(e); return undefined; } }

  async function initPlatform() {
    if (YT && YT.IN_PLAYABLES_ENV) { platform = 'youtube'; return; }
    if (CG) {
      try {
        await Promise.race([CG.init(), new Promise((r) => setTimeout(r, 8000))]);
      } catch (e) { logError(e); }
      if (CG.environment === 'crazygames' || CG.environment === 'local') platform = 'crazygames';
    }
  }

  let cgDataOk = true; // false if the portal's Data Module option is off
  function localGet() { try { return localStorage.getItem(SAVE_KEY) || ''; } catch (_) { return ''; } }
  function localSet(d) { try { localStorage.setItem(SAVE_KEY, d); } catch (_) { /* ignore */ } }
  async function loadRaw() {
    if (isYT()) return (await YT.game.loadData()) || '';
    if (isCG()) {
      try { return CG.data.getItem(SAVE_KEY) || ''; } catch (e) { cgDataOk = false; logError(e); return localGet(); }
    }
    return localGet();
  }
  let loaded = false;
  let saveQueued = false;
  let saving = false;
  function persist() {
    if (!loaded) return; // never save before load finishes
    if (saving) { saveQueued = true; return; }
    const data = JSON.stringify(state);
    if (isYT()) {
      saving = true;
      YT.game.saveData(data).catch(logError).finally(() => {
        saving = false;
        if (saveQueued) { saveQueued = false; persist(); }
      });
    } else if (isCG() && cgDataOk) {
      try { CG.data.setItem(SAVE_KEY, data); } catch (e) { cgDataOk = false; logError(e); localSet(data); }
    } else {
      localSet(data);
    }
  }
  function sendScore() {
    if (!isYT()) return;
    try { YT.engagement.sendScore({ value: Math.floor(state.best) }).catch(logError); } catch (e) { logError(e); }
  }
  // CrazyGames gameplay events: start while a puzzle is being played, stop on menus/level end/ads.
  let inGameplay = false;
  function gameplay(on) {
    if (on === inGameplay) return;
    inGameplay = on;
    cg((s) => (on ? s.game.gameplayStart() : s.game.gameplayStop()));
  }
  const happytime = () => cg((s) => s.game.happytime());
  const reportProgress = () => cg((s) => s.game.reportGameCompletedPercentage(Math.min(100, Math.floor((state.level / TOTAL) * 100))));

  // Video ads (CrazyGames only; the SDK rate-limits midgame ads itself).
  let adsOff = false; // true once ads are known to be unavailable (Basic Launch, adblock, ...)
  let adPlaying = false;
  const adsAvailable = () => isCG() && !adsOff;
  function requestAd(type, onDone) {
    if (!adsAvailable()) { onDone(false); return; }
    gameplay(false);
    onPause(); // pause loop + audio and block input from request until the ad ends
    let ended = false;
    const end = (ok) => {
      if (ended) return;
      ended = true;
      adPlaying = false;
      applyAudio();
      onResume();
      onDone(ok);
    };
    try {
      CG.ad.requestAd(type, {
        adStarted: () => { adPlaying = true; applyAudio(); },
        adFinished: () => end(true),
        adError: (err) => {
          const code = err && err.code;
          if (code === 'adsDisabled' || code === 'adblock' || code === 'adsDisabledBasicLaunch') adsOff = true;
          end(false);
        }
      });
    } catch (e) { logError(e); end(false); }
  }

  // ---------- State ----------
  const LEVELS = window.LEVELS;
  const TOTAL = LEVELS.length;
  // Economy. Where players can watch rewarded videos (CrazyGames with ads on), coins are scarce and
  // power-ups expensive so videos are worth watching. Where they can't (Basic Launch, adblock,
  // YouTube, plain web), prices stay gentle so stuck players aren't walled.
  const PRICES = { tight: { hint: 75, word: 150, spot: 200 }, easy: { hint: 25, word: 60, spot: 80 } };
  const price = (k) => (adsAvailable() ? PRICES.tight : PRICES.easy)[k];
  const levelReward = (nWords) => (adsAvailable() ? 3 + Math.floor(nWords / 3) : 5 + nWords);
  const BONUS_GOAL = 10;
  const bonusReward = () => (adsAvailable() ? 20 : 25);
  const FREE_COINS = 50;
  const FREE_COOLDOWN = 4 * 3600 * 1000;
  const defaults = () => ({ v: 1, level: 0, coins: 150, freeAt: 0, bonusProg: 0, best: 0, cur: null, tut: 0, daily: null, streak: { n: 0, last: '', best: 0 } });
  let state = defaults();

  function sanitize(raw) {
    // Must tolerate any older/partial/corrupt save without crashing.
    const s = defaults();
    if (!raw || typeof raw !== 'object') return s;
    const num = (x, d) => (typeof x === 'number' && isFinite(x) && x >= 0 ? Math.floor(x) : d);
    s.level = Math.min(num(raw.level, 0), TOTAL);
    s.coins = Math.min(num(raw.coins, 150), 1e9);
    s.freeAt = num(raw.freeAt, 0);
    s.bonusProg = num(raw.bonusProg, 0) % BONUS_GOAL;
    s.best = Math.max(num(raw.best, 0), s.level);
    s.tut = raw.tut ? 1 : (s.level > 0 ? 1 : 0);
    const c = raw.cur;
    if (c && c.level === s.level && Array.isArray(c.found) && Array.isArray(c.hints) && Array.isArray(c.bonus)) {
      s.cur = { level: s.level, found: c.found.filter((x) => typeof x === 'string'), hints: c.hints.filter((x) => typeof x === 'string'), bonus: c.bonus.filter((x) => typeof x === 'string') };
    }
    const isDate = (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
    const dl = raw.daily;
    if (dl && isDate(dl.date) && Array.isArray(dl.found) && Array.isArray(dl.hints) && Array.isArray(dl.bonus)) {
      const strs = (a) => a.filter((x) => typeof x === 'string');
      s.daily = { date: dl.date, found: strs(dl.found), hints: strs(dl.hints), bonus: strs(dl.bonus), done: !!dl.done };
    }
    const st = raw.streak;
    if (st && typeof st === 'object' && isDate(st.last)) s.streak = { n: Math.max(1, num(st.n, 1)), last: st.last, best: num(st.best, 0) };
    s.streak.best = Math.max(s.streak.best, s.streak.n);
    return s;
  }

  // ---------- Daily puzzle + streak ----------
  const DAILY = window.DAILY || [];
  const STREAK_REWARDS = [20, 25, 30, 40, 50, 60, 100];
  const pad = (n) => String(n).padStart(2, '0');
  function today() { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dayNum(ds) { const [y, m, d] = ds.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); }
  function dailyIndex(ds) { const n = DAILY.length; return (((dayNum(ds) - dayNum('2026-01-01')) % n) + n) % n; }
  function dateLabel(ds) { const [y, m, d] = ds.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  function liveStreak() { // streak still alive if last solve was today or yesterday
    if (!state.streak.last) return 0;
    return dayNum(today()) - dayNum(state.streak.last) <= 1 ? state.streak.n : 0;
  }
  const solvedToday = () => !!(state.daily && state.daily.date === today() && state.daily.done);
  function untilMidnight() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const m = Math.max(0, Math.ceil((next - now) / 60000));
    return Math.floor(m / 60) + 'h ' + pad(m % 60) + 'm';
  }

  // ---------- Themes (original palettes) ----------
  const CHAPTERS = [
    ['Dewdrop Meadow', ['#7ec8e3', '#ffd6a5'], ['#8fd694', '#5fb27a', '#3f8f63'], '#f08a5d'],
    ['Honey Hollow', ['#ffb88c', '#ffe5a8'], ['#e3c26b', '#c99a45', '#9c7136'], '#e0703a'],
    ['Lilac Lanes', ['#a18cd1', '#fbc2eb'], ['#b9a2e8', '#8d74c9', '#6550a0'], '#9b5de5'],
    ['Mossy Brook', ['#5fa8a0', '#d3f2d8'], ['#7fbf8e', '#4e9a6d', '#2f7351'], '#2d9c79'],
    ['Poppy Ridge', ['#ff9a8b', '#ffe3c2'], ['#f6a07a', '#d9704f', '#a84b39'], '#e0534a'],
    ['Twilight Fern', ['#3a3f7a', '#e68ab0'], ['#5c5aa0', '#423f7d', '#2b2858'], '#e0679a'],
    ['Citrus Grove', ['#f9d976', '#f39f86'], ['#a6c96a', '#7fa84b', '#58802f'], '#ef8f2b'],
    ['Frost Garden', ['#a1c4fd', '#e8f4ff'], ['#c9dcf2', '#9fbbe0', '#7698c7'], '#4f86d6'],
    ['Ember Fields', ['#f5576c', '#f9c58d'], ['#d9714e', '#b2513d', '#843528'], '#d63c4f'],
    ['Moonpetal Bay', ['#243b6b', '#7fa6d9'], ['#3e5e95', '#2c4677', '#1c2f57'], '#5aa6e0']
  ];
  const chapterOf = (lv) => Math.floor(lv / 10);
  const theme = (lv) => CHAPTERS[chapterOf(lv) % CHAPTERS.length];
  const chapterName = (lv) => {
    const ch = chapterOf(lv);
    const round = Math.floor(ch / CHAPTERS.length);
    return theme(lv)[0] + (round ? ' ' + ['', 'II', 'III', 'IV', 'V'][Math.min(round, 4)] : '');
  };

  // ---------- Audio (synthesised, no files) ----------
  let actx = null;
  let audioEnabled = true;
  let paused = false;
  function ensureAudio() {
    if (!audioEnabled || paused) return null;
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { actx = new AC(); } catch (_) { return null; }
    }
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    return actx;
  }
  function tone(freq, dur, type, vol, delay) {
    const a = ensureAudio();
    if (!a) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
  const sfx = {
    pick: (i) => tone(SCALE[Math.min(i, SCALE.length - 1)], 0.16, 'triangle', 0.12),
    good: () => [0, 4, 7].forEach((n, i) => tone(523.25 * Math.pow(2, n / 12), 0.3, 'sine', 0.13, i * 0.07)),
    bad: () => { tone(220, 0.18, 'square', 0.05); tone(196, 0.22, 'square', 0.05, 0.08); },
    dup: () => tone(440, 0.15, 'sine', 0.08),
    bonus: () => [12, 16, 19, 24].forEach((n, i) => tone(523.25 * Math.pow(2, n / 12), 0.18, 'triangle', 0.08, i * 0.05)),
    win: () => [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(392 * Math.pow(2, n / 12), 0.4, 'triangle', 0.11, i * 0.09)),
    hint: () => tone(1046.5, 0.25, 'sine', 0.1),
    tap: () => tone(660, 0.06, 'sine', 0.06)
  };
  let platformAudio = true;
  function applyAudio() { setAudioEnabled(platformAudio && !adPlaying); }
  function setAudioEnabled(on) {
    audioEnabled = !!on;
    if (actx) {
      if (!audioEnabled || paused) actx.suspend().catch(() => {});
      else actx.resume().catch(() => {});
    }
  }

  // ---------- DOM helpers ----------
  const $ = (id) => document.getElementById(id);
  const screens = ['loading', 'home', 'game'];
  function show(id) { screens.forEach((s) => $(s).classList.toggle('show', s === id)); current = id; }
  let current = 'loading';
  function setCoins() {
    document.querySelectorAll('.coinval').forEach((e) => { e.textContent = state.coins; });
    if (typeof updateCosts === 'function') updateCosts();
  }
  let toastT = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 1300);
  }

  // ---------- Modal ----------
  let modalClose = null;
  function openModal(title, html, buttons, onEsc) {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = html;
    const box = $('modalBtns');
    box.innerHTML = '';
    buttons.forEach((b) => {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.cls || 'primary');
      if (b.html) el.innerHTML = b.html; else el.textContent = b.label;
      el.addEventListener('click', () => { sfx.tap(); b.fn(el); });
      box.appendChild(el);
    });
    modalClose = onEsc || (() => closeModal());
    $('modal').classList.add('show');
    const first = box.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }
  function closeModal() { $('modal').classList.remove('show'); modalClose = null; }
  const modalOpen = () => $('modal').classList.contains('show');

  // ---------- Background ----------
  const bg = $('bg');
  const bctx = bg.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  let petals = [];
  let confetti = [];
  function burst() {
    const cols = ['#ffd86b', '#ffffff', bgTheme[3], '#ff9ec7', '#9be7c4'];
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * 6.283, v = 180 + Math.random() * 420;
      confetti.push({ x: W / 2, y: H * 0.42, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 260, r: 4 + Math.random() * 5, a: Math.random() * 6.28, va: -8 + Math.random() * 16, c: cols[i % cols.length], life: 2.2 + Math.random() });
    }
  }
  let bgTheme = CHAPTERS[0];
  function resizeBg() {
    DPR = Math.min(window.devicePixelRatio || 1, 2.5);
    W = window.innerWidth; H = window.innerHeight;
    bg.width = Math.round(W * DPR); bg.height = Math.round(H * DPR);
    bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const n = Math.round(Math.min(40, (W * H) / 22000));
    while (petals.length < n) petals.push(newPetal(true));
    petals.length = n;
  }
  function newPetal(anywhere) {
    return { x: Math.random() * W, y: anywhere ? Math.random() * H : -20, r: 3 + Math.random() * 5, vy: 8 + Math.random() * 18, vx: -6 + Math.random() * 12, a: Math.random() * 6.28, va: -1 + Math.random() * 2, ph: Math.random() * 6.28 };
  }
  function drawBg(t) {
    const [, sky, hills, accent] = bgTheme;
    const g = bctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]);
    bctx.fillStyle = g; bctx.fillRect(0, 0, W, H);
    // sun / moon
    const sr = Math.min(W, H) * 0.12;
    const sg = bctx.createRadialGradient(W * 0.78, H * 0.2, sr * 0.2, W * 0.78, H * 0.2, sr * 2.2);
    sg.addColorStop(0, 'rgba(255,255,240,.95)'); sg.addColorStop(0.35, 'rgba(255,250,220,.55)'); sg.addColorStop(1, 'rgba(255,250,220,0)');
    bctx.fillStyle = sg; bctx.beginPath(); bctx.arc(W * 0.78, H * 0.2, sr * 2.2, 0, 6.283); bctx.fill();
    // rolling hills, three layers
    hills.forEach((col, i) => {
      const base = H * (0.62 + i * 0.12);
      const amp = H * (0.05 - i * 0.008);
      bctx.fillStyle = col;
      bctx.beginPath(); bctx.moveTo(0, H);
      for (let x = 0; x <= W + 20; x += 20) {
        const y = base + Math.sin(x / (W * 0.18 + 60) + i * 1.7) * amp + Math.sin(x / (W * 0.07 + 30) + i) * amp * 0.35;
        bctx.lineTo(x, y);
      }
      bctx.lineTo(W, H); bctx.closePath(); bctx.fill();
      // little flowers on each hill
      bctx.fillStyle = i === 2 ? accent : 'rgba(255,255,255,.55)';
      for (let k = 0; k < 14; k++) {
        const x = ((k * 97 + i * 53) % 100) / 100 * W;
        const y = base + Math.sin(x / (W * 0.18 + 60) + i * 1.7) * amp + 10 + ((k * 31) % 7) * 4;
        bctx.beginPath(); bctx.arc(x, y, 2.2 + i, 0, 6.283); bctx.fill();
      }
    });
    // drifting petals
    bctx.fillStyle = 'rgba(255,255,255,.75)';
    petals.forEach((p) => {
      bctx.save(); bctx.translate(p.x + Math.sin(t / 1000 + p.ph) * 8, p.y); bctx.rotate(p.a);
      bctx.beginPath(); bctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.283); bctx.fill();
      bctx.restore();
    });
    confetti.forEach((p) => {
      bctx.save(); bctx.globalAlpha = Math.min(1, p.life); bctx.fillStyle = p.c;
      bctx.translate(p.x, p.y); bctx.rotate(p.a);
      bctx.beginPath(); bctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.283); bctx.fill();
      bctx.restore();
    });
  }
  let lastT = 0, rafId = 0;
  function frame(t) {
    rafId = 0;
    if (paused) return;
    const dt = Math.min(0.05, (t - (lastT || t)) / 1000);
    lastT = t;
    petals.forEach((p, i) => {
      p.y += p.vy * dt; p.x += p.vx * dt; p.a += p.va * dt;
      if (p.y > H + 20 || p.x < -30 || p.x > W + 30) petals[i] = newPetal(false);
    });
    confetti.forEach((p) => { p.vy += 520 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; p.life -= dt; });
    if (confetti.length) confetti = confetti.filter((p) => p.life > 0 && p.y < H + 40);
    drawBg(t);
    tick(t);
    rafId = requestAnimationFrame(frame);
  }
  function startLoop() { if (!rafId && !paused) { lastT = 0; rafId = requestAnimationFrame(frame); } }
  function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }

  // ---------- Level state ----------
  let lv = null; // { data, cells: Map, words: [{w,cells:[key]}], found:Set, hints:Set, bonus:Set, letters:[] }
  const key = (r, c) => r + ',' + c;

  function startLevel(idx, dailyDate) {
    const data = dailyDate ? DAILY[dailyIndex(dailyDate)] : LEVELS[idx];
    const cells = new Map();
    const words = data.w.map(([w, r, c, d]) => {
      const ks = [];
      for (let i = 0; i < w.length; i++) {
        const rr = d === 'V' ? r + i : r, cc = d === 'H' ? c + i : c;
        const k = key(rr, cc);
        if (!cells.has(k)) cells.set(k, { r: rr, c: cc, ch: w[i], on: false, hint: false, el: null });
        ks.push(k);
      }
      return { w, cells: ks };
    });
    const saved = dailyDate
      ? (state.daily && state.daily.date === dailyDate && !state.daily.done ? state.daily : null)
      : (state.cur && state.cur.level === idx ? state.cur : null);
    lv = { idx, daily: dailyDate || null, data, cells, words, found: new Set(), hints: new Set(), bonus: new Set(saved ? saved.bonus : []), letters: data.l.split('') };
    if (saved) {
      saved.hints.forEach((k) => { const c = cells.get(k); if (c) { c.on = true; c.hint = true; lv.hints.add(k); } });
      saved.found.forEach((w) => { const wd = words.find((x) => x.w === w); if (wd) markFound(wd, false); });
    }
    const th = dailyDate ? CHAPTERS[dayNum(dailyDate) % CHAPTERS.length] : theme(idx);
    if (!dailyDate) state.cur = { level: idx, found: [...lv.found], hints: [...lv.hints], bonus: [...lv.bonus] };
    document.documentElement.style.setProperty('--accent', th[3]);
    bgTheme = th;
    $('lvlChapter').textContent = dailyDate ? 'Daily puzzle' : chapterName(idx);
    $('lvlNum').textContent = dailyDate ? dateLabel(dailyDate) : 'Level ' + (idx + 1);
    updateBonusBadge();
    updateCosts();
    buildGrid();
    buildWheel();
    show('game');
    layout();
    gameplay(true);
    streak = 0;
    poke();
    endTutorial();
    startTutorial();
  }
  function saveCur() {
    const prog = { found: [...lv.found], hints: [...lv.hints], bonus: [...lv.bonus] };
    if (lv.daily) state.daily = Object.assign({ date: lv.daily, done: false }, prog);
    else state.cur = Object.assign({ level: lv.idx }, prog);
    persist();
  }
  function markFound(wd, animate) {
    lv.found.add(wd.w);
    wd.cells.forEach((k, i) => {
      const c = lv.cells.get(k);
      const was = c.on;
      c.on = true; c.hint = false;
      if (animate && c.el) {
        setTimeout(() => { renderCell(c); if (was) { c.el.classList.remove('flash'); void c.el.offsetWidth; c.el.classList.add('flash'); } }, i * 70);
      }
    });
  }
  function checkWordsCompletedByHints() {
    lv.words.forEach((wd) => {
      if (!lv.found.has(wd.w) && wd.cells.every((k) => lv.cells.get(k).on)) lv.found.add(wd.w);
    });
  }
  const levelDone = () => [...lv.cells.values()].every((c) => c.on);

  // ---------- Grid ----------
  function buildGrid() {
    const g = $('grid');
    g.innerHTML = '';
    lv.cells.forEach((c) => {
      const el = document.createElement('div');
      el.className = 'cell';
      el.appendChild(document.createElement('span'));
      c.el = el;
      renderCell(c);
      g.appendChild(el);
    });
  }
  function renderCell(c) {
    c.el.classList.toggle('on', c.on && !c.hint);
    c.el.classList.toggle('hint', c.hint);
    c.el.firstChild.textContent = c.on ? c.ch : '';
  }

  // ---------- Wheel ----------
  let tiles = []; // {ch, el, x, y}
  let sel = []; // indices
  let dragging = false;
  let pointerPos = null;
  let wheelSize = 0, tileSize = 0;
  function buildWheel() {
    const w = $('wheel');
    w.querySelectorAll('.tile').forEach((e) => e.remove());
    tiles = lv.letters.map((ch) => {
      const el = document.createElement('div');
      el.className = 'tile';
      el.textContent = ch;
      w.appendChild(el);
      return { ch, el, x: 0, y: 0 };
    });
    sel = [];
    updatePreview();
  }
  function positionTiles() {
    const n = tiles.length;
    const R = wheelSize / 2;
    const rr = n <= 3 ? R * 0.5 : R * 0.6;
    tileSize = Math.min(R * (n <= 4 ? 0.62 : n <= 5 ? 0.56 : n <= 6 ? 0.5 : 0.45), 120);
    tiles.forEach((t, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      t.x = R + Math.cos(a) * rr; t.y = R + Math.sin(a) * rr;
      Object.assign(t.el.style, { width: tileSize + 'px', height: tileSize + 'px', left: t.x - tileSize / 2 + 'px', top: t.y - tileSize / 2 + 'px', fontSize: tileSize * 0.62 + 'px' });
    });
    drawLines();
  }
  function shuffle() {
    if (dragging) return;
    sfx.tap();
    const order = tiles.map((_, i) => i);
    const before = order.join();
    do { for (let i = order.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; } } while (order.join() === before && order.length > 1);
    tiles = order.map((i) => tiles[i]);
    sel = [];
    updatePreview();
    positionTiles();
  }
  function word() { return sel.map((i) => tiles[i].ch).join(''); }
  function updatePreview(cls) {
    const p = $('preview');
    p.textContent = word();
    p.className = sel.length ? 'has' : '';
    if (cls) p.classList.add(cls);
    tiles.forEach((t, i) => t.el.classList.toggle('sel', sel.includes(i)));
    drawLines();
  }
  function drawLines() {
    const svg = $('lines');
    const pts = sel.map((i) => tiles[i].x.toFixed(1) + ',' + tiles[i].y.toFixed(1));
    if (dragging && pointerPos && sel.length) pts.push(pointerPos.x.toFixed(1) + ',' + pointerPos.y.toFixed(1));
    svg.innerHTML = pts.length > 1 ? '<polyline stroke-width="' + Math.max(6, tileSize * 0.16).toFixed(1) + '" points="' + pts.join(' ') + '"/>' : '';
  }
  function hitTile(x, y) {
    const rad = tileSize * 0.52;
    for (let i = 0; i < tiles.length; i++) {
      const dx = x - tiles[i].x, dy = y - tiles[i].y;
      if (dx * dx + dy * dy <= rad * rad) return i;
    }
    return -1;
  }
  function localPos(e) {
    const r = $('wheel').getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function addSel(i) {
    if (i < 0) return;
    if (sel.length >= 2 && sel[sel.length - 2] === i) { sel.pop(); updatePreview(); return; } // backtrack
    if (sel.includes(i)) return;
    sel.push(i);
    sfx.pick(sel.length - 1);
    updatePreview();
  }
  function onDown(e) {
    if (paused || modalOpen() || busy) return;
    const p = localPos(e);
    const i = hitTile(p.x, p.y);
    if (i < 0) return;
    ensureAudio();
    poke();
    if (tutorial) { endTutorial(); state.tut = 1; persist(); }
    dragging = true;
    pointerPos = p;
    sel = [];
    try { $('wheel').setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    addSel(i);
    e.preventDefault();
  }
  function onMove(e) {
    if (!dragging) return;
    pointerPos = localPos(e);
    addSel(hitTile(pointerPos.x, pointerPos.y));
    drawLines();
  }
  function onUp() {
    if (!dragging) return;
    dragging = false;
    pointerPos = null;
    submit();
  }

  // ---------- Juice: praise, idle nudge, tutorial ----------
  let streak = 0;
  let lastAction = 0;
  const PRAISE = ['Nice!', 'Great!', 'Awesome!', 'Brilliant!', 'Superb!', 'Unstoppable!'];
  function praise(w) {
    streak++;
    let msg = null;
    if (w.length >= 6) msg = w.length >= 7 ? 'Spectacular!' : 'Fantastic!';
    else if (streak >= 2) msg = PRAISE[Math.min(streak - 2, PRAISE.length - 1)];
    if (!msg) return;
    const el = $('praise');
    el.textContent = msg;
    el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  }
  function poke() { lastAction = performance.now(); $('hintBtn').classList.remove('nudge'); }
  let lastHomeUpd = 0;
  function tick(t) {
    if (current === 'home' && t - lastHomeUpd > 1000) { lastHomeUpd = t; updateDailyBtn(); updateFreeBtn(); }
    if (current !== 'game' || !lv || modalOpen() || busy) return;
    if (!lastAction) lastAction = t;
    if (t - lastAction > 25000 && state.coins >= price('hint')) $('hintBtn').classList.add('nudge');
    if (tutorial) moveHand(t);
  }
  let tutorial = null;
  function startTutorial() {
    if (state.tut || lv.idx !== 0) return;
    const w = lv.words[0].w;
    const used = [];
    const idxs = [...w].map((ch) => { const i = tiles.findIndex((t, k) => t.ch === ch && !used.includes(k)); used.push(i); return i; });
    tutorial = { idxs, t0: 0 };
    $('hand').style.display = 'block';
  }
  function endTutorial() {
    if (!tutorial) return;
    tutorial = null;
    $('hand').style.display = 'none';
  }
  function moveHand(t) {
    if (!tutorial.t0) tutorial.t0 = t;
    const seg = 650, n = tutorial.idxs.length;
    const cyc = (t - tutorial.t0) % (seg * (n + 1));
    const k = Math.min(n - 1, Math.floor(cyc / seg));
    const f = Math.min(1, (cyc - k * seg) / (seg * 0.7));
    const a = tiles[tutorial.idxs[k]], b = tiles[tutorial.idxs[Math.min(n - 1, k + 1)]];
    const r = $('wheel').getBoundingClientRect();
    const x = r.left + a.x + (b.x - a.x) * (k < n - 1 ? f : 0), y = r.top + a.y + (b.y - a.y) * (k < n - 1 ? f : 0);
    const h = $('hand');
    h.style.left = (x - 14) + 'px'; h.style.top = (y - 6) + 'px';
    h.style.opacity = cyc > seg * n ? '0' : '1';
  }
  function dots(level) {
    const start = chapterOf(level) * 10;
    let html = '';
    for (let i = 0; i < 10 && start + i < TOTAL; i++) html += '<i class="' + (start + i < level ? 'd' : start + i === level ? 'c' : '') + '"></i>';
    return html;
  }

  // ---------- Submit logic ----------
  let busy = false;
  function submit() {
    const w = word();
    if (w.length < 3) { sel = []; updatePreview(); return; }
    const wd = lv.words.find((x) => x.w === w);
    if (wd) {
      if (lv.found.has(w)) { sfx.dup(); feedback('dup'); flashWord(wd); toast('Already found'); return; }
      sfx.good();
      praise(w);
      markFound(wd, true);
      checkWordsCompletedByHints();
      feedback('good');
      if (levelDone()) { finishLevel(); } else { saveCur(); }
      return;
    }
    if (lv.data.b.includes(w)) {
      if (lv.bonus.has(w)) { sfx.dup(); feedback('dup'); toast('Bonus word already found'); return; }
      lv.bonus.add(w);
      sfx.bonus();
      feedback('good');
      flyTo(w, $('bonusBtn'));
      state.bonusProg += 1;
      if (state.bonusProg >= BONUS_GOAL) {
        const BONUS_REWARD = bonusReward();
        state.bonusProg = 0;
        state.coins += BONUS_REWARD;
        setCoins();
        setTimeout(() => toast('Bonus jar full! +' + BONUS_REWARD + ' coins'), 500);
      } else {
        toast('Bonus word!');
      }
      updateBonusBadge();
      saveCur();
      return;
    }
    sfx.bad();
    streak = 0;
    feedback('shake');
  }
  function feedback(cls) {
    updatePreview(cls);
    const keep = word();
    setTimeout(() => { if (!dragging && word() === keep) { sel = []; updatePreview(); } }, 380);
  }
  function flashWord(wd) {
    wd.cells.forEach((k) => { const el = lv.cells.get(k).el; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); });
  }
  function flyTo(text, target) {
    const from = $('preview').getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const f = document.createElement('div');
    f.className = 'flyer';
    f.textContent = text;
    f.style.left = from.left + 'px'; f.style.top = from.top + 'px'; f.style.fontSize = '28px';
    document.body.appendChild(f);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      f.style.left = to.left + 'px'; f.style.top = to.top + 'px'; f.style.fontSize = '10px'; f.style.opacity = '0.2';
    }));
    setTimeout(() => { f.remove(); target.classList.remove('bump'); void target.offsetWidth; target.classList.add('bump'); }, 620);
  }
  function updateBonusBadge() { $('bonusCount').textContent = state.bonusProg + '/' + BONUS_GOAL; }

  // ---------- Power-ups ----------
  function revealCell(k) {
    const c = lv.cells.get(k);
    if (!c || c.on) return false;
    c.on = true; c.hint = true; lv.hints.add(k);
    renderCell(c);
    c.el.classList.remove('flash'); void c.el.offsetWidth; c.el.classList.add('flash');
    return true;
  }
  const unsolved = () => lv.words.filter((wd) => !lv.found.has(wd.w) && wd.cells.some((k) => !lv.cells.get(k).on));
  const POWER = {
    hint: { name: 'Hint', what: 'reveals one letter', apply() { // first hidden letter of the shortest unsolved word
      const wd = unsolved().sort((a, b) => a.w.length - b.w.length)[0];
      return !!wd && revealCell(wd.cells.find((k) => !lv.cells.get(k).on));
    } },
    word: { name: 'Reveal word', what: 'fills in a whole word', apply() { // the longest unsolved word
      const wd = unsolved().sort((a, b) => b.w.length - a.w.length)[0];
      if (!wd) return false;
      // mark state now (so saves/completion are correct), animate the reveal letter by letter
      wd.cells.forEach((k, i) => {
        const c = lv.cells.get(k);
        if (c.on) return;
        c.on = true; c.hint = true; lv.hints.add(k);
        setTimeout(() => { renderCell(c); c.el.classList.remove('flash'); void c.el.offsetWidth; c.el.classList.add('flash'); }, i * 70);
      });
      return true;
    } },
    spot: { name: 'Spotlight', what: 'reveals a letter in every unsolved word', apply() {
      let n = 0;
      unsolved().forEach((wd) => { const k = wd.cells.find((kk) => !lv.cells.get(kk).on); if (k && revealCell(k)) n++; });
      return n > 0;
    } }
  };
  function updateCosts() {
    if (!$('hintCost')) return;
    $('hintCost').textContent = price('hint');
    $('wordCost').textContent = price('word');
    $('spotCost').textContent = price('spot');
  }
  function usePower(kind, free) {
    free = free === true;
    if (busy || paused || !lv || modalOpen()) return;
    poke();
    const p = POWER[kind];
    const cost = price(kind);
    if (!free && state.coins < cost) {
      if (adsAvailable()) {
        gameplay(false);
        const back = () => { closeModal(); gameplay(true); };
        openModal('Out of coins', '<p><b>' + p.name + '</b> ' + p.what + ' and costs ' + cost + ' coins. Watch a short video to use it for free?</p>', [
          { cls: 'primary big', html: '<svg class="vid" viewBox="0 0 24 24"><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m17 10 5-3v10l-5-3z"/></svg><span>Watch video</span>', fn: () => {
            closeModal();
            requestAd('rewarded', (ok) => {
              gameplay(true);
              if (ok) { usePower(kind, true); toast(p.name + ' used for free!'); } else toast('No video available right now');
            });
          } },
          { label: 'No thanks', cls: 'primary', fn: back }
        ], back);
        return;
      }
      sfx.bad(); toast('Need ' + cost + ' coins for ' + p.name); return;
    }
    if (!p.apply()) return;
    if (!free) state.coins -= cost;
    setCoins();
    sfx.hint();
    checkWordsCompletedByHints();
    if (levelDone()) { busy = true; setTimeout(finishLevel, kind === 'word' ? 450 : 0); } else saveCur();
  }

  // Free coins video on the home screen (opt-in, outside gameplay, once per cooldown)
  function updateFreeBtn() {
    const on = adsAvailable() && Date.now() >= (state.freeAt || 0);
    $('freeBtn').classList.toggle('on', on);
    $('freeAmt').textContent = '+' + FREE_COINS;
  }
  function claimFreeCoins() {
    sfx.tap();
    if (!adsAvailable() || Date.now() < (state.freeAt || 0)) { updateFreeBtn(); return; }
    requestAd('rewarded', (ok) => {
      if (ok) {
        state.coins += FREE_COINS;
        state.freeAt = Date.now() + FREE_COOLDOWN;
        persist();
        setCoins();
        sfx.bonus();
        toast('+' + FREE_COINS + ' coins!');
      } else {
        toast('No video available right now');
      }
      updateFreeBtn();
    });
  }

  function streakHtml(n, fresh) {
    const pos = (n - 1) % 7;
    let cells = '';
    for (let i = 0; i < 7; i++) cells += '<div class="' + (i < pos ? 'd' : i === pos ? 'c' : '') + (i === 6 ? ' big' : '') + '">Day ' + (i + 1) + '<span class="coin"></span>' + STREAK_REWARDS[i] + '</div>';
    const flame = '<svg viewBox="0 0 24 24"><path d="M12 2c1 3.5 5 5.6 5 10.5A5 5 0 0 1 12 18a5 5 0 0 1-5-5.2c0-2 1-3.6 2.2-4.6.2 1.6 1 2.6 2 3C11 8.6 11.3 5 12 2z"/></svg>';
    return '<div class="streakline">' + flame + n + '-day streak' + (fresh && n > 1 ? '!' : '') + '</div><div class="week">' + cells + '</div>' +
      '<p class="muted">Tomorrow: <b>+' + STREAK_REWARDS[n % 7] + '</b> coins if you keep your streak. Next puzzle in ' + untilMidnight() + '.</p>';
  }
  function finishDaily() {
    busy = true;
    gameplay(false);
    const d = lv.daily;
    const prev = state.streak;
    const again = prev.last === d;
    const n = again ? prev.n : (prev.last && dayNum(d) - dayNum(prev.last) === 1 ? prev.n + 1 : 1);
    const reward = again ? 0 : STREAK_REWARDS[(n - 1) % 7];
    state.streak = { n, last: d, best: Math.max(prev.best, n) };
    state.daily = { date: d, found: [], hints: [], bonus: [], done: true };
    state.coins += reward;
    persist(); // material progress point
    setTimeout(() => {
      busy = false;
      if (current !== 'game') return; // player went home meanwhile; progress is already saved
      sfx.win();
      burst();
      setCoins();
      if (!again && n % 7 === 0) happytime();
      const body = streakHtml(n, true) + (reward ? '<div class="reward"><span class="coin"></span>+' + reward + '</div>' : '');
      openModal('Daily puzzle solved!', body, [{ label: 'Home', fn: () => { closeModal(); goHome(); } }], () => { closeModal(); goHome(); });
    }, 650);
  }
  function openDaily() {
    sfx.tap();
    if (!DAILY.length) return;
    if (solvedToday()) {
      openModal("Today's puzzle is done", streakHtml(Math.max(1, liveStreak()), false), [{ label: 'OK', fn: closeModal }]);
      return;
    }
    startLevel(-1, today());
  }
  function updateDailyBtn() {
    const done = solvedToday();
    const s = liveStreak();
    $('dailyStreak').textContent = s;
    $('dailyBtn').classList.toggle('cold', s === 0);
    $('dailyDot').classList.toggle('on', !done);
    $('dailySub').textContent = done ? 'Solved! Next in ' + untilMidnight()
      : s ? 'Keep your ' + s + '-day streak going' : 'New puzzle every day';
  }

  function finishLevel() {
    if (lv.daily) { finishDaily(); return; }
    busy = true;
    gameplay(false);
    endTutorial();
    const idx = lv.idx;
    const reward = levelReward(lv.words.length);
    state.coins += reward;
    state.level = idx + 1;
    state.best = Math.max(state.best, state.level);
    state.cur = null;
    persist(); // material progress point
    sendScore();
    reportProgress();
    setTimeout(() => {
      busy = false;
      if (current !== 'game') return; // player went home meanwhile; progress is already saved
      sfx.win();
      burst();
      setCoins();
      const last = state.level >= TOTAL;
      const chapterDone = !last && chapterOf(idx) !== chapterOf(idx + 1);
      const bonusTxt = lv.bonus.size ? '<p>Bonus words: ' + lv.bonus.size + '</p>' : '';
      if (last) {
        happytime();
        openModal('Garden complete!', '<p>You solved all ' + TOTAL + ' levels of Word Petals. Every flower is in bloom!</p><p>There are no more levels right now.</p><div class="reward"><span class="coin"></span>+' + reward + '</div>', [{ label: 'Home', fn: () => { closeModal(); goHome(); } }], () => { closeModal(); goHome(); });
      } else {
        if (chapterDone) happytime();
        const title = chapterDone ? 'Chapter complete!' : 'Level ' + (idx + 1) + ' solved!';
        const body = (chapterDone ? '<p>Next up: <b>' + chapterName(idx + 1) + '</b></p>' : '<div class="dots">' + dots(idx + 1) + '</div>') + bonusTxt + '<div class="reward"><span class="coin"></span><span id="rewardAmt">+' + reward + '</span></div>';
        let watched = false;
        const next = () => {
          closeModal();
          // Interstitial only at a natural break between levels, never for brand-new players,
          // and never right after the player chose to watch a rewarded video.
          if (!watched && idx >= 2) requestAd('midgame', () => startLevel(state.level));
          else startLevel(state.level);
        };
        const btns = [{ label: 'Next', fn: next }];
        if (adsAvailable()) {
          btns.push({ cls: 'video', html: '<svg class="vid" viewBox="0 0 24 24"><rect x="2" y="5" width="14" height="14" rx="3"/><path d="m17 10 5-3v10l-5-3z"/></svg><span>Double coins (+' + reward + ')</span>', fn: (el) => {
            if (watched) return;
            requestAd('rewarded', (ok) => {
              if (ok) {
                watched = true;
                state.coins += reward;
                persist();
                setCoins();
                $('rewardAmt').textContent = '+' + reward * 2;
                el.remove();
                sfx.bonus();
                toast('Coins doubled! +' + reward);
              } else {
                el.remove();
                toast('No video available right now');
              }
            });
          } });
        }
        btns.push({ label: 'Home', cls: 'ghost', fn: () => { closeModal(); goHome(); } });
        openModal(title, body, btns, () => { closeModal(); goHome(); });
      }
    }, 650);
  }

  function showBonusList() {
    const list = [...lv.bonus];
    openModal('Bonus words', '<p>Find extra words that aren\'t in the puzzle. Every ' + BONUS_GOAL + ' bonus words earns ' + bonusReward() + ' coins.</p><p><b>' + state.bonusProg + ' / ' + BONUS_GOAL + '</b> toward the next reward</p>' + (list.length ? '<div class="words">' + list.map((w) => '<span>' + w + '</span>').join('') + '</div>' : '<p>None found on this level yet.</p>'), [{ label: 'OK', fn: closeModal }]);
  }
  function showHowTo() {
    openModal('How to play', '<p>Swipe across the letters in the circle to spell a word, then let go.</p><p>Each word you find fills in the puzzle. Find every word to finish the level.</p><p>Stuck? Shuffle the letters, or spend coins on a power-up: <b>Hint</b> reveals a letter, <b>Reveal word</b> fills in a whole word, and <b>Spotlight</b> reveals a letter in every word.</p><p>Extra words that aren\'t in the puzzle count as <b>bonus words</b> and earn coins.</p><p style="opacity:.7">Keyboard: type letters, Enter to submit, Backspace to delete, Space to shuffle.</p>', [{ label: 'Got it', fn: closeModal }]);
  }

  // ---------- Home ----------
  function goHome() {
    const done = state.level >= TOTAL;
    bgTheme = theme(Math.min(state.level, TOTAL - 1));
    document.documentElement.style.setProperty('--accent', bgTheme[3]);
    $('chapterName').textContent = done ? 'All ' + TOTAL + ' levels complete' : chapterName(state.level);
    $('homeDots').innerHTML = done ? '' : dots(state.level);
    $('playBtn').textContent = done ? 'Replay last level' : 'Level ' + (state.level + 1);
    setCoins();
    updateDailyBtn();
    updateFreeBtn();
    endTutorial();
    gameplay(false);
    show('home');
  }
  function play() {
    sfx.tap();
    startLevel(Math.min(state.level, TOTAL - 1));
  }

  // ---------- Layout ----------
  function layout() {
    // UI scale: 1 on phones/small iframes, up to 1.6 on large desktop/fullscreen screens
    const ui = Math.max(1, Math.min(1.6, Math.min(window.innerWidth, window.innerHeight) / 680));
    document.documentElement.style.setProperty('--ui', ui.toFixed(3));
    const landscape = window.innerWidth > window.innerHeight * 1.15;
    document.body.classList.toggle('landscape', landscape);
    if (current !== 'game' || !lv) return;
    // grid
    const ga = $('gridArea').getBoundingClientRect();
    const rows = lv.data.r, cols = lv.data.c;
    const gap = 0.1;
    const cs = Math.max(14, Math.min((ga.width - 16) / (cols + (cols - 1) * gap), (ga.height - 16) / (rows + (rows - 1) * gap), 96));
    const step = cs * (1 + gap);
    const g = $('grid');
    g.style.width = (cols * step - cs * gap) + 'px';
    g.style.height = (rows * step - cs * gap) + 'px';
    lv.cells.forEach((c) => {
      Object.assign(c.el.style, { left: c.c * step + 'px', top: c.r * step + 'px', width: cs + 'px', height: cs + 'px', fontSize: cs * 0.62 + 'px' });
    });
    // wheel
    const wa = $('wheelArea').getBoundingClientRect();
    const prevH = $('preview').offsetHeight + 6;
    const btn = Math.round((wa.width < 420 ? 46 : 52) * ui);
    const off = -(btn + 8);
    const side = (btn + 8) * 2 + 12; // room for side buttons
    wheelSize = Math.max(140, Math.min(wa.height - prevH - 16, wa.width - side, 500));
    const w = $('wheel');
    w.style.width = wheelSize + 'px'; w.style.height = wheelSize + 'px';
    const wrap = $('wheelWrap');
    wrap.style.width = wheelSize + 'px'; wrap.style.height = wheelSize + 'px';
    ['bonusBtn', 'shuffleBtn', 'hintBtn', 'wordBtn', 'spotBtn'].forEach((id) => Object.assign($(id).style, { width: btn + 'px', height: btn + 'px' }));
    Object.assign($('spotBtn').style, { right: off + 'px', top: '0px' });
    Object.assign($('wordBtn').style, { right: off + 'px', top: ((wheelSize - btn) / 2) + 'px' });
    Object.assign($('bonusBtn').style, { left: off + 'px', top: (wheelSize - btn) + 'px' });
    Object.assign($('shuffleBtn').style, { left: off + 'px', top: '0px' });
    Object.assign($('hintBtn').style, { right: off + 'px', top: (wheelSize - btn) + 'px' });
    positionTiles();
  }

  // ---------- Input wiring ----------
  function wire() {
    const w = $('wheel');
    w.addEventListener('pointerdown', onDown);
    w.addEventListener('pointermove', onMove);
    w.addEventListener('pointerup', onUp);
    w.addEventListener('pointercancel', onUp);
    w.addEventListener('lostpointercapture', onUp);
    $('playBtn').addEventListener('click', play);
    $('dailyBtn').addEventListener('click', openDaily);
    $('howBtn').addEventListener('click', () => { sfx.tap(); showHowTo(); });
    $('homeBtn').addEventListener('click', () => { sfx.tap(); goHome(); });
    $('shuffleBtn').addEventListener('click', shuffle);
    $('hintBtn').addEventListener('click', () => usePower('hint', false));
    $('wordBtn').addEventListener('click', () => usePower('word', false));
    $('spotBtn').addEventListener('click', () => usePower('spot', false));
    $('freeBtn').addEventListener('click', claimFreeCoins);
    $('bonusBtn').addEventListener('click', () => { sfx.tap(); showBonusList(); });
    $('modal').addEventListener('click', (e) => { if (e.target === $('modal') && modalClose) modalClose(); });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { // never preventDefault on Esc
        if (modalOpen() && modalClose) modalClose();
        else if (current === 'game' && sel.length && !dragging) { sel = []; updatePreview(); }
        return;
      }
      if (paused || modalOpen() || current !== 'game' || busy || dragging) return;
      poke();
      const k = e.key.toUpperCase();
      if (/^[A-Z]$/.test(k)) {
        const i = tiles.findIndex((t, idx) => t.ch === k && !sel.includes(idx));
        if (i >= 0) { sel.push(i); sfx.pick(sel.length - 1); updatePreview(); } else { sfx.bad(); }
        e.preventDefault();
      } else if (e.key === 'Backspace') { sel.pop(); updatePreview(); e.preventDefault(); }
      else if (e.key === 'Enter') { submit(); e.preventDefault(); }
      else if (e.key === ' ') { shuffle(); e.preventDefault(); }
    });
    let rt = 0;
    window.addEventListener('resize', () => { clearTimeout(rt); resizeBg(); drawBg(performance.now()); rt = setTimeout(layout, 30); layout(); });
  }

  // ---------- Pause / resume (driven by YouTube, not the Page Visibility API) ----------
  function onPause() {
    paused = true;
    stopLoop();
    if (dragging) { dragging = false; sel = []; updatePreview(); }
    if (actx) actx.suspend().catch(() => {});
    persist();
  }
  function onResume() {
    paused = false;
    if (actx && audioEnabled && !adPlaying) actx.resume().catch(() => {});
    startLoop();
  }

  // ---------- Boot ----------
  async function boot() {
    resizeBg();
    bgTheme = CHAPTERS[0];
    drawBg(0);
    $('loadfill').style.width = '30%';
    await initPlatform();
    if (isYT()) {
      try { YT.game.firstFrameReady(); } catch (e) { logError(e); }
      try {
        platformAudio = YT.system.isAudioEnabled();
        applyAudio();
        YT.system.onAudioEnabledChange((on) => { platformAudio = on; applyAudio(); });
        YT.system.onPause(onPause);
        YT.system.onResume(onResume);
      } catch (e) { logError(e); }
    }
    if (isCG()) {
      cg((s) => s.game.loadingStart());
      cg((s) => {
        platformAudio = !s.game.settings.muteAudio;
        applyAudio();
        s.game.addSettingsChangeListener((st) => { platformAudio = !st.muteAudio; applyAudio(); });
      });
      cg((s) => s.ad.hasAdblock().then((b) => { if (b) adsOff = true; }).catch(() => {}));
    }
    wire();
    $('loadfill').style.width = '60%';
    let raw = '';
    try { raw = await loadRaw(); } catch (e) { logError(e); }
    let parsed = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch (_) { parsed = null; }
    state = sanitize(parsed);
    loaded = true;
    $('loadfill').style.width = '100%';
    goHome();
    startLoop();
    if (isYT()) {
      try { YT.game.gameReady(); } catch (e) { logError(e); }
      if (state.best > 0) sendScore();
    }
    if (isCG()) { cg((s) => s.game.loadingStop()); reportProgress(); }
  }

  // test hook for automated QA (harmless in production)
  window.__lb = { get state() { return state; }, get lv() { return lv; }, startLevel, openDaily, usePower, price, submitWord: (w) => { sel = []; for (const ch of w) { const i = tiles.findIndex((t, idx) => t.ch === ch && !sel.includes(idx)); if (i < 0) return false; sel.push(i); } submit(); return true; } };

  boot();
})();
