"""Small sculpting kit: build a solid from smooth-blended distance-field shapes on a grid, mesh it (always closed),
simplify it, and read normals, cavity shading and labels back from the field."""
import numpy as np
from scipy.ndimage import map_coordinates, zoom
from skimage.measure import marching_cubes
import fast_simplification

F = np.float32
BIG = .2


def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25


def smax(a, b, k): return -smin(-a, -b, k)


def rot(rx=0, ry=0, rz=0):
    cx, sx, cy, sy, cz, sz = np.cos(rx), np.sin(rx), np.cos(ry), np.sin(ry), np.cos(rz), np.sin(rz)
    return (np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])).astype(F)


# ---- shapes: functions of (x, y, z) arrays, each with a bounding box
class Shape:
    def __init__(s, f, lo, hi): s.f, s.lo, s.hi = f, np.array(lo, F), np.array(hi, F)


def ell(c, r, R=None):
    c, r = np.array(c, F), np.array(r, F)
    m = r.max() if R is not None else r
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        if R is not None: x, y, z = R[0, 0] * x + R[1, 0] * y + R[2, 0] * z, R[0, 1] * x + R[1, 1] * y + R[2, 1] * z, R[0, 2] * x + R[1, 2] * y + R[2, 2] * z
        k0 = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
        k1 = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    return Shape(f, c - m, c + m)


def cap(a, b, ra, rb=None):
    a, b = np.array(a, F), np.array(b, F); rb = ra if rb is None else rb; ab = b - a; L = max(float(ab @ ab), 1e-12)
    def f(x, y, z):
        px, py, pz = x - a[0], y - a[1], z - a[2]
        t = np.clip((px * ab[0] + py * ab[1] + pz * ab[2]) / L, 0, 1)
        return np.sqrt((px - ab[0] * t) ** 2 + (py - ab[1] * t) ** 2 + (pz - ab[2] * t) ** 2) - (ra + (rb - ra) * t)
    m = max(ra, rb)
    return Shape(f, np.minimum(a, b) - m, np.maximum(a, b) + m)


def spline(pts, n=10):
    """Catmull-Rom through the points (rows may carry extra columns such as the radius)."""
    P = np.array(pts, F); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for i in range(1, len(P) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = P[i - 1], P[i], P[i + 1], P[i + 2]
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-2]); return np.array(out, F)


def tube(pts, n=6, flat=None):
    """A tube along a smooth curve: pts rows (x, y, z, radius). flat: (axis, factor) squashes distances along an axis."""
    S = spline(pts, n) if n > 1 else np.array(pts, F)
    S[:, 3] = np.maximum(S[:, 3], .0004)
    segs = [cap(S[i, :3], S[i + 1, :3], S[i, 3], S[i + 1, 3]) for i in range(len(S) - 1)]
    def f(x, y, z):
        d = segs[0].f(x, y, z)
        for s in segs[1:]: d = np.minimum(d, s.f(x, y, z))
        return d
    return Shape(f, np.min([s.lo for s in segs], 0), np.max([s.hi for s in segs], 0))


def box(c, h, r=0, R=None):
    c, h = np.array(c, F), np.array(h, F)
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        if R is not None: x, y, z = R[0, 0] * x + R[1, 0] * y + R[2, 0] * z, R[0, 1] * x + R[1, 1] * y + R[2, 1] * z, R[0, 2] * x + R[1, 2] * y + R[2, 2] * z
        qx, qy, qz = np.abs(x) - h[0] + r, np.abs(y) - h[1] + r, np.abs(z) - h[2] + r
        return np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - r
    m = np.linalg.norm(h) if R is not None else h
    return Shape(f, c - m, c + m)


class Grid:
    def __init__(g, lo, hi, h):
        g.lo, g.h = np.array(lo, F), h
        g.n = np.ceil((np.array(hi) - g.lo) / h).astype(int) + 1
        g.ax = [g.lo[i] + np.arange(g.n[i], dtype=F) * h for i in range(3)]
        g.shape = tuple(g.n)

    def full(g, v=BIG): return np.full(g.shape, v, F)
    def xyz(g, sl=(slice(None),) * 3): return g.ax[0][sl[0]][:, None, None], g.ax[1][sl[1]][None, :, None], g.ax[2][sl[2]][None, None, :]

    def block(g, s, pad):
        a = np.clip(np.floor((s.lo - pad - g.lo) / g.h).astype(int), 0, g.n); b = np.clip(np.ceil((s.hi + pad - g.lo) / g.h).astype(int) + 1, 0, g.n)
        return tuple(slice(a[i], b[i]) for i in range(3))

    def eval(g, s, pad=None):
        """The shape's field over the whole grid (or only near it: BIG elsewhere)."""
        if pad is None: return np.broadcast_to(s.f(*g.xyz()), g.shape).astype(F)
        out = g.full(); sl = g.block(s, pad); out[sl] = s.f(*g.xyz(sl)); return out

    def add(g, D, s, k=0.):
        sl = g.block(s, max(.03, k * 2)); D[sl] = smin(D[sl], s.f(*g.xyz(sl)), k); return D

    def sub(g, D, s, k=0.):
        sl = g.block(s, max(.012, k * 2)); D[sl] = smax(D[sl], -s.f(*g.xyz(sl)), k); return D

    def noise(g, scale, seed=0, stretch=(1, 1, 1), octaves=2):
        """Smooth noise in [-1, 1] with features about `scale` metres across."""
        rng = np.random.default_rng(seed); out = 0; amp = 1.; tot = 0
        for o in range(octaves):
            sc = scale / 2 ** o; m = [max(4, int(np.ceil(g.n[i] * g.h / (sc * stretch[i]))) + 3) for i in range(3)]
            lat = rng.uniform(-1, 1, m).astype(F)
            z = lat
            for i in range(3):      # separable cubic upsampling
                q = np.arange(g.n[i]) * g.h / (sc * stretch[i]) + 1
                j = np.floor(q).astype(int); t = (q - j).astype(F); sh = [1, 1, 1]; sh[i] = -1; t = t.reshape(sh); t = t * t * (3 - 2 * t)
                z = np.take(z, np.minimum(j, m[i] - 2), i) * (1 - t) + np.take(z, np.minimum(j + 1, m[i] - 1), i) * t
            out = out + z * amp; tot += amp; amp *= .5
        return out / tot

    def at(g, D, P, order=1):
        q = ((P - g.lo) / g.h).T
        return map_coordinates(D, q, order=order, mode='nearest')

    def normals(g, D, P, e=None):
        e = e or g.h * 1.2; n = np.zeros_like(P)
        for i in range(3):
            o = np.zeros(3, F); o[i] = e; n[:, i] = g.at(D, P + o) - g.at(D, P - o)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

    def cavity(g, D, P, N, ds=(.004, .01, .02, .035)):
        """How open the surface is at each point (1 open, 0 deep in a fold)."""
        a = 0
        for d in ds: a = a + np.clip(g.at(D, P + N * d) / d, 0, 1)
        return a / len(ds)

    def mesh(g, D, tris, level=0., agg=5):
        D = D.copy()
        for i in range(3):          # close it at the border of the grid
            for e in (0, -1):
                sl = [slice(None)] * 3; sl[i] = e; D[tuple(sl)] = np.maximum(D[tuple(sl)], g.h * .5)
        v, f, _, _ = marching_cubes(D, level, spacing=(g.h,) * 3, gradient_direction='ascent')
        v = (v + g.lo).astype(F)
        # drop specks
        import scipy.sparse as sp, scipy.sparse.csgraph as cg
        nv = len(v); A = sp.coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (nv, nv))
        nc, lab = cg.connected_components(A, False); cnt = np.bincount(lab[f[:, 0]], minlength=nc); f = f[cnt[lab[f[:, 0]]] > 30]
        if tris < len(f): v, f = fast_simplification.simplify(v, f.astype(np.int64), target_count=tris, agg=agg)
        used = np.unique(f); m = np.full(len(v), -1); m[used] = np.arange(len(used)); v = v[used].astype(F); f = m[f]
        # outward winding
        a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
        if np.einsum('ij,ij->i', a, np.cross(b, c)).sum() < 0: f = f[:, ::-1]
        return v, f


class Muscles:
    """A set of muscles packed side by side. Keeps the nearest and second nearest at every point, so furrows (with
    their pale connective tissue) form where two meet, and remembers which muscle each point belongs to."""
    def __init__(s, g, base=None):
        s.g = g; s.d1 = g.full(); s.d2 = g.full(); s.id = np.zeros(g.shape, np.uint8); s.dirs = [None]; s.ends = [None]
        if base is not None: s.d1 = base.copy(); s.dirs[0] = lambda P: np.tile(np.array([0, 1, 0], F), (len(P), 1))

    def add(s, shape, direction, ends=None, far=.04):
        """direction: a vector, or a function of the points; ends: function giving 0..1 tendon at points."""
        sl = s.g.block(shape, far); d = np.broadcast_to(shape.f(*s.g.xyz(sl)), s.d1[sl].shape); a, b, i = s.d1[sl], s.d2[sl], s.id[sl]
        near = d < a
        s.d2[sl] = np.where(near, a, np.minimum(b, d)); s.id[sl] = np.where(near, len(s.dirs), i); s.d1[sl] = np.where(near, d, a)
        if not callable(direction):
            v = np.array(direction, F); v /= np.linalg.norm(v); direction = lambda P, v=v: np.tile(v, (len(P), 1))
        s.dirs.append(direction); s.ends.append(ends)

    def fusi(s, a, b, r, mid=.45, end=.35, bow=(0, 0, 0), n=6):
        """A spindle-shaped muscle from a to b, thickest at `mid`, tapering to tendons."""
        a, b, bow = np.array(a, F), np.array(b, F), np.array(bow, F); ts = np.linspace(0, 1, n)
        pts = [[*(a + (b - a) * t + bow * np.sin(np.pi * t)), r * (end + (1 - end) * np.sin(np.pi * t ** (np.log(.5) / np.log(mid))) ** .8)] for t in ts]
        ab = b - a; L2 = ab @ ab
        def ends(P): t = np.clip(((P - a) @ ab) / L2, 0, 1); return np.clip(np.maximum((.16 - t) / .16, (t - .82) / .18), 0, 1)
        s.add(tube(pts, 4), ab, ends)

    def field(s, groove=.003, w=.004): return s.d1 + groove * np.exp(-np.maximum(s.d2 - s.d1, 0) / w)

    def wrap(s, base, bulge=.006, w=.006):
        """Spread the muscles over a body: every point of the surface belongs to its nearest muscle, which swells out
        between furrows. bulge: how far (one value, or one per muscle in the order added)."""
        b = np.broadcast_to(np.array(bulge, F), (len(s.dirs),)) if np.ndim(bulge) == 0 else np.array([0, *bulge], F)
        return base - b[s.id] * (1 - np.exp(-np.maximum(s.d2 - s.d1, 0) / w))

    def paint(s, P, w=.0024):
        """At surface points: (fibre direction, tendon 0..1)."""
        g = s.g; q = np.clip(np.round((P - g.lo) / g.h).astype(int), 0, g.n - 1); lab = s.id[q[:, 0], q[:, 1], q[:, 2]]
        gap = np.maximum(g.at(s.d2, P) - g.at(s.d1, P), 0); ten = .75 * np.exp(-gap / w)
        D = np.tile(np.array([0, 1, 0], F), (len(P), 1))
        for i, f in enumerate(s.dirs):
            m = lab == i
            if f is None or not m.any(): continue
            D[m] = f(P[m])
            if s.ends[i] is not None: ten[m] = np.maximum(ten[m], s.ends[i](P[m]))
        return D, np.clip(ten, 0, 1)
