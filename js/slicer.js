/* Runtime mesh cutting. A plane splits every mesh of a part into the two sides; triangles that straddle the plane
   are split exactly (positions, normals and UVs interpolated); the cut edges are chained into closed loops and
   filled (holes found by containment) so each side stays a closed solid with outward-facing faces. Thin shells
   (cloth, straps) are cut but not filled. Cap faces get the mesh's own cap material and a planar UV.
   Pure geometry: no physics here (see dummy.js). */
const SLICER = (() => {
  const V3 = THREE.Vector3;
  const EPS = 1e-6;

  /* geo: BufferGeometry (any); plane: THREE.Plane in the geometry's space.
     returns { pos: BufferGeometry|null (side where plane.distance >= 0), neg: ..., capPos, capNeg } */
  function sliceGeometry(geo, plane, cap) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    // a plane running exactly through vertices makes degenerate cut edges: nudge it off them (by microns)
    plane = plane.clone();
    for (let tries = 0; tries < 4; tries++) {
      let near = false; const t = new V3();
      for (let i = 0; i < P.count; i++) if (Math.abs(plane.distanceToPoint(t.fromBufferAttribute(P, i))) < 2e-5) { near = true; break; }
      if (!near) break;
      plane.constant += 4.7e-5;
    }
    const out = [[], []];          // [pos side, neg side]: flat arrays of vertices {p,n,u}
    const segs = [];               // cut segments (pairs of points), oriented consistently
    const vp = [new V3(), new V3(), new V3()], vn = [new V3(), new V3(), new V3()], vu = [[0, 0], [0, 0], [0, 0]], d = [0, 0, 0];
    const lerpV = (a, b, t) => a.clone().lerp(b, t);
    for (let i = 0; i < P.count; i += 3) {
      for (let k = 0; k < 3; k++) {
        vp[k].fromBufferAttribute(P, i + k);
        if (N) vn[k].fromBufferAttribute(N, i + k); else vn[k].set(0, 1, 0);
        vu[k] = U ? [U.getX(i + k), U.getY(i + k)] : [0, 0];
        d[k] = plane.distanceToPoint(vp[k]);
        if (Math.abs(d[k]) < EPS) d[k] = d[k] < 0 ? -EPS : EPS;
      }
      const s = d.map(v => v > 0 ? 0 : 1);
      const vert = k => ({ p: vp[k].clone(), n: vn[k].clone(), u: vu[k].slice() });
      if (s[0] === s[1] && s[1] === s[2]) { out[s[0]].push(vert(0), vert(1), vert(2)); continue; }
      // rotate so vertex `a` is the lone one on its side
      let a = s[0] !== s[1] && s[0] !== s[2] ? 0 : s[1] !== s[0] && s[1] !== s[2] ? 1 : 2;
      const b = (a + 1) % 3, c = (a + 2) % 3;
      const tab = d[a] / (d[a] - d[b]), tac = d[a] / (d[a] - d[c]);
      const iab = { p: lerpV(vp[a], vp[b], tab), n: lerpV(vn[a], vn[b], tab).normalize(), u: [vu[a][0] + (vu[b][0] - vu[a][0]) * tab, vu[a][1] + (vu[b][1] - vu[a][1]) * tab] };
      const iac = { p: lerpV(vp[a], vp[c], tac), n: lerpV(vn[a], vn[c], tac).normalize(), u: [vu[a][0] + (vu[c][0] - vu[a][0]) * tac, vu[a][1] + (vu[c][1] - vu[a][1]) * tac] };
      const lone = s[a], other = 1 - lone;
      out[lone].push(vert(a), iab, { ...iac, p: iac.p.clone() });
      out[other].push(vert(b), vert(c), { ...iac, p: iac.p.clone() });
      out[other].push(vert(b), { ...iac, p: iac.p.clone() }, { ...iab, p: iab.p.clone() });
      // the segment, ordered so that walking it with the plane normal on the left keeps the solid... (fixed later by winding)
      segs.push(lone === 0 ? [iab.p, iac.p] : [iac.p, iab.p]);
    }
    const build = arr => {
      if (!arr.length) return null;
      const pos = new Float32Array(arr.length * 3), nrm = new Float32Array(arr.length * 3), uv = new Float32Array(arr.length * 2);
      arr.forEach((v, i) => { pos[i * 3] = v.p.x; pos[i * 3 + 1] = v.p.y; pos[i * 3 + 2] = v.p.z; nrm[i * 3] = v.n.x; nrm[i * 3 + 1] = v.n.y; nrm[i * 3 + 2] = v.n.z; uv[i * 2] = v.u[0]; uv[i * 2 + 1] = v.u[1]; });
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      return gg;
    };
    const res = { pos: build(out[0]), neg: build(out[1]), capPos: null, capNeg: null };
    if (cap && segs.length > 2) {
      const caps = capLoops(segs, plane);
      if (caps) { res.capPos = caps(-1); res.capNeg = caps(1); }
    }
    return res;
  }

  // join cut segments into closed loops and triangulate them in the plane
  function capLoops(segs, plane) {
    const key = p => `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`;
    const adj = new Map(), pts = new Map();
    const link = (a, b) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b); };
    for (const [p, q] of segs) {
      const a = key(p), b = key(q); if (a === b) continue;
      pts.set(a, p); pts.set(b, q); link(a, b); link(b, a);
    }
    // plane basis
    const n = plane.normal.clone(), t = Math.abs(n.x) < .9 ? new V3(1, 0, 0) : new V3(0, 1, 0);
    const ax = new V3().crossVectors(t, n).normalize(), ay = new V3().crossVectors(n, ax);
    const loops = [], used = new Set();
    for (const start of adj.keys()) {
      if (used.has(start)) continue;
      const loop = [start]; used.add(start);
      let prev = null, cur = start, closed = false;
      for (let guard = 0; guard < 20000; guard++) {
        const nb = (adj.get(cur) || []).filter(k => k !== prev);
        let nx = nb.find(k => !used.has(k));
        if (nx === undefined) { if (nb.includes(start) && loop.length > 2) closed = true; break; }
        loop.push(nx); used.add(nx); prev = cur; cur = nx;
      }
      if (closed && loop.length >= 3) loops.push(loop.map(k => { const p = pts.get(k); return { p, v: new THREE.Vector2(p.dot(ax), p.dot(ay)) }; }));
    }
    if (!loops.length) return null;
    const area = l => { let a = 0; for (let i = 0; i < l.length; i++) { const p = l[i].v, q = l[(i + 1) % l.length].v; a += p.x * q.y - q.x * p.y; } return a / 2; };
    const inside = (pt, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const a = l[i].v, b = l[j].v; if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
    // nesting depth decides outer (even) vs hole (odd)
    const info = loops.map(l => ({ l, A: Math.abs(area(l)) })).sort((a, b) => b.A - a.A);
    for (const it of info) { it.depth = 0; for (const o of info) if (o !== it && o.A > it.A && inside(it.l[0].v, o.l)) it.depth++; }
    const shapes = info.filter(i => i.depth % 2 === 0).map(o => ({ outer: o, holes: info.filter(h => h.depth === o.depth + 1 && inside(h.l[0].v, o.l.map(x => x)) ) }));
    const tris = [];   // triangles as triples of V3, wound with normal +n
    for (const s of shapes) {
      let outer = s.outer.l; if (area(outer) < 0) outer = outer.slice().reverse();
      const holes = s.holes.map(h => area(h.l) > 0 ? h.l.slice().reverse() : h.l);
      let faces;
      try { faces = THREE.ShapeUtils.triangulateShape(outer.map(x => x.v), holes.map(h => h.map(x => x.v))); } catch (e) { continue; }
      const all = outer.concat(...holes);
      for (const f of faces) tris.push([all[f[0]].p, all[f[1]].p, all[f[2]].p]);
    }
    if (!tris.length) return null;
    // dir = -1: the cap facing -n (closes the positive side); +1: facing +n (closes the negative side)
    return dir => {
      const pos = [], nrm = [], uv = [];
      for (const [a, b, c] of tris) {
        const nn = new V3().subVectors(b, a).cross(new V3().subVectors(c, a));
        const flip = (nn.dot(n) > 0) !== (dir > 0);
        for (const p of flip ? [a, c, b] : [a, b, c]) { pos.push(p.x, p.y, p.z); nrm.push(n.x * dir, n.y * dir, n.z * dir); uv.push(p.dot(ax) * 6, p.dot(ay) * 6); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      return g;
    };
  }

  /* Cut a whole part (an Object3D of meshes, any nesting) by a world plane.
     Returns null if the plane misses it, otherwise { pos: Group, neg: Group } — new objects in world space
     (same transform as the part) holding the two sides; meshes are baked flat (each child's transform applied). */
  function slicePart(part, planeW, capMat) {
    part.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(part.matrixWorld).invert();
    const sides = [new THREE.Group(), new THREE.Group()];
    for (const s of sides) { s.position.copy(part.position); s.quaternion.copy(part.quaternion); s.scale.copy(part.scale); }
    let hit = [0, 0];
    part.traverse(o => {
      if (!o.isMesh || o.userData.render) return;   // cut the detailed originals, not the merged copies drawn in their place
      // the mesh's geometry in the part's frame
      const m = new THREE.Matrix4().copy(inv).multiply(o.matrixWorld);
      const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(m);
      const pl = planeW.clone().applyMatrix4(inv);
      const r = sliceGeometry(g, pl, !o.userData.shell);
      [['pos', 'capPos', 0], ['neg', 'capNeg', 1]].forEach(([k, ck, si]) => {
        if (r[k]) { const mm = new THREE.Mesh(r[k], o.material); mm.castShadow = mm.receiveShadow = true; mm.userData.shell = o.userData.shell; mm.layers.mask = o.layers.mask; sides[si].add(mm); hit[si]++; }
        if (r[ck]) { const mm = new THREE.Mesh(r[ck], capMat); mm.castShadow = mm.receiveShadow = true; mm.userData.cap = true; mm.layers.mask = o.layers.mask; sides[si].add(mm); }
      });
    });
    if (!hit[0] || !hit[1]) return null;
    return { pos: sides[0], neg: sides[1] };
  }
  // the bounds of a part in its own frame
  function localBox(part) {
    const box = new THREE.Box3(), inv = new THREE.Matrix4(); part.updateMatrixWorld(true); inv.copy(part.matrixWorld).invert();
    part.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().copy(inv).multiply(o.matrixWorld)); box.union(b); } });
    return box;
  }
  return { sliceGeometry, slicePart, localBox };
})();
