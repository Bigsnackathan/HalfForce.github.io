/* Pulling the head off. One hand on the head, the other on the body, and pull: the neck tears at the collar and its
   flesh draws out like melted cheese, thick ropes that thin as they stretch, sag, and snap one after another, while the
   spine slides up out of the body, still fixed to the skull, wrapped in meat. Once it's all out it hangs from the head.
   Ropes, rags and spine are chains of points (position-based, a few hundred in all) between the two bodies; they pull
   back on the head while they last. dummy.js does the tearing (tearHead), this draws and moves what comes out. */
function makeRip(scene, phys, dummy, props, out) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, rnd = (a, b) => a + Math.random() * (b - a);
  const N = 9, SIDES = 6, ROPES = 24, RAGS = 14, VERT = 13, SP = .034, LEN = VERT * SP, TUBES = ROPES + RAGS + 2;
  const g = new THREE.Group(); g.visible = false; scene.add(g);
  /* ---------- drawing: every rope in one mesh, the vertebrae as instances ---------- */
  const ROW = Math.max(N, VERT + 1), nv = TUBES * ROW * SIDES, P = new Float32Array(nv * 3), NR = new Float32Array(nv * 3), COL = new Float32Array(nv * 3), idx = [];
  for (let t = 0; t < TUBES; t++) for (let i = 0; i < ROW - 1; i++) for (let k = 0; k < SIDES; k++) { const a = (t * ROW + i) * SIDES + k, b = (t * ROW + i) * SIDES + (k + 1) % SIDES; idx.push(a, b, b + SIDES, a, b + SIDES, a + SIDES); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('normal', new THREE.BufferAttribute(NR, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(COL, 3)); geo.setIndex(idx);
  const wet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .24, envMapIntensity: .8, side: THREE.DoubleSide });
  const ropes = new THREE.Mesh(geo, wet); ropes.frustumCulled = false; ropes.castShadow = ropes.receiveShadow = true; g.add(ropes);
  const spineMesh = new THREE.InstancedMesh(vertebra(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, envMapIntensity: .7 }), VERT); spineMesh.frustumCulled = false; spineMesh.castShadow = spineMesh.receiveShadow = true; g.add(spineMesh);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(.019, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x120001, roughness: .3 })); g.add(hole);
  // one vertebra: the round body in front, the arch and its spines behind, meat clinging in the hollows
  function vertebra() {
    const parts = [], bone = [.62, .43, .27], meat = [.3, .018, .014], K = KIT;
    const add = (q, c, f) => { q = q.index ? q.toNonIndexed() : q; if (f) f(q); q.computeVertexNormals(); parts.push([q, c]); };
    add(K.turn([[.0118, -.0125], [.0145, -.0105], [.0122, -.003], [.0122, .003], [.0145, .0105], [.0118, .0125]], 10), bone);
    add(K.turn([[.012, -.0045], [.0132, 0], [.012, .0045]], 8), meat, q => q.translate(0, -.017, 0));
    const spur = (r, l) => K.turn([[r, 0], [r * .7, l * .5], [r * .95, l * .9], [r * .3, l]], 6);
    add(spur(.0058, .031), bone, q => { q.rotateX(Math.PI / 2 + .45); q.translate(0, -.001, .009); });
    for (const s of [-1, 1]) add(spur(.0048, .021), bone, q => { q.rotateZ(-s * 1.35); q.translate(s * .008, .001, .009); });
    for (const [x, y, z, r] of [[.009, -.004, .012, .0075], [-.0095, .002, .011, .007], [.003, .006, -.011, .0062], [-.006, -.007, -.009, .0068], [.001, -.01, .017, .0058]]) add(new THREE.IcosahedronGeometry(r, 1), meat, q => { q.scale(1.1, 1.35, .9); q.translate(x, y, z); });
    let n = 0; for (const [q] of parts) n += q.attributes.position.count; const p = new Float32Array(n * 3), m = new Float32Array(n * 3), c = new Float32Array(n * 3); let o = 0;
    for (const [q, k] of parts) { p.set(q.attributes.position.array, o * 3); m.set(q.attributes.normal.array, o * 3); for (let i = 0; i < q.attributes.position.count; i++) { const h = Math.sin(p[(o + i) * 3] * 900 + p[(o + i) * 3 + 1] * 700 + p[(o + i) * 3 + 2] * 800) * .5 + .5, w = k === bone ? .25 + .6 * h * h : 0, d = .8 + .4 * h; for (let a = 0; a < 3; a++) c[(o + i) * 3 + a] = (k[a] * (1 - w) + meat[a] * 1.3 * w) * d; } o += q.attributes.position.count; }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.BufferAttribute(m, 3)); G.setAttribute('color', new THREE.BufferAttribute(c, 3)); return G;
  }
  const paint = (t, c, dark) => { for (let i = 0; i < ROW * SIDES; i++) { const k = (t * ROW * SIDES + i) * 3, s = rnd(.75, 1.2) * (dark ? .7 : 1); COL[k] = c[0] * s; COL[k + 1] = c[1] * s; COL[k + 2] = c[2] * s; } };
  const TINTS = [[.36, .02, .016], [.42, .03, .022], [.3, .012, .012], [.5, .07, .05], [.24, .008, .01], [.55, .2, .13], [.6, .36, .15]];
  const t0 = new V3(), t1 = new V3(), t2 = new V3(), t3 = new V3(), ref = new V3();
  // skin row t of the mesh round the points p[0..n), radius r(i)
  function tube(t, p, n, r) {
    for (let i = 0; i < ROW; i++) {
      const j = Math.min(i, n - 1), a = p[Math.max(0, j - 1)], b = p[Math.min(n - 1, j + 1)], R = i < n ? r(i) : 0; t0.copy(b).sub(a); if (t0.lengthSq() < 1e-10) t0.set(0, 1, 0); t0.normalize();
      ref.set(1, 0, 0); if (Math.abs(t0.x) > .8) ref.set(0, 0, 1); t1.crossVectors(t0, ref).normalize(); t2.crossVectors(t0, t1);
      for (let k = 0; k < SIDES; k++) { const an = k / SIDES * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), o = ((t * ROW + i) * SIDES + k) * 3, nx = t1.x * c + t2.x * s, ny = t1.y * c + t2.y * s, nz = t1.z * c + t2.z * s; P[o] = p[j].x + nx * R; P[o + 1] = p[j].y + ny * R; P[o + 2] = p[j].z + nz * R; NR[o] = nx; NR[o + 1] = ny; NR[o + 2] = nz; }
    }
  }
  /* ---------- state ---------- */
  let S = null, pair = null;
  const at = (l, o, v) => v.copy(l).applyQuaternion(o.quaternion).add(o.position);
  const piece = (n, was) => dummy.pieces.includes(was) ? was : dummy.pieces.find(p => p.name === n) || null;
  function clear() { S = null; pair = null; g.visible = false; }
  function begin() {
    const T = dummy.tearHead(); if (!T) return false;
    S = Object.assign(T, { ropes: [], rags: [], e: .004, inside: true, t: 0, tick: 0, drip: 0, tug: 0 }); g.visible = true;
    const c = T.centre, mk = (a, b, r, brk) => { const p = [], q = [], A = at(a, T.torso.obj, new V3()), B = at(b, T.head.obj, new V3()); for (let i = 0; i < N; i++) { p.push(A.clone().lerp(B, i / (N - 1))); q.push(p[i].clone()); } return { a, b, p, q, r, brk, rest: .015, cut: -1, back: 1, slack: Math.random() < .35 ? rnd(1.03, 1.13) : rnd(.95, 1.01) }; };
    const toHead = l => at(l, T.torso.obj, new V3()).sub(T.head.obj.position).applyQuaternion(T.head.obj.quaternion.clone().invert());
    for (let i = 0; i < ROPES; i++) {   // most round the rim, touching, so at first they are one sleeve of flesh; a few inside
      const rim = i < 16, an = (i + rnd(-.25, .25)) / 16 * Math.PI * 2, k = rim ? .86 : rnd(.1, .6), a = new V3(c.x + Math.cos(an) * T.rx * k, c.y - .004, c.z + Math.sin(an) * T.rz * k), b = a.clone(); b.x += rnd(-.012, .012); b.z += rnd(-.012, .012); b.y += .006;
      S.ropes.push(mk(a, toHead(b), rim ? rnd(.0135, .019) : rnd(.009, .015), Math.pow(Math.random(), 1.15) * .42 + .17)); paint(i, TINTS[(Math.random() * TINTS.length) | 0]);
    }
    for (let i = 0; i < 16; i++) if (i % 4 !== 3) S.ropes[i].mate = S.ropes[i % 4 === 1 ? i - 1 : i + 1 - (i % 4 === 2 ? 2 : 0)];   // clumps of three
    S.pin = toHead(new V3(c.x, c.y + .004, T.spineZ)); S.root = new V3(c.x, c.y, T.spineZ);
    const top = at(S.pin, T.head.obj, new V3()); S.v = Array.from({ length: VERT + 1 }, () => top.clone()); S.vq = S.v.map(p => p.clone());
    for (let i = 0; i < RAGS; i++) { const p = Array.from({ length: N }, () => top.clone()); S.rags.push({ i: 1 + (Math.random() * (VERT - 1)) | 0, x: rnd(-1, 1), z: rnd(-.6, 1), len: rnd(.03, .115), r: rnd(.003, .0068), p, q: p.map(k => k.clone()), on: false }); paint(ROPES + i, TINTS[(Math.random() * TINTS.length) | 0]); }
    paint(TUBES - 2, TINTS[0], true); paint(TUBES - 1, TINTS[5]); geo.attributes.color.needsUpdate = true;
    out({ kind: 'tear', pos: top }); return true;
  }
  // one step of a chain: fall, drag, keep off the ground
  const G = 9.81;
  function fall(p, q, i, dt, drag) { const x = p[i], w = q[i]; const vx = (x.x - w.x) * drag, vy = (x.y - w.y) * drag, vz = (x.z - w.z) * drag; w.copy(x); x.x += vx; x.y += vy - G * dt * dt; x.z += vz; if (x.y < .008) { x.y = .008; w.x = x.x - vx * .3; w.z = x.z - vz * .3; } }
  // hold two points at most (or exactly) d apart; wa, wb: how freely each moves
  function link(a, b, d, wa, wb, exact) { t3.copy(b).sub(a); const l = t3.length(); if (l < 1e-6 || (!exact && l <= d) || wa + wb === 0) return; t3.multiplyScalar((l - d) / l / (wa + wb)); a.addScaledVector(t3, wa); b.addScaledVector(t3, -wb); }
  const A = new V3(), B = new V3(), R0 = new V3();
  const d0 = (a, b) => a.distanceTo(b), B0 = new V3();
  function move(dt) {
    const H = S.head.obj, T = S.torso && S.torso.obj; at(S.pin, H, B); B0.copy(B); if (T) at(S.root, T, R0); const D = T ? R0.distanceTo(B) : 9;
    // the spine: what has come out hangs between the skull and the stump, the rest is still in the body
    if (S.inside) { S.e = Math.max(S.e, D); if (S.e > LEN - .02 || !T) { S.inside = false; S.e = LEN; out({ kind: 'out', pos: S.v[VERT].clone(), head: S.head, torso: S.torso, root: T && R0.clone() }); } const n = Math.floor(S.e / SP); if (n > S.tick) { S.tick = n; out({ kind: 'pop', pos: T ? R0.clone() : B.clone() }); } }
    const v = S.v, free = S.inside ? Math.min(VERT, Math.floor(S.e / SP)) : VERT; v[0].copy(B); S.vq[0].copy(B);
    for (let i = 1; i <= VERT; i++) if (i <= free) fall(v, S.vq, i, dt, .985); else { const d = i * SP - S.e; at(t1.set(S.root.x, S.root.y - d, S.root.z + Math.min(.045, d * .14)), T, v[i]); S.vq[i].copy(v[i]); }
    for (let k = 0; k < 10; k++) { for (let i = 1; i <= VERT; i++) link(v[i - 1], v[i], SP, i === 1 ? 0 : i - 1 <= free ? 1 : 0, i <= free ? 1 : 0, true); for (let i = 2; i <= free; i++) { t3.copy(v[i]).sub(v[i - 2]); const l = t3.length(), m = SP * 1.82; if (l > 1e-6 && l < m) { t3.multiplyScalar((m - l) / l * .35); v[i].add(t3); if (i > 2) v[i - 2].sub(t3); } } v[0].copy(B); }
    // the ropes
    let whole = 0; const pull = Math.max(0, D);
    for (const r of S.ropes) {
      if (T) at(r.a, T, A); at(r.b, H, B); const p = r.p, q = r.q;
      if (r.cut < 0) { const d = T ? A.distanceTo(B) : 9; r.rest = Math.max(r.rest, d * r.slack); if (d > r.brk) { r.cut = 2 + (Math.random() * (N - 4)) | 0; r.half = Math.min(.16, r.rest * .5) / (N / 2); out({ kind: 'snap', pos: p[r.cut].clone(), r: r.r }); } else whole++; }
      if (r.cut >= 0) r.back += (.62 - r.back) * Math.min(1, dt * 7);                       // a snapped end springs back and hangs
      const seg = r.cut < 0 ? r.rest / (N - 1) : r.half * r.back;
      if (T || r.cut < 0) { p[0].copy(A); q[0].copy(A); } p[N - 1].copy(B); q[N - 1].copy(B);
      for (let i = 1; i < N - 1; i++) fall(p, q, i, dt, .96);
      // like cheese, the stretched middle necks in toward the core, and neighbours stick together and part again at the ends
      if (r.cut < 0 && T) { const m = r.mate, k0 = Math.min(1, d0(A, B) * 7); for (let i = 2; i < N - 2; i++) { const u = i / (N - 1), w = Math.sin(Math.PI * u) * k0; t2.copy(R0).lerp(B0, u); t2.z -= .02; p[i].x += (t2.x - p[i].x) * .05 * w; p[i].z += (t2.z - p[i].z) * .05 * w; if (m && m.cut < 0) p[i].lerp(m.p[i], .22 * w); } }
      for (let k = 0; k < 5; k++) for (let i = 1; i < N; i++) if (i - 1 !== r.cut) link(p[i - 1], p[i], seg, i === 1 ? 0 : 1, i === N - 1 ? 0 : 1);
    }
    S.whole = whole; S.D = D;
    // rags of meat on the spine
    for (const r of S.rags) {
      const on = r.i <= free; if (!on) { for (const k of r.p) k.copy(v[r.i]); for (const k of r.q) k.copy(v[r.i]); r.on = false; continue; } r.on = true;
      t1.set(r.x * .012, 0, r.z * .012).applyQuaternion(H.quaternion).add(v[r.i]); r.p[0].copy(t1); r.q[0].copy(t1); for (let i = 1; i < N; i++) fall(r.p, r.q, i, dt, .96); for (let k = 0; k < 4; k++) for (let i = 1; i < N; i++) link(r.p[i - 1], r.p[i], r.len / (N - 1), i === 1 ? 0 : 1, 1);
    }
    // blood runs down it all and drops off the low points
    S.t += dt; S.drip -= dt * (1 + Math.min(4, 40 * Math.abs(D - (S.was || D)))); S.was = D;
    if (S.drip < 0 && S.t < 14) { S.drip = rnd(.02, .07) * (1 + S.t * .4); const r = S.ropes[(Math.random() * ROPES) | 0], low = Math.random() < .5 ? r.p[2 + (Math.random() * (N - 4)) | 0] : v[1 + (Math.random() * Math.max(1, free)) | 0]; out({ kind: 'drip', pos: low.clone() }); }
  }
  const mt = new THREE.Matrix4(), ex = new V3(), ey = new V3(), ez = new V3(), sc = new V3();
  function draw() {
    S.ropes.forEach((r, t) => {
      const thin = Math.sqrt(.075 / (.075 + (r.cut < 0 ? r.rest : r.half * r.back * N))), gone = r.cut >= 0 && !S.torso;
      tube(t, r.p, N, i => {
        const u = i / (N - 1), e = Math.min(u, 1 - u), foot = 1 + .9 * Math.exp(-e / .1); let k = thin * (.55 + .45 * Math.pow(Math.abs(2 * u - 1), 1.6)) * foot + (1 - thin) * .12;
        if (r.cut >= 0) { const near = i <= r.cut ? r.cut - i : i - r.cut - 1; k *= near === 0 ? 0 : near === 1 ? 1.35 : 1; if (gone && i <= r.cut) k = 0; }
        return r.r * k; });
    });
    S.rags.forEach((r, k) => tube(ROPES + k, r.p, N, i => r.on ? r.r * (1.2 - .7 * i / (N - 1)) * (i === N - 2 ? 1.5 : i === N - 1 ? 0 : 1) : 0));
    // the meat on the front of the spine, and the cord behind
    const back = ez.set(0, 0, 1).applyQuaternion(S.head.obj.quaternion).clone(), out1 = i => i * SP <= S.e + .004;
    for (const [t, off, rad] of [[TUBES - 2, -.011, .0098], [TUBES - 1, .011, .0042]]) tube(t, S.v.map(p => p.clone().addScaledVector(back, off)), VERT + 1, i => out1(i) ? rad * (1 + .28 * Math.sin(i * 2.3)) * (i === VERT ? .3 : 1) : 0);
    for (let i = 0; i < VERT; i++) {
      const a = S.v[i], b = S.v[i + 1]; ey.copy(a).sub(b); if (ey.lengthSq() < 1e-9) ey.set(0, 1, 0); ey.normalize(); ex.crossVectors(ey, back); if (ex.lengthSq() < 1e-4) ex.set(1, 0, 0); ex.normalize(); ez.crossVectors(ex, ey);
      const s = (i + .3) * SP <= S.e ? .86 + .034 * i : 1e-4; mt.makeBasis(ex, ey, ez); mt.scale(sc.set(s, s, s)); mt.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); spineMesh.setMatrixAt(i, mt);
    }
    spineMesh.instanceMatrix.needsUpdate = true; geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    hole.visible = !S.inside && !!S.torso; if (hole.visible) { at(t1.copy(S.root).setY(S.root.y + .0015), S.torso.obj, hole.position); hole.quaternion.copy(S.torso.obj.quaternion); }
  }
  // while ropes hold, they pull the head back
  phys.before.push(h => {
    if (!S || !S.whole || !S.torso || S.D < .03) return; const a = S.head.body, b = S.torso.body; t0.set(b.position.x - a.position.x, b.position.y - a.position.y, b.position.z - a.position.z).normalize();
    const vr = (b.velocity.x - a.velocity.x) * t0.x + (b.velocity.y - a.velocity.y) * t0.y + (b.velocity.z - a.velocity.z) * t0.z, F = Math.max(0, Math.min(30, S.whole * 9 * S.D) + 9 * vr) * h;   // (sticky, not springy: it sags back, it doesn't snap back) a.velocity.x += t0.x * F / a.mass; a.velocity.y += t0.y * F / a.mass; a.velocity.z += t0.z * F / a.mass; b.velocity.x -= t0.x * F / b.mass; b.velocity.y -= t0.y * F / b.mass; b.velocity.z -= t0.z * F / b.mass;
  });
  // is one hand on the head and the other on the body it's still joined to?
  function hands() { const h = props.held, i = h.findIndex(k => k && !k.prop && k.item.name === 'head'); if (i < 0) return null; const o = h[1 - i]; return o && !o.prop && /^(torso|upper)/.test(o.item.name) ? [h[i], o] : null; }
  /* Call after the bodies have been placed for the frame. Returns how hard it's being pulled, 0..1 (for the buzz). */
  function update(dt) {
    if (S) {
      S.head = piece('head', S.head); if (!S.head) { clear(); return 0; }
      S.torso = piece(S.torsoName, S.torso); if (dt > 0) { const n = Math.min(3, Math.max(1, Math.round(dt * 120))); for (let k = 0; k < n && S; k++) move(dt / n); } draw();
      if (!S.fell && !S.whole && S.torso && !props.held.some(k => k && !k.prop && k.item !== S.head)) { S.fell = true; dummy.topple(); }   // nobody's holding the body up any more
      return hands() && S.whole ? Math.min(1, .25 + S.D * 1.5) : 0;
    }
    const h = hands(); if (!h) { pair = null; return 0; }
    const d = h[0].hand.pos.distanceTo(h[1].hand.pos); if (!pair || pair[0] !== h[0] || pair[1] !== h[1]) { pair = [h[0], h[1], d]; return 0; }
    const pull = d - pair[2]; if (pull > .055) { begin(); return 1; } return Math.max(0, pull / .055) * .5;
  }
  return { update, clear, begin, get state() { return S; } };
}
