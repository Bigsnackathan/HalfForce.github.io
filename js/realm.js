/* What ties the fighting to the spending: who has been beaten and how, the coins for it, the way between the yard and
   the market, and what happens at the counters. main.js drives it. */
function makeRealm(o) {   // o: { scene, camera, rig, renderer, market, bank, dummy, rip, avatar, sword, gun, props, wardrobe, sun, sunDir, yard, P, ape, snd, buzz, vr(), started(), menu, reset(), gate }
  const V3 = THREE.Vector3, B = o.bank, S = () => B.S, M = o.market, SERIF = 'Georgia, "Times New Roman", serif';
  let level = 'yard';

  /* ---------- kills and knock-outs ----------
     One reward for each opponent. Head or body cut, shot through the head, run through and gone down, or bled out: the
     skull. Put on the floor by fists, shoves, thrown things or anything blunt and still breathing a moment later: the
     stars. */
  let life = null; const fresh = () => ({ mk: o.dummy.mk, dead: false, hurt: 0, down: 0, paid: 0, t: 0 });
  function note(ev) { if (!life) return; if (ev.cut) { if (/^(head|torso)/.test(ev.cut)) life.dead = true; else life.hurt += .5; } else if (ev.shot) { if (ev.head) life.dead = true; else life.hurt += .25; } else if (ev.stab) life.hurt += /^(head|torso)/.test(ev.stab) ? .5 : .15; else if (ev.wound && ev.kind === 'slash') life.hurt += Math.min(.3, ev.gain * 1.6); }
  function torn(ev) { if (life && ev.kind === 'tear') { if (/^(head|neck|body|waist)/.test(ev.join || '')) life.dead = true; else life.hurt += .5; } }
  function judge(dt) {
    if (!life || life.mk !== o.dummy.mk) life = fresh(); if (!o.started() || level !== 'yard' || o.party().live) return; const L = life; if (L.paid) { L.t += dt; const f = S().set.fresh; if (f && L.t > f) o.reset(); return; }
    if (o.dummy.blood >= 1) L.dead = true; if (o.dummy.mode !== 'stand') { L.down += dt; if (L.hurt >= .4 && L.down > 1.1) L.dead = true; }
    const kind = L.dead ? 'k' : L.down > 1.3 ? 'o' : null; if (!kind) return; if (!B.earn(kind)) return; L.paid = 1; L.t = 0; const t = o.dummy.pieces.find(p => p.name === 'head') || o.dummy.pieces[0]; pop(kind, B.EACH, t ? t.obj.position : o.dummy.HOME); o.snd.coin(kind); o.buzz(.7, 90);
  }

  /* ---------- floating words ---------- */
  const card = (w, h, W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); m.renderOrder = 8; m.visible = false; o.scene.add(m); return { m, g: c.getContext('2d'), t, W, H }; };
  const pops = [0, 1, 2].map(() => Object.assign(card(.34, .15, 340, 150), { life: 9, p: new V3() }));
  function pop(kind, n, at) { const q = pops.sort((a, b) => b.life - a.life)[0], g = q.g; g.clearRect(0, 0, q.W, q.H); B.coin(g, kind, 14, 10, 130); g.font = `700 104px ${SERIF}`; g.textBaseline = 'middle'; g.lineWidth = 14; g.strokeStyle = '#1a0d06'; g.lineJoin = 'round'; const s = (n > 0 ? '+' : '') + n; g.strokeText(s, 158, 80); g.fillStyle = kind === 'k' ? '#ffb3a4' : '#f4f7fa'; g.fillText(s, 158, 80); q.t.needsUpdate = true; q.life = 0; q.p.copy(at); q.p.y = Math.max(.5, at.y) + .25; q.m.visible = true; }
  const plq = card(.46, .23, 640, 320); let plKey = '';
  const line = (g, s, x, y, px, c, al, w) => { g.font = `${w || 700} ${px}px ${SERIF}`; g.textAlign = al || 'center'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, x, y); };
  function plaque(key, draw) { if (key === plKey) return; plKey = key; const g = plq.g; g.clearRect(0, 0, plq.W, plq.H); g.fillStyle = 'rgba(38,22,11,.94)'; g.strokeStyle = '#d9a83c'; g.lineWidth = 6; g.beginPath(); g.rect(6, 6, plq.W - 12, plq.H - 12); g.fill(); g.stroke(); draw(g); plq.t.needsUpdate = true; }
  // your name over your head, for the third-person view
  const tag = card(.5, .16, 512, 164); tag.m.layers.set(4); let tagName = null;

  /* ---------- the counters ---------- */
  const gate = { kind: 'gate', to: 'market', pos: o.gate.clone(), r: .7, top: o.gate.clone().setY(1.55) }; let hot = null, prize = null, tried = null, deny = 0;
  const spots = () => level === 'yard' ? [gate] : prize ? [prize].concat(M.spots.filter(s => s.kind !== 'crate')) : M.job ? M.spots.filter(s => s.kind !== 'crate') : M.spots;
  const how = () => o.vr() ? 'Squeeze' : o.touch() ? 'USE' : 'E';
  function label(s) {
    const st = S(), key = [s.kind, s.i, s.id, s.to, st.o, st.k, st.on.hat, st.on.face, st.on.neck, st.on.back, o.vr(), prize && prize.key, deny > 0].join();
    plaque(key, g => {
      const W = plq.W; if (s.kind === 'gate') { line(g, s.to === 'market' ? 'The Market' : 'The Yard', W / 2, 120, 68, '#f3e2b8'); line(g, how() + ' to go through', W / 2, 215, 38, '#d9b77a', 'center', 400); return; }
      if (s.kind === 'crate') { const c = ARMS.CRATES[s.i], poor = st[c.coin] < c.cost; line(g, c.name, W / 2, 54, 50, '#f3e2b8'); B.coin(g, c.coin, 178, 88, 76); line(g, String(c.cost), 268, 129, 60, deny > 0 ? '#ff6a55' : '#f3e2b8', 'left'); line(g, poor ? `you have ${st[c.coin]}` : how() + ' to open', 372, 131, 35, poor ? '#ff9a82' : '#d9b77a', 'left', 400); const L = c.odds.map((p, t) => [p, t]).filter(q => q[0]); L.forEach(([p, t], i) => { const x = W / 2 + (i - (L.length - 1) / 2) * 150; line(g, ARMS.TIERS[t].name, x, 212, 27, ARMS.TIERS[t].c); line(g, p + '%', x, 256, 36, '#f3e2b8'); }); return; }
      if (s.kind === 'prize') { const d = s.d, T = ARMS.TIERS[d.tier]; line(g, d.name, W / 2, 62, d.name.length > 17 ? 46 : 54, T.c); line(g, `${T.name} · ${d.edge ? 'cuts ' + d.cut.toFixed(1) : 'blunt, hits ' + d.hit.toFixed(1)}`, W / 2, 128, 34, '#f3e2b8', 'center', 400); if (s.back) { B.coin(g, s.coin, 150, 166, 64); line(g, `+${s.back}  you had one`, 228, 200, 34, '#d9b77a', 'left', 400); } line(g, how() + ' to carry it', W / 2, s.back ? 268 : 224, 38, '#d9b77a', 'center', 400); return; }
      const d = WEAR.by[s.id], own = st.wear[s.id], on = st.on[d.slot] === s.id; line(g, d.name, W / 2, 76, 56, '#f3e2b8'); if (own) line(g, `${how()} to ${on ? 'take it off' : 'put it on'}`, W / 2, 200, 40, '#d9b77a', 'center', 400); else { B.coin(g, d.coin, 172, 132, 84); line(g, String(d.cost), 270, 178, 66, deny > 0 ? '#ff6a55' : '#f3e2b8', 'left'); line(g, st[d.coin] < d.cost ? `you have ${st[d.coin]}` : how() + ' to buy', 372, 180, 36, st[d.coin] < d.cost ? '#ff9a82' : '#d9b77a', 'left', 400); line(g, 'you have it on now: see the mirror', W / 2, 270, 27, '#b99a68', 'center', 400); }
    });
  }
  const no = () => { deny = .7; o.snd.no(); };
  function use(s) {
    s = s || hot; if (!s) return false; const st = S();
    if (s.kind === 'gate') { travel(s.to); return true; }
    if (s.kind === 'crate') {
      if (M.job) return true; const c = ARMS.CRATES[s.i]; if (!B.pay(c.coin, c.cost)) { no(); return true; } const d = ARMS.roll(c), had = !!st.arms[d.id], back = had ? Math.max(5, Math.round(c.cost * .4 / 5) * 5) : 0;
      if (had) B.back(c.coin, back, c.cost); else st.arms[d.id] = 1; B.save();   // (yours from this moment, whatever happens to the page)
      o.snd.lid(); o.buzz(.8, 80); M.open(s.i, d, (k, u) => { if (k === 'tick') o.snd.tick(u); else { o.snd.win(d.tier); o.buzz(1, 200); const z = M.crates[s.i].z; prize = { kind: 'prize', d, back, coin: c.coin, key: Math.random(), t: 0, pos: new V3(-2.95, .9, z).add(M.O), r: .4, top: new V3(-2.62, .53, z).add(M.O) }; } }); return true;
    }
    if (s.kind === 'prize') { st.arm = s.d.id; B.save(); arm(); o.snd.take(); endPrize(); return true; }
    const d = WEAR.by[s.id]; if (!st.wear[s.id]) { if (!B.pay(d.coin, d.cost)) { no(); return true; } st.wear[s.id] = 1; st.on[d.slot] = s.id; o.snd.coin(d.coin); M.keepers[1].nod = 1.5; } else st.on[d.slot] = st.on[d.slot] === s.id ? null : s.id; o.snd.take(); B.save(); tried = null; dress(); return true;
  }
  function endPrize() { prize = null; M.closeJob(); }
  function dress() { o.wardrobe.dress(S().on, tried); o.wardrobe.dye(S().fur, S().cloth); }
  function arm() { const d = ARMS.by[S().arm] || ARMS.by.longsword; if (o.sword.equip(d, S().carry)) o.armed(); }

  /* ---------- the way there and back ---------- */
  const fade = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0x0a0604, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); fade.position.z = -.12; fade.renderOrder = 99; fade.visible = false; fade.frustumCulled = false; o.camera.add(fade); let trip = null;
  function travel(to, now) { if (trip || to === level) return; if (now) { arrive(to); return; } trip = { to, t: 0, there: false }; o.snd.door(); }
  function show() { const y = level === 'yard'; for (const q of o.yard) q.visible = y; M.G.visible = !y; for (const p of o.dummy.pieces) p.obj.visible = y; o.dummy.mk.root.visible = y; const c = y ? new V3() : M.O; o.sun.target.position.copy(c); o.sun.position.copy(c).addScaledVector(o.sunDir, 45); o.sun.target.updateMatrixWorld(); }
  function arrive(to) {
    if (o.dummy.mode !== 'stand' && level === 'yard' && !o.party().live) o.reset(); o.props.release(0); o.props.release(1); o.sword.recall(); if (o.gun.S.where === 'loose') o.gun.reset(); endPrize(); hot = null; level = to; show(); const at = to === 'yard' ? o.gate.clone().setZ(o.gate.z - 1.1) : M.SPAWN, yaw = 0, h = document.getElementById('hud'); if (h) h.textContent = to === 'yard' ? 'THE YARD' : 'THE MARKET';
    put(at, yaw); o.menu.redraw();
  }
  // set the player down somewhere, with what he's holding
  function put(at, yaw) {
    const from = o.sword.body.position, d = new V3();
    if (o.vr()) { const e = o.camera.getWorldPosition(new V3()), f = new THREE.Euler().setFromQuaternion(o.camera.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y, a = yaw - f; o.rig.position.sub(e).applyAxisAngle(new V3(0, 1, 0), a).add(e); o.rig.rotation.y += a; d.set(at.x - e.x, 0, at.z - e.z); o.rig.position.add(d); o.rig.position.y += Math.max(0, .75 - (e.y)); o.rig.updateMatrixWorld(true); o.ape.reset(o.rig); }
    else { d.set(at.x - o.P.pos.x, 0, at.z - o.P.pos.z); o.P.pos.set(at.x, 0, at.z); o.P.vy = 0; o.P.yaw = yaw; o.P.pitch = 0; }
    if (o.sword.S.state === 'held') { from.x += d.x; from.z += d.z; for (const b of o.sword.S.blade) b.add(d); }
  }

  /* each frame. hands (VR): [{ pos, press }] or null for the screen's own way of looking */
  const v = new V3(), q = new THREE.Quaternion(), e = new V3();
  function update(dt, eye, hands, blocked) {
    const big = Math.max(1, POW.size); judge(dt); e.copy(eye); deny = Math.max(0, deny - dt);
    if (trip) { trip.t += dt; const k = trip.t; fade.visible = true; fade.material.opacity = Math.min(1, k < .45 ? k / .4 : 1 - (k - .6) / .45); if (k > .42 && !trip.there) { trip.there = true; arrive(trip.to); } if (k > 1.05) { trip = null; fade.visible = false; } }
    if (level === 'market') M.update(dt, eye); if (prize && (prize.t += dt) > 12) endPrize();
    let best = null, bd = 1e9; if (!trip && !blocked && o.started()) for (const s of spots()) {
      if (hands) { for (const h of hands) if (h) { const d = h.pos.distanceTo(s.pos) / s.r / big; if (d < 1 && d < bd) { bd = d; best = s; best.by = h; } } }
      else { v.copy(s.pos).sub(eye); const l = v.length(); if (l > (s.kind === 'gate' ? 2.4 : 2.1) * big) continue; const a = v.divideScalar(l).angleTo(q3(o.camera)); if (a < Math.atan(s.r * .85 / l) + .03 && a < bd) { bd = a; best = s; } } }
    if (best !== hot) { hot = best; const w = hot && hot.kind === 'wear' && !S().wear[hot.id] ? { [WEAR.by[hot.id].slot]: hot.id } : null; if (JSON.stringify(w) !== JSON.stringify(tried)) { tried = w; dress(); } if (hot && hands) o.buzz(.15, 12); }
    if (hot && hands && hot.by && hot.by.press) use(hot);
    const face = (c, p, k) => { c.m.position.copy(p); v.copy(e).sub(p); c.m.quaternion.setFromEuler(new THREE.Euler(Math.max(-.6, Math.min(.6, -Math.atan2(v.y, Math.hypot(v.x, v.z)))), Math.atan2(v.x, v.z), 0, 'YXZ')); c.m.scale.setScalar(k); };
    const lab = hot || prize; plq.m.visible = !!lab && !trip; if (plq.m.visible) { label(lab); const d = e.distanceTo(lab.top); face(plq, lab.top, Math.max(.7, Math.min(1.7, d * .95))); }
    for (const c of pops) if (c.life < 1.9) { c.life += dt; c.m.visible = c.life < 1.9; v.copy(c.p); v.y += .42 * (1 - Math.pow(1 - Math.min(1, c.life / 1.1), 3)); const p = v.clone(), d = e.distanceTo(p); face(c, p, Math.min(1, c.life * 7) * Math.max(.9, d * .75)); c.m.material.opacity = Math.min(1, (1.9 - c.life) * 2.2); }
    { const s = S(), on = s.set.tag; tag.m.visible = on && !o.court().arriving; if (on) { const king = OWNER.on; if (tagName !== s.name + king) { tagName = s.name + king; const g = tag.g; g.clearRect(0, 0, 512, 164); g.font = `700 ${king ? 78 : 62}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = king ? 15 : 12; g.lineJoin = 'round'; g.strokeStyle = king ? '#2b1503' : '#1a0d06'; if (king) o.court().sign(g, 211, 4, 90); const y = king ? 120 : 112; g.strokeText(s.name, 256, y); g.fillStyle = king ? o.court().gold(g, 84, 156) : '#f7e9c6'; g.fillText(s.name, 256, y); tag.t.needsUpdate = true; } const H = o.avatar.P.head.position; e.copy(o.camera.getWorldPosition(v)); const K = POW.size; face(tag, v.copy(H).setY(H.y + ((s.on.hat ? (OWNER.on ? .59 : .52) : .32) + (OWNER.on ? .13 : .02)) * K).clone(), (OWNER.on ? 1.15 : 1) * K); } }
  }
  const q3 = c => { c.getWorldQuaternion(q); return new V3(0, 0, -1).applyQuaternion(q); };
  dress(); arm();
  return { update, put, note, torn, use, travel, arm, dress, show, spots, get level() { return level; }, get hot() { return hot; }, get life() { return life; }, get prize() { return prize; }, get trip() { return trip; }, pop, tag, plq };
}
