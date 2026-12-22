/* Pulling the dummy apart by hand. Take hold of two parts of it and pull: the head off the body, an arm out of its
   shoulder, a forearm off at the elbow, a hand off at the wrist, or the body itself, down the middle or in two at the waist, by which way you pull. Whatever joins them
   gives at once and follows the hands freely, and everything in it comes apart in its own way: threads and cloth part
   first, muscle bands draw out like cheese and tear ragged, vessels stretch and pop, tendons and nerves hold longest.
   The spine comes with the skull, bone by bone; an arm's bone pops out of its socket; the split body unzips from the
   neck down with its guts strung between the halves.
   Every tear is an object of its own (makeTear), so several can hang about at once. Strands, rags and spine are chains of
   points (position-based) between the two bodies. dummy.js does the cutting (tear), this draws and moves what comes out. */
function makeRip(scene, phys, dummy, props, out) {
  const V3 = THREE.Vector3, Q = THREE.Quaternion, rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[(Math.random() * a.length) | 0];
  const SIDES = 8, SP = .034;
  // muscle fibre, running along every strand
  const fibre = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#b8b8b8'; x.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 260; i++) { const g = 90 + Math.random() * 165 | 0; x.strokeStyle = `rgba(${g},${g},${g},.4)`; x.lineWidth = .5 + Math.random() * 2; x.beginPath(); let u = Math.random() * 64; const v = Math.random() * 256, l = 40 + Math.random() * 180; x.moveTo(u, v); for (let k = 1; k < 5; k++) { u += (Math.random() - .5) * 5; x.lineTo(u, v + l * k / 4); } x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
  const wet = new THREE.MeshStandardMaterial({ vertexColors: true, map: fibre, roughnessMap: fibre, roughness: .42, envMapIntensity: .9, side: THREE.DoubleSide });
  const boneMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .34, envMapIntensity: .75 }), dark = new THREE.MeshStandardMaterial({ color: 0x120001, roughness: .3 });
  /* What's in each: how many (n), colours, half-width, how flat, where it sits (at: 0 the middle, 1 the rim of the
     muscle; pos: exactly; from: on that tissue's face, for the body), and how far it stretches before it breaks (m). */
  const RED = [[.34, .022, .018], [.44, .035, .028], [.27, .014, .014]], PALE = [[.66, .5, .38], [.7, .56, .44]], ART = [[.5, .012, .016]], VEIN = [[.13, .02, .06]], FINE = [[.5, .06, .05], [.58, .2, .16], [.36, .02, .02]], CLOTH = [[.6, .52, .38], [.5, .42, .3], [.5, .12, .08]];
  const TYPES = {
    head: { size: 1, N: 9, spine: true, rags: 16, kinds: [
      { n: 13, c: RED, r: [.0105, .0165], flat: .5, at: [.6, .86], brk: [.075, .23], snap: 'tear' },
      { n: 4, c: PALE, r: [.0034, .0048], flat: .55, at: [.45, .8], brk: [.24, .36], snap: 'tendon' },
      { n: 1, c: [[.62, .36, .3]], r: [.0125, .0125], flat: .85, pos: [0, -.028], brk: [.15, .19], snap: 'pipe', rings: true },
      { n: 2, c: ART, r: [.0046, .0052], flat: 1, pos: [.026, -.016], brk: [.2, .28], snap: 'vessel' },
      { n: 2, c: VEIN, r: [.0052, .006], flat: .8, pos: [.034, -.008], brk: [.17, .24], snap: 'vessel' },
      { n: 20, c: FINE, r: [.0009, .0021], flat: 1, at: [.1, .95], brk: [.03, .27] }] },
    limb: { size: .75, N: 9, bone: true, rags: 0, kinds: [
      { n: 13, c: RED, r: [.0105, .0165], flat: .5, at: [.5, .92], brk: [.1, .32], snap: 'tear' },
      { n: 5, c: PALE, r: [.0028, .0044], flat: .5, at: [.3, .75], brk: [.2, .36], snap: 'tendon' },
      { n: 2, c: ART, r: [.0036, .0044], flat: 1, at: [.4, .6], brk: [.2, .32], snap: 'vessel' },
      { n: 1, c: VEIN, r: [.0045, .005], flat: .8, at: [.5, .6], brk: [.18, .28], snap: 'vessel' },
      { n: 2, c: [[.68, .58, .36]], r: [.0018, .0024], flat: 1, at: [.3, .6], brk: [.32, .46], snap: 'tendon' },
      { n: 16, c: FINE, r: [.0009, .002], flat: 1, at: [.1, 1], brk: [.03, .28] },
      { n: 9, c: CLOTH, r: [.0009, .0018], flat: 1, at: [1.25, 1.5], brk: [.02, .1], cloth: true }] },
    waist: { size: 1.35, N: 11, rags: 9, spine: true, verts: 8, big: 1.25, faces: true, kinds: [
      { n: 24, c: RED, r: [.011, .0185], flat: .45, from: 'muscle', brk: [.09, .33], snap: 'tear' },
      { n: 8, c: PALE, r: [.003, .005], flat: .5, from: 'muscle', brk: [.2, .46], snap: 'tendon' },
      { n: 9, c: [[.68, .4, .14], [.6, .32, .1]], r: [.0045, .009], flat: .7, from: 'skin', brk: [.06, .22], snap: 'tear' },
      { n: 10, c: [[.6, .24, .2], [.55, .2, .17], [.64, .3, .24]], r: [.0105, .0148], flat: .9, from: 'organs', brk: [.52, .92], snap: 'gut', gut: true },
      { n: 4, c: [ART[0], VEIN[0]], r: [.005, .008], flat: 1, from: 'organs', brk: [.24, .42], snap: 'vessel' },
      { n: 26, c: FINE, r: [.0009, .0024], flat: 1, from: 'muscle', brk: [.04, .4] },
      { n: 14, c: CLOTH, r: [.001, .002], flat: 1, from: 'gambeson', brk: [.02, .14], cloth: true }] },
    body: { size: 1.35, N: 11, rags: 0, faces: true, kinds: [
      { n: 26, c: RED, r: [.010, .0175], flat: .45, from: 'muscle', brk: [.07, .36], snap: 'tear' },
      { n: 9, c: PALE, r: [.003, .0048], flat: .5, from: 'muscle', brk: [.14, .44], snap: 'tendon' },
      { n: 9, c: [[.68, .4, .14], [.6, .32, .1]], r: [.004, .0085], flat: .7, from: 'skin', brk: [.05, .24], snap: 'tear' },
      { n: 5, c: [[.6, .24, .2], [.55, .2, .17], [.64, .3, .24]], r: [.0095, .0135], flat: .9, from: 'organs', low: true, brk: [.6, .95], snap: 'gut', gut: true },
      { n: 5, c: [ART[0], VEIN[0]], r: [.004, .006], flat: 1, from: 'organs', brk: [.2, .42], snap: 'vessel' },
      { n: 30, c: FINE, r: [.0009, .0024], flat: 1, from: 'muscle', brk: [.04, .4] },
      { n: 12, c: CLOTH, r: [.001, .002], flat: 1, from: 'gambeson', brk: [.02, .16], cloth: true }] },
  };
  /* A blade's cut: the halves don't just part, they peel. Bands, fat, threads and vessels cling across the cut and give
     one after another as it opens (any: the cut can face any way). */
  const FAT = [[.68, .4, .14], [.6, .32, .1]], GUTS = [[.6, .24, .2], [.55, .2, .17], [.64, .3, .24]];
  TYPES.slice = { size: .5, N: 8, rags: 0, faces: true, any: true, kinds: [
    { n: 10, c: RED, r: [.008, .0135], flat: .45, from: 'muscle', brk: [.05, .3], snap: 'tear' },
    { n: 3, c: PALE, r: [.0026, .004], flat: .5, from: 'muscle', brk: [.14, .38], snap: 'tendon' },
    { n: 5, c: FAT, r: [.0035, .0065], flat: .7, from: 'skin', brk: [.04, .18], snap: 'tear' },
    { n: 2, c: [ART[0], VEIN[0]], r: [.003, .0044], flat: 1, from: 'muscle', brk: [.14, .32], snap: 'vessel' },
    { n: 14, c: FINE, r: [.0009, .0021], flat: 1, from: 'muscle', brk: [.03, .34] },
    { n: 7, c: CLOTH, r: [.0009, .0018], flat: 1, from: 'gambeson', brk: [.02, .1], cloth: true }] };
  TYPES.sliceBody = { size: .8, N: 10, rags: 0, faces: true, any: true, kinds: [
    { n: 13, c: RED, r: [.0095, .0165], flat: .45, from: 'muscle', brk: [.07, .4], snap: 'tear' },
    { n: 4, c: PALE, r: [.003, .0048], flat: .5, from: 'muscle', brk: [.18, .5], snap: 'tendon' },
    { n: 5, c: FAT, r: [.0045, .0085], flat: .7, from: 'skin', brk: [.05, .24], snap: 'tear' },
    { n: 4, c: GUTS, r: [.0105, .0145], flat: .9, from: 'organs', brk: [.5, .95], snap: 'gut', gut: true },
    { n: 2, c: [ART[0], VEIN[0]], r: [.0045, .007], flat: 1, from: 'organs', brk: [.2, .45], snap: 'vessel' },
    { n: 18, c: FINE, r: [.0009, .0024], flat: 1, from: 'muscle', brk: [.04, .45] },
    { n: 7, c: CLOTH, r: [.001, .002], flat: 1, from: 'gambeson', brk: [.02, .14], cloth: true }] };
  TYPES.waistBare = Object.assign({}, TYPES.waist, { spine: false, rags: 0 });   // (its spine went with the head)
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
  // the end of a long bone: shaft, neck and the ball that sat in the socket (y down toward the socket, for a 45 mm limb)
  function knuckle() {
    const G = KIT.turn([[.002, -.068], [.0115, -.0655], [.018, -.057], [.0198, -.0475], [.0175, -.038], [.0128, -.031], [.0105, -.021], [.0108, .006]], 18), q = G.attributes.position, d = new Float32Array(q.count * 3);
    for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), h = Math.sin(x * 700 + y * 260) * Math.sin(z * 650 - y * 190) * .5 + .5, w = y < -.036 ? .16 + .6 * h * h : .45 + .5 * h, b = y < -.036 ? [.62, .5, .41] : [.6, .4, .27]; d[i * 3] = b[0] * (1 - w) + .32 * w; d[i * 3 + 1] = b[1] * (1 - w) + .016 * w; d[i * 3 + 2] = b[2] * (1 - w) + .014 * w; }
    G.setAttribute('color', new THREE.BufferAttribute(d, 3)); return G;
  }
  const shared = {}; const vertGeo = () => shared.v || (shared.v = vertebra()), boneGeo = () => shared.b || (shared.b = knuckle());
  const TINTS = [[.36, .02, .016], [.42, .03, .022], [.3, .012, .012], [.5, .07, .05], [.24, .008, .01], [.55, .2, .13], [.6, .36, .15]];
  const t0 = new V3(), t1 = new V3(), t2 = new V3(), t3 = new V3(), ref = new V3(), A = new V3(), B = new V3();
  const at = (l, o, v) => v.copy(l).applyQuaternion(o.quaternion).add(o.position), G = 9.81;
  const piece = (n, was) => dummy.pieces.includes(was) ? was : dummy.pieces.find(p => p.name === n) || null;
  // hold two points at most (or exactly) d apart; wa, wb: how freely each moves
  function link(a, b, d, wa, wb, exact) { t3.copy(b).sub(a); const l = t3.length(); if (l < 1e-6 || (!exact && l <= d) || wa + wb === 0) return; t3.multiplyScalar((l - d) / l / (wa + wb)); a.addScaledVector(t3, wa); b.addScaledVector(t3, -wb); }

  /* ---------- one tear ---------- */
  function makeTear(type) {
    const Y = TYPES[type], N = Y.N, KIND = Y.kinds, RAGS = Y.rags, ROPES = KIND.reduce((n, k) => n + k.n, 0), TUBES = ROPES + RAGS + (Y.spine ? 2 : 0), VERT = Y.verts || 13, LEN = VERT * SP, ROW = Y.spine ? Math.max(N, VERT + 1) : N, body = type === 'body', big = Y.big || 1;
    const g = new THREE.Group(); g.visible = false; scene.add(g);
    const nv = TUBES * ROW * SIDES, P = new Float32Array(nv * 3), NR = new Float32Array(nv * 3), COL = new Float32Array(nv * 3), UVS = new Float32Array(nv * 2), idx = [];
    for (let t = 0; t < TUBES; t++) for (let i = 0; i < ROW - 1; i++) for (let k = 0; k < SIDES; k++) { const a = (t * ROW + i) * SIDES + k, b = (t * ROW + i) * SIDES + (k + 1) % SIDES; idx.push(a, b, b + SIDES, a, b + SIDES, a + SIDES); }
    for (let t = 0; t < TUBES; t++) for (let i = 0; i < ROW; i++) for (let k = 0; k < SIDES; k++) { const o = ((t * ROW + i) * SIDES + k) * 2; UVS[o] = k < SIDES / 2 ? k / SIDES * 4 : (SIDES - k) / SIDES * 4; UVS[o + 1] = i / ROW * 1.6 + t * .37; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('normal', new THREE.BufferAttribute(NR, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('color', new THREE.BufferAttribute(COL, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(UVS, 2)); geo.setIndex(idx);
    const ropes = new THREE.Mesh(geo, wet); ropes.frustumCulled = false; ropes.castShadow = ropes.receiveShadow = true; g.add(ropes);
    const spineMesh = Y.spine && new THREE.InstancedMesh(vertGeo(), boneMat, VERT), bone = Y.bone && new THREE.Mesh(boneGeo(), boneMat);
    for (const m of [spineMesh, bone]) if (m) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; g.add(m); }
    const hole = new THREE.Mesh(new THREE.CircleGeometry(.019, 14).rotateX(-Math.PI / 2), dark); hole.visible = false; g.add(hole);
    const M0 = new V3(), M1 = new V3(), R0 = new V3(), B0 = new V3();
    const paint = (t, c, d) => { for (let i = 0; i < ROW * SIDES; i++) { const k = (t * ROW * SIDES + i) * 3, s = rnd(.75, 1.2) * (d ? .7 : 1); COL[k] = c[0] * s; COL[k + 1] = c[1] * s; COL[k + 2] = c[2] * s; } };
    function tube(t, p, n, r, flat, turn) {
      flat = flat || 1; const wide = 1 / Math.sqrt(flat), thin = flat * wide, ct = Math.cos(turn || 0), st = Math.sin(turn || 0);
      for (let i = 0; i < ROW; i++) {
        const j = Math.min(i, n - 1), a = p[Math.max(0, j - 1)], b = p[Math.min(n - 1, j + 1)], R = i < n ? r(i) : 0; t0.copy(b).sub(a); if (t0.lengthSq() < 1e-10) t0.set(0, 1, 0); t0.normalize();
        ref.set(1, 0, 0); if (Math.abs(t0.x) > .8) ref.set(0, 0, 1); t1.crossVectors(t0, ref).normalize(); t2.crossVectors(t0, t1);
        for (let k = 0; k < SIDES; k++) { const an = k / SIDES * Math.PI * 2, cw = Math.cos(an), sw = Math.sin(an), X = cw * thin, Y = sw * wide, c = X * ct - Y * st, s = X * st + Y * ct, nx0 = cw * wide, ny0 = sw * thin, nl = Math.hypot(nx0, ny0), cn = (nx0 * ct - ny0 * st) / nl, sn = (nx0 * st + ny0 * ct) / nl, o = ((t * ROW + i) * SIDES + k) * 3, nx = t1.x * c + t2.x * s, ny = t1.y * c + t2.y * s, nz = t1.z * c + t2.z * s; P[o] = p[j].x + nx * R; P[o + 1] = p[j].y + ny * R; P[o + 2] = p[j].z + nz * R; NR[o] = t1.x * cn + t2.x * sn; NR[o + 1] = t1.y * cn + t2.y * sn; NR[o + 2] = t1.z * cn + t2.z * sn; }
      }
    }
    let S = null;
    const hidden = new Map(); function hide(t, row) { if (hidden.get(t) === row) return; hidden.set(t, row); const o = (t * (ROW - 1) + row) * SIDES * 6; for (let k = 0; k < SIDES * 6; k++) geo.index.array[o + k] = 0; geo.index.needsUpdate = true; }   // (a broken strand's two ends share the mesh: the faces between them are folded away)
    function clear() { S = null; g.visible = false; }
    const tell = (kind, o) => out(Object.assign({ kind, join: type, size: Y.size * (S.k || 1), base: S.base, mob: S.mob }, o));
    // T: { base, mob, c (base frame), rx, rz, spineZ, k (scale), faces (body) }; +y in the base's frame points to the mob, or +x for the body
    function begin(T) {
      hidden.clear(); geo.index.array.set(idx); geo.index.needsUpdate = true; g.visible = true;
      S = Object.assign(T, { ropes: [], rags: [], e: .004, inside: true, torn: true, t: 0, tick: 0, drip: 0, D: 0 }); const c = S.c, k0 = S.k || 1, side = !!Y.faces;
      const toMob = Y.any ? l => l.clone() : l => at(l, S.base.obj, new V3()).sub(S.mob.obj.position).applyQuaternion(S.mob.obj.quaternion.clone().invert());
      let t = 0; for (const K of KIND) for (let i = 0; i < K.n; i++, t++) {
        const sd = i % 2 ? 1 : -1, an = (i + rnd(-.3, .3)) / K.n * Math.PI * 2 + (K.snap ? .4 : rnd(0, 6)), k = K.at ? rnd(K.at[0], K.at[1]) : 0; let a, b, brk = rnd(K.brk[0], K.brk[1]) * (side && !Y.any ? 1 : .5 + .5 * k0);
        if (side) {   // on the faces where the two halves met; it unzips from the top
          const F = S.faces[K.from] || S.faces.muscle; let q = pick(F); for (let n = 0; n < 8 && K.low && q.y > -.05; n++) q = pick(F); a = q.clone(); b = a.clone(); if (Y.any) b.addScaledVector(S.u, rnd(-.014, .014)).addScaledVector(S.w, rnd(-.014, .014)); else { b[body ? 'y' : 'x'] += rnd(-.02, .02); b.z += rnd(-.02, .02); } if (K.gut && !body) b.copy(pick(F));   // (loops cross from one side to the other)
          if (body && !K.gut) brk = K.brk[0] + (K.brk[1] - K.brk[0]) * (.25 * Math.random() + .75 * Math.max(0, Math.min(1, (.3 - q.y) / .6)));
        } else { a = K.pos ? new V3(c.x + K.pos[0] * sd, c.y - .004, c.z + K.pos[1]) : new V3(c.x + Math.cos(an) * S.rx * k, c.y - .004, c.z + Math.sin(an) * S.rz * k); b = a.clone(); if (!K.pos) { b.x += rnd(-.014, .014) * k0; b.z += rnd(-.014, .014) * k0; } b.y += .006; }
        const wa = at(a, S.base.obj, new V3()), mb = toMob(b), wb = at(mb, S.mob.obj, new V3()), p = [], q = []; for (let n = 0; n < N; n++) { p.push(wa.clone().lerp(wb, n / (N - 1))); q.push(p[n].clone()); }
        S.ropes.push({ a, b: mb, p, q, r: rnd(K.r[0], K.r[1]) * (side && !Y.any ? 1 : k0), brk, rest: .015, cut: -1, back: 1, slack: K.gut ? body ? rnd(1.35, 1.9) : rnd(1.5, 2.3) : Math.random() < .35 ? rnd(1.03, 1.13) : rnd(.95, 1.01), K, turn: side ? rnd(0, 3) : -an });
        const col = pick(K.c).map((x, k) => Y.any && !K.cloth ? x * (K.gut ? .85 : .85) * (k ? .6 : 1) : x), wa9 = rnd(0, 9); for (let v = 0; v < ROW * SIDES; v++) { const o = (t * ROW * SIDES + v) * 3, row = (v / SIDES) | 0, w = K.rings ? (row % 2 ? .7 : 1.25) : rnd(.72, 1.25) * (Y.any ? .78 + .4 * Math.sin(row * 1.7 + wa9) * Math.sin(v * .9 + wa9) : 1); COL[o] = col[0] * w; COL[o + 1] = col[1] * w; COL[o + 2] = col[2] * w; }
      }
      // bands cling to a neighbour, threads cling to the bands
      const M = KIND[0].n, R = S.ropes; if (side) R.slice(0, M).sort((x, y) => body ? x.a.y - y.a.y || x.a.z - y.a.z : Math.atan2(x.a.z, x.a.x) - Math.atan2(y.a.z, y.a.x)).forEach((r, i, L) => { if (i % 3) r.mate = L[i - 1]; }); else for (let i = 0; i < M; i++) if (i % 3) R[i].mate = R[i - 1];
      for (const r of R) if (!r.K.snap && !r.K.cloth) { const L = R.slice(0, M); r.mate = side ? L.reduce((m, q) => q.a.distanceToSquared(r.a) < m.a.distanceToSquared(r.a) ? q : m) : pick(L); }
      S.midM = toMob(c); S.root = new V3(c.x, c.y, Y.spine ? S.spineZ : c.z); S.pin = toMob(new V3(S.root.x, S.root.y + (Y.spine ? .004 : 0), S.root.z)); S.turn = S.mob.obj.quaternion.clone().invert().multiply(S.base.obj.quaternion);
      const top = at(S.pin, S.mob.obj, new V3());
      if (Y.spine) { S.v = Array.from({ length: VERT + 1 }, () => top.clone()); S.vq = S.v.map(p => p.clone()); paint(TUBES - 2, TINTS[0], true); paint(TUBES - 1, TINTS[5]); }
      for (let i = 0; i < RAGS; i++) { const p = Array.from({ length: N }, () => top.clone()); S.rags.push({ i: 1 + (Math.random() * (VERT - 1)) | 0, x: rnd(-1, 1), z: rnd(-.6, 1), len: rnd(.03, .115), r: rnd(.003, .0068), p, q: p.map(k => k.clone()), on: false }); paint(ROPES + i, pick(TINTS)); }
      geo.attributes.color.needsUpdate = true; const root = at(S.root, S.base.obj, new V3());
      if (Y.any) return;   // (the cut has its own sound and spray)
      if (body) for (const y of [.24, .08, -.08, -.22]) { const w = at(t1.set(0, y, 0), S.base.obj, new V3()); tell(y === .24 ? 'tear' : 'spray', { pos: w, root: w.clone(), n: new V3(1, 0, 0) }); } else tell('tear', { pos: top, root, n: new V3(0, 1, 0) });
    }
    // one step of a chain: fall, drag, keep off the ground
    function fall(p, q, i, dt, drag) { const x = p[i], w = q[i]; const e = drag * S.pace, vx = (x.x - w.x) * e, vy = (x.y - w.y) * e, vz = (x.z - w.z) * e; w.copy(x); x.x += vx; x.y += vy - G * dt * dt; x.z += vz; if (x.y < .008) { x.y = .008; w.x = x.x - vx * .3; w.z = x.z - vz * .3; } }
    function move(dt) {
      S.pace = Math.min(1.5, dt / (S.lastDt || dt)); S.lastDt = dt;   // (steps of changing length must not change the speed)
      const H = S.mob.obj, T = S.base && S.base.obj, n3 = Y.any ? S.n : body ? new V3(1, 0, 0) : new V3(0, 1, 0); at(S.pin, H, B0); at(S.midM, H, M1); if (T) { at(S.root, T, R0); at(S.c, T, M0); } const D = T ? R0.distanceTo(B0) : 9;
      const done = () => { S.inside = false; tell('out', { pos: Y.spine ? S.v[VERT].clone() : B0.clone().lerp(T ? R0 : B0, .5), root: T && R0.clone(), n: n3 }); };
      let free = 0; const v = S.v; if (Y.faces && !Y.any && !S.spilt && D > .12) { S.spilt = true; dummy.spillHalves(S.base, S.mob, S.plane); }
      if (Y.spine) {   // what has come out hangs between the skull and the stump, the rest is still in the body
        if (S.inside) { S.e = Math.max(S.e, D); if (S.e > LEN - .035 || !T) { S.e = LEN; S.v.forEach((p, i) => S.vq[i].copy(p)); done(); } const n = Math.floor(S.e / SP); if (n > S.tick) { S.tick = n; tell('pop', { pos: T ? R0.clone() : B0.clone() }); } }
        free = S.inside ? Math.min(VERT, Math.floor(S.e / SP)) : VERT; v[0].copy(B0); S.vq[0].copy(B0); B.copy(B0);
        for (let i = 1; i <= VERT; i++) if (i <= free) fall(v, S.vq, i, dt, .985); else { const d = i * SP - S.e; at(t1.set(S.root.x, S.root.y - d, S.root.z + Math.min(.045, d * .14)), T, v[i]); S.vq[i].copy(v[i]); }
        for (let k = 0; k < 10; k++) { for (let i = 1; i <= VERT; i++) link(v[i - 1], v[i], SP, i === 1 ? 0 : i - 1 <= free ? 1 : 0, i <= free ? 1 : 0, true); for (let i = 2; i <= free; i++) { t3.copy(v[i]).sub(v[i - 2]); const l = t3.length(), m = SP * 1.82; if (l > 1e-6 && l < m) { t3.multiplyScalar((m - l) / l * .35); v[i].add(t3); S.vq[i].add(t3); if (i > 2) { v[i - 2].sub(t3); S.vq[i - 2].sub(t3); } } } v[0].copy(B); }
        { const top = 3.2 * dt; for (let i = 1; i <= VERT; i++) { t3.copy(v[i]).sub(S.vq[i]); if (t3.length() > top) S.vq[i].copy(v[i]).sub(t3.setLength(top)); } }   // (heavy: it swings, it never whips)
      } else if (S.inside && !Y.any) {
        S.e = Math.max(S.e, D);
        if (Y.bone) { if (!S.tick && S.e > .022) { S.tick = 1; tell('joint', { pos: R0.clone() }); } if (S.e > .085 * (S.k || 1) + .02) done(); }        // the ball comes out of its socket
        else { const n = Math.floor(S.e / .042); if (n > S.tick) { S.tick = n; tell('pop', { pos: T ? at(body ? t1.set(0, .26 - n * .055, 0) : S.c, T, new V3()) : B0.clone() }); } if (S.e > .4) done(); }   // rib by rib
      }
      // the strands
      let whole = 0; const up = Y.any ? S.n.clone() : new V3(0, 1, 0); if (T) up.applyQuaternion(T.quaternion);
      for (const r of S.ropes) {
        const K = r.K, p = r.p, q = r.q; if (T) at(r.a, T, A); at(r.b, H, B);
        if (r.cut < 0) { const d = T ? A.distanceTo(B) : 9; r.rest = Math.max(r.rest, Math.min(d, K.gut ? body ? .45 : .34 : 9) * r.slack); if (d > .1) r.brk -= dt * (K.gut ? .01 : .02); if (d > r.brk) { r.cut = 2 + (Math.random() * (N - 4)) | 0; r.half = Math.min(K.gut ? .34 : .16, r.rest * .5) / (N / 2); if (K.snap) tell('snap', { what: K.snap, pos: p[r.cut].clone(), a: r.a, n: n3 }); } else whole++; }
        if (r.cut >= 0) r.back += ((K.gut ? .9 : .62) - r.back) * Math.min(1, dt * 7);                       // a snapped end springs back and hangs
        const seg = r.cut < 0 ? r.rest / (N - 1) : r.half * r.back;
        if (T || r.cut < 0) { p[0].copy(A); q[0].copy(A); } p[N - 1].copy(B); q[N - 1].copy(B);
        for (let i = 1; i < N - 1; i++) fall(p, q, i, dt, .96);
        // like cheese: the stretched middle necks in toward the core, and neighbours stick together and part again at the ends
        if (r.cut < 0 && T && !K.cloth && !K.gut) { const m = r.mate, k0 = Math.min(1, A.distanceTo(B) * 7); for (let i = 2; i < N - 2; i++) { const u = i / (N - 1), w = Math.sin(Math.PI * u) * k0; if (!body) p[i].lerp(t2.copy(M0).lerp(M1, u), (Y.bone ? .028 : Y.faces ? .022 : .05) * w); if (m && m.cut < 0) p[i].lerp(m.p[i], (Y.faces ? .3 : .22) * w); } }
        if (T && Y.faces && !body) for (let i = 1; i < N - 1; i++) {   // slack lies in coils on the open stump, not inside it
          t2.copy(p[i]).sub(M0); const y = t2.dot(up); if (y > .012 || y < -.25) continue; t3.copy(up).multiplyScalar(y); t2.sub(t3); if (t2.lengthSq() > .017) continue; p[i].addScaledVector(up, .012 - y); q[i].lerp(p[i], .7); }
        for (let k = 0; k < 5; k++) for (let i = 1; i < N; i++) if (i - 1 !== r.cut) link(p[i - 1], p[i], seg, i === 1 ? 0 : 1, i === N - 1 ? 0 : 1);
      }
      S.whole = whole; S.D = D;
      for (const r of S.rags) {   // rags of meat on the spine
        r.on = r.i <= free; if (!r.on) { for (const k of r.p) k.copy(v[r.i]); for (const k of r.q) k.copy(v[r.i]); continue; }
        t1.set(r.x * .012, 0, r.z * .012).applyQuaternion(H.quaternion).add(v[r.i]); r.p[0].copy(t1); r.q[0].copy(t1); for (let i = 1; i < N; i++) fall(r.p, r.q, i, dt, .96); for (let k = 0; k < 4; k++) for (let i = 1; i < N; i++) link(r.p[i - 1], r.p[i], r.len / (N - 1), i === 1 ? 0 : 1, 1);
      }
      // blood runs down it all and drops off the low points
      S.t += dt; S.drip -= dt * Y.size * (1 + Math.min(4, 40 * Math.abs(D - (S.was || D)))); S.was = D;
      if (S.drip < 0 && S.t < 12) { S.drip = rnd(.02, .07) * (1 + S.t * .4); const r = pick(S.ropes), low = !Y.spine || Math.random() < .5 ? r.p[2 + (Math.random() * (N - 4)) | 0] : v[1 + (Math.random() * Math.max(1, free)) | 0]; tell('drip', { pos: low.clone() }); }
    }
    const mt = new THREE.Matrix4(), ex = new V3(), ey = new V3(), ez = new V3(), sc = new V3();
    function draw() {
      S.ropes.forEach((r, t) => {
        const K = r.K, len = r.cut < 0 ? r.rest : r.half * r.back * N, tear = K.snap === 'tear', soft = tear ? .06 : .16, thin = Math.sqrt(soft / (soft + len)), gone = r.cut >= 0 && !S.base;
        tube(t, r.p, N, i => {
          const u = i / (N - 1), e = Math.min(u, 1 - u), belly = tear ? .5 + .5 * Math.pow(Math.abs(2 * u - 1), 1.5) : .85 + .15 * Math.abs(2 * u - 1); let k = (thin * belly + (1 - thin) * .1) * (1 + (tear ? .8 : .35) * Math.exp(-e / .09));
          if (K.rings) k = thin * (i % 2 ? 1.06 : .9) + .12; if (K.gut) k = (.72 + .28 * thin) * (1 + .2 * Math.sin(i * 2.4 + t)); if (K.cloth) k = 1; else if (Y.any && !K.gut) k *= 1 + .3 * Math.sin(i * 2.1 + t * 1.7);
          if (r.cut >= 0) { const near = i <= r.cut ? r.cut - i : i - r.cut - 1; k *= near === 0 ? (K.rings || K.gut ? .8 : .05) : near === 1 ? (tear ? .75 : 1.1) : 1; if (gone && i <= r.cut) k = 0; }
          return r.r * k; }, K.flat, r.turn);
        if (r.cut >= 0) hide(t, r.cut);
      });
      S.rags.forEach((r, k) => tube(ROPES + k, r.p, N, i => r.on ? r.r * (1.2 - .7 * i / (N - 1)) * (i === N - 2 ? 1.5 : i === N - 1 ? 0 : 1) : 0));
      if (Y.spine) {   // the meat on the front of the spine, the cord behind, the bones
        const back = new V3(0, 0, 1).applyQuaternion(S.mob.obj.quaternion), out1 = i => i * SP <= S.e + .004;
        for (const [t, off, rad] of [[TUBES - 2, -.011, .0098], [TUBES - 1, .011, .0042]]) tube(t, S.v.map(p => p.clone().addScaledVector(back, off)), VERT + 1, i => out1(i) ? rad * big * (1 + .28 * Math.sin(i * 2.3)) * (i === VERT ? .3 : 1) : 0);
        for (let i = 0; i < VERT; i++) {
          const a = S.v[i], b = S.v[i + 1]; ey.copy(a).sub(b); if (ey.lengthSq() < 1e-9) ey.set(0, 1, 0); ey.normalize(); ex.crossVectors(ey, back); if (ex.lengthSq() < 1e-4) ex.set(1, 0, 0); ex.normalize(); ez.crossVectors(ex, ey);
          const s = (i + .3) * SP <= S.e ? (.9 + .03 * i) * big : 1e-4; mt.makeBasis(ex, ey, ez); mt.scale(sc.set(s, s, s)); mt.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); spineMesh.setMatrixAt(i, mt);
        }
        spineMesh.instanceMatrix.needsUpdate = true;
      }
      if (bone) { at(S.pin, S.mob.obj, bone.position); bone.quaternion.copy(S.mob.obj.quaternion).multiply(S.turn); bone.scale.setScalar(S.k || 1); }
      geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
      hole.visible = !!S.base && (Y.spine ? !S.inside : !!Y.bone && S.D > .02); if (hole.visible) { at(t1.copy(S.root).setY(S.root.y + .0015), S.base.obj, hole.position); hole.quaternion.copy(S.base.obj.quaternion); hole.scale.setScalar(Y.spine ? 1 : .8 * (S.k || 1)); }
    }
    function update(dt, wdt, pulled) {
      if (!S) return; S.pulled = pulled; S.mob = piece(S.mobName, S.mob); if (!S.mob) { clear(); return; } S.base = piece(S.baseName, S.base);
      const still = b => !b || b.body.sleepState === 2; if (S.t > 5 && still(S.mob) && still(S.base) && S.drawn) return;   // it has come to rest: leave it lie
      if (Y.any && dt > 0) {   // strands between pieces that have stopped moving settle quickly and then cost nothing; slow ones take turns
        const sp = b => b && b.body.sleepState !== 2 ? b.body.velocity.norm() + b.body.angularVelocity.norm() * .1 : 0, v = pulled ? 9 : Math.max(sp(S.mob), sp(S.base)); S.calm = v < .16 ? (S.calm || 0) + dt : v > .3 ? 0 : S.calm || 0;
        if (S.t > 1.4 && S.calm > .7) return; if (v < .5 && S.t > .8 && live().length > 2 && (S.turn2 = !S.turn2)) { S.owed = dt; return; }
        if (S.owed) { const o = S.owed; S.owed = 0; const n = 2; for (let k = 0; k < n && S; k++) move(((wdt || dt) + o) / n); if (S) draw(); return; }
      }
      S.drawn = S.t > 5; if (dt > 0) { const n = live().length > 2 ? 1 : Math.min(3, Math.max(1, Math.round(dt * 120))); for (let k = 0; k < n && S; k++) move((wdt || dt) / n); } if (S) draw();
    }
    return { type, begin, update, clear, get state() { return S; } };
  }

  /* ---------- all of them ---------- */
  const tears = {}; let pair = null, last = null;
  const live = () => Object.values(tears).filter(t => t.state);
  function clear() { for (const t of Object.values(tears)) t.clear(); for (const g of guts) g.clear(); pair = null; last = null; }
  /* A cut has just gone through: string the two halves together. The strands start on what's really there (points on the
     section's own muscle, fat, organs and cloth). Strands already on the piece that was cut stay with the side they're on. */
  function sliced(ev) {
    const [ko, mo] = ev.objs, K = ko && ko.userData.piece, M = mo && mo.userData.piece; if (!K || !M || !dummy.pieces.includes(K) || !dummy.pieces.includes(M) || !ko.userData.section) return;
    const sec = ko.userData.section, n = sec.normal.clone().normalize(), d0 = n.dot(sec.centre), hand = (o, l) => o && o.obj === ev.from ? (n.dot(l) - d0 < 0 ? K : M) : o;
    for (const t of live()) { const S = t.state; S.base = hand(S.base, S.c); S.mob = hand(S.mob, S.midM); if (S.base) S.baseName = S.base.name; if (S.mob) S.mobName = S.mob.name; }
    for (const g of guts) if (g.state && g.state.base) g.state.base = hand(g.state.base, g.state.root);
    const faces = {}; let N = 0;
    for (const o of ko.userData.src || []) if (o.isCap) {
      const P = o.g.pos, I = o.g.idx, on = i => Math.abs(P[i * 3] * n.x + P[i * 3 + 1] * n.y + P[i * 3 + 2] * n.z - d0) < .002, L = []; let sum = 0; const v = (i, w) => w.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      for (let i = 0; i < I.length; i += 3) if (on(I[i]) && on(I[i + 1]) && on(I[i + 2])) { v(I[i], t0); v(I[i + 1], t1).sub(t0); v(I[i + 2], t2).sub(t0); const a = t1.cross(t2).length(); if (a > 1e-9) L.push([sum += a, I[i], I[i + 1], I[i + 2]]); }
      if (!L.length) continue; const F = faces[o.name] || (faces[o.name] = []);
      for (let k = 0; k < 26; k++) { const x = Math.random() * sum, T = L.find(l => l[0] >= x) || L[0]; let a = Math.random(), b = Math.random(); if (a + b > 1) { a = 1 - a; b = 1 - b; } const p = v(T[1], new V3()); F.push(p.addScaledVector(v(T[2], t1).sub(v(T[1], t0)), a).addScaledVector(v(T[3], t2).sub(t0), b)); N++; }
    }
    if (!faces.muscle) { const k = faces.skin || faces.brain || Object.values(faces)[0]; if (!k) return; faces.muscle = k; }
    const big = /^torso/.test(K.name), type = big ? 'sliceBody' : 'slice', most = 4; let t = null;
    for (let i = 0; i < most; i++) { const q = tears[type + i] || (tears[type + i] = makeTear(type)); if (!q.state) { t = q; break; } if (!t || q.state.t > t.state.t) t = q; }   // (the oldest gives way)
    const u = new V3().crossVectors(n, Math.abs(n.x) < .8 ? t0.set(1, 0, 0) : t0.set(0, 0, 1)).normalize();
    t.begin({ base: K, mob: M, baseName: K.name, mobName: M.name, c: sec.centre.clone(), n, u, w: new V3().crossVectors(n, u), rx: .1, rz: .1, faces, k: Math.max(.55, Math.min(1.1, sec.size / (big ? .2 : .085))) });
  }
  // built (and their shaders with them) while the game loads, so the first cut doesn't stop to do it
  function warm() { for (const id of ['sliceBody0', 'sliceBody1', 'slice0', 'slice1']) tears[id] = tears[id] || makeTear(id.slice(0, -1)); }

  /* ---------- guts, by hand ----------
     Reach into an open body, close your hand and pull: a rope of gut comes out after it, a coil at a time, till the end
     tears free. It stays wherever you let go of it, and any part of it can be picked up again. */
  const GN = 34, GSP = .032, GR = .0125;
  function makeGut() {
    const ROWS = (GN - 1) * 3 + 1, P = new Float32Array(ROWS * SIDES * 3), NR = P.slice(), COL = P.slice(), UV = new Float32Array(ROWS * SIDES * 2), idx = [];
    for (let i = 0; i < ROWS; i++) for (let k = 0; k < SIDES; k++) { const o = i * SIDES + k; if (i < ROWS - 1) { const b = i * SIDES + (k + 1) % SIDES; idx.push(o, b, b + SIDES, o, b + SIDES, o + SIDES); } UV[o * 2] = (k < 4 ? k : 8 - k) / 4; UV[o * 2 + 1] = i * .13; }
    const geo = new THREE.BufferGeometry(); for (const [n, a, w] of [['position', P, 3], ['normal', NR, 3], ['color', COL, 3], ['uv', UV, 2]]) geo.setAttribute(n, new THREE.BufferAttribute(a, w).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, gutMat); mesh.visible = false; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
    let S = null; const free = () => Math.min(GN - 1, Math.floor(S.e / GSP)), R = new V3();
    function begin(base, root, n, i, pos) {
      const w = at(root, base.obj, new V3()), c0 = pick(GUTS); S = { base, root: root.clone(), n: n.clone(), p: Array.from({ length: GN }, () => w.clone()), q: Array.from({ length: GN }, () => w.clone()), e: .03, hold: new Map([[i, { k: 5, pos: pos.clone(), to: pos.clone() }]]), tick: 0, t: 0, still: 0, lump: Math.random() * 9 };
      for (let r = 0; r < ROWS; r++) for (let k = 0; k < SIDES; k++) { const o = (r * SIDES + k) * 3, m = .82 + .3 * Math.sin(r * .9 + S.lump) * Math.sin(r * .37) + rnd(-.1, .1), b = rnd(0, 1) < .1 ? .55 : 1; const vein = Math.sin(r * .5 + k * 1.57 + S.lump) > .86 ? .45 : 1; COL[o] = c0[0] * .82 * m * (vein < 1 ? .7 : 1); COL[o + 1] = c0[1] * .5 * m * b * vein; COL[o + 2] = c0[2] * .5 * m * b * vein; }
      geo.attributes.color.needsUpdate = true; mesh.visible = true;
    }
    const say = (kind, pos, what) => out({ kind, what, join: 'gut', size: .5, pos: pos.clone(), n: new V3(0, 1, 0), base: S.base, mob: S.base });
    function step(dt) {
      const p = S.p, q = S.q; S.pace = Math.min(1.5, dt / (S.lastDt || dt)); S.lastDt = dt; if (S.base) at(S.root, S.base.obj, R);
      for (const h of S.hold.values()) { h.pos.copy(h.to); if (S.base) S.e = Math.max(S.e, h.k * GSP + h.pos.distanceTo(R) * 1.32 + .05); }
      if (S.base) { const n = Math.floor(S.e / .11); if (n > S.tick) { S.tick = n; say('snap', R, 'gut'); } if (S.e > GN * GSP) { say('snap', R, 'gut'); say('pop', R); S.base = null; S.e = 9; } }
      const f = S.base ? free() : GN - 1, held = new Map([...S.hold.values()].map(h => [h.k, h])), up = S.base && t2.copy(S.n).applyQuaternion(S.base.obj.quaternion).clone(); let mv = 0;
      for (let i = 0; i < GN; i++) {
        const h = held.get(i); if (h) { q[i].copy(p[i]); p[i].copy(h.pos); continue; } if (i > f) { p[i].copy(R); q[i].copy(R); continue; }
        const x = p[i], w = q[i], e = .975 * S.pace; let vx = (x.x - w.x) * e, vy = (x.y - w.y) * e, vz = (x.z - w.z) * e; const l = Math.hypot(vx, vy, vz), top = 7 * dt; if (l > top) { vx *= top / l; vy *= top / l; vz *= top / l; } mv = Math.max(mv, l / dt);
        w.copy(x); x.x += vx; x.y += vy - G * dt * dt; x.z += vz;
      }
      const wt = i => held.has(i) || i > f ? 0 : 1;
      for (let k = 0; k < 9; k++) { for (let i = 1; i <= f; i++) link(p[i - 1], p[i], GSP, wt(i - 1), wt(i)); if (S.base && f < GN - 1) link(p[f], R, GSP, wt(f), 0); for (let i = 2; i <= f; i++) { t3.copy(p[i]).sub(p[i - 2]); const l = t3.length(), m = GSP * 1.15; if (l > 1e-6 && l < m) { t3.multiplyScalar((m - l) / l * .25); if (wt(i)) p[i].add(t3); if (wt(i - 2)) p[i - 2].sub(t3); } } }   // (it bends, it doesn't fold flat)
      for (let i = 0; i <= f; i++) if (wt(i)) {
        if (S.base) { t3.copy(p[i]).sub(R); const y = t3.dot(up); if (y < GR && y > -.12 && t3.addScaledVector(up, -y).lengthSq() < .008) p[i].addScaledVector(up, GR - y); }       // lies on the opening, not back inside
        const g = phys.ground ? phys.ground(p[i]) : 0; if (p[i].y < g + GR) { p[i].y = g + GR; q[i].x += (p[i].x - q[i].x) * .55; q[i].z += (p[i].z - q[i].z) * .55; q[i].y = p[i].y; }
      }
      S.t += dt; S.still = !S.hold.size && mv < .06 && (!S.base || S.base.body.sleepState === 2) ? S.still + dt : 0;
      if (Math.random() < dt * (S.hold.size ? 14 : 5) && S.t < 40 && S.still < 1) out({ kind: 'drip', join: 'gut', size: .5, pos: p[(Math.random() * (f + 1)) | 0].clone() });
    }
    const c = new V3(), c1 = new V3(), tan = new V3();
    function draw() {
      const p = S.p, f = S.base ? S.e / GSP : 99;
      for (let r = 0; r < ROWS; r++) {
        const i = Math.min(GN - 2, (r / 3) | 0), u = r / 3 - i, u2 = u * u, u3 = u2 * u, a = p[Math.max(0, i - 1)], b = p[i], d = p[i + 1], e = p[Math.min(GN - 1, i + 2)];   // a smooth curve through the points
        c.copy(a).multiplyScalar(-.5 * u3 + u2 - .5 * u).addScaledVector(b, 1.5 * u3 - 2.5 * u2 + 1).addScaledVector(d, -1.5 * u3 + 2 * u2 + .5 * u).addScaledVector(e, .5 * u3 - .5 * u2);
        tan.copy(a).multiplyScalar(-1.5 * u2 + 2 * u - .5).addScaledVector(b, 4.5 * u2 - 5 * u).addScaledVector(d, -4.5 * u2 + 4 * u + .5).addScaledVector(e, 1.5 * u2 - u);
        if (tan.lengthSq() < 1e-10) tan.set(0, 1, 0); tan.normalize(); if (r === 0) t1.crossVectors(tan, Math.abs(tan.y) < .9 ? c1.set(0, 1, 0) : c1.set(1, 0, 0)).normalize(); else t1.addScaledVector(tan, -t1.dot(tan)).normalize(); if (!(t1.lengthSq() > .5)) t1.set(1, 0, 0); t2.crossVectors(tan, t1);
        const tight = b.distanceTo(d) / GSP, rr = i > f + 1 ? 0 : GR * (1.1 + .17 * Math.sin(r * 1.15 + S.lump) + .12 * Math.sin(r * .29)) * Math.sqrt(Math.min(1, (Math.min(r, ROWS - 1 - r) + .02) / 3)) * (tight > 1.05 ? 1 / Math.sqrt(tight) : 1);
        { const w = .0075 * Math.max(.25, 1 - Math.max(0, tight - .98) * 6); c.addScaledVector(t1, w * Math.sin(r * .37 + S.lump)).addScaledVector(t2, w * Math.cos(r * .49 + S.lump)); }
        for (let k = 0; k < SIDES; k++) { const w = k / SIDES * 6.2832, x = Math.cos(w), y = Math.sin(w), o = (r * SIDES + k) * 3, nx = t1.x * x + t2.x * y, ny = t1.y * x + t2.y * y, nz = t1.z * x + t2.z * y; P[o] = c.x + nx * rr; P[o + 1] = c.y + ny * rr; P[o + 2] = c.z + nz * rr; NR[o] = nx; NR[o + 1] = ny; NR[o + 2] = nz; }
      }
      geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    }
    return { get state() { return S; }, begin, clear() { S = null; mesh.visible = false; },
      near(pos, r) { if (!S) return -1; let m = -1, d = r; for (let i = Math.min(GN - 1, free()); i >= 0; i--) { const k = S.p[i].distanceTo(pos); if (k < d) { d = k; m = i; } } return m; },
      update(dt, wdt) { if (!S || S.still > 1.5) return; if (S.base && !dummy.pieces.includes(S.base)) S.base = null; if (!S.base && S.e < 9) S.e = 9; if (dt > 0) { const n = Math.min(3, Math.max(1, Math.round(dt * 120))); for (let k = 0; k < n; k++) step((wdt || dt) / n); } draw(); } };
  }
  const gutMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .16, envMapIntensity: 1 });
  const guts = [makeGut(), makeGut(), makeGut()], gv = new V3(), gn = new V3();
  // hand i closes at pos: on a rope of gut lying there, or inside an open body. True if it has hold of some.
  function gutGrab(i, pos, reach) {
    reach = reach || .07; let best = null; for (const g of guts) { const k = g.near(pos, reach); if (k >= 0) best = [g, k]; }
    if (best) { const S = best[0].state; S.still = 0; S.hold.set(i, { k: best[1], pos: S.p[best[1]].clone(), to: pos.clone() }); return true; }
    for (const p of dummy.pieces) {
      const U = p.obj.userData, s = U.section; if (!/^torso/.test(p.name) || !s || !U.src || (p.gutted || 0) >= 2 || !U.src.some(o => o.name === 'organs')) continue; p.obj.updateMatrixWorld(true);
      gn.copy(s.normal).transformDirection(p.obj.matrixWorld); gv.copy(s.centre).applyMatrix4(p.obj.matrixWorld).sub(pos).negate(); const y = gv.dot(gn); if (y > reach * .9 || y < -.16 || gv.addScaledVector(gn, -y).length() > .085 + reach * .3) continue;
      let g = guts.find(g => !g.state) || guts.filter(g => !g.state.hold.size).sort((a, b) => b.state.t - a.state.t)[0]; if (!g) return false; p.gutted = (p.gutted || 0) + 1;
      g.begin(p, s.centre.clone(), s.normal.clone().normalize(), i, pos); const S = g.state; out({ kind: 'snap', what: 'gut', join: 'gut', size: .5, pos: pos.clone(), n: new V3(0, 1, 0), base: p, mob: p }); return true;
    }
    return false;
  }
  const gutHeld = i => { for (const g of guts) if (g.state && g.state.hold.has(i)) return g.state; return null; };
  // where the hand is now; null lets go
  function gutDrive(i, pos) { const S = gutHeld(i); if (!S) return; if (pos) S.hold.get(i).to.copy(pos); else S.hold.delete(i); S.still = 0; }
  // tear the join called key (dummy.joinBetween). Returns the tear, or null if it wouldn't come
  function begin(key, a, b) {
    const T = dummy.tear(key, a, b); if (!T) return null; if (T.type === 'waistBare') key = 'waistBare'; const type = T.type || (key === 'body' ? 'body' : key === 'neck' ? 'head' : 'limb'); let id = key; if (tears[id] && tears[id].state && tears[id].state.whole) id += '2';
    const t = tears[id] || (tears[id] = makeTear(type)); t.begin(Object.assign(T, { baseName: T.base.name, mobName: T.mob.name })); last = t; return t;
  }
  // while strands hold, they draw the two parts together: sticky, not springy, so they sag back and don't snap back
  const pa = new V3(), pb = new V3(), qb = new Q(), J = new CANNON.Vec3(), W = new CANNON.Vec3();
  const end = (l, b, v) => v.copy(l).applyQuaternion(qb.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)).add(t3.set(b.position.x, b.position.y, b.position.z));
  phys.before.push(h => { for (const t of live()) {
    const S = t.state; if (!S.whole || !S.base || S.pulled) continue; const a = S.mob.body, b = S.base.body; if (a.sleepState === 2 && b.sleepState === 2) continue; end(S.midM, a, pa); end(S.c, b, pb);
    t0.copy(pb).sub(pa); const D = t0.length(); if (D < .03) continue; t0.divideScalar(D);
    const vr = (b.velocity.x - a.velocity.x) * t0.x + (b.velocity.y - a.velocity.y) * t0.y + (b.velocity.z - a.velocity.z) * t0.z, cl = t.type.startsWith('slice') ? .45 : 1, m = cl * Math.min(1, Math.min(a.mass, b.mass) / 1.5), F = Math.max(0, Math.min(30, S.whole * 4 * D) + 9 * vr) * h * m;
    J.set(t0.x * F, t0.y * F, t0.z * F); W.set(a.position.x + (pa.x - a.position.x) * .4, a.position.y + (pa.y - a.position.y) * .4, a.position.z + (pa.z - a.position.z) * .4); if (a.sleepState !== 2) a.applyImpulse(J, W);   // (a sleeping body would store it up and drag what it's joined to)
    J.set(-t0.x * F, -t0.y * F, -t0.z * F); W.set(b.position.x + (pb.x - b.position.x) * .4, b.position.y + (pb.y - b.position.y) * .4, b.position.z + (pb.z - b.position.z) * .4); if (b.sleepState !== 2) b.applyImpulse(J, W);
  } });
  /* Call after the bodies have been placed for the frame. wdt: the world's time, slower for a moment when something tears. */
  function update(dt, wdt) {
    for (const ev of dummy.events) if (ev.cut && !ev.strung && ev.objs) { ev.strung = true; sliced(ev); }
    for (const g of guts) g.update(dt, wdt);
    const [h, o] = props.held;
    if (!h || !o || h.prop || o.prop) pair = null;
    else {
      const d = h.hand.pos.distanceTo(o.hand.pos); if (!pair || pair.h !== h || pair.o !== o) { const t = live().find(t => { const n = [h.item, o.item]; return n.includes(t.state.mob) && n.includes(t.state.base); }); pair = { h, o, d, tear: t || null, key: t ? null : dummy.joinBetween(h.item, o.item), v: h.hand.pos.clone().sub(o.hand.pos) }; }
      if (pair.key && d - pair.d > .03) {
        // two hands on the body: pulled sideways it splits down the middle, pulled lengthwise the top comes off the bottom
        let key = pair.key; const a = h.item, b = o.item; pair.key = null;
        if (key === 'body') { const v = h.hand.pos.clone().sub(o.hand.pos).sub(pair.v), q = a.obj.quaternion, up = v.dot(new V3(0, 1, 0).applyQuaternion(q)), across = v.dot(new V3(1, 0, 0).applyQuaternion(q)); if (Math.abs(up) > Math.abs(across)) { key = 'waist'; pair.up = up; } }
        const up = pair.up, t = begin(key, a, b); pair.tear = t || (key === 'waist' ? begin(key = 'body', a, b) : null);
        if (t && key === 'waist') {   // each hand keeps the half it's pulling
          const S = t.state, of = (L, it) => L.find(p => p.name.slice(0, 6) === it.name.slice(0, 6)) || L[0], hold = [h, o].map(k => ({ pos: k.hand.pos.clone(), quat: k.hand.quat.clone() })), top = up > 0 ? 0 : 1;
          props.take(0, hold[0], { item: of(top === 0 ? S.high : S.low, a), prop: false }); props.take(1, hold[1], { item: of(top === 1 ? S.high : S.low, b), prop: false }); pair = { h: props.held[0], o: props.held[1], d, tear: t, key: null };
        }
      }
    }
    for (const t of live()) t.update(dt, wdt, !!(pair && pair.tear === t));
    const S = last && last.state;   // nobody's holding the body up any more: it goes over
    if (S && !S.fell) { S.loose = props.held.some(k => k && !k.prop && k.item !== S.mob) ? 0 : (S.loose || 0) + dt; if (S.loose > (S.whole ? .6 : .02)) { S.fell = true; dummy.topple(); } }
    return 0;
  }
  return { update, clear, begin, tears, live, warm, guts, gutGrab, gutHeld, gutDrive, get state() { return last && last.state; } };
}
