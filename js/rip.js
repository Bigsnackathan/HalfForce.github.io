/* Pulling the head off. One hand on the head, the other on the body, and pull. The neck fights: the head lags behind the
   hand and the neck opens a few millimetres at a time, cracking, until it gives way. Then everything in it comes apart
   in its own way: threads and muscle bands tear early and ragged, the windpipe and the vessels stretch and pop, the
   tendons hold longest. The spine comes with the skull, one vertebra after another catching and crunching loose.
   Strands, rags and spine are chains of points (position-based) between the two bodies, and they pull back on the head
   while they last. dummy.js does the tearing (tearHead), this draws and moves what comes out. */
function makeRip(scene, phys, dummy, props, out) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, rnd = (a, b) => a + Math.random() * (b - a);
  const N = 9, SIDES = 8, ROPES = 42, RAGS = 16, VERT = 13, SP = .034, LEN = VERT * SP, TUBES = ROPES + RAGS + 2;
  const g = new THREE.Group(); g.visible = false; scene.add(g);
  /* ---------- drawing: every rope in one mesh, the vertebrae as instances ---------- */
  const ROW = Math.max(N, VERT + 1), nv = TUBES * ROW * SIDES, P = new Float32Array(nv * 3), NR = new Float32Array(nv * 3), COL = new Float32Array(nv * 3), idx = [];
  for (let t = 0; t < TUBES; t++) for (let i = 0; i < ROW - 1; i++) for (let k = 0; k < SIDES; k++) { const a = (t * ROW + i) * SIDES + k, b = (t * ROW + i) * SIDES + (k + 1) % SIDES; idx.push(a, b, b + SIDES, a, b + SIDES, a + SIDES); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('normal', new THREE.BufferAttribute(NR, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(COL, 3)); geo.setIndex(idx);
  // muscle fibre, running along every strand
  const fibre = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#b8b8b8'; x.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 260; i++) { const g = 90 + Math.random() * 165 | 0; x.strokeStyle = `rgba(${g},${g},${g},.4)`; x.lineWidth = .5 + Math.random() * 2; x.beginPath(); let u = Math.random() * 64; const v = Math.random() * 256, l = 40 + Math.random() * 180; x.moveTo(u, v); for (let k = 1; k < 5; k++) { u += (Math.random() - .5) * 5; x.lineTo(u, v + l * k / 4); } x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
  const UVS = new Float32Array(nv * 2); for (let t = 0; t < TUBES; t++) for (let i = 0; i < ROW; i++) for (let k = 0; k < SIDES; k++) { const o = ((t * ROW + i) * SIDES + k) * 2; UVS[o] = k < SIDES / 2 ? k / SIDES * 4 : (SIDES - k) / SIDES * 4; UVS[o + 1] = i / ROW * 1.6 + t * .37; }
  geo.setAttribute('uv', new THREE.BufferAttribute(UVS, 2));
  const wet = new THREE.MeshStandardMaterial({ vertexColors: true, map: fibre, roughnessMap: fibre, roughness: .42, envMapIntensity: .9, side: THREE.DoubleSide });
  // what's in a neck: how many, colour, half-width, how flat, where it sits (0 the middle, 1 the rim), when it breaks (m)
  const KIND = [
    { n: 13, c: [[.34, .022, .018], [.44, .035, .028], [.27, .014, .014]], r: [.0105, .0165], flat: .5, at: [.6, .86], brk: [.075, .23], snap: 'tear' },   // muscle
    { n: 4, c: [[.66, .5, .38], [.7, .56, .44]], r: [.0034, .0048], flat: .55, at: [.45, .8], brk: [.24, .36], snap: 'tendon' },                              // tendon
    { n: 1, c: [[.62, .36, .3]], r: [.0125, .0125], flat: .85, pos: [0, -.028], brk: [.15, .19], snap: 'pipe', rings: true },                                  // windpipe
    { n: 2, c: [[.5, .012, .016]], r: [.0046, .0052], flat: 1, pos: [.026, -.016], brk: [.2, .28], snap: 'vessel' },                                          // the two arteries
    { n: 2, c: [[.13, .02, .06]], r: [.0052, .006], flat: .8, pos: [.034, -.008], brk: [.17, .24], snap: 'vessel' },                                         // and veins
    { n: 20, c: [[.5, .06, .05], [.58, .2, .16], [.36, .02, .02]], r: [.0009, .0021], flat: 1, at: [.1, .95], brk: [.03, .27], snap: null },                  // threads
  ];
  const ropes = new THREE.Mesh(geo, wet); ropes.frustumCulled = false; ropes.castShadow = ropes.receiveShadow = true; g.add(ropes);
  const spineMesh = new THREE.InstancedMesh(vertebra(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, envMapIntensity: .7 }), VERT); spineMesh.frustumCulled = false; spineMesh.castShadow = spineMesh.receiveShadow = true; g.add(spineMesh);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(.019, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x120001, roughness: .3 })); g.add(hole);
  // one vertebra: the round body in front, the arch and its spines behind, meat clinging in the hollows
  function vertebra() {
    const parts = [], bone = [.6, .4, .27], meat = [.27, .014, .012], disc = [.5, .27, .22], K = KIT;
    const add = (q, c, f) => { q = q.index ? q.toNonIndexed() : q; if (f) f(q); q.computeVertexNormals(); parts.push([q, c]); };
    add(K.turn([[.0125, -.0138], [.0152, -.0115], [.0124, -.003], [.0124, .003], [.0152, .0115], [.0125, .0138]], 12), bone);
    add(K.turn([[.0128, -.004], [.0146, 0], [.0128, .004]], 12), disc, q => q.translate(0, -.017, 0));
    const spur = (r, l) => K.turn([[r, 0], [r * .7, l * .5], [r * .95, l * .9], [r * .3, l]], 6);
    add(spur(.0058, .031), bone, q => { q.rotateX(Math.PI / 2 + .45); q.translate(0, -.001, .009); });
    for (const s of [-1, 1]) add(spur(.0048, .021), bone, q => { q.rotateZ(-s * 1.35); q.translate(s * .008, .001, .009); });
    for (const [x, z, w, l, t] of [[.0115, .007, .0042, .024, .1], [-.012, .006, .0046, .022, -.14], [.006, -.0125, .0038, .021, .2], [-.007, -.0115, .0044, .025, -.1], [.013, -.003, .003, .017, -.2], [-.0045, .0165, .0036, .02, .15]]) add(new THREE.SphereGeometry(1, 8, 6), meat, q => { q.scale(w, l, w * .62); q.rotateZ(t); q.translate(x, -.005, z); });
    let n = 0; for (const [q] of parts) n += q.attributes.position.count; const p = new Float32Array(n * 3), m = new Float32Array(n * 3), c = new Float32Array(n * 3); let o = 0;
    for (const [q, k] of parts) { p.set(q.attributes.position.array, o * 3); m.set(q.attributes.normal.array, o * 3); for (let i = 0; i < q.attributes.position.count; i++) { const h = Math.sin(p[(o + i) * 3] * 900 + p[(o + i) * 3 + 1] * 700 + p[(o + i) * 3 + 2] * 800) * .5 + .5, w = k === meat ? 0 : .34 + .56 * h * h, d = .8 + .4 * h; for (let a = 0; a < 3; a++) c[(o + i) * 3 + a] = (k[a] * (1 - w) + meat[a] * 1.3 * w) * d; } o += q.attributes.position.count; }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.BufferAttribute(m, 3)); G.setAttribute('color', new THREE.BufferAttribute(c, 3)); return G;
  }
  const M0 = new V3(), M1 = new V3();
  const paint = (t, c, dark) => { for (let i = 0; i < ROW * SIDES; i++) { const k = (t * ROW * SIDES + i) * 3, s = rnd(.75, 1.2) * (dark ? .7 : 1); COL[k] = c[0] * s; COL[k + 1] = c[1] * s; COL[k + 2] = c[2] * s; } };
  const TINTS = [[.36, .02, .016], [.42, .03, .022], [.3, .012, .012], [.5, .07, .05], [.24, .008, .01], [.55, .2, .13], [.6, .36, .15]];
  const t0 = new V3(), t1 = new V3(), t2 = new V3(), t3 = new V3(), ref = new V3();
  // skin row t of the mesh round the points p[0..n), radius r(i)
  function tube(t, p, n, r, flat, turn) {
    flat = flat || 1; const wide = 1 / Math.sqrt(flat), thin = flat * wide, ct = Math.cos(turn || 0), st = Math.sin(turn || 0);
    for (let i = 0; i < ROW; i++) {
      const j = Math.min(i, n - 1), a = p[Math.max(0, j - 1)], b = p[Math.min(n - 1, j + 1)], R = i < n ? r(i) : 0; t0.copy(b).sub(a); if (t0.lengthSq() < 1e-10) t0.set(0, 1, 0); t0.normalize();
      ref.set(1, 0, 0); if (Math.abs(t0.x) > .8) ref.set(0, 0, 1); t1.crossVectors(t0, ref).normalize(); t2.crossVectors(t0, t1);
      for (let k = 0; k < SIDES; k++) { const an = k / SIDES * Math.PI * 2, cw = Math.cos(an), sw = Math.sin(an), X = cw * thin, Y = sw * wide, c = X * ct - Y * st, s = X * st + Y * ct, nx0 = cw * wide, ny0 = sw * thin, nl = Math.hypot(nx0, ny0), cn = (nx0 * ct - ny0 * st) / nl, sn = (nx0 * st + ny0 * ct) / nl, o = ((t * ROW + i) * SIDES + k) * 3, nx = t1.x * c + t2.x * s, ny = t1.y * c + t2.y * s, nz = t1.z * c + t2.z * s; P[o] = p[j].x + nx * R; P[o + 1] = p[j].y + ny * R; P[o + 2] = p[j].z + nz * R; NR[o] = t1.x * cn + t2.x * sn; NR[o + 1] = t1.y * cn + t2.y * sn; NR[o + 2] = t1.z * cn + t2.z * sn; }
    }
  }
  /* ---------- state ---------- */
  let S = null, pair = null;
  const at = (l, o, v) => v.copy(l).applyQuaternion(o.quaternion).add(o.position);
  const piece = (n, was) => dummy.pieces.includes(was) ? was : dummy.pieces.find(p => p.name === n) || null;
  function clear() { S = null; pair = null; g.visible = false; }
  function begin() {
    const T = dummy.tearHead(); if (!T) return false;
    unhide(); S = Object.assign(T, { ropes: [], rags: [], e: .004, inside: true, t: 0, tick: 0, drip: 0, D: 0, torn: false, dmg: 0, split: 0, give: 0, back: 0, seed: rnd(0, 20) }); g.visible = true;
    S.holes = [.18, .36, .52, .68, .84].map(w => ({ at: w }));
    T.head.body.collisionFilterMask &= ~phys.G.DUMMY;   // (the skin lets the head sink back onto the body)
    const c = T.centre, mk = (a, b, r, brk) => { const p = [], q = [], A = at(a, T.torso.obj, new V3()), B = at(b, T.head.obj, new V3()); for (let i = 0; i < N; i++) { p.push(A.clone().lerp(B, i / (N - 1))); q.push(p[i].clone()); } return { a, b, p, q, r, brk, rest: .015, cut: -1, back: 1, slack: Math.random() < .35 ? rnd(1.03, 1.13) : rnd(.95, 1.01) }; };
    const toHead = l => at(l, T.torso.obj, new V3()).sub(T.head.obj.position).applyQuaternion(T.head.obj.quaternion.clone().invert());
    { let t = 0; for (const K of KIND) for (let i = 0; i < K.n; i++, t++) {
      const sd = i % 2 ? 1 : -1, an = (i + rnd(-.3, .3)) / K.n * Math.PI * 2 + (K.n === 20 ? rnd(0, 6) : .4), k = K.at ? rnd(K.at[0], K.at[1]) : 0;
      const a = K.pos ? new V3(c.x + K.pos[0] * sd, c.y - .004, c.z + K.pos[1]) : new V3(c.x + Math.cos(an) * T.rx * k, c.y - .004, c.z + Math.sin(an) * T.rz * k), b = a.clone(); if (!K.pos) { b.x += rnd(-.014, .014); b.z += rnd(-.014, .014); } b.y += .006;
      const r = mk(a, toHead(b), rnd(K.r[0], K.r[1]), rnd(K.brk[0], K.brk[1])); r.K = K; r.turn = -an; S.ropes.push(r); const col = K.c[(Math.random() * K.c.length) | 0];
      for (let q = 0; q < ROW * SIDES; q++) { const o = (t * ROW * SIDES + q) * 3, row = (q / SIDES) | 0, w = K.rings ? (row % 2 ? .7 : 1.25) : rnd(.72, 1.25); COL[o] = col[0] * w; COL[o + 1] = col[1] * w; COL[o + 2] = col[2] * w; }
    }
    for (let i = 0; i < 13; i++) if (i % 3) S.ropes[i].mate = S.ropes[i - 1]; for (let i = 22; i < ROPES; i++) S.ropes[i].mate = S.ropes[(Math.random() * 13) | 0]; }   // bands cling together; threads cling to the bands
    S.pin = toHead(new V3(c.x, c.y + .004, T.spineZ)); S.root = new V3(c.x, c.y, T.spineZ); S.midT = c.clone(); S.midH = toHead(c);
    const top = at(S.pin, T.head.obj, new V3()); S.v = Array.from({ length: VERT + 1 }, () => top.clone()); S.vq = S.v.map(p => p.clone());
    for (let i = 0; i < RAGS; i++) { const p = Array.from({ length: N }, () => top.clone()); S.rags.push({ i: 1 + (Math.random() * (VERT - 1)) | 0, x: rnd(-1, 1), z: rnd(-.6, 1), len: rnd(.03, .115), r: rnd(.003, .0068), p, q: p.map(k => k.clone()), on: false }); paint(ROPES + i, TINTS[(Math.random() * TINTS.length) | 0]); }
    paint(TUBES - 2, TINTS[0], true); paint(TUBES - 1, TINTS[5]); geo.attributes.color.needsUpdate = true;
    out({ kind: 'crack', pos: top }); return true;
  }
  // the skin gives out
  function burst() {
    S.torn = true; S.t = 0; S.goal = 0; S.head.body.collisionFilterMask |= phys.G.DUMMY;
    out({ kind: 'tear', pos: B0.clone(), root: R0.clone(), head: S.head, torso: S.torso });
  }
  // one step of a chain: fall, drag, keep off the ground
  const G = 9.81;
  function fall(p, q, i, dt, drag) { const x = p[i], w = q[i]; const e = drag * S.pace, vx = (x.x - w.x) * e, vy = (x.y - w.y) * e, vz = (x.z - w.z) * e; w.copy(x); x.x += vx; x.y += vy - G * dt * dt; x.z += vz; if (x.y < .008) { x.y = .008; w.x = x.x - vx * .3; w.z = x.z - vz * .3; } }
  // hold two points at most (or exactly) d apart; wa, wb: how freely each moves
  function link(a, b, d, wa, wb, exact) { t3.copy(b).sub(a); const l = t3.length(); if (l < 1e-6 || (!exact && l <= d) || wa + wb === 0) return; t3.multiplyScalar((l - d) / l / (wa + wb)); a.addScaledVector(t3, wa); b.addScaledVector(t3, -wb); }
  const A = new V3(), B = new V3(), R0 = new V3();
  const d0 = (a, b) => a.distanceTo(b), B0 = new V3();
  function move(dt) {
    S.pace = Math.min(1.5, dt / (S.lastDt || dt)); S.lastDt = dt;   // (steps of changing length must not change the speed)
    const H = S.head.obj, T = S.torso && S.torso.obj; at(S.pin, H, B); B0.copy(B); if (T) at(S.root, T, R0); const D = T ? R0.distanceTo(B) : 9;
    // the spine: what has come out hangs between the skull and the stump, the rest is still in the body
    if (S.inside) { S.e = Math.max(S.e, D); if ((S.torn && S.e > LEN - .035) || !T) { S.inside = false; S.e = LEN; S.v.forEach((p, i) => S.vq[i].copy(p)); out({ kind: 'out', pos: S.v[VERT].clone(), head: S.head, torso: S.torso, root: T && R0.clone() }); } const n = Math.floor(S.e / SP); if (n > S.tick) { S.tick = n; out({ kind: S.torn ? 'pop' : 'crack', pos: T ? R0.clone() : B.clone() }); } }
    const v = S.v, free = S.inside ? Math.min(VERT, Math.floor(S.e / SP)) : VERT; v[0].copy(B); S.vq[0].copy(B);
    for (let i = 1; i <= VERT; i++) if (i <= free) fall(v, S.vq, i, dt, .985); else { const d = i * SP - S.e; at(t1.set(S.root.x, S.root.y - d, S.root.z + Math.min(.045, d * .14)), T, v[i]); S.vq[i].copy(v[i]); }
    for (let k = 0; k < 10; k++) { for (let i = 1; i <= VERT; i++) link(v[i - 1], v[i], SP, i === 1 ? 0 : i - 1 <= free ? 1 : 0, i <= free ? 1 : 0, true); for (let i = 2; i <= free; i++) { t3.copy(v[i]).sub(v[i - 2]); const l = t3.length(), m = SP * 1.82; if (l > 1e-6 && l < m) { t3.multiplyScalar((m - l) / l * .35); v[i].add(t3); S.vq[i].add(t3); if (i > 2) { v[i - 2].sub(t3); S.vq[i - 2].sub(t3); } } } v[0].copy(B); }
    { const top = 3.2 * dt; for (let i = 1; i <= VERT; i++) { t3.copy(v[i]).sub(S.vq[i]); if (t3.length() > top) S.vq[i].copy(v[i]).sub(t3.setLength(top)); } }   // (heavy: it swings, it never whips)
    // the ropes
    let whole = 0; const pull = Math.max(0, D);
    for (const r of S.ropes) {
      if (T) at(r.a, T, A); at(r.b, H, B); const p = r.p, q = r.q;
      if (r.cut < 0) { const d = T ? A.distanceTo(B) : 9; r.rest = Math.max(r.rest, d * r.slack); if (S.torn && d > .1) r.brk -= dt * .02; if (d > r.brk && (S.torn || !r.K.snap)) { r.cut = 2 + (Math.random() * (N - 4)) | 0; r.half = Math.min(.16, r.rest * .5) / (N / 2); if (r.K.snap) out({ kind: 'snap', what: r.K.snap, pos: p[r.cut].clone(), torso: S.torso, a: r.a }); } else whole++; }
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
    if (S.drip < 0 && S.t < 14 && (S.torn || S.dmg > .35)) { S.drip = rnd(.02, .07) * (1 + S.t * .4); const r = S.ropes[(Math.random() * ROPES) | 0], low = Math.random() < .5 ? r.p[2 + (Math.random() * (N - 4)) | 0] : v[1 + (Math.random() * Math.max(1, free)) | 0]; out({ kind: 'drip', pos: low.clone() }); }
  }
  const mt = new THREE.Matrix4(), ex = new V3(), ey = new V3(), ez = new V3(), sc = new V3();
  // (a broken strand's two ends share the mesh: the faces between them are folded away)
  const hidden = new Map(); function hide(t, row) { if (hidden.get(t) === row) return; hidden.set(t, row); const at = (t * (ROW - 1) + row) * SIDES * 6; for (let k = 0; k < SIDES * 6; k++) geo.index.array[at + k] = 0; geo.index.needsUpdate = true; }
  function unhide() { hidden.clear(); geo.index.array.set(idx); geo.index.needsUpdate = true; }
  function draw() {
    at(S.midH, S.head.obj, M1); if (S.torso) at(S.midT, S.torso.obj, M0);
    S.ropes.forEach((r, t) => {
      const K = r.K, len = r.cut < 0 ? r.rest : r.half * r.back * N, soft = K.snap === 'tear' ? .06 : .16, thin = Math.sqrt(soft / (soft + len)), gone = r.cut >= 0 && !S.torso;
      tube(t, r.p, N, i => {
        const u = i / (N - 1), e = Math.min(u, 1 - u), belly = K.snap === 'tear' ? .5 + .5 * Math.pow(Math.abs(2 * u - 1), 1.5) : .85 + .15 * Math.abs(2 * u - 1); let k = (thin * belly + (1 - thin) * .1) * (1 + (K.snap === 'tear' ? .8 : .35) * Math.exp(-e / .09));
        if (K.rings) k = thin * (i % 2 ? 1.06 : .9) + .12;
        if (r.cut >= 0) { const near = i <= r.cut ? r.cut - i : i - r.cut - 1; k *= near === 0 ? (K.rings ? .8 : .05) : near === 1 ? (K.snap === 'tear' ? .75 : 1.1) : 1; if (gone && i <= r.cut) k = 0; }
        return r.r * k; }, K.flat, r.turn);
      if (r.cut >= 0) {   // nothing drawn across the break
        hide(t, r.cut);
      }
    });
    S.rags.forEach((r, k) => tube(ROPES + k, r.p, N, i => r.on ? r.r * (1.2 - .7 * i / (N - 1)) * (i === N - 2 ? 1.5 : i === N - 1 ? 0 : 1) : 0));
    // the meat on the front of the spine, and the cord behind
    const back = ez.set(0, 0, 1).applyQuaternion(S.head.obj.quaternion).clone(), out1 = i => i * SP <= S.e + .004;
    for (const [t, off, rad] of [[TUBES - 2, -.011, .0098], [TUBES - 1, .011, .0042]]) tube(t, S.v.map(p => p.clone().addScaledVector(back, off)), VERT + 1, i => out1(i) ? rad * (1 + .28 * Math.sin(i * 2.3)) * (i === VERT ? .3 : 1) : 0);
    for (let i = 0; i < VERT; i++) {
      const a = S.v[i], b = S.v[i + 1]; ey.copy(a).sub(b); if (ey.lengthSq() < 1e-9) ey.set(0, 1, 0); ey.normalize(); ex.crossVectors(ey, back); if (ex.lengthSq() < 1e-4) ex.set(1, 0, 0); ex.normalize(); ez.crossVectors(ex, ey);
      const s = (i + .3) * SP <= S.e ? .9 + .03 * i : 1e-4; mt.makeBasis(ex, ey, ez); mt.scale(sc.set(s, s, s)); mt.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); spineMesh.setMatrixAt(i, mt);
    }
    spineMesh.instanceMatrix.needsUpdate = true; geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    hole.visible = !S.inside && !!S.torso; if (hole.visible) { at(t1.copy(S.root).setY(S.root.y + .0015), S.torso.obj, hole.position); hole.quaternion.copy(S.torso.obj.quaternion); }
  }
  // while ropes hold, they pull the head back
  const pa = new V3(), pb = new V3(), qb = new Q(), J = new CANNON.Vec3(), W = new CANNON.Vec3();
  const end = (l, b, v) => v.copy(l).applyQuaternion(qb.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)).add(t3.set(b.position.x, b.position.y, b.position.z));
  phys.before.push(h => {
    if (!S || !S.whole || !S.torso || pulling) return; const a = S.head.body, b = S.torso.body; end(S.midH, a, pa); end(S.midT, b, pb);
    t0.copy(pb).sub(pa); const D = t0.length(); if (D < (S.torn ? .03 : .006)) return; t0.divideScalar(D);
    const vr = (b.velocity.x - a.velocity.x) * t0.x + (b.velocity.y - a.velocity.y) * t0.y + (b.velocity.z - a.velocity.z) * t0.z;
    const F = Math.max(0, S.torn ? Math.min(30, S.whole * 4 * D) + 9 * vr : Math.min(700, 3000 * D) + 70 * vr) * h;   // (sticky, not springy: it sags back, it doesn't snap back)
    if (D > .05) { a.wakeUp(); b.wakeUp(); }
    J.set(t0.x * F, t0.y * F, t0.z * F); W.set(a.position.x + (pa.x - a.position.x) * .4, a.position.y + (pa.y - a.position.y) * .4, a.position.z + (pa.z - a.position.z) * .4); a.applyImpulse(J, W);
    J.set(-t0.x * F, -t0.y * F, -t0.z * F); W.set(pb.x, pb.y, pb.z); b.applyImpulse(J, W);
  });
  // is one hand on the head and the other on the body it's still joined to?
  function hands() { const h = props.held, i = h.findIndex(k => k && !k.prop && k.item.name === 'head'); if (i < 0) return null; const o = h[1 - i]; return o && !o.prop && /^(torso|upper)/.test(o.item.name) ? [h[i], o] : null; }
  /* Call after the bodies have been placed for the frame. Returns how hard it's being pulled, 0..1 (for the buzz). */
  let pulling = false, uWas = 0;
  function update(dt, wdt) {   // (wdt: the world's time, slower for a moment when it tears)
    const h = hands(); pulling = false; let buzz = 0;
    if (!h) { if (pair && pair[0].slip) pair[0].slip = null; pair = null; if (S) S.give = S.D; }
    else {
      const d = h[0].hand.pos.distanceTo(h[1].hand.pos); if (!pair || pair[0] !== h[0] || pair[1] !== h[1]) { pair = [h[0], h[1], d - (S ? S.D : 0)]; uWas = 0; }
      const u = Math.max(0, d - pair[2]), speed = dt > 0 ? (u - uWas) / dt : 0; uWas = u;
      if (!S) { if (u > .07) begin(); buzz = u * 6; }                       // the neck itself gives with a crack
      if (S) {
        pulling = true;
        if (!S.torn) {
          // the neck: it barely moves, but every crack opens it a little more. Steady hauling or good yanks both get there
          const strain = Math.max(0, Math.min(1, (u - .07) / .15)), eq = .016 * strain + .016 * S.dmg;
          S.give += (eq - S.give) * Math.min(1, dt * 14); S.dmg += dt * Math.pow(strain, 1.4) * .4; if (speed > 1 && strain > .1 && !S.yank) { S.dmg += .1; S.yank = true; } else if (speed < .1) S.yank = false;
          buzz = .12 + .6 * strain * (.7 + .3 * Math.sin(S.age * 47)); while (S.split < S.holes.length && S.dmg > S.holes[S.split].at) { S.split++; S.kick = 1; out({ kind: 'split', n: S.split, pos: R0.clone().lerp(B0, .5) }); }
          if (S.dmg >= 1) burst();
        } else if (S.inside) {   // bone by bone: each one catches until the pull is strong enough, then crunches loose
          S.wait = Math.max(0, (S.wait || 0) - dt); const step = Math.ceil(S.give / SP + .02) * SP;
          if (S.wait <= 0 && u - S.give > .05 + .018 * Math.sin(S.tick * 2.7)) { S.goal = step; S.wait = .085; }
          if (S.goal > S.give) S.give = Math.min(S.goal, S.give + dt * .85); S.give = Math.min(S.give, u); buzz = Math.min(.6, .15 + (u - S.give) * 5);
        } else { S.give += Math.max(0, u - S.give) * Math.min(1, dt * (S.whole ? 5 : 12)); S.give = Math.min(S.give, u); buzz = 0; }
      }
      const lag = Math.max(0, u - (S ? S.give : 0)); h[0].slip = (h[0].slip || new V3()).copy(h[0].hand.pos).sub(h[1].hand.pos).normalize().multiplyScalar(lag);
    }
    if (S) {
      S.age = (S.age || 0) + dt; S.kick = Math.max(0, (S.kick || 0) - dt * 5);
      S.head = piece('head', S.head); if (!S.head) { clear(); return 0; }
      S.torso = piece(S.torsoName, S.torso); if (!S.torso && !S.torn) burst(); if (dt > 0) { const n = Math.min(3, Math.max(1, Math.round(dt * 120))); for (let k = 0; k < n && S; k++) move((wdt || dt) / n); } draw();
      S.loose = props.held.some(k => k && !k.prop) ? 0 : (S.loose || 0) + dt;
      if (!S.fell && (!S.whole || S.loose > .6) && S.torso && !props.held.some(k => k && !k.prop && k.item !== S.head)) { S.fell = true; dummy.topple(); }   // nobody's holding the body up any more
    }
    return buzz;
  }
  return { update, clear, begin, get state() { return S; } };
}
