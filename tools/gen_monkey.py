"""Sculpts the monkey (player and dummy) and bakes it to models/monkey.bin.
Outside: hood, face, quilted gambeson, straps, gloves. Inside: muscles, skeleton, brain, lungs, heart, liver, gut, vessels.
Every layer is its own closed solid, so a runtime cut shows the real thing at that spot.
Run:  python3 tools/gen_monkey.py [head torso upper fore hand]     (parts are cached in /tmp/monkey_parts)
Frames: metres, he faces -z, +x is his right. Arms and hands are the right ones (mirrored at load for the left)."""
import json, os, pickle, sys, time
import numpy as np
from sdf import *

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'models', 'monkey.bin')
TMP = '/tmp/monkey_parts'; os.makedirs(TMP, exist_ok=True)
A3 = lambda *v: np.array(v, F)
def lin(h): c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], F) / 255; return np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(F)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): t = np.asarray(t, F); return a * (1 - t[..., None]) + b * t[..., None]

# colours (sRGB hex → linear)
LINEN, GREEN, GREY, GREYD = lin('d8c6a2'), lin('4fae2e'), lin('9599a0'), lin('6d7178')
MOUTH, LIPD = lin('3a0d10'), lin('55585e')
BONE, CART, FAT = lin('e2d3ae'), lin('a9c0cc'), lin('d9b25c')
MEAT, TENDON = lin('a52a22'), lin('e6d6c4')
# what a surface or a cut face is made of (read by the shader in js/fx/materials.js)
K = dict(cloth=0, fat=1, muscle=2, meat=3, bone=4, bonecut=5, organ=6, brain=7, lining=8, gloss=9)
PARTS = {}


def emit(part, name, tag, mat, g, D, tris, color=None, uv=None, kind=None, v2=None, cap=None, layer=0, solids=None, ghost=False, ao=.55, vf=None, nD=None, shell=False):
    """color: rgb or f(P, N); uv: f(P, N, F)->(P, N, C, uv, F) for unwrapped cloth; kind/v2 for the inside;
    cap: (kind, colour or None = take the rim's colour) of its cut face, drawn `layer` steps above the ones under it."""
    v, f = vf if vf is not None else g.mesh(D, tris)
    if len(f) == 0: print('   EMPTY', name); return
    D = D if nD is None else nD
    n = g.normals(D, v)
    c = np.tile(A3(1, 1, 1), (len(v), 1)) if color is None else (color(v, n) if callable(color) else np.tile(np.array(color, F), (len(v), 1)))
    if ao: c = c * (1 - ao + ao * g.cavity(D, v, n))[:, None]
    if uv is not None: v, n, c, t, f = uv(v, n, c, f)
    else: t = np.stack([np.full(len(v), (kind or 0) + .5, F), np.zeros(len(v), F) if v2 is None else np.asarray(v2(v, n) if callable(v2) else np.full(len(v), v2), F)], 1)
    PARTS.setdefault(part, []).append(dict(name=name, tag=tag, mat=mat, v=v, n=n, c=c, t=t, f=f, cap=cap and [cap[0], [float(x) for x in cap[1]] if cap[1] is not None else None], layer=layer, solids=solids or [name], ghost=ghost, shell=shell))
    print(f'   {part}.{name}: {len(f)} tris {len(v)} verts')


def muscle_surface(part, name, g, M, D, tris, solids=None, layer=2, extra=None, ghost=False):
    """The écorché surface: colour carries the fibre direction, uv.y the tendon amount."""
    v, f = g.mesh(D, tris); n = g.normals(D, v); d, ten = M.paint(v)
    if extra is not None: ten = np.clip(np.maximum(ten, extra(v, n)), 0, 1)
    ao = g.cavity(D, v, n)
    t = np.stack([K['muscle'] + .05 + .9 * ao, ten], 1).astype(F)
    PARTS.setdefault(part, []).append(dict(name=name, tag='muscle', mat='innards', v=v, n=n, c=d * .5 + .5, t=t, f=f, cap=[K['meat'], [float(x) for x in MEAT]], layer=layer, solids=solids or [name], ghost=ghost, shell=False, dir=True))
    print(f'   {part}.{name}: {len(f)} tris')


def unwrap(ufun, period):
    """uv from a wrap-around coordinate: triangles across the join get their own vertices."""
    def go(v, n, c, f):
        t = ufun(v, n).astype(F); q = t[f]                          # per corner
        mx = q[..., 0].max(1, keepdims=True); q[..., 0] = np.where(mx - q[..., 0] > period / 2, q[..., 0] + period, q[..., 0])
        key = f.ravel().astype(np.int64) * 2 + (np.abs(q[..., 0].ravel() - t[f.ravel(), 0]) > 1e-5)
        u, idx, inv = np.unique(key, return_index=True, return_inverse=True); src = f.ravel()[idx]
        return v[src], n[src], c[src], q.reshape(-1, 2)[idx], inv.reshape(-1, 3)
    return go


# =====================================================================================================  HEAD
def head():
    g = Grid((-.215, -.205, -.215), (.215, .19, .19), .0022); X, Y, Z = g.xyz(); AX = np.abs(X)
    P = 'head'
    # ---------- the face: brow, eye sockets, muzzle, open mouth
    D = g.eval(ell((0, .012, .012), (.136, .146, .142)))
    g.add(D, ell((0, -.045, -.05), (.108, .108, .098)), .04)
    g.add(D, ell((0, -.112, -.085), (.056, .036, .055)), .035)                    # chin
    for s in (-1, 1):
        g.add(D, ell((s * .078, -.055, -.095), (.033, .044, .036)), .03)           # cheeks
        g.add(D, ell((s * .046, .054, -.119), (.041, .013, .02), rot(0, s * -.25, -s * .2)), .018)   # brow
    g.add(D, tube([(0, .05, -.135, .016), (0, .015, -.147, .013), (0, -.03, -.166, .018)]), .016)   # nose bridge
    g.add(D, ell((0, -.036, -.17), (.027, .017, .018)), .012)                      # nose
    g.add(D, ell((0, -.074, -.13), (.064, .047, .054)), .022)                      # muzzle
    for s in (-1, 1):
        g.sub(D, ell((s * .0465, .012, -.142), (.0375, .0375, .034)), .006)
        g.add(D, tube([(s * .0465 + .0365 * np.cos(q), .012 + .0355 * np.sin(q), -.139 + .013 * max(0, np.cos(q)) + .003 * abs(np.sin(q)), .0052) for q in np.linspace(0, 2 * np.pi, 17)], 2), .005)   # lids
        g.sub(D, ell((s * .0465, .012, -.1425), (.0345, .0345, .0335)), .0015)
        g.sub(D, ell((s * .0095, -.036, -.1875), (.0052, .0042, .008), rot(0, 0, s * .5)), .003)
    mouth = ell((0, -.088, -.172), (.037, .0235, .05)); smile = tube([(-.041, -.07, -.158, .006), (-.03, -.082, -.172, .012), (0, -.088, -.182, .015), (.03, -.082, -.172, .012), (.041, -.07, -.158, .006)])
    lips = np.minimum(g.eval(mouth, .03), g.eval(smile, .03))
    D = smin(D, np.maximum(np.abs(D), np.abs(lips - .004)) - .004, .006)           # a rolled lip round the mouth
    D = smax(D, -lips, .004)
    skin = D.copy(); face0 = D.copy()
    for s in (-1, 1):                                                              # ears, standing out through the hood
        e = g.eval(ell((s * .166, .004, .006), (.017, .047, .037), rot(0, s * .3, 0)), .05)
        e = smax(e, -g.eval(ell((s * .184, .004, -.006), (.012, .034, .025), rot(0, s * .3, 0)), .05), .006)
        skin = smin(skin, e, .012)
    D = skin + .0006 * g.noise(.012, 3)
    def face_col(p, n):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; w = .01 * np.sin(p[:, 0] * 210 + p[:, 1] * 160) * .35
        eye = np.sqrt(((x - .047) / .058) ** 2 + ((y - .018) / .054) ** 2); mz = np.sqrt((x / .076) ** 2 + ((y + .082) / .06) ** 2); br = np.maximum(x / .06, np.abs(y - .0) / .075)
        m = np.minimum(np.minimum(eye, mz), br) + w * 3
        t = (1 - ss(.94, 1.04, m)) * (z < -.05)
        t = np.maximum(t, ss(.143, .149, x) * (y > -.06))                          # ears
        c = mix(np.tile(GREEN, (len(p), 1)), np.tile(GREY, (len(p), 1)), t)
        c = mix(c, np.tile(GREYD, (len(p), 1)), .55 * (1 - ss(.9, 1.15, np.sqrt(((x - .0465) / .04) ** 2 + ((y - .012) / .04) ** 2))) * (z < -.08))
        L = g.at(lips, p); c = mix(c, np.tile(LIPD, (len(p), 1)), (1 - ss(.004, .011, L)) * .5)
        inside = ss(.002, .0005, L) * ss(-.187, -.172, z) * (z < -.06)
        c = mix(c, np.tile(MOUTH, (len(p), 1)), np.where((L < .0016) & (z > -.176), 1, 0))
        nost = np.sqrt(((x - .0095) / .006) ** 2 + ((y + .036) / .005) ** 2) < 1
        c[nost & (z < -.17)] = lin('17181a')
        return c
    emit(P, 'skin', 'outer', 'pelt', g, D, 6400, face_col, uv=lambda v, n, c, f: (v, n, c, np.stack([np.where(np.abs(v[:, 0]) > .14, v[:, 2], np.arctan2(v[:, 0], -v[:, 2]) * .14), v[:, 1]], 1) * 4.2, f), cap=(K['fat'], FAT), layer=1, ao=.75)
    # eyes, teeth, tongue (glossy)
    ge = Grid((-.09, -.125, -.19), (.09, .06, -.09), .0016)
    E = ge.full()
    for s in (-1, 1): ge.add(E, ell((s * .0465, .012, -.1435), (.0335, .0335, .0325)))
    emit(P, 'eyes', 'eyes', 'gloss', ge, E, 900, lin('f4f3ee'), cap=(K['gloss'], lin('d8d4cc')), layer=4, ao=.25)
    gp = Grid((-.075, -.02, -.182), (.075, .046, -.155), .0009); XP, YP, ZP = gp.xyz(); I = gp.full()
    for s in (-1, 1):
        ball = np.sqrt((XP - s * .0465) ** 2 + (YP - .012) ** 2 + (ZP + .1435) ** 2) - .0341; I = np.minimum(I, np.maximum(ball, np.sqrt((XP - s * .0435) ** 2 + (YP - .0115) ** 2) - .0186))
    I = np.maximum(I, ZP + .158)
    emit(P, 'pupils', 'eyes', 'gloss', gp, I, 1000, lin('08080a'), cap=(K['gloss'], lin('0a0a0a')), layer=5, ao=0)
    H = ge.full()
    for s in (-1, 1): ge.add(H, ell((s * .0435 + .0065, .0185, -.177), (.0046, .0046, .0024)))
    emit(P, 'glints', 'eyes', 'gloss', ge, H, 80, lin('ffffff'), layer=6, ao=0)
    T = ge.full()
    for i in range(6):
        a = (i - 2.5) * .0098; ge.add(T, box((a, -.0725 - .0 + a * a * 6, -.166 + a * a * 9), (.0044, .0052, .0032), .002, rot(0, -a * 14, 0)))
    emit(P, 'teeth', 'outer', 'gloss', ge, T, 460, lin('f1ecdd'), cap=(K['bonecut'], BONE), layer=5, ao=.4)
    U = ge.full(); ge.add(U, ell((0, -.104, -.148), (.021, .0075, .026), rot(-.15))); ge.sub(U, tube([(0, -.094, -.18, .0014), (0, -.0945, -.12, .0014)]), .004)
    emit(P, 'tongue', 'outer', 'gloss', ge, U, 420, lin('c4646a'), cap=(K['organ'], None), layer=4, ao=.3)
    # ---------- the hood
    O = g.eval(ell((0, .012, .012), (.1545, .162, .16)))
    O = smin(O, g.eval(ell((0, -.06, -.005), (.142, .1, .142))), .03)
    O = np.maximum(O, -.148 - .02 * ss(.0, .12, Z) - Y)                             # open under the chin, longer at the nape
    opening = (np.sqrt((X / .112) ** 2 + ((Y + .018 + .012 * (AX / .1) ** 2) / np.where(Y > -.018, .114, .128)) ** 2) - 1) * .11
    opening = np.where(Z < -.02, opening, BIG)
    crease = g.noise(.05, 11, (1, 1.6, 1)) * .0022
    az = np.arctan2(X, -(Z - .012)); chan = np.abs(np.sin(az * 8))
    O2 = O - .0016 * (chan ** .6) * ss(.15, .09, np.abs(Y)) + crease
    inner = np.minimum(skin - .0015, O + .0105)
    hood = np.maximum(np.maximum(O2, -inner), -opening)
    hood = smin(hood, np.sqrt(np.maximum(O + .001, -.03) ** 2 + (opening - .004) ** 2) - .0125 + .0009 * np.sin(np.arctan2(X, Y + .018) * 26), .0012)   # rolled edge
    necked = np.sqrt((O + .006) ** 2 + (Y + .15 + .02 * ss(.0, .12, Z)) ** 2) - .0075; hood = smin(hood, np.where(Y < -.12, necked, BIG), .004)
    for s in (-1, 1): hood = np.maximum(hood, -(g.eval(ell((s * .165, .002, .004), (.03, .042, .032)), .03)))
    def hood_uv(v, n): return np.stack([np.arctan2(v[:, 0], -(v[:, 2] - .012)) / (2 * np.pi) * 16 / 14, v[:, 1] / .5], 1)
    emit(P, 'hood', 'outer', 'cloth', g, hood, 4200, lambda p, n: np.tile(LINEN, (len(p), 1)) * (1 - .25 * ss(-.06, -.15, p[:, 1]))[:, None], uv=unwrap(hood_uv, 16 / 14), cap=(K['cloth'], LINEN), layer=0, ao=.6)
    # the tie under the chin
    gt = Grid((-.05, -.235, -.17), (.05, -.12, -.05), .0011); C = gt.full()
    for s in (-1, 1):
        gt.add(C, tube([(0, -.158, -.128, .0024), (s * .016, -.15, -.131, .0024), (s * .03, -.162, -.128, .0024), (s * .02, -.172, -.129, .0024), (0, -.16, -.13, .0024)]))
        gt.add(C, tube([(0, -.16, -.128, .0024), (s * .009, -.18, -.131, .0022), (s * .014, -.205, -.126, .002), (s * .02, -.222, -.126, .0028)]))
        gt.add(C, tube([(0, -.158, -.126, .0026), (s * .045, -.142, -.095, .0026)]))
    gt.add(C, ell((0, -.16, -.13), (.0055, .005, .0055)))
    emit(P, 'tie', 'outer', 'trim', gt, C, 620, lin('b9a783'), cap=(K['cloth'], LINEN), layer=0, ao=.3)

    # ---------- under the skin
    M = Muscles(g); f8 = .16
    def fan(c): return lambda P: (lambda d: d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6))(P - A3(*c))
    def ringdir(c): return lambda P: (lambda d: d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6))(np.stack([-(P[:, 1] - c[1]), P[:, 0] - c[0], np.zeros(len(P))], 1))
    bul = []
    def mu(sh, d, h, ends=None): M.add(sh, d, ends, f8); bul.append(h)
    for s in (-1, 1):
        mu(ell((s * .036, .1, -.09), (.034, .042, .03), rot(-.5)), (s * .1, 1, .5), .004)                                       # frontalis
        mu(ell((s * .118, .045, -.01), (.03, .06, .062)), fan((s * .12, -.05, -.02)), .006, lambda P: ss(.0, -.03, P[:, 1]))     # temporalis
        mu(cap((s * .11, -.02, -.05), (s * .084, -.09, -.04), .02), (s * .25, 1, -.1), .008, lambda P: ss(-.035, -.018, P[:, 1]))   # masseter
        mu(tube([(s * .0465 + .043 * np.cos(q), .012 + .041 * np.sin(q), -.125, .009) for q in np.linspace(0, 2 * np.pi, 15)], 2), ringdir((s * .0465, .012)), .0045)   # orbicularis oculi
        mu(cap((s * .088, -.024, -.1), (s * .046, -.066, -.15), .006), (s * .6, .6, -.7), .0055); mu(cap((s * .07, -.034, -.12), (s * .034, -.056, -.165), .004), (s * .5, .6, -.5), .0045)   # zygomatici
        mu(cap((s * .014, .04, -.145), (s * .018, -.045, -.17), .0065), (0, 1, 0), .0035)                                       # levator labii, along the nose
        mu(cap((s * .06, -.115, -.1), (s * .046, -.09, -.15), .008), (s * .4, .6, -.6), .005); mu(cap((s * .018, -.135, -.12), (s * .014, -.118, -.155), .009), (0, 1, -.4), .0045)     # depressors, chin
        mu(ell((s * .055, .03, .125), (.05, .05, .03)), (0, 1, 0), .004, lambda P: ss(.06, .1, P[:, 1]))                          # occipitalis
        mu(cap((s * .06, -.14, .07), (s * .1, -.05, .07), .02), (s * .3, 1, 0), .007); mu(cap((s * .02, -.14, .12), (s * .02, -.06, .125), .018), (0, 1, .1), .006)   # neck, at the back
    mu(tube([(.052 * np.cos(q), -.088 + .034 * np.sin(q), -.16 + .02 * abs(np.cos(q)), .008) for q in np.linspace(0, 2 * np.pi, 19)], 2), ringdir((0, -.088)), .0055)   # orbicularis oris
    mu(ell((0, .15, .02), (.075, .02, .07)), (0, .1, 1), .0, lambda P: np.ones(len(P)))                                           # the scalp's pale sheet
    md = M.wrap(face0 + .0085, bul, .0045)
    for s in (-1, 1): md = smax(md, -g.eval(ell((s * .0465, .012, -.146), (.0338, .0338, .036)), .03), .002)
    md = np.maximum(md, skin + .002)
    muscle_surface(P, 'muscle', g, M, md, 4800, extra=lambda p, n: .9 * ss(.007, 0, np.abs(p[:, 0])) * (p[:, 1] > .0) * (p[:, 2] < -.05))
    # ---------- skull
    S = g.eval(ell((0, .026, .02), (.110, .112, .117)))
    g.add(S, ell((0, -.028, -.062), (.062, .062, .054)), .035)
    for s in (-1, 1):
        g.add(S, tube([(s * .012, .04, -.124, .009), (s * .042, .052, -.118, .0105), (s * .069, .042, -.098, .0095), (s * .0745, .016, -.092, .0085), (s * .07, -.012, -.098, .0095), (s * .054, -.03, -.112, .0115)], 5), .009)   # brow ridge, orbit's outer rim, cheekbone
        g.add(S, tube([(s * .068, -.016, -.098, .0085), (s * .094, -.014, -.062, .0062), (s * .106, -.008, -.012, .0075)]), .005)       # zygomatic arch
    g.add(S, ell((0, .03, -.045), (.082, .066, .068)), .03)
    g.add(S, ell((0, -.05, -.118), (.04, .024, .036)), .02)                                                                  # maxilla
    for s in (-1, 1):
        g.sub(S, ell((s * .042, .012, -.128), (.0275, .0255, .045), rot(0, -s * .3)), .006)                                  # orbits
        g.sub(S, ell((s * .088, -.034, -.045), (.012, .034, .034)), .01)                                                     # hollow behind the arch
        g.sub(S, tube([(s * .004, -.014, -.16, .0055), (s * .0085, -.032, -.16, .0085)]), .004)                               # nose
    g.sub(S, tube([(0, -.012, -.165, .006), (0, -.03, -.165, .01), (0, -.03, -.12, .008)]), .004)
    cav = g.eval(ell((0, .031, .021), (.1, .1005, .1065)))
    S = np.maximum(S, -cav); S = np.maximum(S, -g.eval(cap((0, -.13, .03), (0, -.05, .03), .017), .02))                         # brain case, foramen magnum
    J = g.full(); jaw = [(-.09, -.008, -.006, .0082), (-.089, -.05, -.014, .0118), (-.08, -.094, -.032, .0125), (-.05, -.119, -.082, .0118), (-.02, -.128, -.122, .0125), (0, -.13, -.13, .013)]
    g.add(J, tube(jaw)); g.add(J, tube([(-x, y, z, r) for x, y, z, r in jaw])); g.add(J, ell((0, -.123, -.132), (.026, .014, .012)), .012)
    for s in (-1, 1): g.add(J, tube([(s * .088, -.045, -.022, .009), (s * .086, -.012, -.038, .005)]), .006)
    S = np.maximum(np.minimum(S, J), skin + .0035)
    teeth = g.full()
    for i in range(8):
        a = (i - 3.5) * .0089; z = -.1585 + a * a * 22; g.add(teeth, box((a, -.0705 + a * a * 4, z), (.0041, .0095, .0042), .0024, rot(0, -a * 22))); g.add(teeth, box((a * .93, -.111 + a * a * 3, z + .006), (.0038, .009, .004), .0024, rot(0, -a * 22)))
    S = np.minimum(S, teeth) + .0005 * g.noise(.01, 5)
    def bone_col(p, n): c = np.tile(BONE, (len(p), 1)); orb = np.sqrt(((np.abs(p[:, 0]) - .042) / .029) ** 2 + ((p[:, 1] - .012) / .027) ** 2); c = c * (1 - .72 * ss(1.02, .7, orb) * ss(-.112, -.098, p[:, 2]) * (p[:, 2] < -.05))[:, None]; t = g.at(teeth, p) < .0012; c[t] = lin('f3ecd8'); return c * (.93 + .07 * np.sin(p[:, :1] * 90 + p[:, 1:2] * 70))
    emit(P, 'skull', 'bone', 'innards', g, S, 6500, bone_col, kind=K['bone'], cap=(K['bonecut'], BONE), layer=3, ao=.8)
    # ---------- brain
    B = cav + .0045; fold = np.abs(g.noise(.017, 21, octaves=1)); B = B + .0055 * np.exp(-(fold / .10) ** 2)
    B = smax(B, -(np.maximum(AX - .0014, .03 - Y)), .004)                                                                  # the two hemispheres
    B = smax(B, -(np.maximum(np.abs(Y + .034 - .25 * (Z - .06)) - .0014, .03 - Z)), .003)                                    # cerebellum
    B = smin(B, g.eval(tube([(0, -.05, .02, .016), (0, -.09, .03, .0125), (0, -.15, .032, .0095)]), .03), .01)
    bf = g.at
    emit(P, 'brain', 'organ', 'innards', g, B, 5200, lambda p, n: mix(np.tile(lin('d99a94'), (len(p), 1)), np.tile(lin('8d2f35'), (len(p), 1)), .75 * np.exp(-(g.at(fold, p) / .13) ** 2)), kind=K['brain'], cap=(K['brain'], lin('dcaaa2')), layer=4, ao=.5)


# =====================================================================================================  TORSO
def torso():
    g = Grid((-.225, -.345, -.185), (.225, .335, .20), .0025); X, Y, Z = g.xyz(); AX = np.abs(X); P = 'torso'
    ys = np.array([-.36, -.31, -.25, -.18, -.12, -.06, 0, .06, .11, .15, .18, .205, .225, .25, .30], F)
    a = np.array([.150, .150, .147, .137, .133, .138, .147, .156, .160, .156, .137, .104, .068, .056, .054], F)              # body half-width
    b = np.array([.108, .108, .107, .101, .097, .101, .108, .114, .114, .108, .096, .080, .064, .055, .053], F)              # half-depth
    from scipy.interpolate import PchipInterpolator as PC
    fa, fb = PC(ys, a), PC(ys, b); yy = np.clip(g.ax[1], -.36, .3); Aw = fa(yy).astype(F)[None, :, None]; Bw = fb(yy).astype(F)[None, :, None]
    def body(off, zc=0.):
        A, Bb = Aw + off, Bw + off; n = 2.25
        q = ((AX / A) ** n + (np.abs(Z - zc) / Bb) ** n) ** (1 / n); return (q - 1) * np.minimum(A, Bb) * .5 * (1 + np.maximum(A, Bb) / np.minimum(A, Bb) * q / np.maximum(q, .3)) / 1.6
    neckz = .012
    # ---------- skin (seen at the neck, the hem's slit and underneath)
    sk = smax(body(0.), np.maximum(-.302 - Y, Y - .318), .02) + .0005 * g.noise(.012, 3)
    # the chest cavity, shared by every layer: cutting any of them opens onto it
    cv = body(-.034); cv = smax(cv, np.maximum(-.262 - Y, Y - .176), .035)
    cv = smin(cv, g.eval(tube([(0, .15, .0, .024), (0, .2, .0, .0135), (0, .3, .0, .012)]), .05), .012)                       # up into the neck
    cv = smax(cv, -g.eval(tube([(0, -.3, .078, .036), (0, -.12, .066, .034), (0, .05, .078, .034), (0, .16, .06, .03), (0, .3, .03, .024)]), .05), .012)   # the spine's bed
    emit(P, 'skin', 'outer', 'pelt', g, sk, 1500, lambda p, n: np.tile(GREEN, (len(p), 1)), uv=lambda v, n, c, f: (v, n, c, np.stack([np.arctan2(v[:, 0], -v[:, 2]) * .13, v[:, 1]], 1) * 4.2, f), cap=(K['fat'], FAT), layer=1, ao=.4)
    # ---------- the gambeson: fitted at the belt, flaring to the hem, sloping shoulders
    flare = .013 * ss(-.13, -.3, Y); waist = -.004 * np.exp(-((Y + .12) / .03) ** 2)
    fold = g.noise(.075, 7, (1, 1.7, 1)); wr = g.noise(.03, 8, (1.4, .5, 1.4))
    cinch = np.exp(-((Y + .085) / .035) ** 2) + np.exp(-((Y + .165) / .04) ** 2)
    J0 = body(.0165 + 0) - flare - waist
    sh = g.full()
    for s in (-1, 1): g.add(sh, ell((s * .168, .142, 0), (.048, .054, .07), rot(0, 0, -s * .35)))
    J0 = smin(J0, sh, .035)
    ang = np.arctan2(X, -Z); chan = np.abs(np.cos(ang * 14)) ** .7                                                           # soft quilted channels
    J = J0 - .0022 * chan * ss(.215, .17, Y) + .0046 * fold + .0036 * wr * cinch + .0018 * wr * ss(.05, .14, Y)
    top = Y - (.212 + .02 * ss(-.05, .06, Z) + .0 * AX); hem = -.314 + .004 * np.sin(ang * 5) - Y
    J = np.maximum(J, np.maximum(top, hem))
    J = np.maximum(J, -(body(.0025)))                                                                                      # hollow: the body is inside it
    slit = np.maximum(np.maximum(AX - .0045 - .05 * np.maximum(-.2 - Y, 0), Y + .175), Z)                                     # open at the front of the skirt
    J = np.maximum(J, -slit)
    seamf = np.maximum(np.maximum(AX - .0016, Z), Y - .23); J = smax(J, -np.maximum(seamf, -(J0 + .008)), .004)                # the front opening
    ch = np.sqrt((J0 + .006) ** 2 + top ** 2) - .0115; J = smin(J, ch, .004)                                                # rolled collar and hem
    J = smin(J, np.maximum(np.sqrt((J0 + .007) ** 2 + hem ** 2) - .0085, -slit), .004)
    def cloth_col(p, n):
        k = 1 - .22 * ss(-.2, -.32, p[:, 1]) - .1 * np.exp(-((p[:, 1] + .12) / .04) ** 2); k *= 1 + .06 * g.at(fold, p); return np.tile(LINEN, (len(p), 1)) * k[:, None]
    per = 28 / 14
    def cuv(v, n): return np.stack([(np.arctan2(v[:, 0], -v[:, 2]) / (2 * np.pi) + .5) * per + .5 / 14 * 0, v[:, 1] / .5], 1)
    emit(P, 'gambeson', 'outer', 'cloth', g, J, 5600, cloth_col, uv=unwrap(cuv, per), cap=(K['cloth'], LINEN), layer=0, ao=.65)
    # ---------- straps
    gs = Grid((-.225, -.34, -.19), (.225, .26, .205), .0016 * 1.25); Xs, Ys, Zs = gs.xyz(); Js = zoom_to(g, J, gs); J0s = zoom_to(g, J0 + .0022 * 0, gs)
    lay = np.minimum(Js, J0s - .0015)
    def strap(plane, half, lift=.0, th=.0034, k=0): return np.maximum(np.abs(lay - .0026 - lift) - th / 1.0, np.abs(plane) - half)
    belt = strap(Ys + .118 - .004 * np.sin(np.arctan2(Xs, -Zs)), .0165)
    nrm = np.array([-.768, .64, 0], F); Y0 = .08                                                                                     # the baldric: right shoulder to left hip, front and back
    bald = strap((Xs * nrm[0] + (Ys - Y0) * nrm[1]) + .0 * Zs, .0165, .0036); bald = np.maximum(bald, Ys - .225); bald = np.maximum(bald, -(Ys + .118))
    tail = np.maximum(np.maximum(np.abs(lay - .0075) - .0024, np.abs(Xs - .052 + .16 * (Ys + .12)) - .0115), np.maximum(Ys + .1, -.222 - Ys)); tail = np.where(Zs < 0, tail, BIG)
    keep = np.where(Zs < 0, np.maximum(np.abs(lay - .006) - .0032, np.maximum(np.abs(Xs - .044) - .0055, np.abs(Ys + .118) - .021)), BIG)
    keep2 = np.maximum(np.abs(lay - .0098) - .0032, np.maximum(np.abs((Xs * nrm[1] - (Ys - Y0) * nrm[0]) - .0468 + .03) - .006, np.abs(Xs * nrm[0] + (Ys - Y0) * nrm[1]) - .021)); keep2 = np.where(Zs < 0, keep2, BIG)
    L = np.minimum(np.minimum(np.minimum(belt, bald), np.minimum(tail, keep)), keep2)
    def suv(v, n):
        pb = (v[:, 0] * nrm[0] + (v[:, 1] - Y0) * nrm[1]); isb = np.abs(v[:, 1] + .118) < .023
        w = np.where(isb, v[:, 1] + .118, pb); return np.stack([np.where(isb, np.arctan2(v[:, 0], -v[:, 2]) * .16, v[:, 0] * nrm[1] - v[:, 1] * nrm[0]) / .3, (w / .036 + .5) * .1 + .45], 1)
    emit(P, 'straps', 'outer', 'strap', gs, L, 3400, lin('c9b09a'), uv=lambda v, n, c, f: (v, n, c, suv(v, n), f), cap=(K['cloth'], lin('5a3420')), layer=0, ao=.45)
    # buckles, ties and laces
    gt = Grid((-.13, -.345, -.19), (.13, .25, -.03), .0013); T = gt.full()
    def surf(x, y, up=0):                                                                                                  # the cloth's front surface at (x, y)
        x = np.sign(x) * max(abs(x), .009) if x else .009; zz = np.linspace(-.2, -.03, 200); d = g.at(J, np.stack([np.full(200, x), np.full(200, y), zz], 1).astype(F)); i = np.argmax(d < 0); return zz[i] - up
    def ring(cx, cy, w, h, r, up, a=0):
        c, s = np.cos(a), np.sin(a); pts = []
        for q in np.linspace(0, 2 * np.pi, 17): u, v = w * np.sign(np.cos(q)) * abs(np.cos(q)) ** .5, h * np.sign(np.sin(q)) * abs(np.sin(q)) ** .5; x, y = cx + u * c - v * s, cy + u * s + v * c; pts.append((x, y, surf(x, y, up), r))
        return tube(pts, 2)
    B = gt.full(); gt.add(B, ring(.012, -.118, .021, .0235, .0034, .0095)); gt.add(B, tube([(-.008, -.118, surf(0, -.118, .012), .0022), (.034, -.118, surf(.03, -.118, .012), .0022)]))
    bx, by = .03, .116; gt.add(B, ring(bx, by, .021, .0235, .0034, .013, .876)); gt.add(B, tube([(bx - .014, by - .0166, surf(bx - .014, by - .0166, .0155), .0022), (bx + .014, by + .0166, surf(bx + .014, by + .0166, .0155), .0022)]))
    emit(P, 'buckles', 'outer', 'steelb', gt, B, 1000, lin('8f8c86'), cap=(K['gloss'], lin('777777')), layer=0, ao=.3)
    for y in (.172, .118, .064, .008, -.045, -.082):                                                                        # paired eyelets and little bows down the front
        z = surf(.0, y, .004)
        for s in (-1, 1):
            z1 = surf(s * .017, y, .002); gt.add(T, tube([(s * .0195, y + .006, z1, .0021), (0, y - .001, z - .001, .0023), (-s * .0195, y - .007, z1, .0021)]))
        big = 1.6 if y > .16 else 1.
        for s in (-1, 1):
            gt.add(T, tube([(0, y, z - .002, .002), (s * .012 * big, y + .004, z - .004, .002), (s * .018 * big, y - .004, z - .003, .002), (s * .008 * big, y - .006, z - .004, .002), (0, y, z - .003, .002)]))
            gt.add(T, tube([(0, y, z - .003, .002), (s * .006 * big, y - .014 * big, z - .004, .0019), (s * .009 * big, y - .028 * big, z - .002, .0023)]))
    emit(P, 'laces', 'outer', 'trim', gt, T, 1500, lin('a8946f'), cap=(K['cloth'], LINEN), layer=0, ao=.3)

    # ---------- muscles
    girdle = g.full()
    for s in (-1, 1): g.add(girdle, ell((s * .158, .146, .002), (.046, .046, .056), rot(0, 0, -s * .3)))
    wide = smin(body(0.), girdle, .03)                                                                                       # the body with its shoulders
    base = smin(body(-.0105), girdle + .0105, .03); base = smax(base, np.maximum(-.296 - Y, Y - .314), .06)
    def fan(c): return lambda p: (lambda d: d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6))(p - A3(*c))
    M = Muscles(g); bul = []
    def mu(sh, d, h, ends=None): M.add(sh, d, ends, .2); bul.append(h)
    for s in (-1, 1):
        mu(ell((s * .073, .098, -.09), (.066, .04, .05), rot(0, 0, -s * .25)), fan((s * .19, .12, -.03)), .0095, lambda p: ss(.017, .006, np.abs(p[:, 0])))              # pectorals
        for y, r in ((.026, .02), (-.022, .021), (-.072, .022), (-.15, .05)): mu(ell((s * .025, y, -.1), (.02, r, .03)), (0, 1, 0), .008)                              # rectus abdominis
        for i in range(4): mu(cap((s * .137, .05 - .03 * i, -.03), (s * .09, .036 - .033 * i, -.088), .008), (s * .8, .35, .6), .007)                                   # serratus and the oblique's upper slips
        mu(ell((s * .1, -.15, -.055), (.032, .075, .06)), (-s * .5, -1, -.3), .0085, lambda p: ss(-.19, -.25, p[:, 1]))                                           # external oblique
        mu(ell((s * .115, .0, .055), (.032, .11, .045), rot(0, 0, s * .12)), fan((s * .19, .17, .02)), .009, lambda p: ss(-.05, -.15, p[:, 1]))                      # latissimus
        mu(ell((s * .034, .1, .11), (.032, .085, .03), rot(0, 0, -s * .3)), fan((s * .17, .17, .05)), .008, lambda p: ss(.01, .003, np.abs(p[:, 0])))              # trapezius
        mu(cap((s * .06, .225, .03), (s * .125, .188, .03), .014), (s * .8, -.5, 0), .009)                                                                          # its upper border
        mu(ell((s * .1, .105, .09), (.032, .02, .03), rot(0, 0, -s * .4)), (s * .9, .4, -.3), .008); mu(ell((s * .118, .07, .075), (.03, .013, .03), rot(0, 0, -s * .5)), (s * .8, .6, -.3), .007)   # infraspinatus, teres
        mu(cap((s * .026, -.03, .11), (s * .026, -.13, .11), .014), (0, 1, 0), .008, lambda p: ss(-.05, -.11, p[:, 1]))                                              # erectors under the lumbar sheet
        mu(ell((s * .045, -.2, .1), (.04, .045, .03)), (s * .4, 1, 0), .003, lambda p: np.ones(len(p)))                                                            # lumbar fascia
        mu(ell((s * .11, -.235, .045), (.04, .045, .05)), (s * .6, -1, .2), .009)                                                                                    # gluteal
        mu(ell((s * .172, .15, -.026), (.03, .035, .02)), fan((s * .13, .185, -.03)), .0075); mu(ell((s * .176, .15, .028), (.03, .035, .022)), fan((s * .13, .185, .03)), .0075)   # the deltoid's root, front and back
        mu(cap((s * .044, .31, .018), (s * .012, .2, -.055), .008), (s * .28, 1, .55), .0085); mu(cap((s * .009, .31, -.05), (s * .009, .21, -.056), .006), (0, 1, 0), .005)   # sternomastoid, strap muscles
        mu(cap((s * .03, .31, .05), (s * .04, .24, .055), .014), (s * .1, -1, 0), .008); mu(cap((s * .05, .29, -.0), (s * .055, .22, -.01), .007), (s * .2, -1, 0), .006)       # neck
    md = np.maximum(M.wrap(base, bul, .0055), np.maximum(wide + .0012, sk + .005 - .0 * Y - np.where(np.abs(Y) > .27, 0, .02)))
    line = lambda p, n: np.maximum(ss(.0085, .003, np.abs(p[:, 0])) * (p[:, 2] < 0) * (p[:, 1] < .15) * (p[:, 1] > -.2), .9 * ss(-.225, -.262, p[:, 1]) * (p[:, 2] < .03))
    muscle_surface(P, 'muscle', g, M, md, 8000, extra=line)
    # ---------- the cavity's lining: seen from inside, so it faces inward; a hole in every layer around it
    print('   cavity beyond the muscle by', float((md - cv)[cv < 0].max()))
    cv = smax(cv, md + .007, .006)
    v, f = g.mesh(cv, 2600); n = -g.normals(cv, v); 
    ribs_y = lambda p: .5 + .5 * np.cos((p[:, 1] - .06 * np.abs(p[:, 0]) * 0 + .35 * (p[:, 2])) / .03 * 2 * np.pi)
    c = mix(np.tile(lin('7c1c1c'), (len(v), 1)), np.tile(lin('b0574e'), (len(v), 1)), ribs_y(v) * ss(-.09, -.04, v[:, 1]) * .7)
    PARTS[P].append(dict(name='cavity', tag='lining', mat='innards', v=v, n=n, c=c, t=np.stack([np.full(len(v), K['lining'] + .5, F), np.zeros(len(v), F)], 1), f=f[:, ::-1], cap=None, layer=0, solids=['skin', 'muscle'], ghost=False, shell=False)); print('   cavity', len(f))
    # ---------- skeleton
    S = g.full(); Ct = g.full()
    spine = lambda y: .066 + .012 * np.cos((y - .06) * 11) * (y < .2) - np.maximum(y - .16, 0) * .33                          # its curve
    levels = np.arange(-.225, .318, .0235)
    for i, y in enumerate(levels):
        z = float(spine(y)); r = .0195 - .0065 * ss(-.05, .3, y)
        g.add(S, ell((0, y, z - .006), (r * 1.12, .0098, r)), 0); 
        g.add(S, tube([(0, y, z + .008, .0062), (0, y - .008, z + .028 - .006 * (y > .2), .0042)]), .004)                    # spinous process
        for s in (-1, 1): g.add(S, tube([(0, y, z + .008, .0058), (s * (.024 + .004 * (y < 0)), y + .001, z + .013, .0042)]), .004)
        if i: g.add(Ct, ell((0, y - .0118, z - .006), (r * 1.02, .0044, r * .92)))                                        # discs
    canal = g.eval(tube([(0, float(y), float(spine(y)) + .0125, .0045) for y in np.linspace(-.24, .33, 14)], 3), .03); S = np.maximum(S, -canal)
    ribC = []
    for i in range(10):                                                                                                  # ten pairs of ribs, sloping down and forward
        y0 = .172 - i * .0262; k = i / 9.; W = [.082, .1, .112, .119, .122, .122, .119, .114, .107, .1][i]; Dp = [.066, .078, .086, .09, .092, .092, .09, .087, .083, .078][i]; drop = .034 + .03 * k
        z0 = float(spine(y0)) + .004; end = 2.62 - (.0 if i < 7 else (i - 6) * .32)
        for s in (-1, 1):
            pts = []
            for q in np.linspace(.12, end, 12): pts.append((s * (W * np.sin(q) ** .85 if q < np.pi else 0), y0 - drop * ss(0, 2.6, np.array(q)) , -Dp * -np.cos(q) * (1 if q > 1.57 else z0 / Dp * 1.05) + 0 * .004, .0052 + .001 * np.sin(q)))
            pts = [(0.012 * s, y0 + .002, z0 + .004, .0055)] + pts; g.add(S, tube(pts, 3), .002)
            if i < 9:                                                                                                    # costal cartilage up to the sternum
                e = pts[-1]; ty = max(e[1] + (.004 if i < 5 else .03 + .012 * (i - 5)), .012) if i < 7 else e[1] + .034; tx = .012 if i < 7 else abs(e[0]) - .02
                ribC.append(tube([(e[0], e[1], e[2], .0056), ((e[0] + s * tx) / 2, (e[1] + ty) / 2 - .004, min(e[2], -.088) - .003, .0052), (s * tx, ty, -.0955 if i < 7 else e[2] - .006, .0048)], 4)); g.add(Ct, ribC[-1])
    g.add(S, box((0, .152, -.0905), (.0185, .018, .0052), .005, rot(-.18))); g.add(S, box((0, .078, -.0985), (.0115, .058, .005), .0045, rot(-.03)), .004); g.add(Ct, ell((0, .008, -.098), (.006, .016, .0035)))
    for s in (-1, 1):
        g.add(S, tube([(s * .013, .158, -.086, .0085), (s * .055, .166, -.072, .0062), (s * .102, .169, -.046, .006), (s * .158, .169, -.012, .0076)], 5))      # clavicle
        # scapula: a thin blade with its spine, acromion and the shoulder socket
        sc = g.eval(box((s * .092, .098, .069), (.034, .056, .0036), .003, rot(-.05, s * .5, -s * .2)), .03); cutb = (AX - .062) - (Y - .05) * .55 * 0; sc = smax(sc, ((AX - .064) - (Y - .042) * .62 - .010) * .85, .004)
        S = np.minimum(S, sc); g.add(S, tube([(s * .06, .124, .083, .0045), (s * .1, .143, .072, .0055), (s * .142, .163, .042, .007), (s * .163, .168, .01, .0072)], 5), .004); g.add(S, ell((s * .164, .143, .014), (.016, .021, .018)), .008); g.add(S, tube([(s * .14, .155, .016, .006), (s * .136, .156, -.02, .006)]), .005)
        # pelvis: a flared wing, the ring and the sit bone
        w = g.eval(ell((s * .062, -.2, .012), (.058, .05, .072), rot(0, s * .3, s * .42)), .03); w = np.maximum(w, -(w + .0075)); w = np.maximum(w, .0 + (s * X * -1 + .012)); w = np.maximum(w, Y + .168 + .6 * np.maximum(-Z - .03, 0)); w = np.maximum(w, -.232 - Y)
        S = smin(S, w, .004); g.add(S, tube([(s * .115, -.172, -.03, .008), (s * .104, -.166, .03, .0085), (s * .05, -.172, .068, .0085)]), .005)
        g.add(S, tube([(s * .018, -.18, .076, .011), (s * .045, -.2, .06, .013)]), .008)
        g.add(S, tube([(s * .078, -.225, -.01, .014), (s * .05, -.242, -.052, .0085), (s * .008, -.246, -.07, .0095)]), .006); g.add(S, tube([(s * .078, -.225, .0, .013), (s * .062, -.272, .022, .0105), (s * .03, -.272, -.03, .007), (s * .01, -.252, -.066, .007)]), .006)
    g.add(S, tube([(0, -.185, .074, .021), (0, -.225, .078, .016), (0, -.262, .062, .008)]), .006)                                                  # sacrum
    allb = np.minimum(S, Ct); allb = np.maximum(allb, smax(wide, np.maximum(-.302 - Y, Y - .318), .02) + .0085); allb = np.maximum(allb, np.maximum(-.288 - Y, Y - .308))
    emit(P, 'bones', 'bone', 'innards', g, allb, 15000, lambda p, n: mix(np.tile(BONE, (len(p), 1)), np.tile(CART, (len(p), 1)), (g.at(Ct, p) < g.at(S, p)).astype(F) * .85), kind=K['bone'], cap=(K['bonecut'], None), layer=3, ao=.6)
    cord = canal + .0008; cord = np.maximum(cord, np.maximum(-.23 - Y, Y - .305)); emit(P, 'cord', 'organ', 'innards', g, cord, 300, lin('e8cfae'), kind=K['organ'], cap=(K['organ'], lin('ecd9b8')), layer=5, ao=0)
    # ---------- organs, packed with a thin gap between them
    O = []; col = []
    def org(shape, hexc, k=0, field=None): O.append(g.eval(shape, .03) if field is None else field); col.append(lin(hexc)); return len(O) - 1
    room = cv + .0028
    for s in (-1, 1):
        lung = g.eval(ell((s * .062, .07, .008), (.052, .098, .076), rot(0, 0, s * .1)), .03); lung = np.maximum(lung, -(Y + .012 + .55 * (Z + .0) * 0 - .0)); lung = smax(lung, -(np.abs(Y - .06 - .5 * Z) - .0012), .004); org(None, 'c9807c', field=lung)
    heart = g.eval(ell((-.014, .052, -.042), (.036, .044, .034), rot(.2, 0, .5)), .03); g.add(heart, ell((-.03, .028, -.05), (.024, .026, .024)), .014); g.add(heart, ell((.018, .078, -.036), (.018, .017, .018)), .008); org(None, '93201f', field=heart)
    liver = g.eval(ell((.05, -.028, -.012), (.085, .038, .068), rot(0, 0, .22)), .03); liver = np.maximum(liver, -(X + .035)); org(None, '6e1f1a', field=liver)
    org(ell((-.052, -.046, -.004), (.045, .034, .046), rot(0, 0, .5)), 'c98f80')                                                               # stomach
    org(ell((-.088, -.03, .046), (.018, .03, .024)), '6b2233')                                                                                # spleen
    for s in (-1, 1): org(ell((s * .062, -.09, .058), (.02, .034, .017), rot(0, 0, s * .15)), '7a2a22')                                              # kidneys
    colon = tube([(.082, -.19, -.01, .016), (.088, -.14, -.02, .017), (.084, -.092, -.032, .017), (.04, -.084, -.058, .0165), (0, -.09, -.064, .0165), (-.042, -.082, -.056, .0165), (-.084, -.088, -.03, .0165), (-.09, -.14, -.012, .0165), (-.082, -.19, -.008, .016), (-.04, -.215, .012, .015), (0, -.235, .03, .014)], 5)
    cf = g.eval(colon, .03); cf = cf + .0022 * np.abs(np.sin((X + Y * 1.1) * 210)); org(None, 'cf8f82', field=cf)
    gut = []                                                                                                                                 # small intestine: rows of loops
    rng = np.random.default_rng(4)
    for r, (y, z) in enumerate([(-.112, -.05), (-.136, -.03), (-.136, -.062), (-.16, -.046), (-.184, -.03), (-.182, -.062), (-.208, -.044), (-.158, -.012), (-.19, .002), (-.23, -.03)]):
        w = .058 - .012 * (r > 6); pts = [(x * (1 if r % 2 else -1), y + .009 * np.sin(x * 130 + r * 2.1), z + .008 * np.cos(x * 118 + r), .0132) for x in np.linspace(-w, w, 9)]; gut.append(pts)
    gi = g.full(); g2 = g.full()
    for r, p in enumerate(gut): e = g.eval(tube(p, 3), .03); g2 = np.minimum(g2, np.maximum(gi, e)); gi = np.minimum(gi, e)
    gi = gi + .0032 * np.exp(-(g2 - gi) / .0022); org(None, 'dba296', field=gi)
    v1 = tube([(-.012, .068, -.018, .0115), (-.004, .118, -.012, .0115), (-.016, .132, .016, .011), (-.018, .1, .044, .0105), (-.01, .0, .044, .009), (-.008, -.14, .034, .0085)], 5); org(v1, 'b3201c')     # aorta
    org(tube([(.02, .13, -.012, .009), (.02, .08, -.012, .0095)], 3), '2f4f86'); org(tube([(.018, .02, .03, .0095), (.014, -.06, .036, .009), (.012, -.15, .034, .0085)], 4), '2f4f86')                         # venae cavae
    for s in (-1, 1): org(tube([(s * .006, .128, -.012, .0052), (s * .0125, .2, -.006, .0044), (s * .0135, .305, -.003, .004)], 4), 'b3201c'); org(tube([(s * .012, .128, -.02, .005), (s * .0195, .2, -.012, .0042), (s * .0205, .305, -.008, .0038)], 4), '2f4f86')
    tr = g.eval(tube([(0, .312, -.012, .0088), (0, .2, -.012, .0088), (0, .125, .012, .0088)], 5), .03) + .0009 * np.sin(Y * 900); org(None, 'd9c3a6', field=tr); org(tube([(0, .31, .004, .0055), (0, .2, .004, .0055), (-.004, .06, .038, .006), (-.03, -.03, .016, .0065)], 5), 'b0605a')   # windpipe, gullet
    d1 = g.full(); d2 = g.full(); lab = np.zeros(g.shape, np.uint8)
    for i, o in enumerate(O): near = o < d1; d2 = np.where(near, d1, np.minimum(d2, o)); lab = np.where(near, i, lab).astype(np.uint8); d1 = np.minimum(d1, o)
    od = np.maximum(d1, .0048 - (d2 - d1)); od = np.maximum(od, np.maximum(room, -.27 - Y)); od = np.maximum(od, .0015 - allb); od = np.maximum(od, Y - .306)
    cols = np.array(col)
    def ocol(p, n): q = np.clip(np.round((p - g.lo) / g.h).astype(int), 0, g.n - 1); return cols[lab[q[:, 0], q[:, 1], q[:, 2]]]
    emit(P, 'organs', 'organ', 'innards', g, od, 13000, ocol, kind=K['organ'], cap=(K['organ'], None), layer=4, ao=.6)


def zoom_to(g, D, gs):
    q = np.meshgrid(*[(gs.ax[i] - g.lo[i]) / g.h for i in range(3)], indexing='ij'); return map_coordinates(D, q, order=1, mode='nearest', output=F)


# =====================================================================================================  ARMS
UP, FORE = .31, .29
def sleeve_uv(per): return lambda v, n: np.stack([(np.arctan2(v[:, 2], v[:, 0]) / (2 * np.pi) + .5) * per, v[:, 1] / .5], 1)


def upper():
    g = Grid((-.1, -.095, -.1), (.1, .385, .1), .0021); X, Y, Z = g.xyz(); P = 'upper'; ang = np.arctan2(Z, X)
    C = g.eval(ell((0, .0, 0), (.066, .064, .071))); C = smin(C, g.eval(tube([(0, 0, 0, .066), (.002, .06, 0, .0655), (0, .15, -.002, .059), (0, .24, 0, .0535), (0, UP, 0, .0515)]), .06), .03)
    ring = lambda y, w: np.exp(-((Y - y) / w) ** 2)
    f1 = g.noise(.05, 31, (1.5, .55, 1.5)); f2 = g.noise(.075, 32, (1, 1.5, 1))
    C = C - .0019 * np.abs(np.cos(ang * 5)) ** .7 + .0062 * f1 * (.3 + ring(.27, .05) + .7 * ring(.06, .05)) + .003 * f2
    C = np.maximum(C, Y - .357)
    lin_col = lambda p, n: np.tile(LINEN, (len(p), 1)) * (1 + .05 * g.at(f1, p))[:, None]
    emit(P, 'sleeve', 'outer', 'cloth', g, C, 1900, lin_col, uv=unwrap(sleeve_uv(10 / 14), 10 / 14), cap=(K['cloth'], LINEN), layer=0, ao=.65)
    # the points: laces tying the sleeve on at the shoulder
    gt = Grid((-.1, -.06, -.1), (.1, .12, .1), .0014); T = gt.full()
    for a in (-.9, -.3, .3, .9):
        c, s = np.cos(a), np.sin(a); r = .0675; px, pz = r * c, r * s; tx, tz = -s, c
        for q in (-1, 1): gt.add(T, tube([(px + q * tx * .009, .026, pz + q * tz * .009, .0021), (px * 1.045, .037, pz * 1.045, .0023), (px - q * tx * .009, .05, pz - q * tz * .009, .0021)])); gt.add(T, tube([(px * 1.04, .037, pz * 1.04, .002), (px * 1.05 + q * tx * .006, .054, pz * 1.05 + q * tz * .006, .0019), (px * 1.0 + q * tx * .009, .07, pz * 1.0 + q * tz * .009, .0022)]))
    emit(P, 'points', 'outer', 'trim', gt, T, 520, lin('a8946f'), cap=(K['cloth'], LINEN), layer=0, ao=.3)
    sk = np.maximum(g.eval(tube([(0, -.02, 0, .046), (.002, .06, 0, .0525), (0, .15, 0, .0465), (0, .24, 0, .041), (0, UP + .01, 0, .04)]), .05), -.05 - Y)
    emit(P, 'skin', 'skin', 'innards', g, sk, 260, GREEN, kind=K['organ'], cap=(K['fat'], FAT), layer=1, ghost=True, ao=0)
    b = g.eval(tube([(0, -.012, 0, .032), (0, .08, 0, .031), (0, UP + .004, 0, .028)]), .05); M = Muscles(g, b)
    for z0, x0 in ((-.024, .006), (0, .016), (.024, .006)): M.fusi((x0 * .8, -.034, z0 * 1.1), (.026, .135, z0 * .25), .0265, .42, .35, (.012, 0, z0 * .25))          # deltoid, three heads
    M.fusi((-.004, .03, .022), (0, .305, .016), .0225, .55, .3, (.002, 0, .012)); M.fusi((-.016, .03, .014), (-.006, .305, .014), .0195, .55, .3, (-.006, 0, .012))      # biceps
    M.fusi((.01, .05, -.022), (0, .3, -.018), .0225, .4, .35, (.008, 0, -.01)); M.fusi((-.012, .03, -.02), (-.002, .3, -.018), .0225, .5, .35, (-.008, 0, -.01))         # triceps
    M.fusi((.016, .17, .008), (.018, .312, .01), .0165, .6, .5, (.006, 0, 0)); M.fusi((-.018, .15, 0), (-.008, .3, .004), .0135, .6, .5)                                     # brachioradialis, brachialis
    md = np.maximum(M.field(.0028, .0035), sk + .0045)
    muscle_surface(P, 'muscle', g, M, md, 2400)
    S = g.eval(ell((-.006, -.004, 0), (.0225, .0225, .0225)), .05); g.add(S, tube([(0, .01, 0, .0165), (0, .05, 0, .0115), (0, .15, 0, .0102), (0, .24, 0, .0112), (0, .285, 0, .0135)]), .008)
    g.add(S, ell((.014, .008, 0), (.011, .017, .014)), .006); g.add(S, tube([(-.0235, .302, 0, .0105), (0, .305, .002, .0095), (.0205, .302, 0, .0115)]), .008); g.sub(S, ell((0, .296, -.016), (.0095, .011, .008)), .004)
    emit(P, 'humerus', 'bone', 'innards', g, S, 1300, BONE, kind=K['bone'], cap=(K['bonecut'], BONE), layer=3, ao=.4)
    mar = g.eval(tube([(0, .04, 0, .0055), (0, .27, 0, .0055)]), .03); emit(P, 'marrow', 'organ', 'innards', g, mar, 140, lin('7a2018'), kind=K['organ'], cap=(K['organ'], lin('8c2a1c')), layer=5, ao=0)
    ve = g.full(); g.add(ve, tube([(-.026, .0, .0, .0033), (-.0225, .15, .001, .003), (-.014, .31, .012, .0028)])); vb = g.full(); g.add(vb, tube([(-.028, .0, -.0085, .0036), (-.026, .15, -.007, .0033), (-.02, .31, .004, .003)]))
    both = np.minimum(ve, vb); emit(P, 'vessels', 'organ', 'innards', g, both, 420, lambda p, n: np.where((g.at(ve, p) < g.at(vb, p))[:, None], lin('b3201c'), lin('2f4f86')), kind=K['organ'], cap=(K['organ'], None), layer=4, ao=0)


def fore():
    g = Grid((-.09, -.075, -.09), (.09, .33, .09), .002); X, Y, Z = g.xyz(); P = 'fore'; ang = np.arctan2(Z, X)
    C = g.eval(ell((0, 0, 0), (.0535, .054, .0535))); C = smin(C, g.eval(tube([(0, 0, 0, .0525), (0, .08, 0, .055), (0, .17, 0, .0495), (0, .262, 0, .0435)]), .06), .02)
    f1 = g.noise(.045, 41, (1.5, .5, 1.5)); f2 = g.noise(.07, 42, (1, 1.5, 1)); ring = lambda y, w: np.exp(-((Y - y) / w) ** 2)
    C = C - .0018 * np.abs(np.cos(ang * 5)) ** .7 + .006 * f1 * (.25 + ring(.03, .05) + .6 * ring(.22, .03)) + .003 * f2
    C = np.maximum(C, Y - .283); rim = np.sqrt((np.sqrt(X * X + Z * Z) - .0405) ** 2 + (Y - .28) ** 2) - .0085; C = smin(C, rim, .004); C = np.maximum(C, -np.maximum(np.sqrt(X * X + Z * Z) - .0335, .262 - Y))
    emit(P, 'sleeve', 'outer', 'cloth', g, C, 1900, lambda p, n: np.tile(LINEN, (len(p), 1)) * (1 + .05 * g.at(f1, p) - .16 * ss(.2, .29, p[:, 1]))[:, None], uv=unwrap(sleeve_uv(10 / 14), 10 / 14), cap=(K['cloth'], LINEN), layer=0, ao=.65)
    gt = Grid((-.09, .0, -.09), (.09, .33, .09), .0014); T = gt.full()
    for a in (.5,):
        for y0 in (.205, .245):
            c, s = np.cos(a), np.sin(a); r = .051 if y0 < .22 else .0475; px, pz = r * c, r * s
            for q in (-1, 1): gt.add(T, tube([(px, y0, pz, .0024), (px * 1.12 - s * q * .012, y0 + .008, pz * 1.12 + c * q * .012, .0021), (px * 1.1 - s * q * .016, y0 - .002, pz * 1.1 + c * q * .016, .0021), (px * 1.03, y0, pz * 1.03, .0021)])); gt.add(T, tube([(px, y0, pz, .0022), (px * 1.12 - s * q * .005, y0 + .022, pz * 1.12 + c * q * .005, .002), (px * 1.16 - s * q * .009, y0 + .046, pz * 1.16 + c * q * .009, .0024)]))
    emit(P, 'ties', 'outer', 'trim', gt, T, 620, lin('a8946f'), cap=(K['cloth'], LINEN), layer=0, ao=.3)
    # his armband (worn on the left arm only)
    gb = Grid((-.065, .2, -.065), (.065, .275, .065), .0016); XB, YB, ZB = gb.xyz(); CB = zoom_to(g, C, gb)
    for nm, yc, hx in (('blue', .2255, '2f6cb4'), ('red', .2365, 'c8402f'), ('amber', .2475, 'd98a2c')):
        emit(P, nm, 'band', 'trim', gb, np.sqrt(np.maximum(np.abs(CB - .0012) - .001, 0) ** 2 + np.maximum(np.abs(YB - yc) - .0042, 0) ** 2) - .0014, 420, lin(hx), cap=(K['cloth'], lin(hx)), layer=0, ao=.2)
    zf = float(gb.ax[2][np.argmax(CB[len(gb.ax[0]) // 2, np.argmin(abs(gb.ax[1] - .2365)), :] < 0)])
    for nm, h3, dz, hx in (('case', (.0145, .0135, .005), .001, '3d4146'), ('dial', (.0105, .0095, .005), -.0012, '6fc3b8')): D3 = gb.full(); gb.add(D3, box((0, .2365, zf + dz), h3, .0028)); emit(P, nm, 'band', 'trim', gb, D3, 120, lin(hx), cap=(K['cloth'], lin(hx)), layer=0, ao=0)
    sk = np.maximum(g.eval(tube([(0, -.012, 0, .033), (0, .07, 0, .042), (0, .17, 0, .0365), (0, .26, 0, .0295), (0, .318, 0, .0285)]), .05), Y - .315)
    emit(P, 'skin', 'outer', 'pelt', g, sk, 420, GREEN, uv=lambda v, n, c, f: (v, n, c, np.stack([np.arctan2(v[:, 2], v[:, 0]) * .03, v[:, 1]], 1) * 4.2, f), cap=(K['fat'], FAT), layer=1, ao=.3)
    b = g.eval(tube([(0, -.012, 0, .024), (0, .08, 0, .025), (0, .2, 0, .0185), (0, .3, 0, .0175)]), .05); M = Muscles(g, b)
    for i in range(8):
        a = i / 8 * 2 * np.pi + .2; r0 = .0235; big = .0165 if i % 2 else .0145
        M.fusi((r0 * .75 * np.cos(a), -.01, r0 * .75 * np.sin(a)), (.0145 * np.cos(a + .35), .312, .0125 * np.sin(a + .35)), big, .3, .2, (.009 * np.cos(a), 0, .009 * np.sin(a)))
    md = np.maximum(M.field(.0026, .003), sk + .0035); wr = np.maximum(np.abs(np.sqrt(X * X + Z * Z) - .0225) - .0022, np.abs(Y - .296) - .007); md = smin(md, wr, .003)
    muscle_surface(P, 'muscle', g, M, md, 2400, extra=lambda p, n: np.maximum(ss(.15, .23, p[:, 1]) * .8, (np.abs(p[:, 1] - .296) < .0085) * 1.))
    S = g.full()
    g.add(S, ell((-.012, -.004, -.01), (.0125, .021, .0125))); g.add(S, tube([(-.0115, .01, -.006, .0095), (-.014, .1, -.004, .0068), (-.0135, .2, -.002, .0058), (-.0135, .285, 0, .0078)]), .008)      # ulna
    g.add(S, tube([(.0125, .006, .003, .0098), (.0115, .022, .003, .0062)]), 0); g.add(S, tube([(.0115, .022, .003, .0066), (.0155, .1, .004, .0075), (.0145, .2, .001, .0078), (.009, .29, 0, .0118)]), .004)       # radius
    for i in range(4): g.add(S, ell((-.013 + .0088 * i, .306, .001 * (-1) ** i), (.0052, .006, .0062)))
    emit(P, 'bones', 'bone', 'innards', g, S, 1700, BONE, kind=K['bone'], cap=(K['bonecut'], BONE), layer=3, ao=.4)
    mar = g.full(); g.add(mar, tube([(-.0138, .03, -.005, .0031), (-.0135, .27, 0, .0031)])); g.add(mar, tube([(.0148, .05, .004, .0038), (.0118, .27, 0, .0038)])); emit(P, 'marrow', 'organ', 'innards', g, mar, 200, lin('7a2018'), kind=K['organ'], cap=(K['organ'], lin('8c2a1c')), layer=5, ao=0)
    ve = g.full(); vb = g.full(); g.add(ve, tube([(0, .0, .02, .003), (.016, .1, .0165, .0026), (.0165, .31, .008, .0023)])); g.add(vb, tube([(-.006, .0, .021, .0032), (-.018, .1, .0165, .0028), (-.0165, .31, .008, .0024)]))
    emit(P, 'vessels', 'organ', 'innards', g, np.minimum(ve, vb), 420, lambda p, n: np.where((g.at(ve, p) < g.at(vb, p))[:, None], lin('b3201c'), lin('2f4f86')), kind=K['organ'], cap=(K['organ'], None), layer=4, ao=0)


# =====================================================================================================  HAND
# The fingers bend at runtime about the same pivots as before: knuckles at z -.046, middle joints .042 further out.
KN = [-.0315, -.0105, .0105, .0305]; LEN = [.96, 1.06, 1.0, .82]
def hand():
    h = .0013; pad = GREY
    def pelt(part, g, D, tris, padf):
        emit(part, 'skin', 'outer', 'pelt', g, D + .0004 * g.noise(.007, 9), tris, lambda p, n: mix(np.tile(GREEN, (len(p), 1)), np.tile(pad, (len(p), 1)), padf(p, n)), uv=lambda v, n, c, f: (v, n, c, np.stack([v[:, 0], v[:, 2]], 1) * 4.2, f), cap=(K['fat'], lin('b98a78')), layer=1, ao=.4)
    # palm
    g = Grid((-.065, -.045, -.07), (.065, .045, .085), h); X, Y, Z = g.xyz(); P = 'palm'
    D = g.eval(ell((0, .001, .0), (.0435, .021, .046)))
    for x in KN: g.add(D, tube([(x * .75, .003, .02, .0145), (x, .001, -.044, .0128)]), .012)
    g.add(D, ell((-.03, -.008, .012), (.02, .0165, .027), rot(0, .5)), .014); g.add(D, ell((.028, -.009, .018), (.0155, .014, .027)), .012)
    g.add(D, tube([(0, 0, .03, .0285), (0, 0, .078, .027)]), .02); g.sub(D, ell((0, -.033, -.004), (.022, .017, .024)), .012); D = np.maximum(D, Z - .078)
    pelt(P, g, D, 900, lambda p, n: ss(-.2, -.6, n[:, 1]) * ss(.045, .03, p[:, 2]))
    M = Muscles(g, D + .009)
    for x in KN: M.fusi((x * .6, .01, .035), (x, .0095, -.05), .0062, .5, .7); M.fusi((x * .6, -.007, .03), (x, -.006, -.05), .0085, .5, .5)
    M.fusi((-.008, -.012, .036), (-.04, -.009, -.012), .0155, .5, .5); M.fusi((.014, -.012, .042), (.032, -.009, -.03), .0125, .5, .5)
    md = np.maximum(M.field(.002, .0025), D + .0025); muscle_surface(P, 'muscle', g, M, md, 800, extra=lambda p, n: ss(.1, .5, n[:, 1]) * .85)
    S = g.full()
    for i, x in enumerate(KN): g.add(S, tube([(x * .55, .002, .024, .0062), (x * .78, .003, -.008, .0042), (x, .0015, -.041, .0068)]))
    g.add(S, tube([(-.02, -.004, .024, .0062), (-.032, -.006, .008, .0045), (-.041, -.006, -.003, .0058)]))
    for i in range(4): g.add(S, ell((-.017 + .011 * i, .001, .035 + .002 * (i % 2)), (.0064, .0066, .0062))); g.add(S, ell((-.012 + .011 * i, .001, .047), (.0062, .0066, .0062)))
    emit(P, 'bones', 'bone', 'innards', g, S, 1100, BONE, kind=K['bone'], cap=(K['bonecut'], BONE), layer=3, ao=.4)
    # finger segments: A from the knuckle, B beyond the middle joint. index alone (it follows the trigger), the other three together
    def finger(part, ks, seg):
        lo, hi = min(KN[k] for k in ks) - .02, max(KN[k] for k in ks) + .02; g = Grid((lo, -.022, -.068), (hi, .02, .018), h); D, m, S = g.full(), g.full(), g.full(); L = .042
        for k in ks:
            x = KN[k]; r = .0119 * (.93 if k == 3 else 1)
            if seg == 'A':
                g.add(D, tube([(x, 0, .002, r * 1.02), (x, .0005, -.02, r * .96), (x, 0, -L, r)], 4)); g.add(m, tube([(x, 0, .0, .0088), (x, 0, -.02, .0078), (x, 0, -L, .0084)], 4))
                g.add(S, tube([(x, 0, -.004, .0062), (x, .0006, -.02, .0042), (x, 0, -L + .0045, .006)], 4))
            else:
                e = .037 * LEN[k]; g.add(D, tube([(x, 0, 0, r), (x, 0, -.016, r * .95), (x, -.001, -e, r * .86)], 4)); g.add(m, tube([(x, 0, 0, .0084), (x, 0, -.016, .0076), (x, -.001, -e, .0066)], 4))
                g.add(S, tube([(x, 0, -.0045, .0058), (x, 0, -.011, .004), (x, 0, -.0165, .0054)], 4)); g.add(S, tube([(x, 0, -.021, .005), (x, -.0004, -.029, .0034), (x, -.001, -e - .001, .0044)], 4))
        n = len(ks); pelt(part, g, D, 230 * n, lambda p, nn: ss(-.25, -.6, nn[:, 1]))
        M = Muscles(g, m); M.dirs[0] = lambda p: np.tile(A3(0, 0, 1), (len(p), 1)); muscle_surface(part, 'muscle', g, M, m, 130 * n, extra=lambda p, nn: np.full(len(p), .55, F) + .4 * ss(0, .6, nn[:, 1]))
        emit(part, 'bones', 'bone', 'innards', g, S, 190 * n, BONE, kind=K['bone'], cap=(K['bonecut'], BONE), layer=3, ao=.3)
    finger('idxA', [0], 'A'); finger('idxB', [0], 'B'); finger('midA', [1, 2, 3], 'A'); finger('midB', [1, 2, 3], 'B')
    # thumb: its own frame, pivot at the base, pointing along -z
    g = Grid((-.024, -.024, -.074), (.024, .024, .026), h); D = g.eval(tube([(0, 0, .008, .0145), (0, 0, -.016, .0138), (0, 0, -.036, .0122), (0, -.001, -.052, .0112)], 5)); pelt('thumb', g, D, 300, lambda p, n: ss(-.2, -.6, n[:, 1]))
    m = D + .0035; M = Muscles(g, m); M.dirs[0] = lambda p: np.tile(A3(0, 0, 1), (len(p), 1)); muscle_surface('thumb', 'muscle', g, M, m, 160, extra=lambda p, n: ss(-.02, -.04, p[:, 2]) * .6)
    S = g.full(); g.add(S, tube([(0, 0, .006, .0066), (0, 0, -.011, .0045), (0, 0, -.026, .0064)], 4)); g.add(S, tube([(0, 0, -.031, .0058), (0, 0, -.041, .0038), (0, -.001, -.054, .0048)], 4)); emit('thumb', 'bones', 'bone', 'innards', g, S, 260, BONE, kind=K['bone'], cap=(K['bonecut'], BONE), layer=3, ao=.3)


# =====================================================================================================  FILE
def write():
    meshes, blob, off = [], [], 0
    for fn in ('head', 'torso', 'upper', 'fore', 'hand'):
        for part, L in pickle.load(open(f'{TMP}/{fn}.pkl', 'rb')).items():
            for m in L:
                v, f = m['v'], m['f'].astype(np.uint32); lo, hi = v.min(0), v.max(0); sz = np.maximum(hi - lo, 1e-6)
                p = np.round((v - lo) / sz * 65535).astype('<u2'); n = np.round(np.clip(m['n'], -1, 1) * 127).astype('i1')
                c = np.round(np.clip(m['c'], 0, 1) ** (1 if m.get('dir') else .5) * 255).astype('u1'); t = m['t'].astype('<f2' if False else '<f4')
                bufs = [p.tobytes(), n.tobytes(), c.tobytes(), t.tobytes(), f.astype('<u2').tobytes()]; assert len(v) < 65536; offs = []
                for b in bufs: b += b'\0' * (-len(b) % 4); offs.append(off); blob.append(b); off += len(b)
                meshes.append(dict(part=part, name=m['name'], tag=m['tag'], mat=m['mat'], nv=len(v), ni=f.size, lo=[round(float(x), 6) for x in lo], sz=[round(float(x), 6) for x in sz], off=offs, cap=m['cap'], layer=m['layer'], solids=m['solids'], ghost=m['ghost'], dir=bool(m.get('dir'))))
    head_ = json.dumps(dict(meshes=meshes), separators=(',', ':')).encode(); head_ += b' ' * (-len(head_) % 4)
    with open(OUT, 'wb') as o: o.write(np.array([0x4D4B4559, len(head_)], '<u4').tobytes()); o.write(head_); [o.write(b) for b in blob]
    tri = lambda t: sum(m['ni'] for m in meshes if (m['tag'] in ('outer', 'eyes', 'band')) == t) // 3
    print('wrote', os.path.getsize(OUT) // 1024, 'KB; outer tris', tri(True), 'inner', tri(False))


if __name__ == '__main__':
    for fn in sys.argv[1:] or ['head', 'torso', 'upper', 'fore', 'hand']:
        PARTS.clear(); t = time.time(); print(fn); globals()[fn](); pickle.dump(dict(PARTS), open(f'{TMP}/{fn}.pkl', 'wb')); print('  ', round(time.time() - t, 1), 's')
    write()
