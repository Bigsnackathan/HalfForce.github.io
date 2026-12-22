"""Bakes HALF FORCE's PBR texture sets (colour, normal, roughness) into textures/.
Everything is procedural and tileable; run:  python3 tools/gen_textures.py
Conventions: colour maps are sRGB; normal maps are OpenGL style (+Y up, as three.js expects);
roughness is grey (three.js reads the green channel)."""
import os, sys
import numpy as np, cv2
from scipy.spatial import cKDTree

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
os.makedirs(OUT, exist_ok=True)
F = np.float32


# ---------------------------------------------------------------- noise helpers (all periodic)
def noise(rng, h, w, fy, fx):
    lat = rng.random((fy, fx)).astype(F)
    big = np.tile(lat, (3, 3))
    up = cv2.resize(big, (w * 3, h * 3), interpolation=cv2.INTER_CUBIC)
    return up[h:2 * h, w:2 * w]


def fbm(rng, h, w, fy, fx, octaves=5, gain=.5):
    out = np.zeros((h, w), F); amp = 1.; tot = 0.
    for i in range(octaves):
        a, b = fy * 2 ** i, fx * 2 ** i
        if a > h or b > w: break
        out += noise(rng, h, w, a, b) * amp; tot += amp; amp *= gain
    out /= tot
    lo, hi = np.percentile(out, 1), np.percentile(out, 99)
    return np.clip((out - lo) / (hi - lo + 1e-6), 0, 1)


def worley(rng, h, w, ny, nx, jy=1., jx=1., sy=1., sx=1.):
    """F1, F2 (in scaled pixels) and the id of the nearest point, on a jittered ny x nx grid."""
    gy, gx = np.mgrid[0:ny, 0:nx]
    py = (gy + .5 + (rng.random((ny, nx)) - .5) * jy) * h / ny
    px = (gx + .5 + (rng.random((ny, nx)) - .5) * jx) * w / nx
    pts = np.stack([py.ravel(), px.ravel()], 1); ids = np.arange(len(pts))
    T, I = [], []
    for dy in (-h, 0, h):
        for dx in (-w, 0, w):
            T.append(pts + [dy, dx]); I.append(ids)
    T = np.concatenate(T); I = np.concatenate(I)
    tree = cKDTree(T * [sy, sx])
    yy, xx = np.mgrid[0:h, 0:w]
    q = np.stack([yy.ravel() + .5, xx.ravel() + .5], 1) * [sy, sx]
    d, k = tree.query(q, k=2, workers=-1)
    return d[:, 0].reshape(h, w).astype(F), d[:, 1].reshape(h, w).astype(F), I[k[:, 0]].reshape(h, w), len(pts)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def blur(a, s):
    k = int(s * 3) * 2 + 1
    return cv2.GaussianBlur(a, (k, k), s, borderType=cv2.BORDER_WRAP if hasattr(cv2, 'BORDER_WRAP') else cv2.BORDER_REFLECT)


def wblur(a, s):   # wrap-around blur (tiles stay seamless)
    p = int(s * 3) + 2
    big = np.pad(a, ((p, p), (p, p)) + (((0, 0),) if a.ndim == 3 else ()), mode='wrap')
    k = p * 2 - 1 if p * 2 - 1 > 0 else 1
    b = cv2.GaussianBlur(big, (k | 1, k | 1), s)
    return b[p:-p, p:-p]


def cavity(hgt, s, k):
    """0..1 darkening where the surface is lower than its surroundings (baked ambient occlusion)."""
    return np.clip((wblur(hgt, s) - hgt) / k, 0, 1)


def save_rgb(name, rgb, q=90):
    img = (np.clip(rgb, 0, 1) * 255 + .5).astype(np.uint8)
    cv2.imwrite(os.path.join(OUT, name), img[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, q])


def save_grey(name, g, q=88):
    img = (np.clip(g, 0, 1) * 255 + .5).astype(np.uint8)
    cv2.imwrite(os.path.join(OUT, name), img, [cv2.IMWRITE_JPEG_QUALITY, q])


def save_normal(name, hgt, strength, q=92):
    dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * .5 * strength
    dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * .5 * strength
    n = np.dstack([-dx, dy, np.ones_like(hgt)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    save_rgb(name, n * .5 + .5, q)


def lerp(a, b, t):
    a = np.asarray(a, F); b = np.asarray(b, F); t = np.asarray(t, F)
    if t.ndim == 2: t = t[..., None]
    return a + (b - a) * t


def per_id(rng, n, ids, lo=0., hi=1.):
    return (lo + rng.random(n).astype(F) * (hi - lo))[ids]


# ---------------------------------------------------------------- packed dirt and gravel (4 m a tile)
def dirt():
    rng = np.random.default_rng(11); S = 1024
    base = fbm(rng, S, S, 4, 4, 6); mid = fbm(rng, S, S, 16, 16, 4); fine = fbm(rng, S, S, 128, 128, 3)
    hgt = base * 10 + mid * 4 + fine * 1.2
    col = lerp((.40, .355, .29), (.53, .47, .385), base * .2 + mid * .45 + fine * .35)
    col *= (.92 + .16 * fine)[..., None]
    # damp darker patches and scuffed lighter dust
    damp = smooth(.6, .9, fbm(rng, S, S, 6, 6, 5)); dust = smooth(.6, .9, fbm(rng, S, S, 5, 5, 5))
    col = col * (1 - .12 * damp[..., None]) + np.array([.62, .57, .49], F) * (.12 * dust[..., None])
    rough = .97 - .05 * damp
    # three sizes of stones: grit, gravel, the odd pebble
    for n, prob, r0, r1, hs in ((300, .6, .2, .44, .5), (160, .5, .2, .44, .55), (70, .3, .2, .42, .6), (28, .12, .22, .4, .55)):
        F1, F2, ids, N = worley(rng, S, S, n, n, .9, .9)
        cell = S / n
        r = per_id(rng, N, ids, r0, r1) * cell
        on = per_id(rng, N, ids) < prob
        flat = per_id(rng, N, ids, .55, 1.)
        lump = noise(rng, S, S, min(S, n * 3), min(S, n * 3))      # break the circles into irregular stones
        dd = F1 * (1 + .7 * (lump - .5))
        dome = np.clip(1 - (dd / r) ** 2, 0, 1) ** .6 * r * hs * flat
        dome *= on
        dome += (fine - .5) * 1.5 * (dome > 0)
        top = hgt + dome * .8            # stones half-buried in the dirt
        m = dome > .25
        v = per_id(rng, N, ids, .34, .66)
        warm = per_id(rng, N, ids) < .55
        sc = np.dstack([v * np.where(warm, 1.06, 1.0), v * np.where(warm, .98, .96), v * np.where(warm, .84, .88)])
        sc *= (.9 + .2 * noise(rng, S, S, n * 2, n * 2))[..., None]
        edge = np.clip(1 - dd / (r + 1e-3), 0, 1) ** .35   # darker rims where they sink in
        sc *= (.72 + .28 * edge)[..., None]
        col = np.where(m[..., None], sc, col)
        rough = np.where(m, .78 + .1 * fine, rough)
        hgt = np.where(m, top, hgt)
    ao = cavity(hgt, 5, 4.)
    col *= (1 - .55 * ao)[..., None]
    save_rgb('dirt_col.jpg', col); save_normal('dirt_nrm.jpg', hgt, .55); save_grey('dirt_rgh.jpg', rough)


# ---------------------------------------------------------------- lime-rendered rubble wall (5 m a tile; foot at the bottom)
def wall():
    rng = np.random.default_rng(23); S = 1024; W = 2048   # 10 m wide x 5 m tall, so patches don't repeat every 5 m
    F1, F2, ids, N = worley(rng, S, W, 26, 26, .6, .95, 1., .5)   # courses: stones wider than tall
    edge = F2 - F1
    rcell = per_id(rng, N, ids, 21, 29)                   # each stone a rounded lump, not a polygon
    wob = (fbm(rng, S, W, 48, 96, 3) - .5)
    edge = edge + wob * 7
    prof = np.minimum(smooth(2.5, 9, edge), smooth(1.05, .7, F1 * (1 + wob * .35) / rcell))
    chisel = fbm(rng, S, W, 32, 64, 4); fine = fbm(rng, S, W, 128, 256, 3)
    bulge = per_id(rng, N, ids, 4, 10)
    stoneH = prof ** .6 * bulge + chisel * 3 + fine * .8
    mortarH = 1.2 + fine * 1.5
    sh = np.where(prof > .02, np.maximum(stoneH, mortarH), mortarH)
    pal = np.array([(.64, .58, .48), (.60, .55, .47), (.69, .62, .50), (.55, .49, .41), (.63, .59, .52), (.59, .52, .42)], F)
    pick = (per_id(rng, N, ids) * len(pal)).astype(int).clip(0, len(pal) - 1)
    stoneC = pal[pick] * per_id(rng, N, ids, .86, 1.08)[..., None]
    stoneC *= (.86 + .2 * chisel)[..., None]
    mortarC = np.array([.66, .63, .57], F) * (.9 + .15 * fine)[..., None]
    col = np.where((prof > .5)[..., None], stoneC, lerp(mortarC, stoneC, prof * 2))
    rough = np.where(prof > .5, .82 + .08 * chisel, .95)
    # lime render over much of it, broken away in patches that show the stones
    rm = fbm(rng, S, W, 5, 10, 6) * .8 + fbm(rng, S, W, 20, 40, 3) * .2
    rmask = smooth(.36, .41, rm)
    renderH = 11.5 + fbm(rng, S, W, 64, 128, 3) * 1.6 + rm * 2
    hgt = sh * (1 - rmask) + np.maximum(renderH, sh * .6) * rmask
    rC = np.array([.79, .76, .69], F) * (.93 + .1 * fbm(rng, S, W, 8, 16, 4))[..., None]
    rC *= (.96 + .05 * fine)[..., None]
    col = col * (1 - rmask[..., None]) + rC * rmask[..., None]
    rough = rough * (1 - rmask) + .93 * rmask
    # rain streaks, stronger near the top under the drip line
    yy = np.linspace(1, 0, S, dtype=F)[:, None]             # 1 at the top of the tile, 0 at the foot
    st = noise(rng, S, W, 3, 180) * .7 + noise(rng, S, W, 6, 360) * .3
    streak = smooth(.6, .85, st) * (.25 + .75 * yy) * (.5 + .5 * fbm(rng, S, W, 6, 12, 3))
    col *= (1 - .1 * streak[..., None])
    # grime and green-brown damp splashed up the foot (about 0.7 m)
    foot = smooth(.17, .0, yy + (fbm(rng, S, W, 4, 48, 4) - .5) * .06)
    col = col * (1 - .38 * foot[..., None]) + np.array([.18, .19, .10], F) * (.2 * foot[..., None])
    rough = rough + .03 * foot
    ao = cavity(hgt, 6, 5.)
    col *= (1 - .38 * ao)[..., None]
    save_rgb('wall_col.jpg', col); save_normal('wall_nrm.jpg', hgt, .5); save_grey('wall_rgh.jpg', rough)


# ---------------------------------------------------------------- weathered timber (1 m a tile), grain along u and along v
def timber():
    rng = np.random.default_rng(31); S = 512
    grain = noise(rng, S, S, 128, 3) * .5 + noise(rng, S, S, 256, 6) * .3 + noise(rng, S, S, 64, 2) * .2
    warp = fbm(rng, S, S, 4, 2, 3)
    yy = np.arange(S, dtype=F)[:, None] + warp * 40
    rings = .5 + .5 * np.sin(yy * .55 + grain * 4)
    hgt = grain * 3 + rings * .6
    col = lerp((.33, .29, .24), (.55, .50, .43), grain * .75 + rings * .25)
    col *= (.9 + .2 * fbm(rng, S, S, 8, 2, 4))[..., None]
    # checks (drying cracks) running along the grain
    for _ in range(16):
        y = rng.integers(0, S); x0 = rng.integers(0, S); L = rng.integers(60, 320); wdt = rng.uniform(.6, 1.4)
        xs = (x0 + np.arange(L)) % S
        ys = (y + np.cumsum(rng.normal(0, .12, L))).astype(int) % S
        for k, (cy, cx) in enumerate(zip(ys, xs)):
            t = min(k, L - k) / 30.
            ww = max(.5, wdt * min(1, t))
            for d in range(-2, 3):
                a = max(0., 1 - abs(d) / ww)
                if a <= 0: continue
                yy2 = (cy + d) % S
                hgt[yy2, cx] -= 2.5 * a; col[yy2, cx] *= 1 - .3 * a
    # a few knots
    for _ in range(3):
        ky, kx = rng.integers(0, S, 2); r = rng.uniform(5, 11)
        Y, X = np.ogrid[:S, :S]
        dY = (Y - ky + S // 2) % S - S // 2; dX = (X - kx + S // 2) % S - S // 2
        d = np.sqrt(dY.astype(F) ** 2 + (dX.astype(F) * .5) ** 2)
        k = np.clip(1 - d / r, 0, 1)
        col *= (1 - .5 * k)[..., None]; hgt += k * 2 - smooth(r, r * 3, d) * 0
    ao = cavity(hgt, 3, 2.)
    col *= (1 - .45 * ao)[..., None]
    rough = .84 + .08 * grain
    save_rgb('timberH_col.jpg', col); save_normal('timberH_nrm.jpg', hgt, .9); save_grey('timberH_rgh.jpg', rough)
    colV = np.ascontiguousarray(np.transpose(col, (1, 0, 2))); hV = np.ascontiguousarray(hgt.T)
    save_rgb('timberV_col.jpg', colV); save_normal('timberV_nrm.jpg', hV, .9); save_grey('timberV_rgh.jpg', rough.T)


# ---------------------------------------------------------------- dark vertical gallery boards (2 m a tile)
def boards():
    rng = np.random.default_rng(41); S = 512
    hgt = np.zeros((S, S), F); col = np.zeros((S, S, 3), F)
    grain = noise(rng, S, S, 3, 128) * .6 + noise(rng, S, S, 6, 256) * .4
    x = 0
    edges = []
    while x < S:
        w = int(rng.integers(46, 66)); w = min(w, S - x) if S - x >= 30 else w
        if S - x < 30: edges[-1] = (edges[-1][0], S); break
        edges.append((x, x + w)); x += w
    for a, b in edges:
        xs = np.arange(a, b)
        tint = rng.uniform(.8, 1.15); rot = rng.uniform(0, 1)
        t = (xs - a) / max(1, b - a - 1)
        round_ = np.clip(np.minimum(t, 1 - t) * 10, 0, 1) ** .5
        hgt[:, a:b] = 10 * round_[None, :] + grain[:, a:b] * 2.2
        c = lerp((.17, .13, .095), (.33, .26, .19), grain[:, a:b] * .7 + .3 * rot) * tint
        col[:, a:b] = c
        hgt[:, a:a + 2] = 0; col[:, a:a + 2] *= .35
    # nail pairs where the boards are fixed to rails behind
    for a, b in edges:
        for yr in (int(S * .18), int(S * .68)):
            for xn in (a + 12, b - 12):
                Y, X = np.ogrid[:S, :S]
                d = np.sqrt(((Y - yr) % S).clip(max=S) * 0 + (Y - yr) ** 2 + (X - xn) ** 2.)
                k = np.clip(1 - d / 3.2, 0, 1)
                col *= (1 - .6 * k)[..., None]; hgt += k * 1.5
    col *= (.92 + .16 * fbm(rng, S, S, 16, 4, 4))[..., None]
    ao = cavity(hgt, 3, 3.)
    col *= (1 - .45 * ao)[..., None]
    save_rgb('boards_col.jpg', col); save_normal('boards_nrm.jpg', hgt, .8); save_grey('boards_rgh.jpg', .86 + .06 * grain)


# ---------------------------------------------------------------- wooden shakes for the roofs (1.2 m a tile; butts at the bottom)
def shingles():
    rng = np.random.default_rng(53); S = 512
    hgt = np.zeros((S, S), F); col = np.zeros((S, S, 3), F); rough = np.full((S, S), .88, F)
    rows = 9; rh = S / rows
    gr = noise(rng, S, S, 128, 6) * .6 + noise(rng, S, S, 256, 12) * .4
    for r in range(rows):
        y0 = int(r * rh); y1 = int((r + 1) * rh)
        x = int(rng.integers(0, 40))
        while x < S + 60:
            w = int(rng.integers(34, 92))
            xs = np.arange(x, x + w) % S
            ys = np.arange(y0, y1)
            t = (ys - y0) / (y1 - y0 - 1)            # 0 at the top of the course, 1 at the butt
            tilt = rng.uniform(-.8, .8)
            hh = (t[:, None] * 9 + tilt * np.linspace(-1, 1, w)[None, :] + gr[np.ix_(ys, xs)] * 2.5)
            v = rng.uniform(.75, 1.2)
            c = lerp((.21, .195, .18), (.40, .37, .33), gr[np.ix_(ys, xs)] * .6 + .4 * rng.random()) * v
            c *= (.8 + .2 * t)[:, None, None]
            hgt[np.ix_(ys, xs)] = hh; col[np.ix_(ys, xs)] = c
            g = xs[:2]                                # keyway gap between shakes
            hgt[np.ix_(ys, g)] = 0; col[np.ix_(ys, g)] *= .25
            x += w
        # the butt casts a little shadow on the course below
        sy = np.arange(y1, min(S, y1 + 5)); k = np.linspace(.55, 0, len(sy))
        col[sy] *= (1 - k)[:, None, None]
    lich = smooth(.8, .92, fbm(rng, S, S, 48, 48, 3)) * smooth(.55, .75, fbm(rng, S, S, 4, 4, 3))
    col = col * (1 - lich[..., None] * .5) + np.array([.58, .6, .48], F) * lich[..., None] * .5
    ao = cavity(hgt, 4, 3.)
    col *= (1 - .5 * ao)[..., None]
    save_rgb('shingle_col.jpg', col); save_normal('shingle_nrm.jpg', hgt, .7); save_grey('shingle_rgh.jpg', rough - .05 * lich)


# ---------------------------------------------------------------- dressed stone blocks (bench, door frames, tower quoins)
def ashlar():
    rng = np.random.default_rng(61); S = 512
    hgt = np.zeros((S, S), F); col = np.zeros((S, S, 3), F)
    ch = fbm(rng, S, S, 32, 32, 4); fine = fbm(rng, S, S, 128, 128, 3)
    bh = 64; r = 0
    for y0 in range(0, S, bh):
        off = (r % 2) * 60; r += 1
        x = -off
        while x < S:
            w = int(rng.integers(96, 150))
            ys = np.arange(y0, min(S, y0 + bh)); xs = np.arange(x, x + w) % S
            ty = (ys - y0)[:, None].astype(F); tx = (np.arange(w))[None, :].astype(F)
            d = np.minimum(np.minimum(ty, bh - 1 - ty), np.minimum(tx, w - 1 - tx))
            prof = smooth(1, 6, d)
            hh = prof * 8 + ch[np.ix_(ys, xs)] * 2.5 + fine[np.ix_(ys, xs)] * .8
            v = rng.uniform(.85, 1.08)
            c = np.array([.5, .47, .41], F) * v * (.85 + .2 * ch[np.ix_(ys, xs)])[..., None]
            c = c * (.72 + .28 * prof)[..., None]
            hgt[np.ix_(ys, xs)] = hh; col[np.ix_(ys, xs)] = c
            x += w
    ao = cavity(hgt, 4, 3.)
    col *= (1 - .45 * ao)[..., None]
    save_rgb('ashlar_col.jpg', col); save_normal('ashlar_nrm.jpg', hgt, .6); save_grey('ashlar_rgh.jpg', .86 + .06 * ch)


# ---------------------------------------------------------------- studded plank door (whole door on one image)
def door():
    rng = np.random.default_rng(71); W, H = 256, 512
    gr = noise(rng, H, W, 6, 128) * .6 + noise(rng, H, W, 12, 256) * .4
    hgt = np.zeros((H, W), F); col = np.zeros((H, W, 3), F)
    xs = np.linspace(0, W, 6).astype(int)
    for a, b in zip(xs[:-1], xs[1:]):
        t = np.linspace(0, 1, b - a)
        rnd = np.clip(np.minimum(t, 1 - t) * 12, 0, 1) ** .5
        hgt[:, a:b] = rnd[None, :] * 6 + gr[:, a:b] * 2
        col[:, a:b] = lerp((.20, .13, .08), (.42, .29, .18), gr[:, a:b] * .8) * rng.uniform(.85, 1.1)
        col[:, a:a + 2] *= .3; hgt[:, a:a + 2] = 0
    iron = np.array([.16, .155, .15], F)
    rough = np.full((H, W), .78, F)
    for yc in (int(H * .2), int(H * .74)):
        ys = slice(yc - 9, yc + 9)
        hgt[ys] = 9 + fbm(rng, H, W, 32, 16, 3)[ys] * 1.5
        col[ys] = iron * (.8 + .4 * fbm(rng, H, W, 32, 16, 3)[ys])[..., None]
        rough[ys] = .55
    Y, X = np.mgrid[:H, :W]
    for yc in range(34, H, 48):
        for xc in range(26, W, 51):
            d = np.sqrt((Y - yc) ** 2 + (X - xc) ** 2.)
            k = np.clip(1 - d / 6, 0, 1)
            hgt += np.sqrt(k) * 5; col = col * (1 - k[..., None]) + iron * k[..., None]; rough = rough * (1 - k) + .5 * k
    ao = cavity(hgt, 4, 3.)
    col *= (1 - .5 * ao)[..., None]
    save_rgb('door_col.jpg', col); save_normal('door_nrm.jpg', hgt, .7); save_grey('door_rgh.jpg', rough)


# ---------------------------------------------------------------- woven wool for the banners (normal only, banner-shaped)
def weave():
    rng = np.random.default_rng(83); W, H = 256, 512
    Y, X = np.mgrid[:H, :W].astype(F)
    p = 4.0
    warp_ = np.sin(X / p * np.pi) ** 2 * (np.sin(Y / p * np.pi * .5) > 0)
    weft = np.sin(Y / p * np.pi) ** 2 * (np.sin(X / p * np.pi * .5) <= 0)
    hgt = (warp_ + weft) * 1.2 + noise(rng, H, W, 64, 32) * .8
    save_normal('weave_nrm.jpg', hgt, .6)


# ---------------------------------------------------------------- the avatar: quilted gambeson, fur, leather, felt
def quilt():
    """Quilted linen, neutral (the model colours it): soft puffed channels, a stitched seam between each (0.5 m a tile)."""
    rng = np.random.default_rng(91); S = 512
    X = np.arange(S, dtype=F)[None, :]; Y = np.arange(S, dtype=F)[:, None]
    cw = S / 14.                               # about 3.5 cm channels (a whole number per tile, so it wraps)
    wob = (fbm(rng, S, S, 6, 8, 3) - .5) * 2.4
    t = ((X + wob) % cw) / cw
    puff = np.sin(np.pi * t) ** .6
    weave = fbm(rng, S, S, 128, 128, 3); lump = fbm(rng, S, S, 9, 28, 4)
    thr = .5 + .25 * np.sin(X * 2 * np.pi / 4) + .25 * np.sin(Y * 2 * np.pi / 4)     # the threads
    wr = np.abs(fbm(rng, S, S, 20, 14, 3) - .5) * 2; wr = 1 - smooth(0, .22, wr)       # little puckers running in from the stitches
    pucker = wr * (1 - puff) ** .7
    hgt = puff * 6.5 * (.8 + .4 * lump) + weave * .7 + thr * .5 - pucker * 2.2
    e = np.minimum(t, 1 - t) * cw
    seam = np.exp(-e ** 2 / 5); stitch = (Y % 12 < 7).astype(F) * np.exp(-e ** 2 / 1.6)
    v = .80 + .16 * puff + .05 * (weave - .5) + .05 * (thr - .5) + .08 * (lump - .5)
    stain = smooth(.45, .85, fbm(rng, S, S, 4, 4, 4))
    col = v[..., None] * lerp((1., .99, .97), (.93, .87, .76), stain * .7)
    col = col * (1 - (seam * .2 + pucker * .1)[..., None]) + np.array([.55, .5, .4], F) * (stitch * .22)[..., None]
    col *= (1 - .16 * cavity(hgt, 4, 3.))[..., None]
    save_rgb('quilt_col.jpg', col); save_normal('quilt_nrm.jpg', hgt, .6); save_grey('quilt_rgh.jpg', .88 + .08 * weave)


def fur():
    """Short dense green fur: thousands of little strands combed downward (0.25 m a tile)."""
    rng = np.random.default_rng(97); S = 512
    hgt = np.zeros((S, S), F); shade = np.zeros((S, S), F)
    for _ in range(26000):
        x, y = rng.uniform(0, S, 2); L = rng.uniform(6, 16); a = np.pi / 2 + rng.normal(0, .35)
        x2, y2 = x + np.cos(a) * L, y + np.sin(a) * L
        v = rng.uniform(.5, 1.)
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                cv2.line(hgt, (int(x + ox), int(y + oy)), (int(x2 + ox), int(y2 + oy)), float(v), 1, cv2.LINE_AA)
    hgt = np.clip(hgt, 0, 1.4)
    base = fbm(rng, S, S, 8, 8, 4)
    col = lerp((.13, .33, .08), (.36, .66, .22), np.clip(hgt * .7 + base * .3, 0, 1))
    save_rgb('fur_col.jpg', col)
    g = np.clip(.62 + .34 * hgt * (.75 + .5 * base), 0, 1); save_rgb('pelt_col.jpg', np.stack([g, g, g], 2))   # neutral: the model colours it
    save_normal('fur_nrm.jpg', wblur(hgt, .6) * 4, .5); save_grey('fur_rgh.jpg', .95 - .05 * hgt)


def leather():
    """Worn brown leather straps: creases, scuffs, darker edges along the length (0.5 m a tile)."""
    rng = np.random.default_rng(101); S = 512
    cr = fbm(rng, S, S, 24, 24, 5); sc = fbm(rng, S, S, 6, 6, 4)
    grain = fbm(rng, S, S, 128, 128, 3)
    hgt = cr * 3 + grain * 1.2
    col = lerp((.24, .12, .06), (.47, .27, .14), cr * .6 + sc * .4)
    for _ in range(60):                                     # scratches
        y = rng.integers(0, S); x0 = rng.integers(0, S); L = rng.integers(10, 60)
        xs = (x0 + np.arange(L)) % S; ys = (y + np.arange(L) * rng.uniform(-.3, .3)).astype(int) % S
        col[ys, xs] = col[ys, xs] * .7 + np.array([.55, .38, .24], F) * .3
    Y = np.arange(S, dtype=F)[:, None] / S
    edge = smooth(.08, 0, Y) + smooth(.92, 1, Y)
    col *= (1 - .3 * edge)[..., None]
    ao = cavity(hgt, 3, 2.)
    col *= (1 - .4 * ao)[..., None]
    save_rgb('leather_col.jpg', col); save_normal('leather_nrm.jpg', hgt, .7); save_grey('leather_rgh.jpg', .62 + .2 * sc)


def felt():
    """Soft felt for the face plate and ears (normal and roughness only; colour comes from the material)."""
    rng = np.random.default_rng(107); S = 256
    hgt = fbm(rng, S, S, 64, 64, 3) * 2 + fbm(rng, S, S, 16, 16, 3)
    save_normal('felt_nrm.jpg', hgt, .5)


if __name__ == '__main__':
    jobs = sys.argv[1:] or ['dirt', 'wall', 'timber', 'boards', 'shingles', 'ashlar', 'door', 'weave', 'quilt', 'fur', 'leather', 'felt']
    for j in jobs:
        globals()[j](); print('baked', j)
