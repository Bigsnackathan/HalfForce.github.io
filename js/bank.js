/* What you own and how you like it: the two coins, weapons, clothes, name, colours and settings. Kept in this browser.
   The coins have no names anywhere in the game: a silver one with a fellow seeing stars (you laid someone out) and a
   blood-red one with a skull (you finished them). Each is +5. */
const BANK = (() => {
  const KEY = 'halfforce.save.1', EACH = 5;
  const FRESH = () => ({
    o: 0, k: 0, arms: { longsword: 1 }, arm: 'longsword', carry: 'right', sidearm: true, guns: {}, gun: null, cheat: { size: 1, dmg: 1, speed: 1, jump: 1, moon: false, fly: false, endless: false, rapid: false, slow: false }, wear: {}, on: { hat: null, face: null, neck: null, back: null },
    name: 'Gambo', fur: 0, cloth: 0, downs: 0, kills: 0,
    set: { vol: 8, blood: 1, slow: true, turn: 0, buzz: true, shade: true, tag: true, fresh: 0 },
  });
  let S = FRESH(); const subs = [];
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j) S = Object.assign(FRESH(), j, { on: Object.assign(FRESH().on, j.on), set: Object.assign(FRESH().set, j.set), cheat: Object.assign(FRESH().cheat, j.cheat) }); } catch (e) {}
  let t = 0; const write = () => { t = 0; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
  const save = () => { if (!t) t = setTimeout(write, 200); for (const f of subs) f(S); };
  addEventListener('pagehide', () => { if (t) write(); });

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
  const icons = {}; function icon(kind) { if (!icons[kind]) { const c = document.createElement('canvas'); c.width = c.height = 128; coin(c.getContext('2d'), kind, 0, 0, 128); icons[kind] = c; } return icons[kind]; }
  return { get S() { return S; }, EACH, save, on: f => subs.push(f), coin, icon,
    earn(kind) { S[kind] += EACH; if (kind === 'k') S.kills++; else S.downs++; save(); },
    pay(kind, n) { if (S[kind] < n) return false; S[kind] -= n; save(); return true; },
    give(kind, n) { S[kind] += n; save(); }, wipe() { S = FRESH(); save(); } };
})();
