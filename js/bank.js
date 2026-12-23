/* What you own and how you like it: the two coins, weapons, clothes, name, colours and settings. Kept in this browser.
   The coins have no names anywhere in the game: a silver one with a fellow seeing stars (you laid someone out) and a
   blood-red one with a skull (you finished them). Each is +5. */
const BANK = (() => {
  const KEY = 'halfforce.save.1', EACH = 5;
  const FRESH = () => ({
    o: 0, k: 0, arms: { longsword: 1 }, arm: 'longsword', carry: 'right', sidearm: true, guns: {}, gun: null, cheat: { size: 1, dmg: 1, speed: 1, jump: 1, moon: false, fly: false, endless: false, rapid: false, slow: false }, wear: {}, on: { hat: null, face: null, neck: null, back: null },
    certs: [], friends: [], me: null, name: 'Gambo', fur: 0, cloth: 0, downs: 0, kills: 0,
    set: { vol: 8, blood: 1, slow: true, turn: 0, buzz: true, shade: true, tag: true, fresh: 0, mic: false, ptt: false, voice: 6, look: 5 },
  });
  /* The two purses are kept apart from everything else (vault.js) and balanced against what came in and went out. They
     can be read as S.o and S.k but only this file can change them. */
  const purse = { o: VAULT.safe(0), k: VAULT.safe(0) }, books = { o: VAULT.safe(0), k: VAULT.safe(0) };   // (what's in it; what should be)
  const move = (c, n) => { if (purse[c].get() !== books[c].get()) { GUARD.catch('purse'); const m = Math.min(purse[c].get(), books[c].get()); purse[c].set(m); books[c].set(m); } purse[c].set(purse[c].get() + n); books[c].set(books[c].get() + n); };
  const dress = o => { const n = { o: +o.o || 0, k: +o.k || 0 }; for (const c of ['o', 'k']) { purse[c].set(n[c]); books[c].set(n[c]); Object.defineProperty(o, c, { enumerable: true, configurable: false, get: () => purse[c].get(), set: v => { if (DEV) { purse[c].set(v); books[c].set(v); } else GUARD.catch('purse'); } }); } return o; };
  let S = dress(FRESH()); const subs = [], merge = j => dress(Object.assign(FRESH(), j, { on: Object.assign(FRESH().on, j.on), set: Object.assign(FRESH().set, j.set), cheat: Object.assign(FRESH().cheat, j.cheat), certs: Array.isArray(j.certs) ? j.certs.slice(0, 200) : [], friends: Array.isArray(j.friends) ? j.friends.filter(f => f && typeof f.k === 'string').slice(0, 40) : [] }));

  /* ---------- the save: sealed with a key this browser made and won't hand out. Two copies: the last one and the one before ---------- */
  let key = null, lastB = null, count = 0, plain = false, busy = false, again = false, t = 0, news = null; const MARK = 'halfforce.mark', tx = new TextEncoder(), rx = new TextDecoder();
  const mark = () => { try { return +localStorage.getItem(MARK) || 0; } catch (e) { return 0; } };
  async function seal(o) { const iv = VAULT.bytes(12); return { iv, d: await VAULT.sub.encrypt({ name: 'AES-GCM', iv, additionalData: tx.encode(KEY) }, key, tx.encode(JSON.stringify(o))) }; }
  async function unseal(b) { return JSON.parse(rx.decode(await VAULT.sub.decrypt({ name: 'AES-GCM', iv: b.iv, additionalData: tx.encode(KEY) }, key, b.d))); }
  async function write() {
    t = 0; if (plain) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} return; } if (!key) return; if (busy) { again = true; return; } busy = true;
    try { count = Math.max(count, mark()) + 1; const n = count, b = await seal({ n, s: S }); await VAULT.puts(lastB ? { save: b, save0: lastB } : { save: b }); lastB = b; try { localStorage.setItem(MARK, n); } catch (e) {} } catch (e) { console.warn('save', e); }
    busy = false; if (again) { again = false; write(); }
  }
  const save = () => { if (!t) t = setTimeout(write, 15); for (const f of subs) f(S); }, hurry = () => { if (t) { clearTimeout(t); write(); } };
  addEventListener('pagehide', hurry); addEventListener('visibilitychange', () => { if (document.hidden) hurry(); });
  async function load() {   // before the game starts
    let old = null; try { old = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    try {
      if (!VAULT.sub) throw 0; key = await VAULT.get('seal') || null;
      if (key) {
        const a = await VAULT.get('save'), b = await VAULT.get('save0'); let r = null; try { if (a) r = await unseal(a); } catch (e) {} if (r) { if (r.n < mark()) { r.s.o = r.s.k = 0; news = 'old'; } } else if (a || b) { news = 'broken'; try { if (b) r = await unseal(b); } catch (e) {} }
        if (r) { count = r.n; S = merge(r.s); lastB = news === 'broken' ? b : a; } if (old) localStorage.removeItem(KEY);
      } else {   // the first time here since saves were sealed: bring the old one in
        key = await VAULT.sub.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await VAULT.put('seal', key); if (old) { old.o = Math.min(5000, +old.o || 0); old.k = Math.min(5000, +old.k || 0); S = merge(old); } await write(); if (old && await VAULT.get('save')) localStorage.removeItem(KEY);
      }
    } catch (e) { key = null; plain = true; if (old) S = merge(old); }   // (a browser that won't keep keys: the save is left open)
    if (!S.me) { S.me = [...VAULT.bytes(12)].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join(''); save(); }
    await honest(); for (const f of subs) f(S);
  }
  /* The owner's things count only with his signature on them: a certificate, which is the gift they came in. */
  async function honest() { if (OWNER.has) return; const ok = new Set(), good = []; for (const c of S.certs) { const p = await OWNER.open(c); if (p) { good.push(c); if (p.i) ok.add(p.i); } } S.certs = good; let bad = 0; for (const id in S.guns) if (!ok.has(id)) { delete S.guns[id]; bad++; } for (const d of ARMS.LIST) if (d.tier === 5 && S.arms[d.id] && !ok.has(d.id)) { delete S.arms[d.id]; bad++; } if (!S.arms[S.arm]) S.arm = 'longsword'; if (S.gun && !ARSENAL.has(S, S.gun)) S.gun = null; if (bad) { news = news || 'unsigned'; save(); } }

  // the coins, drawn on a 100 x 100 field
  function coin(g, kind, x, y, s) {
    g.save(); g.translate(x, y); g.scale(s / 100, s / 100); const k = kind === 'k';
    const ring = (r, c) => { g.beginPath(); g.arc(50, 50, r, 0, 7); g.fillStyle = c; g.fill(); };
    const gr = g.createLinearGradient(15, 10, 85, 92); if (k) { gr.addColorStop(0, '#e2574a'); gr.addColorStop(.5, '#a3140f'); gr.addColorStop(1, '#5c0808'); } else { gr.addColorStop(0, '#f4f6f8'); gr.addColorStop(.5, '#a9b2bb'); gr.addColorStop(1, '#69737d'); }
    ring(49, k ? '#2a0504' : '#2b3036'); ring(46, gr); ring(38, k ? '#4d0705' : '#59636d'); ring(36, k ? '#8e100c' : '#8d98a3');
    g.fillStyle = k ? '#e8a79c' : '#e9edf0'; for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832; g.beginPath(); g.arc(50 + Math.cos(a) * 42, 50 + Math.sin(a) * 42, 1.7, 0, 7); g.fill(); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (k) {   // a skull
      g.fillStyle = '#f7ead2'; g.beginPath(); g.moveTo(30, 47); g.bezierCurveTo(28, 14, 72, 14, 70, 47); g.bezierCurveTo(70, 56, 65, 57, 63, 60); g.lineTo(62, 73); g.lineTo(38, 73); g.lineTo(37, 60); g.bezierCurveTo(35, 57, 30, 56, 30, 47); g.fill();
      g.fillStyle = '#3a0504'; for (const d of [-1, 1]) { g.beginPath(); g.ellipse(50 + d * 10, 48, 7, 8, d * .2, 0, 7); g.fill(); } g.beginPath(); g.moveTo(50, 54); g.lineTo(46, 62); g.lineTo(54, 62); g.fill();
      g.strokeStyle = '#3a0504'; g.lineWidth = 2.4; for (const u of [44, 50, 56]) { g.beginPath(); g.moveTo(u, 66); g.lineTo(u, 73); g.stroke(); }
    } else {   // out cold, seeing stars
      g.fillStyle = '#22282e'; g.beginPath(); g.ellipse(50, 60, 20, 18, 0, 0, 7); g.fill(); for (const d of [-1, 1]) { g.beginPath(); g.arc(50 + d * 20, 59, 6, 0, 7); g.fill(); }
      g.strokeStyle = '#f2f5f7'; g.lineWidth = 3.4; for (const d of [-1, 1]) { const u = 50 + d * 8.5; g.beginPath(); g.moveTo(u - 4, 53); g.lineTo(u + 4, 61); g.moveTo(u + 4, 53); g.lineTo(u - 4, 61); g.stroke(); } g.beginPath(); g.moveTo(43, 70); g.quadraticCurveTo(46.5, 66, 50, 70); g.quadraticCurveTo(53.5, 74, 57, 70); g.stroke();
      const star = (u, v, r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * .45 : r; g.lineTo(u + Math.cos(a) * q, v + Math.sin(a) * q); } g.closePath(); g.fillStyle = '#ffd84a'; g.fill(); g.strokeStyle = '#4a3a08'; g.lineWidth = 1.5; g.stroke(); };
      star(29, 35, 8); star(50, 27, 10); star(71, 35, 8);
    }
    g.restore();
  }
  let lastWin = -1e9, lastPrize = -1e9;
  const icons = {}; function icon(kind) { if (!icons[kind]) { const c = document.createElement('canvas'); c.width = c.height = 128; coin(c.getContext('2d'), kind, 0, 0, 128); icons[kind] = c; } return icons[kind]; }
  return { get S() { return S; }, EACH, save, on: f => subs.push(f), coin, icon,
    load, honest, get news() { const n = news; news = null; return n; }, get sealed() { return !plain; },
    // a win. Not more than one in half a second, and not while the clock is being hurried. False: not paid
    earn(kind) { const n = VAULT.now(); if ((!DEV && GUARD.paused) || (kind !== 'o' && kind !== 'k') || (!DEV && n - lastWin < 500)) return false; lastWin = n; move(kind, EACH); if (kind === 'k') S.kills++; else S.downs++; save(); return true; },
    prize() { const n = VAULT.now(); if (GUARD.paused || n - lastPrize < 90000) return false; lastPrize = n; move('k', 25); save(); return true; },   // for winning a round
    pay(kind, n) { if (!(n > 0) || S[kind] < n) return false; move(kind, -n); save(); return true; },
    back(kind, n, cost) { move(kind, Math.max(0, Math.min(n, cost))); save(); },   // part of a price returned
    give(kind, n) { if (!OWNER.on) return; move(kind, Math.max(-S[kind], n)); save(); },   // the owner, to himself
    async gift(p, cert) { const q = await OWNER.open(cert); if (!q || q.n !== p.n) return false; for (const c of ['o', 'k']) if (q[c] > 0) move(c, Math.min(1e6, q[c] | 0)); S.certs.push(cert); save(); return true; },
    wipe() { const c = S.certs, f = S.friends, m = S.me; S = dress(FRESH()); S.certs = c; S.friends = f; S.me = m; save(); } };
})();
