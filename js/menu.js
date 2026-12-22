/* The menu: pages drawn on a canvas. In VR it hangs over the watch on your left wrist (the left menu button, or a tap
   on the watch, opens it) and you point at it with your right hand and pull the trigger, or poke it with a finger. On a
   screen the same canvas opens over the game (M or Tab) and takes the mouse. */
function makeMenu(o) {   // o: { scene, avatar, renderer, act(what, value), state() }
  const V3 = THREE.Vector3, W = 1024, H = 760, B = BANK, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  let open = false, page = 'arms', hits = [], hover = -1, dirty = true, scroll = 0, typing = null, ask = 0, sub = 'pow', gift = { o: 100, k: 100, n: 0 }, link = '', linkSay = ''; const SERIF = 'Georgia, "Times New Roman", serif';
  const TABS = [['arms', 'Arms'], ['wear', 'Clothes'], ['you', 'You'], ['set', 'Settings'], ['go', 'Travel']];
  const tabs = () => OWNER.on ? TABS.concat([['crown', 'Ali']]) : TABS;
  const text = (s, x, y, px, c, al, w) => { g.font = `${w || 700} ${px}px ${SERIF}`; g.textAlign = al || 'left'; g.textBaseline = 'middle'; g.fillStyle = c || '#3a2412'; g.fillText(s, x, y); };
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  // a button; on: it's the chosen one
  function btn(x, y, w, h, label, act, on, opt) {
    opt = opt || {}; const i = hits.length, hot = i === hover; hits.push({ x, y, w, h, act }); rr(x, y, w, h, opt.r || 10); g.fillStyle = opt.fill || (on ? '#8e1f18' : hot ? '#d9bd86' : '#e6d0a0'); g.fill(); g.lineWidth = hot ? 5 : 3; g.strokeStyle = hot ? '#b3261e' : on ? '#4c0f0b' : '#8a6a3c'; g.stroke();
    if (label) text(label, x + w / 2, y + h / 2 + 2, opt.px || 28, on ? '#fbeccb' : '#3a2412', 'center'); return hot;
  }
  let paper = null; function sheet() {
    if (!paper) { paper = document.createElement('canvas'); paper.width = W; paper.height = H; const p = paper.getContext('2d'); p.fillStyle = '#2b190d'; p.fillRect(0, 0, W, H); p.fillStyle = '#5b3a1e'; p.fillRect(8, 8, W - 16, H - 16); for (let i = 0; i < 160; i++) { p.fillStyle = `rgba(15,8,2,${Math.random() * .2})`; p.fillRect(8, 8 + Math.random() * (H - 16), W - 16, 1 + Math.random() * 2); } p.fillStyle = '#efdfb8'; p.fillRect(26, 100, W - 52, H - 126); for (let i = 0; i < 900; i++) { p.fillStyle = `rgba(120,80,30,${Math.random() * .06})`; const r = Math.random() * 26; p.fillRect(26 + Math.random() * (W - 80), 100 + Math.random() * (H - 156), r, r * .5); } const e = p.createRadialGradient(W / 2, H / 2 + 40, 250, W / 2, H / 2 + 40, 640); e.addColorStop(0, 'rgba(90,50,10,0)'); e.addColorStop(1, 'rgba(90,50,10,.38)'); p.fillStyle = e; p.fillRect(26, 100, W - 52, H - 126); p.fillStyle = '#d9a83c'; for (const [x, y] of [[20, 20], [W - 20, 20], [20, H - 20], [W - 20, H - 20]]) { p.beginPath(); p.arc(x, y, 8, 0, 7); p.fill(); } }
    g.drawImage(paper, 0, 0);
  }
  /* little pictures of weapons and clothes, taken once each with the game's own renderer */
  const pics = {}, want = []; let rt = null, ps = null, pc = null;
  const pic = (kind, id, x, y, s) => { const k = kind + id; if (pics[k]) g.drawImage(pics[k], x, y, s, s); else if (!want.some(w => w.k === k)) want.push({ k, kind, id }); };
  function shoot() {
    const w = want.shift(); if (!w) return; const S = 160, R = o.renderer; if (!rt) { rt = new THREE.WebGLRenderTarget(S, S, { encoding: THREE.sRGBEncoding }); ps = new THREE.Scene(); ps.environment = o.scene.environment; const l = new THREE.DirectionalLight(0xffffff, 1.5); l.position.set(1, 2, 3); ps.add(l); pc = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 10); }
    const m = w.kind === 'a' ? ARMS.model(w.id) : w.kind === 'g' ? ARSENAL.model(w.id) : WEAR.model(w.id), box = new THREE.Box3(); if (w.kind === 'a') m.rotation.set(0, .3, -.75); else if (w.kind === 'g') m.rotation.set(.12, -Math.PI / 2 + .25, 0, 'YXZ'); else m.rotation.y = w.id === 'cape' || w.id === 'shield' ? .3 : Math.PI + .35; ps.add(m); m.updateMatrixWorld(true); m.traverse(q => { if (q.isMesh && q.visible) box.expandByObject(q); }); const c = box.getCenter(new V3()), z = box.getSize(new V3()), k = Math.max(z.x, z.y) * .54; Object.assign(pc, { left: -k, right: k, top: k, bottom: -k }); pc.position.set(c.x, c.y, c.z + 3); pc.updateProjectionMatrix();
    const pt = R.getRenderTarget(), xr = R.xr.enabled, col = new THREE.Color(), al = R.getClearAlpha(); R.getClearColor(col); R.xr.enabled = false; R.setClearColor(0, 0); R.setRenderTarget(rt); R.clear(); R.render(ps, pc); const buf = new Uint8Array(S * S * 4); R.readRenderTargetPixels(rt, 0, 0, S, S, buf); R.setRenderTarget(pt); R.xr.enabled = xr; R.setClearColor(col, al); ps.remove(m); m.traverse(q => { if (q.isMesh) q.geometry.dispose(); });
    const t = document.createElement('canvas'); t.width = t.height = S; const q = t.getContext('2d'), im = q.createImageData(S, S); for (let y = 0; y < S; y++) im.data.set(buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4); q.putImageData(im, 0, 0); pics[w.k] = t; dirty = true;
  }

  const purse = (x, y) => { B.coin(g, 'o', x, y, 62); text(String(B.S.o), x + 72, y + 33, 38, '#f3e2b8'); B.coin(g, 'k', x + 172, y, 62); text(String(B.S.k), x + 244, y + 33, 38, '#f3e2b8'); };
  const PAGES = {
    arms() {
      const S = B.S, L = ARMS.LIST.filter(d => S.arms[d.id]).sort((a, b) => b.tier - a.tier), per = 10, n = Math.max(1, Math.ceil(L.length / per)); scroll = Math.min(scroll, n - 1);
      L.slice(scroll * per, scroll * per + per).forEach((d, i) => { const x = 46 + (i % 5) * 188, y = 118 + (i / 5 | 0) * 204, on = S.arm === d.id, T = ARMS.TIERS[d.tier]; btn(x, y, 178, 194, '', () => o.act('arm', d.id), on, { fill: on ? '#7c1b15' : null }); g.fillStyle = T.c; g.fillRect(x + 8, y + 8, 162, 6); pic('a', d.id, x + 31, y + 18, 116); g.font = `700 19px ${SERIF}`; const w = d.name.split(' '), two = g.measureText(d.name).width > 164; text(two ? w.slice(0, -1).join(' ') : d.name, x + 89, y + (two ? 143 : 152), 19, on ? '#fbeccb' : '#3a2412', 'center'); if (two) text(w[w.length - 1], x + 89, y + 164, 19, on ? '#fbeccb' : '#3a2412', 'center'); if (!two) text(d.edge ? `cut ${d.cut.toFixed(1)}` : `blow ${d.hit.toFixed(1)}`, x + 89, y + 174, 16, on ? '#e9c9a0' : '#7a5a30', 'center', 400); });
      if (n > 1) { btn(796, 536, 84, 54, '‹', () => { scroll = (scroll + n - 1) % n; }, false, { px: 40 }); btn(894, 536, 84, 54, '›', () => { scroll = (scroll + 1) % n; }, false, { px: 40 }); }
      text('Carry it', 52, 566, 26); [['right', 'Right shoulder'], ['left', 'Left shoulder'], ['hip', 'At the hip']].forEach(([k, l], i) => btn(180 + i * 204, 536, 194, 58, l, () => o.act('carry', k), S.carry === k, { px: 23 }));
      text('Pistol', 52, 648, 26); btn(180, 618, 194, 58, 'On my belt', () => o.act('sidearm', true), S.sidearm, { px: 23 }); btn(384, 618, 194, 58, 'Leave it', () => o.act('sidearm', false), !S.sidearm, { px: 23 }); const G = [null].concat(ARSENAL.LIST.filter(d => S.guns[d.id]).map(d => d.id)); if (G.length > 1) { const d = ARSENAL.by[S.gun]; btn(592, 618, 386, 58, d ? d.name : 'HF-9', () => o.act('gun', G[(G.indexOf(S.gun) + 1) % G.length]), !!d, { px: 24 }); text('tap to change guns', 785, 694, 17, '#7a5a30', 'center', 400); } else text('Blades earn the skull, blunt arms and fists the stars.', 600, 648, 18, '#7a5a30', 'left', 400);
    },
    wear() {
      const S = B.S; WEAR.SLOTS.forEach((sl, r) => { const L = WEAR.LIST.filter(d => d.slot === sl), y = 116 + r * 150; text(WEAR.SLOTN[sl], 50, y + 68, 30); L.forEach((d, i) => { const x = 146 + i * 140, own = S.wear[d.id], on = S.on[sl] === d.id; btn(x, y, 130, 140, '', () => o.act('wear', d.id), on); g.globalAlpha = own ? 1 : .35; pic('w', d.id, x + 18, y + 8, 94); g.globalAlpha = 1; if (own) text(on ? 'worn' : 'wear', x + 65, y + 121, 20, on ? '#fbeccb' : '#7a5a30', 'center'); else { B.coin(g, d.coin, x + 28, y + 104, 30); text(String(d.cost), x + 66, y + 121, 23, '#3a2412'); } }); });
    },
    you() {
      const S = B.S; text('Name', 52, 150, 30); rr(180, 118, 500, 64, 8); g.fillStyle = '#fbf2d8'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#8a6a3c'; g.stroke(); text(S.name, 200, 152, 36, OWNER.on ? '#a8690c' : null); btn(700, 118, 180, 64, 'Change', () => rename());
      text('Fur', 52, 262, 30); WEAR.FURS.forEach(([n, c], i) => { const x = 180 + (i % 5) * 156, y = 212 + (i / 5 | 0) * 104; btn(x, y, 146, 94, '', () => o.act('fur', i), S.fur === i); rr(x + 12, y + 12, 122, 46, 6); g.fillStyle = c || '#4f9a2a'; g.fill(); text(n, x + 73, y + 75, 20, S.fur === i ? '#fbeccb' : '#3a2412', 'center'); });
      text('Cloth', 52, 484, 30); WEAR.CLOTHS.forEach(([n, c], i) => { const x = 180 + (i % 4) * 195, y = 434 + (i / 4 | 0) * 104; btn(x, y, 185, 94, '', () => o.act('cloth', i), S.cloth === i); rr(x + 12, y + 12, 161, 46, 6); g.fillStyle = c || '#dccba4'; g.fill(); text(n, x + 92, y + 75, 20, S.cloth === i ? '#fbeccb' : '#3a2412', 'center'); });
      B.coin(g, 'o', 180, 654, 44); text(`${S.downs}`, 232, 678, 26); B.coin(g, 'k', 330, 654, 44); text(`${S.kills}`, 382, 678, 26); text('to your name', 450, 678, 22, '#7a5a30', 'left', 400);
    },
    set() {
      const s = B.S.set, row = (i, l) => { const y = 114 + i * 60; text(l, 52, y + 27, 26); return y; }, pick = (i, l, k, L) => { const y = row(i, l), w = Math.min(190, 620 / L.length); L.forEach(([v, n], j) => btn(340 + j * (w + 8), y, w, 54, n, () => o.act('set', [k, v]), s[k] === v, { px: 22 })); };
      { const y = row(0, 'Display name'); rr(340, y, 420, 52, 8); g.fillStyle = '#fbf2d8'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#8a6a3c'; g.stroke(); text(B.S.name, 358, y + 28, 30, OWNER.on ? '#a8690c' : null); btn(772, y, 198, 52, 'Change', () => rename(), false, { px: 24 }); }
      { const y = row(1, 'Sound'); btn(340, y, 64, 54, '−', () => o.act('set', ['vol', Math.max(0, s.vol - 1)]), false, { px: 36 }); for (let i = 0; i < 10; i++) { rr(416 + i * 38, y + 8, 30, 38, 4); g.fillStyle = i < s.vol ? '#8e1f18' : '#cdb380'; g.fill(); } btn(806, y, 64, 54, '+', () => o.act('set', ['vol', Math.min(10, s.vol + 1)]), false, { px: 36 }); }
      pick(2, 'Blood', 'blood', [[1, 'Buckets'], [.4, 'Some'], [.12, 'A little']]); pick(3, 'Slow motion', 'slow', [[true, 'On'], [false, 'Off']]); pick(4, 'Turning (VR)', 'turn', [[0, 'Snap 30°'], [1, 'Snap 45°'], [2, 'Smooth']]); pick(5, 'Buzz in the hands', 'buzz', [[true, 'On'], [false, 'Off']]); pick(6, 'Shadows', 'shade', [[true, 'On'], [false, 'Off (faster)']]); pick(7, 'Name over my head', 'tag', [[true, 'Show'], [false, 'Hide']]); pick(8, 'A fresh opponent', 'fresh', [[0, 'At the bell'], [5, 'After 5 s'], [15, 'After 15 s']]);
      { const y = row(9, 'My height (VR)'); btn(340, y, 190, 54, 'Measure again', () => o.act('height'), false, { px: 22 }); btn(720, y, 250, 54, ask ? 'Sure? All of it?' : 'Start over from nothing', () => { if (ask) { ask = 0; o.act('wipe'); } else { ask = 1; setTimeout(() => { ask = 0; dirty = true; }, 4000); } }, !!ask, { px: 20 }); }
    },
    go() {
      const at = o.state().level; [['yard', 'The Yard', 'Lay someone out.'], ['market', 'The Market', 'Spend what it earned you.']].forEach(([k, n, d], i) => { const x = 60 + i * 460, here = at === k; btn(x, 130, 440, 400, '', () => { if (!here) { o.act('go', k); } }, false); drawPlace(k, x + 14, 144, 412, 260); text(n, x + 220, 446, 40, null, 'center'); text(here ? 'You are here' : d, x + 220, 494, 24, '#7a5a30', 'center', 400); });
      btn(60, 560, 440, 70, 'Ring the bell: a fresh opponent', () => o.act('ring'), false, { px: 25 }); btn(520, 560, 440, 70, 'Tidy myself up', () => o.act('clean'), false, { px: 25 });
    },
  };
  /* ---------- the owner's page ---------- */
  PAGES.crown = () => {
    if (!OWNER.on) { page = 'you'; return PAGES.you(); } const S = B.S, c = S.cheat, set = (k, v) => () => o.act('cheat', [k, v]);
    [['pow', 'Powers'], ['arms', 'Arsenal'], ['give', 'Riches'], ['gift', 'Gifts'], ['foe', 'Opponent']].forEach(([k, l], i) => btn(46 + i * 187, 112, 180, 52, l, () => { sub = k; hover = -1; }, sub === k, { px: 24 }));
    if (sub === 'pow') {
      const mult = (i, l, k, L) => { const y = 180 + i * 72; text(l, 52, y + 30, 28); const w = 700 / L.length; L.forEach((v, j) => btn(270 + j * w, y, w - 8, 60, '×' + v, set(k, v), c[k] === v, { px: 25 })); };
      mult(0, 'My size', 'size', [.4, .7, 1, 1.5, 2, 3, 5]); mult(1, 'Damage', 'dmg', [1, 2, 5, 10, 50]); mult(2, 'Speed', 'speed', [1, 1.5, 2, 3, 5]); mult(3, 'Jump', 'jump', [1, 1.5, 2, 3, 5]);
      [['fly', 'Fly'], ['moon', 'Moon gravity'], ['slow', 'Slow the world'], ['endless', 'Endless ammo'], ['rapid', 'Rapid fire']].forEach(([k, l], i) => btn(52 + (i % 3) * 308, 480 + (i / 3 | 0) * 78, 298, 66, l, set(k, !c[k]), !!c[k], { px: 26 })); btn(668, 558, 298, 66, 'All back to normal', () => o.act('cheat', null), false, { px: 24 });
      text('Flying: Space up, Z down. In VR the left stick goes where you look.', 512, 670, 21, '#7a5a30', 'center', 400);
    } else if (sub === 'arms') {
      text('Guns', 52, 198, 26); ARSENAL.LIST.forEach((d, i) => { const x = 46 + i * 234, on = S.gun === d.id && S.sidearm; btn(x, 218, 226, 206, '', () => o.act('gun', on ? null : d.id), on, { fill: on ? '#7c1b15' : null }); if (d.pistol) { text('HF-9', x + 113, 292, 52, on ? '#ffd86a' : '#a8690c', 'center'); } else pic('g', d.id, x + 43, 224, 140); text(d.name, x + 113, 374, 23, on ? '#fbeccb' : '#3a2412', 'center'); text(d.note, x + 113, 402, 16, on ? '#e9c9a0' : '#7a5a30', 'center', 400); });
      text('Blades', 52, 456, 26); ARMS.LIST.filter(d => d.tier === 5).forEach((d, i) => { const x = 46 + i * 234, on = S.arm === d.id; btn(x, 476, 226, 206, '', () => o.act('arm', d.id), on, { fill: on ? '#7c1b15' : null }); pic('a', d.id, x + 43, 482, 140); text(d.name, x + 113, 638, 24, on ? '#fbeccb' : '#3a2412', 'center'); text(d.edge ? `cut ${d.cut.toFixed(1)}` : `blow ${d.hit.toFixed(1)}`, x + 113, 664, 17, on ? '#e9c9a0' : '#7a5a30', 'center', 400); });
    } else if (sub === 'give') {
      ['o', 'k'].forEach((k, r) => { const y = 190 + r * 130; B.coin(g, k, 60, y, 96); text(String(S[k]), 176, y + 50, 46); [100, 1000, 10000].forEach((n, i) => btn(380 + i * 200, y + 12, 190, 74, '+' + n, () => o.act('coins', [k, n]), false, { px: 30 })); });
      btn(60, 470, 440, 90, 'Every weapon', () => o.act('all', 'arms'), false, { px: 30 }); btn(520, 470, 440, 90, 'Every piece of clothing', () => o.act('all', 'wear'), false, { px: 30 }); btn(60, 580, 440, 60, 'Empty my purse', () => o.act('coins', null), false, { px: 24 }); btn(520, 580, 440, 60, 'Make my entrance again', () => o.act('enter'), false, { px: 24 }); btn(60, 652, 900, 60, ask ? 'Sure? You will need the code again.' : 'Lock Ali on this device', () => { if (ask) { ask = 0; o.act('lock'); } else { ask = 1; setTimeout(() => { ask = 0; dirty = true; }, 4000); } }, !!ask, { px: 24 });
    } else if (sub === 'foe') {
      [['fresh', 'A fresh one'], ['down', 'Knock him out'], ['launch', 'Launch him'], ['head', 'Off with his head'], ['half', 'Cut him in half'], ['bits', 'To pieces']].forEach(([k, l], i) => btn(60 + (i % 2) * 460, 200 + (i / 2 | 0) * 130, 440, 112, l, () => o.act('foe', k), false, { px: 34 })); text(o.state().level === 'yard' ? 'Close the menu and watch.' : 'He is in the yard.', 512, 640, 24, '#7a5a30', 'center', 400);
    } else {
      const items = giftables(), it = items[gift.n % items.length], fix = () => { link = ''; }; text('Put in the box:', 52, 210, 28);
      ['o', 'k'].forEach((k, i) => { const x = 60 + i * 460; B.coin(g, k, x, 238, 78); text(String(gift[k]), x + 96, 280, 42); [[-100, '−'], [100, '+'], [1000, '++']].forEach(([n, l], j) => btn(x + 214 + j * 76, 244, 68, 66, l, () => { gift[k] = Math.max(0, Math.min(1e5, gift[k] + n)); fix(); }, false, { px: 34 })); });
      btn(60, 340, 84, 128, '‹', () => { gift.n = (gift.n + items.length - 1) % items.length; fix(); }, false, { px: 52 }); btn(876, 340, 84, 128, '›', () => { gift.n = (gift.n + 1) % items.length; fix(); }, false, { px: 52 }); rr(156, 340, 708, 128, 10); g.fillStyle = '#fbf2d8'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#8a6a3c'; g.stroke(); if (it) { if (it.pic) pic(it.pic, it.id, 176, 346, 116); text(it.name, 320, 392, 36); text(it.what, 320, 432, 21, '#7a5a30', 'left', 400); } else text('no item, coins only', 510, 404, 28, '#7a5a30', 'center', 400);
      btn(60, 490, 900, 84, link ? 'Copy the link again' : 'Wrap it: make a gift link', () => { if (link) { copy(); return; } const p = {}; if (gift.o) p.o = gift.o; if (gift.k) p.k = gift.k; if (it) p.i = it.id; if (!Object.keys(p).length) { linkSay = 'The box is empty.'; return; } linkSay = 'Sealing it…'; OWNER.gift(p).then(u => { link = u || ''; copy(); dirty = true; }); }, !!link, { px: 32 });
      text(linkSay || 'Send the link to anyone. When they open it, it is theirs.', 510, 610, 25, '#3a2412', 'center'); text('Each link opens once on each device, for everyone you send it to.', 510, 646, 20, '#7a5a30', 'center', 400);
    }
  };
  const giftables = () => [null].concat(ARSENAL.LIST.map(d => ({ id: d.id, name: d.name, what: 'gun: ' + d.note, pic: d.pistol ? null : 'g' })), ARMS.LIST.filter(d => !d.start).slice().reverse().map(d => ({ id: d.id, name: d.name, what: ARMS.TIERS[d.tier].name.toLowerCase() + ' weapon', pic: 'a' })), WEAR.LIST.map(d => ({ id: d.id, name: d.name, what: 'to wear', pic: 'w' })));
  async function copy() { let ok = false; try { await navigator.clipboard.writeText(link); ok = true; } catch (e) { const t = document.createElement('textarea'); t.value = link; document.body.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch (e2) {} t.remove(); } linkSay = ok ? 'Copied. Paste it to someone.' : 'Could not copy it here. Try from the 2D page.'; dirty = true; }

  const HOME = 'bigsnackathan.github.io';
  /* ---------- typing: your name, or the owner's code ---------- */
  function rename() { typing = { kind: 'name', buf: '', say: '' }; hover = -1; dirty = true; }
  function pad() {
    const code = typing.kind === 'code', shown = code ? typing.buf.replace(/[^A-Z0-9]/gi, '').replace(/(.{4})(?=.)/g, '$1-').toUpperCase() : typing.buf; text(code ? 'Owner’s code' : 'New name', 52, 146, 28); rr(240, 114, 470, 64, 8); g.fillStyle = '#fbf2d8'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#8a6a3c'; g.stroke(); if (!shown && !code) text(B.S.name, 260, 148, 34, 'rgba(58,36,18,.3)'); text(shown + '|', 260, 148, code ? 32 : 36);
    btn(722, 114, 128, 64, typing.busy ? '…' : 'Done', () => done(), true, { px: 28 }); btn(858, 114, 116, 64, 'Cancel', () => { typing = null; }, false, { px: 24 }); text(typing.say || (code ? `Only ever type it at ${HOME}` : 'Up to 14 letters.'), 512, 202, 22, typing.say ? '#a3231c' : '#7a5a30', 'center', typing.say ? 700 : 400);
    ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL-', "ZXCVBNM'/*"].forEach((row, r) => [...row].forEach((c, i) => btn(58 + i * 91, 226 + r * 98, 82, 88, c, () => type(c), false, { px: 38 }))); btn(58, 618, 610, 88, 'space', () => type(' '), false, { px: 26 }); btn(676, 618, 292, 88, 'delete', () => type('Backspace'), false, { px: 26 });
  }
  function type(c) {
    const t = typing; if (!t || t.busy) return; t.say = ''; if (c === 'Backspace') t.buf = t.buf.slice(0, -1); else if (c === 'Enter') return done(); else if (c === 'Escape') { typing = null; dirty = true; return; }
    else if (t.kind === 'code') { if (/^[A-Za-z0-9]$/.test(c) && t.buf.length < 24) t.buf += c.toUpperCase(); } else if (/^[A-Za-z0-9 '\-\/*]$/.test(c) && t.buf.length < 14) t.buf += t.buf.length && !/[ \-*\/]$/.test(t.buf) ? c.toLowerCase() : c.toUpperCase(); dirty = true;
  }
  function done() {
    const t = typing; if (!t || t.busy) return; dirty = true;
    if (t.kind === 'code') { t.busy = true; t.say = 'Trying it…'; OWNER.unlock(t.buf).then(r => { t.busy = false; if (r === 'ok') { typing = null; B.S.name = OWNER.NAME; B.save(); o.act('crowned'); } else { t.buf = ''; t.say = r.startsWith('wait') ? `Too many tries. Wait ${r.slice(5)} seconds.` : r === 'framed' ? 'Not inside another page. Open the game itself.' : r === 'wrong' ? 'That is not the code.' : 'This browser can’t check it: open the https page.'; o.act('no'); } dirty = true; }); return; }
    const s = t.buf.trim(); if (!s) { typing = null; return; }
    if (OWNER.isCall(s)) { if (OWNER.has) { typing = null; B.S.name = OWNER.NAME; B.save(); o.act('crowned'); } else typing = { kind: 'code', buf: '', say: '' }; return; }
    if (OWNER.reserved(s)) { t.say = 'That name belongs to someone.'; o.act('no'); return; } B.S.name = s; typing = null; B.save(); o.act('named');
  }
  addEventListener('paste', e => { if (!open || !typing) return; for (const c of (e.clipboardData.getData('text') || '').slice(0, 40)) type(c); });
  function drawPlace(k, x, y, w, h) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#5f93cf'); s.addColorStop(1, '#cfe0ea'); g.fillStyle = s; g.fillRect(0, 0, w, h);
    if (k === 'yard') { g.fillStyle = '#b8ad98'; g.fillRect(0, 90, w, 100); g.fillStyle = '#3a2a1c'; g.fillRect(0, 66, w, 34); for (let i = 0; i < 9; i++) { g.fillStyle = ['#a3231c', '#dba62c', '#2f4f86', '#eadfc4'][i % 4]; g.fillRect(20 + i * 44, 82, 22, 42); } g.fillStyle = '#9c8a6c'; g.fillRect(0, 190, w, 90); g.fillStyle = '#5a4128'; g.fillRect(0, 168, w, 9); for (let i = 0; i < 8; i++) g.fillRect(i * 58 + 6, 158, 10, 56); g.fillStyle = '#eadfc4'; g.beginPath(); g.ellipse(206, 196, 26, 34, 0, 0, 7); g.fill(); g.beginPath(); g.arc(206, 148, 20, 0, 7); g.fill(); }
    else { for (let i = 0; i < 4; i++) { const a = i * 112 - 12; g.fillStyle = ['#e6d3ac', '#d9b48c', '#cfd0bd', '#d8c08a'][i]; g.fillRect(a, 90, 108, 120); g.fillStyle = '#54483c'; g.beginPath(); g.moveTo(a - 8, 92); g.lineTo(a + 54, 34); g.lineTo(a + 116, 92); g.fill(); g.fillStyle = '#4a3018'; for (const q of [0, 50, 102]) g.fillRect(a + q, 90, 7, 120); g.fillRect(a, 134, 108, 7); g.fillStyle = '#ffc45e'; g.fillRect(a + 18, 100, 22, 28); g.fillRect(a + 68, 100, 22, 28); } g.fillStyle = '#8d8069'; g.fillRect(0, 210, w, 60); for (const [u, c] of [[20, '#a3231c'], [250, '#2f4f86']]) { for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? '#eadfc4' : c; g.fillRect(u + i * 20, 150, 20, 26); } g.fillStyle = '#4a3018'; g.fillRect(u + 4, 196, 132, 32); } }
    g.restore();
  }
  function draw() { hits = []; sheet(); const L = tabs(), w = 655 / L.length; L.forEach(([k, l], i) => btn(26 + i * w, 22, w - 6, 62, l, () => { page = k; typing = null; hover = -1; }, page === k, { px: L.length > 5 ? 21 : 25, fill: k === 'crown' && page !== k ? '#ffcf4a' : null })); purse(690, 22); dirty = false; if (typing) pad(); else PAGES[page](); }
  const find = (x, y) => { for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i]; if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return i; } return -1; };
  const point = (x, y) => { const h = x === null ? -1 : find(x, y); if (h !== hover) { hover = h; dirty = true; if (h >= 0) o.act('tick'); } return h >= 0; };
  const press = () => { const h = hits[hover]; if (!h) return false; o.act('click'); h.act(); dirty = true; return true; };

  /* ---------- on a screen ---------- */
  cv.id = 'menu'; cv.className = 'gone'; document.body.appendChild(cv);
  const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  cv.addEventListener('pointermove', e => point(...pt(e))); cv.addEventListener('pointerdown', e => { e.stopPropagation(); point(...pt(e)); press(); }); cv.addEventListener('mousedown', e => e.stopPropagation());
  addEventListener('keydown', e => { if (!open || !typing) return; if (e.ctrlKey || e.metaKey) { e.stopImmediatePropagation(); return; } if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Escape') { type(e.key); e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  /* ---------- on the wrist ---------- */
  const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const PW = .4, PH = PW * H / W, panel = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false })); panel.visible = false; panel.renderOrder = 5; o.scene.add(panel);
  const ray = new THREE.Mesh(new THREE.CylinderGeometry(.0012, .0012, 1, 6).translate(0, .5, 0), new THREE.MeshBasicMaterial({ color: 0xffe3a0, transparent: true, opacity: .75, toneMapped: false, fog: false })); ray.visible = false; o.scene.add(ray); const dot = new THREE.Mesh(new THREE.SphereGeometry(.005, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false })); dot.visible = false; o.scene.add(dot);
  for (const [m, k] of [[panel, 20], [ray, 21], [dot, 22]]) { m.renderOrder = k; m.material.depthTest = m.material.depthWrite = false; m.material.transparent = true; }   // (always readable, even with someone standing in it)
  // the watch: a leather strap, a brass case, and a face that shows both purses
  const watch = new THREE.Group(); o.scene.add(watch); const face = document.createElement('canvas'); face.width = face.height = 256; const ft = new THREE.CanvasTexture(face); ft.encoding = THREE.sRGBEncoding;
  { const { mesh, turn, loft } = KIT, A = ARMS.T, st = loft([-.013, -.012, .012, .013].map((z, i) => Array.from({ length: 24 }, (_, k) => { const a = k / 24 * 6.2832, q = i % 3 ? .0025 : 0; return [Math.cos(a) * (.0312 + q), Math.sin(a) * (.0302 + q), z]; })), { caps: false, tile: .1 }); mesh(st, A.leather, watch); const cs = turn([[.001, 0], [.03, 0], [.034, .003], [.034, .01], [.031, .013], [.0285, .0135], [.0285, .0115]], 28); mesh(cs, A.brass, watch, 0, .0285, 0).scale.setScalar(.8); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .785; mesh(new THREE.SphereGeometry(.0026, 8, 6), A.gold, watch, Math.cos(a) * .026, .039, Math.sin(a) * .026); } MONKEY.bake(watch);
    const d = new THREE.Mesh(new THREE.CircleGeometry(.0229, 32), new THREE.MeshBasicMaterial({ map: ft, toneMapped: false })); d.rotation.set(-Math.PI / 2, 0, Math.PI / 2); d.position.y = .0382; watch.add(d); }
  function drawFace() { const q = face.getContext('2d'); q.fillStyle = '#f2e4bf'; q.fillRect(0, 0, 256, 256); q.strokeStyle = '#6b4a22'; q.lineWidth = 6; q.beginPath(); q.arc(128, 128, 120, 0, 7); q.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; q.lineWidth = i % 3 ? 3 : 7; q.beginPath(); q.moveTo(128 + Math.cos(a) * 104, 128 + Math.sin(a) * 104); q.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118); q.stroke(); } B.coin(q, 'o', 46, 54, 66); B.coin(q, 'k', 46, 134, 66); q.font = `700 50px ${SERIF}`; q.textBaseline = 'middle'; q.fillStyle = '#2c190a'; q.fillText(String(B.S.o), 122, 90); q.fillText(String(B.S.k), 122, 170); ft.needsUpdate = true; }
  drawFace(); B.on(() => { drawFace(); dirty = true; });

  const v = new V3(), n = new V3(), q = new THREE.Quaternion(), mt = new THREE.Matrix4(), up = new V3(0, 1, 0), wp = new V3(); let tapped = false, trigWas = false, poked = false;
  function set(on) { if (open === on) return; open = on; typing = null; hover = -1; dirty = true; const vr = o.state().vr; cv.classList.toggle('gone', !on || vr); panel.visible = on && vr; if (!panel.visible) ray.visible = dot.visible = false; else place(1); o.act(on ? 'opened' : 'closed'); }
  // over the wrist, facing you
  function place(k) { const e = o.state().eye; v.copy(watch.position).add(n.set(0, .2 * POW.size, 0)); n.copy(e).sub(v).setY(0).normalize(); v.addScaledVector(n, -.03 * POW.size); panel.position.lerp(v, k); mt.lookAt(e, panel.position, up); q.setFromRotationMatrix(mt); panel.quaternion.slerp(q, k); }
  /* each frame. hand: the right hand in VR { pos, dir, trig } or null. True while it's pointing at the panel. */
  function update(dt, hand) {
    const HD = o.avatar.P.handL; const K = POW.size; watch.scale.setScalar(K); panel.scale.setScalar(K); ray.scale.x = ray.scale.z = dot.scale.x = K; dot.scale.setScalar(K); watch.position.set(0, .001, .041).multiplyScalar(K).applyQuaternion(HD.quaternion).add(HD.position); watch.quaternion.copy(HD.quaternion);
    if (want.length && open) shoot(); const vr = o.state().vr; if (open && panel.visible !== vr) { panel.visible = vr; cv.classList.toggle('gone', vr); } let on = false;
    if (vr && hand) {
      const near = hand.pos.distanceTo(wp.set(0, .04 * K, 0).applyQuaternion(watch.quaternion).add(watch.position)) < .075 * K; if (near && !tapped) { o.act('tap'); set(!open); } tapped = near || (tapped && hand.pos.distanceTo(wp) < .13 * K);
      if (open) {
        place(Math.min(1, dt * 9)); panel.updateMatrixWorld(true); n.set(0, 0, 1).applyQuaternion(panel.quaternion); const d = hand.dir, a = -d.dot(n), h = v.copy(hand.pos).sub(panel.position).dot(n) / K; ray.visible = dot.visible = false;
        if (h > -.03 && h < 1.2) { const close = h < .09, t = close ? 0 : a > .05 ? h / a * K : -1; if (t >= 0) { v.copy(hand.pos).addScaledVector(d, t); if (close) v.addScaledVector(n, -h * K); const l = panel.worldToLocal(wp.copy(v)), x = (l.x / PW + .5) * W, y = (.5 - l.y / PH) * H; if (x > 0 && x < W && y > 0 && y < H) { on = true; point(x, y); dot.visible = true; dot.position.copy(v); if (!close) { ray.visible = true; ray.position.copy(hand.pos); ray.scale.y = t; ray.quaternion.setFromUnitVectors(up, d); } } } }
        if (!on) point(null); const trig = hand.trig > .55, poke = on && h < .022; if ((trig && !trigWas) || (poke && !poked)) press(); poked = poke || (poked && h < .05); trigWas = trig;
      }
    }
    if (dirty && open) { draw(); tex.needsUpdate = true; } return on;
  }
  return { update, set, get open() { return open; }, toggle: () => set(!open), page: (p, s) => { page = p; if (s) sub = s; dirty = true; }, get typing() { return typing; }, get link() { return link; }, get says() { return linkSay; }, watch, panel, canvas: cv, draw, get hits() { return hits; }, redraw: () => { dirty = true; }, press: (x, y) => { draw(); point(x, y); return press(); }, shoot, get want() { return want; } };
}
