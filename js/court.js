/* What comes with being the owner (owner.js): the floating crown and gold name, the way he arrives, and the powers his
   menu hands him. Also what everyone sees when a gift is opened. main.js drives it. */
function makeCourt(o) {   // o: { scene, camera, avatar, renderer, snd, eye(), vr(), changed() }
  const V3 = THREE.Vector3, SERIF = 'Georgia, "Times New Roman", serif', HL = o.avatar.HEAD_LAYER, lin = h => new THREE.Color(h).convertSRGBToLinear();

  /* ---------- the crown: turns slowly over his head. On the head's layer, so he sees it in a mirror or in third person ---------- */
  const crown = new THREE.Group(); o.scene.add(crown); crown.visible = false;
  {
    const { loft, turn, mesh } = KIT, gold = new THREE.MeshStandardMaterial({ color: lin(0xf0b445), metalness: 1, roughness: .2, emissive: lin(0x7a4a08), emissiveIntensity: .55, side: THREE.DoubleSide }), ruby = new THREE.MeshStandardMaterial({ color: lin(0xd01022), roughness: .08, emissive: lin(0xa00616), emissiveIntensity: 1.3 }), sap = new THREE.MeshStandardMaterial({ color: lin(0x2a6bff), roughness: .08, emissive: lin(0x1236b8), emissiveIntensity: 1.3 }), pearl = new THREE.MeshStandardMaterial({ color: lin(0xfff6e4), roughness: .25, emissive: lin(0x6a5a3a), emissiveIntensity: .6 });
    const N = 80, P = 8, wall = (r, k) => Array.from({ length: N + 1 }, (_, i) => { const a = i / N * 6.28318, u = Math.abs(((i / N * P) % 1) - .5) * 2, h = .03 + .05 * Math.pow(u, 1.6), out = 1 + .16 * (h / .08) * k; return [Math.cos(a) * r * (1 + (out - 1) * k), k ? h : 0, Math.sin(a) * r * (1 + (out - 1) * k)]; });
    const g = new THREE.BufferGeometry(), v = [], ix = [], A = wall(.074, 0), B = wall(.074, 1), n = N + 1; for (const r of [A, B]) for (const p of r) v.push(...p); for (let i = 0; i < N; i++) ix.push(i, i + n, i + 1, i + 1, i + n, i + n + 1); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); g.setIndex(ix); g.computeVertexNormals(); mesh(g, gold, crown);
    for (const [y, t] of [[0, .0062], [.024, .0036]]) { const q = mesh(new THREE.TorusGeometry(.0755, t, 8, 48), gold, crown, 0, y, 0); q.rotation.x = Math.PI / 2; }
    for (let i = 0; i < P; i++) { const a = i / P * 6.28318, b = a + Math.PI / P, x = .087; mesh(new THREE.SphereGeometry(.0072, 12, 9), pearl, crown, Math.cos(a) * x, .085, Math.sin(a) * x); const j = mesh(new THREE.OctahedronGeometry(.0095), i % 2 ? sap : ruby, crown, Math.cos(b) * .0775, .012, Math.sin(b) * .0775); j.scale.set(1, .8, 1); j.rotation.y = -b; }
    MONKEY.bake(crown);
  }
  // motes of gold drifting up round it
  const motes = (() => { const n = 26, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ size: .011, color: lin(0xffd468), transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.frustumCulled = false; o.scene.add(m); return { m, a: g.attributes.position, s: Array.from({ length: n }, (_, i) => [Math.random() * 6.28, .07 + Math.random() * .1, Math.random(), .25 + Math.random() * .4]) }; })();
  crown.traverse(q => q.layers.set(HL)); motes.m.layers.set(HL);

  /* ---------- arriving: a column of light, a ring running out over the ground, gold falling, and his name ---------- */
  const fade = (stops, w, h, dir) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), q = dir ? g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2) : g.createLinearGradient(0, 0, 0, h); for (const [k, s] of stops) q.addColorStop(k, s); g.fillStyle = q; g.fillRect(0, 0, w, h); return new THREE.CanvasTexture(c); };
  const glow = (map, color) => new THREE.MeshBasicMaterial({ map, color: lin(color), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const show = new THREE.Group(); show.visible = false; o.scene.add(show); const colT = fade([[0, 'rgba(255,255,255,0)'], [.5, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,1)']], 4, 128), cols = [[.34, 0xffc24a], [.62, 0xff9a20], [1, 0xc86a10]].map(([r, c]) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 7, 36, 1, true).translate(0, 3.5, 0), glow(colT, c)); show.add(m); return m; });
  const ringM = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), glow(fade([[0, 'rgba(255,255,255,0)'], [.62, 'rgba(255,255,255,0)'], [.86, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']], 256, 256, true), 0xffc24a)); ringM.position.y = .03; show.add(ringM); const ring2 = ringM.clone(); ring2.material = ringM.material.clone(); show.add(ring2);
  const RAIN = 220, rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RAIN * 3), 3)); const rain = new THREE.Points(rg, new THREE.PointsMaterial({ size: .026, color: lin(0xffcf5a), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); rain.frustumCulled = false; show.add(rain); const drops = Array.from({ length: RAIN }, () => [Math.random() * 6.28, .3 + Math.sqrt(Math.random()) * 2.4, 1.5 + Math.random() * 4.5, .7 + Math.random() * 1.3]);
  // the words: a card that hangs in front of you
  const card = document.createElement('canvas'); card.width = 1024; card.height = 420; const ct = new THREE.CanvasTexture(card); ct.encoding = THREE.sRGBEncoding; ct.generateMipmaps = false; ct.minFilter = THREE.LinearFilter; const words = new THREE.Mesh(new THREE.PlaneGeometry(1.05, .43), new THREE.MeshBasicMaterial({ map: ct, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); words.renderOrder = 30; words.visible = false; o.scene.add(words);
  // the crown again, flat, for names and cards: drawn 100 wide
  function sign(g, x, y, s) { g.save(); g.translate(x, y); g.scale(s / 100, s / 100); const q = g.createLinearGradient(0, 0, 0, 72); q.addColorStop(0, '#fff3b8'); q.addColorStop(.45, '#ffc93f'); q.addColorStop(1, '#a8650e'); g.beginPath(); g.moveTo(8, 70); g.lineTo(0, 20); g.lineTo(24, 42); g.lineTo(50, 4); g.lineTo(76, 42); g.lineTo(100, 20); g.lineTo(92, 70); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = '#2b1503'; g.stroke(); g.fillStyle = q; g.fill(); g.fillStyle = '#7a430a'; g.fillRect(8, 60, 84, 3); for (const [u, v, c] of [[50, 48, '#d3122a'], [25, 55, '#2f6bff'], [75, 55, '#2f6bff']]) { g.beginPath(); g.arc(u, v, 6, 0, 7); g.fillStyle = c; g.fill(); } for (const [u, v] of [[0, 18], [50, 3], [100, 18]]) { g.beginPath(); g.arc(u, v, 6.5, 0, 7); g.fillStyle = '#fff6d8'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#5b3307'; g.stroke(); } g.restore(); }
  const gold = (g, y0, y1) => { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, '#fff6c9'); q.addColorStop(.48, '#ffcf4a'); q.addColorStop(.52, '#e79a1c'); q.addColorStop(1, '#ffe38a'); return q; };
  const spell = (g, s, y, px, fill) => { let p = px; do { g.font = `700 ${p}px ${SERIF}`; p -= 4; } while (g.measureText(s).width > 960 && p > 20); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = px * .16; g.strokeStyle = 'rgba(28,12,2,.95)'; g.strokeText(s, 512, y); g.fillStyle = fill; g.fillText(s, 512, y); };
  let wt = 99, wlen = 0; function say(big, small, crownToo, len) { const g = card.getContext('2d'); g.clearRect(0, 0, 1024, 420); if (crownToo) sign(g, 437, 6, 150); spell(g, big, crownToo ? 220 : 170, 160, gold(g, crownToo ? 140 : 90, crownToo ? 300 : 250)); spell(g, small, crownToo ? 352 : 310, 62, '#fbeccb'); ct.needsUpdate = true; wt = 0; wlen = len || 4.4; }
  let st = 99; const at = new V3();
  function enter(where) { if (!where && !OWNER.on) return; st = 0; at.copy(where || o.avatar.P.head.position); say(OWNER.NAME.toUpperCase(), 'has entered', true); o.snd.arrive(); }

  /* ---------- gifts ---------- */
  const things = p => { const L = []; if (p.o) L.push(`${p.o} silver`); if (p.k) L.push(`${p.k} red`); const d = p.i && (ARMS.by[p.i] || ARSENAL.by[p.i] || WEAR.by[p.i]); if (d) L.push(d.name); return L; };
  async function open(p) {   // a signed gift: put it in your pockets. False if this one has been opened here before
    if (OWNER.seen(p.n)) { const S = BANK.S; if (p.i && !S.certs.includes(p.cert)) { S.certs.push(p.cert); hand(p.i); BANK.save(); } say('Already opened', 'this gift works once', false, 3.5); return false; }
    if (!await BANK.gift(p, p.cert)) return false; hand(p.i); BANK.save(); say('A gift from Ali', things(p).join('  ·  ') || 'his regards', true, 6); o.snd.win(4); return true;
  }
  function hand(id) { const S = BANK.S; if (!id) return; if (ARMS.by[id]) S.arms[id] = 1; else if (ARSENAL.by[id]) S.guns[id] = 1; else if (WEAR.by[id]) S.wear[id] = 1; }

  /* ---------- powers ---------- */
  function apply() {
    const c = OWNER.on ? BANK.S.cheat : { size: 1, dmg: 1, speed: 1, jump: 1 }; Object.assign(POW, { size: c.size, dmg: c.dmg, speed: c.speed, jump: c.jump, grav: c.moon ? .22 : 1, fly: !!c.fly, endless: !!c.endless, rapid: !!c.rapid, slow: !!c.slow }); if (c.fly) POW.grav = 0; o.changed();
  }
  function crownHim() { const S = BANK.S; for (const d of ARMS.LIST) if (d.tier === 5) S.arms[d.id] = 1; for (const d of ARSENAL.LIST) S.guns[d.id] = 1; BANK.save(); }

  const v = new V3(), q = new THREE.Quaternion(); let T = 0;
  function update(dt) {
    T += dt; const on = OWNER.on, K = POW.size, H = o.avatar.P.head; crown.visible = motes.m.visible = on;
    if (on) {
      const y = (BANK.S.on.hat ? .4 : .235) * K + Math.sin(T * 1.8) * .009 * K; crown.position.copy(H.position); crown.position.y += y; crown.rotation.set(Math.sin(T * 1.1) * .05, T * .8, .06); crown.scale.setScalar(K);
      motes.s.forEach((s, i) => { s[2] += dt * s[3]; if (s[2] > 1) { s[2] = 0; s[0] = Math.random() * 6.28; } const a = s[0] + T * .5; motes.a.setXYZ(i, crown.position.x + Math.cos(a) * s[1] * K, crown.position.y + (s[2] * .26 - .07) * K, crown.position.z + Math.sin(a) * s[1] * K); }); motes.a.needsUpdate = true; motes.m.material.size = .011 * K; motes.m.material.opacity = .6 + .3 * Math.sin(T * 5);
    }
    if (st < 5) {
      st += dt; show.visible = st < 5; const a = Math.min(1, st * 3.5) * Math.min(1, Math.max(0, (4.6 - st) / 1.8)); o.scene.worldToLocal(show.position.set(at.x, 0, at.z)); show.position.y = 0; cols.forEach((m, i) => { m.material.opacity = a * (o.third() ? 1 : .3) * [.3, .16, .08][i] * (.85 + .15 * Math.sin(st * 9 + i * 2)); m.scale.set(1 + .06 * Math.sin(st * 3 + i), 1, 1 + .06 * Math.sin(st * 3 + i)); });
      [ringM, ring2].forEach((m, i) => { const u = Math.max(0, Math.min(1, (st - .15 - i * .35) / 1.5)); m.scale.setScalar(.3 + 7 * (1 - Math.pow(1 - u, 3))); m.material.opacity = u > 0 ? .6 * (1 - u) : 0; });
      drops.forEach((d, i) => { let y = d[2] - st * d[3]; y = ((y % 5) + 5) % 5; const s = d[0] + st * .6; rg.attributes.position.setXYZ(i, Math.cos(s) * d[1], y, Math.sin(s) * d[1]); }); rg.attributes.position.needsUpdate = true; rain.material.opacity = a;
    }
    if (wt < wlen) { wt += dt; words.visible = wt < wlen; const vr = o.vr(), c = o.camera; c.getWorldPosition(v); c.getWorldQuaternion(q); const e = v.clone().add(new V3(0, .2, vr ? -1.5 : -1.35).multiplyScalar(vr ? K : 1).applyQuaternion(q)); if (wt <= dt * 1.5) { words.position.copy(e); words.quaternion.copy(q); } else { const k = vr ? Math.min(1, dt * 4) : 1; words.position.lerp(e, k); words.quaternion.slerp(q, k); } const inn = Math.min(1, wt * 2.6), z = 1 - Math.pow(1 - inn, 3); words.scale.setScalar((.7 + .3 * z) * (vr ? K : 1)); words.material.opacity = Math.min(inn, (wlen - wt) * 1.6); }
  }
  return { crown, sign, gold, enter, say, open, hand, things, apply, crownHim, update, words, get arriving() { return st < 5; } };
}
