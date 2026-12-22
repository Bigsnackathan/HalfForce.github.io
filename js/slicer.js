/* Runtime cutting. A part is a list of solids (monkey.js), each a closed surface that may be made of several meshes: the
   chest wall is the skin outside and the chest cavity inside, and a piece that was cut before also has its cut faces.
   For each solid, triangles that straddle the plane are split exactly, the cut edges of all its meshes are joined into
   loops, holes are found by nesting, and the section is filled. So each tissue gets its own cut face, in its own colour,
   and a hollow stays hollow. Works on plain typed arrays; meshes wholly on one side are passed on untouched, not copied. */
const SLICER = (() => {
  const V3 = THREE.Vector3, WELD = 4e-5, EARCUT = typeof earcut === 'function' ? earcut : earcut.default;

  // split one mesh; cut edges go to segs as [ax,ay,az, bx,by,bz, colours of a and b]
  function splitMesh(g, n, c, segs) {
    const P = g.pos, nv = P.length / 3, d = new Float32Array(nv); let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < nv; i++) { let e = P[i * 3] * n.x + P[i * 3 + 1] * n.y + P[i * 3 + 2] * n.z + c; if (e < 1e-7 && e > -1e-7) e = 1e-7; d[i] = e; if (e < lo) lo = e; if (e > hi) hi = e; }
    if (lo > 0) return [g, null]; if (hi < 0) return [null, g];
    const S = [0, 1].map(() => ({ pos: [], nrm: [], col: [], uv: [], idx: [], map: new Int32Array(nv).fill(-1), n: 0 }));
    const old = (s, i) => {
      let k = s.map[i]; if (k >= 0) return k;
      k = s.map[i] = s.n++; const a = i * 3, b = i * 2;
      s.pos.push(P[a], P[a + 1], P[a + 2]); s.nrm.push(g.nrm[a], g.nrm[a + 1], g.nrm[a + 2]); s.col.push(g.col[a], g.col[a + 1], g.col[a + 2]); s.uv.push(g.uv[b], g.uv[b + 1]); return k;
    };
    const cuts = new Map();        // an edge is cut once, and both triangles on it share the point
    const cutAt = (i, j) => {
      const k = i < j ? i * nv + j : j * nv + i; let r = cuts.get(k); if (r) return r;
      if (i > j) { const t = i; i = j; j = t; }
      const t = d[i] / (d[i] - d[j]), L = (A, w, q) => A[i * w + q] + (A[j * w + q] - A[i * w + q]) * t;
      const p = [L(P, 3, 0), L(P, 3, 1), L(P, 3, 2)], m = [L(g.nrm, 3, 0), L(g.nrm, 3, 1), L(g.nrm, 3, 2)], cl = [L(g.col, 3, 0), L(g.col, 3, 1), L(g.col, 3, 2)], u = [L(g.uv, 2, 0), L(g.uv, 2, 1)];
      const l = Math.hypot(m[0], m[1], m[2]) || 1; r = { p, cl, id: [0, 0] };
      for (const q of [0, 1]) { const s = S[q]; r.id[q] = s.n++; s.pos.push(p[0], p[1], p[2]); s.nrm.push(m[0] / l, m[1] / l, m[2] / l); s.col.push(cl[0], cl[1], cl[2]); s.uv.push(u[0], u[1]); }
      cuts.set(k, r); return r;
    };
    const I = g.idx;
    for (let i = 0; i < I.length; i += 3) {
      const v = [I[i], I[i + 1], I[i + 2]], s0 = d[v[0]] > 0 ? 0 : 1, s1 = d[v[1]] > 0 ? 0 : 1, s2 = d[v[2]] > 0 ? 0 : 1;
      if (s0 === s1 && s1 === s2) { const s = S[s0]; s.idx.push(old(s, v[0]), old(s, v[1]), old(s, v[2])); continue; }
      const k = s0 !== s1 && s0 !== s2 ? 0 : s1 !== s0 && s1 !== s2 ? 1 : 2, a = v[k], b = v[(k + 1) % 3], e = v[(k + 2) % 3], lone = d[a] > 0 ? 0 : 1, oth = 1 - lone;
      const ab = cutAt(a, b), ae = cutAt(a, e), A = S[lone], B = S[oth];
      A.idx.push(old(A, a), ab.id[lone], ae.id[lone]);
      const ob = old(B, b), oe = old(B, e); B.idx.push(ob, oe, ae.id[oth], ob, ae.id[oth], ab.id[oth]);
      if (segs) segs.push(ab, ae);
    }
    return S.map(s => s.n ? { pos: new Float32Array(s.pos), nrm: new Float32Array(s.nrm), col: new Float32Array(s.col), uv: new Float32Array(s.uv), idx: new Uint32Array(s.idx) } : null);
  }

  // the points of the cut edges, welded, then walked into closed loops
  function loopsOf(segs, ax, ay) {
    const cell = new Map(), pts = [], find = q => {
      const p = q.p, x = Math.round(p[0] / WELD), y = Math.round(p[1] / WELD), z = Math.round(p[2] / WELD);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const id = cell.get(((x + i + 5e4) * 1e5 + y + j + 5e4) * 1e5 + z + k + 5e4); if (id !== undefined) { const o = pts[id].p; if (Math.abs(o[0] - p[0]) + Math.abs(o[1] - p[1]) + Math.abs(o[2] - p[2]) < WELD * 1.8) return id; } }
      pts.push({ p, cl: q.cl, nb: [], x: p[0] * ax.x + p[1] * ax.y + p[2] * ax.z, y: p[0] * ay.x + p[1] * ay.y + p[2] * ay.z }); cell.set(((x + 5e4) * 1e5 + y + 5e4) * 1e5 + z + 5e4, pts.length - 1); return pts.length - 1;
    };
    const link = (a, b) => { pts[a].nb.push(b); pts[b].nb.push(a); }, cutLink = (a, b) => { const A = pts[a].nb, B = pts[b].nb; A.splice(A.indexOf(b), 1); B.splice(B.indexOf(a), 1); };
    for (let i = 0; i < segs.length; i += 2) { const a = find(segs[i]), b = find(segs[i + 1]); if (a === b) continue; if (pts[a].nb.includes(b)) cutLink(a, b); else link(a, b); }   // (an edge met twice is no edge)
    // where outlines from different meshes meet, their ends can miss each other by a hair: join each loose end to its nearest
    const ends = []; pts.forEach((p, i) => { if (p.nb.length === 1) ends.push(i); });
    if (ends.length > 1) {
      const pairs = []; for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) { const a = pts[ends[i]], b = pts[ends[j]], d = Math.hypot(a.x - b.x, a.y - b.y); if (d < .006) pairs.push([d, ends[i], ends[j]]); }
      pairs.sort((a, b) => a[0] - b[0]);
      for (const [, i, j] of pairs) if (pts[i].nb.length === 1 && pts[j].nb.length === 1 && pts[i].nb[0] !== j) { pts[i].nb.push(j); pts[j].nb.push(i); }
    }
    // walk along unused edges; coming back to a point already on the path closes a loop there (so outlines that touch come apart)
    const loops = [], at = new Int32Array(pts.length).fill(-1);
    const walk = st => {
      const path = [st]; at[st] = 0; let cur = st;
      for (;;) {
        const nx = pts[cur].nb[0]; if (nx === undefined) break;
        cutLink(cur, nx);
        if (at[nx] >= 0) { const l = path.splice(at[nx] + 1); for (const k of l) at[k] = -1; l.push(nx); if (l.length > 2) loops.push(l.map(k => pts[k])); }
        else { at[nx] = path.length; path.push(nx); }
        cur = nx;
      }
      for (const k of path) at[k] = -1;
      if (path.length > 2) { const a = pts[path[0]], b = pts[path[path.length - 1]]; if (Math.hypot(a.x - b.x, a.y - b.y) < .015) loops.push(path.map(k => pts[k])); }
    };
    for (let i = 0; i < pts.length; i++) if (pts[i].nb.length % 2) walk(i);     // loose ends first
    for (let i = 0; i < pts.length; i++) while (pts[i].nb.length) walk(i);
    return loops;
  }
  const area = l => { let a = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) a += l[j].x * l[i].y - l[i].x * l[j].y; return a / 2; };
  const inside = (q, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i], b = l[j]; if ((a.y > q.y) !== (b.y > q.y) && q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };

  // fill a section: returns the cut faces for the two sides and its area
  function fill(segs, n, ax, ay, cap) {
    const info = loopsOf(segs, ax, ay).map(l => ({ l, A: Math.abs(area(l)), depth: 0 })).filter(o => o.A > 1e-7).sort((a, b) => b.A - a.A);
    info.forEach((o, i) => { for (let j = 0; j < i; j++) if (inside(o.l[0], info[j].l)) o.depth++; });
    const pos = [], col = [], idx = []; let total = 0, cx = 0, cy = 0, cz = 0;
    for (const o of info) {
      if (o.depth % 2) continue;
      const outer = area(o.l) < 0 ? o.l.slice().reverse() : o.l, holes = info.filter(h => h.depth === o.depth + 1 && inside(h.l[0], o.l)).map(h => area(h.l) > 0 ? h.l.slice().reverse() : h.l);
      const all = outer.concat(...holes), b = pos.length / 3, flat = new Float64Array(all.length * 2), hi = []; all.forEach((p, i) => { flat[i * 2] = p.x; flat[i * 2 + 1] = p.y; });
      let at = outer.length; for (const h of holes) { hi.push(at); at += h.length; }
      const tri = EARCUT(flat, hi), faces = []; for (let i = 0; i < tri.length; i += 3) faces.push([tri[i], tri[i + 1], tri[i + 2]]);
      for (const p of all) { pos.push(p.p[0], p.p[1], p.p[2]); const c = cap.color || p.cl; col.push(c[0], c[1], c[2]); }
      for (const f of faces) {
        const A = all[f[0]], B = all[f[1]], C = all[f[2]], w = ((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)) / 2, W = Math.abs(w); if (W < 1e-12) continue;
        total += W; cx += W * (A.p[0] + B.p[0] + C.p[0]) / 3; cy += W * (A.p[1] + B.p[1] + C.p[1]) / 3; cz += W * (A.p[2] + B.p[2] + C.p[2]) / 3;
        if (w > 0) idx.push(b + f[0], b + f[1], b + f[2]); else idx.push(b + f[0], b + f[2], b + f[1]);
      }
    }
    if (!idx.length) return null;
    const nv = pos.length / 3, uv = new Float32Array(nv * 2); for (let i = 0; i < nv; i++) uv[i * 2] = cap.kind + .5;
    const face = s => {        // s 1: looks along +n (closes the negative side); -1: along -n
      const nrm = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) { nrm[i * 3] = n.x * s; nrm[i * 3 + 1] = n.y * s; nrm[i * 3 + 2] = n.z * s; }
      const ix = new Uint32Array(idx); if (s < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      return { pos: new Float32Array(pos), nrm, col: new Float32Array(col), uv, idx: ix };
    };
    return { pos: face(-1), neg: face(1), area: total, centre: new V3(cx / total, cy / total, cz / total) };
  }

  /* solids: a part's list; plane: in the part's frame. Returns { pos, neg: lists of solids, section: { area, centre, normal } }
     or null if the plane misses. */
  function sliceSolids(solids, plane) {
    const n = plane.normal, t = Math.abs(n.x) < .9 ? new V3(1, 0, 0) : new V3(0, 1, 0), ax = new V3().crossVectors(t, n).normalize(), ay = new V3().crossVectors(n, ax);
    const out = [[], []], groups = new Map(); let outer = [0, 0];
    for (const o of solids) {
      const segs = [], r = splitMesh(o.g, n, plane.constant, segs);
      [0, 1].forEach(q => { if (r[q]) { out[q].push(Object.assign({}, o, { g: r[q] })); if (o.tag === 'outer') outer[q]++; } });
      if (segs.length) for (const id of o.solids) { let k = groups.get(id); if (!k) groups.set(id, k = { segs: [], of: null }); for (const s of segs) k.segs.push(s); }
      if (o.cap && !o.isCap) for (const id of o.solids) { const k = groups.get(id); if (k) k.of = o; }
      else if (o.isCap) for (const id of o.solids) { const k = groups.get(id); if (k && !k.of) k.of = o; }
    }
    if (!out[0].length || !out[1].length || !groups.size) return null;
    let best = null;
    for (const [id, k] of groups) {
      if (!k.of) continue; const o = k.of, f = fill(k.segs, n, ax, ay, o.cap); if (!f) continue;
      const mk = g => ({ name: o.name, g, tag: o.tag, mat: 'innards', solids: [id], cap: o.cap, layer: o.layer, ghost: false, isCap: true });
      out[0].push(mk(f.pos)); out[1].push(mk(f.neg)); if (!best || f.area > best.area) best = f;
    }
    return { pos: out[0], neg: out[1], section: best && { area: best.area, centre: best.centre, normal: n.clone() } };
  }

  /* Cut a part by a world plane: { pos: Group, neg: Group }, new parts in the same place, or null if it misses. */
  function slicePart(part, planeW) {
    part.updateMatrixWorld(true);
    const pl = planeW.clone().applyMatrix4(new THREE.Matrix4().copy(part.matrixWorld).invert()), r = sliceSolids(MONKEY.solidsOf(part), pl); if (!r) return null;
    const mk = (src, s) => {
      const g = new THREE.Group(); g.position.copy(part.position); g.quaternion.copy(part.quaternion); g.scale.copy(part.scale);
      Object.assign(g.userData, { src, open: true, view: part.userData.view || 0, name: part.userData.name || part.userData.part, section: r.section && { size: Math.sqrt(r.section.area), centre: r.section.centre.clone(), normal: r.section.normal.clone().multiplyScalar(s) } });
      return MONKEY.dress(g);
    };
    return { pos: mk(r.pos, -1), neg: mk(r.neg, 1) };
  }
  // the bounds of a part in its own frame
  function localBox(part) {
    const box = new THREE.Box3(), inv = new THREE.Matrix4(); part.updateMatrixWorld(true); inv.copy(part.matrixWorld).invert();
    part.traverse(o => { if (o.isMesh) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().copy(inv).multiply(o.matrixWorld))); } });
    return box;
  }
  return { sliceSolids, slicePart, localBox };
})();
