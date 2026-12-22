/* Modelled props: the longsword, its scabbard, the bell post, barrels, buckets, stools, crates and stones, built from
   lofted and turned sections instead of plain boxes and cylinders. Every function returns geometry (position, normal,
   uv) or fills a group; nothing here knows about physics. */
const KIT = (() => {
  const V3 = THREE.Vector3;
  /* Skin a stack of rings (each the same number of [x, y, z] points, counter-clockwise seen from the far end).
     hard: every strip along the length has its own normals (crisp edges); otherwise it's smooth all round. */
  function loft(rings, opt) {
    opt = opt || {}; const n = rings[0].length, m = rings.length, P = [], U = [], I = [];
    const len = [0]; for (let i = 1; i < m; i++) { const c = r => { let x = 0, y = 0, z = 0; for (const p of r) { x += p[0]; y += p[1]; z += p[2]; } return [x / n, y / n, z / n]; }, a = c(rings[i - 1]), b = c(rings[i]); len.push(len[i - 1] + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
    const per = [0]; for (let j = 0; j < n; j++) { const r = rings[m >> 1], a = r[j], b = r[(j + 1) % n]; per.push(per[j] + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
    const t = opt.tile || 1, add = (p, u, v) => { P.push(p[0], p[1], p[2]); U.push(u, v); return P.length / 3 - 1; };
    if (opt.hard) for (let j = 0; j < n; j++) {
      const b0 = P.length / 3; for (let i = 0; i < m; i++) { add(rings[i][j], per[j] / t, len[i] / t); add(rings[i][(j + 1) % n], per[j + 1] / t, len[i] / t); }
      for (let i = 0; i < m - 1; i++) { const a = b0 + i * 2; I.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    } else {
      for (let i = 0; i < m; i++) for (let j = 0; j <= n; j++) add(rings[i][j % n], per[j] / t, len[i] / t);
      for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; I.push(a, a + 1, b + 1, a, b + 1, b); }
    }
    if (opt.caps !== false) for (const e of [0, m - 1]) {
      const r = rings[e], c = [0, 0, 0]; for (const p of r) for (let k = 0; k < 3; k++) c[k] += p[k] / n;
      const o = add(c, .5, .5), s = r.map(p => add(p, .5 + (p[0] - c[0]) / t, .5 + (p[2] - c[2]) / t));
      for (let j = 0; j < n; j++) e ? I.push(o, s[j], s[(j + 1) % n]) : I.push(o, s[(j + 1) % n], s[j]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    if (!opt.hard) {   // close the seam
      const N = g.attributes.normal; for (let i = 0; i < m; i++) { const a = i * (n + 1), b = a + n, v = new V3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
    }
    return g;
  }
  // a ring in the x-z plane at height y (counter-clockwise seen from +y): f(angle) -> radius, or [rx, rz]
  const ring = (y, n, f, cx, cz) => Array.from({ length: n }, (_, k) => { const a = -k / n * Math.PI * 2, r = f(a), rx = r.length ? r[0] : r, rz = r.length ? r[1] : r; return [(cx || 0) + Math.cos(a) * rx, y, (cz || 0) + Math.sin(a) * rz]; });
  const turn = (prof, n, opt) => loft(prof.map(([r, y]) => ring(y, n || 20, () => Math.max(r, 1e-4))), opt);
  // a box with its edges planed off and its texture at real-world scale
  function plank(w, h, d, tile, bev) {
    const b = bev === undefined ? Math.min(w, h, d) * .12 : bev, r = (y, k) => { const x = w / 2 - k, z = d / 2 - k, c = b; return [[x, y, -z + c], [x - c, y, -z], [-x + c, y, -z], [-x, y, -z + c], [-x, y, z - c], [-x + c, y, z], [x - c, y, z], [x, y, z - c]]; };
    return loft([r(-h / 2, b), r(-h / 2 + b, 0), r(h / 2 - b, 0), r(h / 2, b)], { hard: true, tile: tile || 1 });
  }
  const mesh = (g, m, par, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = !(m.userData && m.userData.trim); o.receiveShadow = true; if (par) par.add(o); return o; };

  /* ---------- the longsword ---------- */
  function sword(obj, M, L) {
    const lerp = THREE.MathUtils.lerp, ss = THREE.MathUtils.smoothstep, bl = L.TIP - L.BLADE0, rows = [];
    // blade: a hollow fuller down two thirds of it, running out into a stiff diamond ridge, then a drawn point
    for (let i = 0; i <= 26; i++) {
      const u = i / 26, tip = ss(u, .84, 1), y = L.BLADE0 - .012 + (bl + .012) * u;
      const w = Math.max(.0004, lerp(.0275, .0185, u) * Math.sqrt(Math.max(0, 1 - tip * tip))), t = Math.max(.0003, lerp(.0046, .0027, u) * (1 - tip * .85)), f = 1 - ss(u, .56, .7);
      const half = [[1, .05], [.78, lerp(.40, .62, f)], [.44, lerp(.72, 1, f)], [.3, lerp(.82, .58, f)], [0, lerp(1, .36, f)]], r = [];
      for (const [a, b] of half) r.push([a * w, y, -b * t]); for (const [a, b] of half.slice(0, 4).reverse()) r.push([-a * w, y, -b * t]);
      for (const [a, b] of half) r.push([-a * w, y, b * t]); for (const [a, b] of half.slice(0, 4).reverse()) r.push([a * w, y, b * t]);
      rows.push(r);
    }
    mesh(loft(rows, { hard: true }), M.steel, obj);
    // cross-guard: octagonal, waisted, its arms sweeping toward the blade and flaring at the ends
    const gr = []; for (let i = 0; i <= 20; i++) {
      const s = i / 10 - 1, a = Math.abs(s), end = ss(a, .8, 1), h = lerp(.0098, .0066, ss(a, .05, .55)) + end * .0052 - (a > .985 ? .0035 : 0), d = lerp(.0135, .0075, ss(a, .05, .5)) + end * .0018 - (a > .985 ? .002 : 0), y = L.GUARD + a * a * .015;
      gr.push(Array.from({ length: 8 }, (_, k) => { const an = (k + .5) / 8 * Math.PI * 2; return [s * .108, y + Math.cos(an) * h, Math.sin(an) * d]; }));
    }
    mesh(loft(gr, { hard: true }), M.steel, obj);
    // the little leather rain-guard over the shoulder of the blade
    const oval = (y, rx, rz, n) => ring(y, n || 18, () => [rx, rz]);
    mesh(loft([oval(L.GUARD + .007, .0285, .0125), oval(L.GUARD + .02, .0285, .009), oval(L.GUARD + .03, .02, .0066)], { tile: .12 }), M.leather, obj);
    // grip: an oval hand-and-a-half handle, swelling at the middle, bound in cord under leather, with raised rings
    const g0 = L.GRIP0, g1 = L.GRIP1 + .004, gl = g1 - g0, rr = [], N = 56;
    for (let i = 0; i <= N; i++) {
      const u = i / N, y = g0 + gl * u; let r = .0138 + .0016 * Math.sin(Math.PI * u) + (1 - u) * -.0008; r += Math.pow(Math.max(0, Math.cos(u * Math.PI * 2 * 21)), 2) * .0006;
      for (const c of [.02, .5, .98]) r += .0022 * Math.exp(-Math.pow((u - c) * gl / .0032, 2));
      rr.push(ring(y, 16, () => [r * 1.1, r * .92]));
    }
    mesh(loft(rr, { tile: .12 }), M.leather, obj);
    // pommel: a scent-stopper, facetted, with its peened rivet
    const py = L.POMMEL, pr = [[.0125, .03], [.0142, .026], [.0142, .023], [.0165, .019], [.0245, .004], [.0262, -.006], [.0245, -.0155], [.0165, -.0225], [.0085, -.0245], [.0068, -.0285], [.003, -.0305]].reverse();
    mesh(loft(pr.map(([r, y]) => ring(py + y - .001, 12, () => r)), { hard: true }), M.steel, obj);
  }
  /* ---------- its scabbard: leather over wood, a stitched seam, bronze-dark locket and chape, two belts with buckles ---------- */
  function scabbard(g, M, len) {
    const oval = (y, k, e) => ring(y, 24, a => { const seam = Math.exp(-Math.pow((((a + Math.PI * 2.5) % (Math.PI * 2)) - Math.PI) / .16, 2)) * .0014; return [(.0335 * k + (e || 0)), (.0125 * (.6 + .4 * k) + (e || 0)) + seam]; });
    const r = []; for (let i = 0; i <= 14; i++) { const u = i / 14; r.push(oval(len * u, .72 + .28 * u, .0007 * Math.sin(u * 40))); }
    mesh(loft(r, { tile: .16 }), M.leather, g);
    mesh(loft([oval(-.034, .16), oval(-.03, .24), oval(-.02, .5, .001), oval(-.004, .72, .002), oval(.05, .74, .002), oval(.056, .74, .0035), oval(.062, .74, .0035), oval(.064, .74, .0005)]), M.iron, g);
    mesh(new THREE.SphereGeometry(.0065, 12, 8), M.iron, g, 0, -.038, 0);
    mesh(loft([oval(len - .062, 1, .0005), oval(len - .06, 1, .0035), oval(len - .053, 1, .0035), oval(len - .05, 1, .002), oval(len - .008, 1, .002), oval(len - .005, 1, .004), oval(len + .003, 1, .004), oval(len + .004, .9)]), M.iron, g);
    for (const t of [.32, .76]) {
      const y = len * t, k = .72 + .28 * t; mesh(loft([oval(y - .013, k, .001), oval(y - .012, k, .0042), oval(y + .012, k, .0042), oval(y + .013, k, .001)], { tile: .12 }), M.leather, g);
      const b = mesh(new THREE.TorusGeometry(.0125, .0021, 6, 4), M.steel, g, 0, y, .0155 * k + .0035); b.rotation.z = Math.PI / 4;
      mesh(new THREE.BoxGeometry(.002, .017, .002), M.steel, g, .001, y, .0155 * k + .005);
    }
  }
  /* ---------- the bell on its post ---------- */
  // builds into par at (x, z); the bell hangs left of the post. Returns { bell (a group that swings), centre }
  function bellPost(par, wood, iron, brass, x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z); par.add(g);
    mesh(plank(.105, 1.22, .105, 1, .012), wood, g, 0, .61, 0);
    mesh(loft([[.066, 1.22], [.07, 1.226], [.07, 1.244], [.0005, 1.305]].map(([r, y]) => [[r, y, -r], [-r, y, -r], [-r, y, r], [r, y, r]]), { hard: true }), wood, g);
    for (let k = 0; k < 4; k++) { const b = mesh(plank(.05, .36, .05, 1, .006), wood, g), a = k * Math.PI / 2; b.position.set(Math.cos(a) * .135, .13, Math.sin(a) * .135); b.rotation.order = 'YXZ'; b.rotation.y = -a; b.rotation.z = .72; }
    mesh(plank(.5, .05, .085, 1, .008), wood, g, 0, .022, 0); mesh(plank(.085, .046, .5, 1, .008), wood, g, 0, .02, 0);
    const arm = mesh(plank(.05, .36, .05, 1, .006), wood, g, -.17, 1.15, 0); arm.rotation.z = Math.PI / 2;
    const br = mesh(plank(.034, .24, .034, 1, .005), wood, g, -.115, 1.055, 0); br.rotation.z = .8;
    for (const y of [.42, 1.0]) mesh(plank(.114, .024, .114, 1, .003), iron, g, 0, y, 0);
    const bell = new THREE.Group(); bell.position.set(-.27, 1.118, 0); g.add(bell);
    mesh(new THREE.TorusGeometry(.011, .003, 8, 16), iron, bell, 0, -.002, 0);
    // the bell: outside down to the lip, then back up the inside
    const o = [[.001, -.018], [.013, -.018], [.015, -.022], [.03, -.026], [.041, -.036], [.0455, -.052], [.049, -.078], [.055, -.102], [.066, -.122], [.08, -.136], [.0835, -.142], [.082, -.147], [.077, -.146], [.062, -.124], [.05, -.1], [.044, -.076], [.04, -.05], [.028, -.036], [.001, -.032]].reverse();
    const bm = mesh(turn(o, 32, { caps: false }), brass, bell); bm.material = brass;
    for (const y of [-.054, -.112]) { const t = mesh(new THREE.TorusGeometry(y < -.1 ? .0615 : .0465, .0016, 6, 32), brass, bell, 0, y, 0); t.rotation.x = Math.PI / 2; }
    const cl = new THREE.Group(); cl.position.y = -.034; bell.add(cl); mesh(new THREE.CylinderGeometry(.0025, .003, .09, 8), iron, cl, 0, -.045, 0); mesh(new THREE.SphereGeometry(.0125, 14, 10), iron, cl, 0, -.098, 0); mesh(new THREE.CylinderGeometry(.0018, .0018, .1, 6), iron, cl, 0, -.15, 0);
    return { group: g, bell, clapper: cl, at: new V3(x - .27, 1.03, z) };
  }
  /* ---------- coopered things: a barrel and a bucket, from staves with grooves between them ---------- */
  function staves(prof, count) {   // prof: [[r, y]...]; two points to each stave, slightly sunk at the joints
    const n = count * 3; return loft(prof.map(([r, y]) => Array.from({ length: n }, (_, k) => { const a = -k / n * Math.PI * 2, d = k % 3 === 0 ? .987 : 1; return [Math.cos(a) * r * d, y, Math.sin(a) * r * d]; })), { caps: false, hard: false, tile: .7 });
  }
  const hoop = (r0, r1, y, h) => loft([ring(y - h / 2, 20, () => r0 - .004), ring(y - h / 2, 20, () => r0 + .006), ring(y + h / 2, 20, () => r1 + .006), ring(y + h / 2, 20, () => r1 - .004)], { hard: false, caps: false });
  const disc = (r, y, up) => { const g = new THREE.CircleGeometry(r, 24); g.rotateX(up ? -Math.PI / 2 : Math.PI / 2); g.translate(0, y, 0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 2, uv.getY(i) * r * 2); return g; };
  function barrel() {
    const R = y => .3 * (1 + .15 * (1 - Math.pow((y - .43) / .43, 2))), p = []; for (let i = 0; i <= 5; i++) p.push([R(i / 5 * .86), i / 5 * .86]); p.push([R(.86) - .024, .86], [R(.86) - .026, .82]);
    return { wood: [staves(p, 18), disc(.285, .822, true)], iron: [.05, .15, .3, .56, .71, .81].map(y => hoop(R(y - .02), R(y + .02), y, .04)) };
  }
  function bucket() {   // base at y = -.14, rim at .14
    const R = y => .118 + (y + .14) / .28 * .03, p = [[R(-.14), -.14], [R(0), 0], [R(.14), .14], [R(.14) - .013, .14], [R(-.11) - .013, -.112]];
    return { wood: [staves(p, 13), disc(.108, -.11, true), disc(.116, -.135, false)], iron: [-.095, .075].map(y => hoop(R(y - .012), R(y + .012), y, .024)) };
  }
  /* ---------- a stone: a ball with random faces split off it ---------- */
  function stone(s, detail, rand) {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new V3(), cuts = [];
    for (let i = 0; i < 9; i++) { const z = rand() * 2 - 1, a = rand() * 6.283, q = Math.sqrt(1 - z * z); cuts.push({ n: new V3(Math.cos(a) * q, z, Math.sin(a) * q), d: .58 + rand() * .3 }); }
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const c of cuts) { const e = v.dot(c.n) - c.d; if (e > 0) v.addScaledVector(c.n, -e); } p.setXYZ(i, v.x * s, v.y * s, v.z * s); }
    const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 3 + p.getY(i) * 1.7, p.getZ(i) * 3 - p.getY(i) * 1.3);
    g.computeVertexNormals(); return g;
  }
  return { loft, ring, turn, plank, mesh, sword, scabbard, bellPost, barrel, bucket, stone, staves, hoop, disc };
})();
