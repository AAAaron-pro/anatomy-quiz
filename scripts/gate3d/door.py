"""Round 5: the VM itself is the door.  Pure numpy (bpy only in door_sim.py / build_scene.py).

Opening = silhouette of the M (legs + V strokes, outer edge of the carved channel) INCLUDING the triangles below
the V and the band between the leg bottoms, EXCLUDING the wedge above the V (stays as a hanging 'tooth', its thin
tip broken off at z ~0.46-0.48).  The opening is the union of three CONVEX parts (left/right upper part, lower band),
so Voronoi cells clipped to each part are convex -> clean convex-hull rigid bodies.  All boundaries (hole outline and
crack lines) are warped by one smooth, position-only 2D field, so the hole outline and the plug pieces match exactly
and neighbouring pieces share the same jagged crack.

hole_outline()        -> warped hole polygon (x, z), CCW, densified ~4 mm
pieces()              -> list of dicts {poly (warped, x,z), cpoly (convex unwarped), centroid, depth, area, t_rel}
door_state(t)         -> per-piece world matrices (rest = identity), dim (fill cooling 0..0.75), crack, open, haze
"""
import math, os
import numpy as np
from common import *

SEED = 5
R_VB = 3.55                  # stroke half width 3.1 + carved bevel (outer edge of the channel), viewBox units
Z_CUT = 0.487                # tooth tip broken off here (lowest point after warping ~0.46-0.47)
SIM_FPS = 48
SIM_T0 = 2.4
SIM_PATH = os.path.join(CACHE, 'door_sim5.npz')
CRACK_T0 = 2.40
COLLAPSE_T0 = 2.60
SPACING = 0.004


def _vb(u, v):
    return np.array(vb_to_world(u, v))


def _arc(c, r, a0, a1, n=14):
    """arc in viewBox coords (y down), angles in radians, from a0 to a1"""
    return [(c[0] + r * math.cos(a), c[1] + r * math.sin(a)) for a in np.linspace(a0, a1, n)]


def _parts_vb():
    R = R_VB
    x0, x1 = 20 - R, 44 + R
    ybot = 55.5 + R
    vcut = 32 + (PAW_CZ - Z_CUT) / U          # viewBox v of the tooth cut
    A = np.array([20.0, 30.0]); B = np.array([32.0, 50.5])
    d = (B - A) / np.linalg.norm(B - A)
    n = np.array([d[1], -d[0]])               # +x, -y (up, toward the wedge)
    p0 = A + n * R
    xl = lambda y: p0[0] + (y - p0[1]) / d[1] * d[0]
    an = math.atan2(n[1], n[0])               # angle of n in y-down coords
    left = _arc((20, 30), R, math.pi, 2 * math.pi + an) + [(xl(vcut), vcut), (x0, vcut)]
    right = [(64 - x, y) for x, y in left][::-1]
    bottom = [(x0, vcut), (x1, vcut)] + _arc((44, 55.5), R, 0, math.pi / 2) + _arc((20, 55.5), R, math.pi / 2, math.pi)
    return [left, right, bottom]


def parts():
    """three convex parts in world (x, z), CCW"""
    out = []
    for p in _parts_vb():
        w = np.array([vb_to_world(u, v) for u, v in p])
        if _area(w) < 0:
            w = w[::-1]
        out.append(w)
    return out


def _area(poly):
    p = np.asarray(poly)
    return 0.5 * np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])


def _inside(c, poly):
    p = np.asarray(poly); q = np.roll(p, -1, 0)
    return bool(np.all((q[:, 0] - p[:, 0]) * (c[1] - p[:, 1]) - (q[:, 1] - p[:, 1]) * (c[0] - p[:, 0]) >= 0))


def offset_convex(poly, d):
    """convex CCW polygon shrunk by d (true edge offset = intersection of inward half-planes)"""
    c = np.asarray(poly)
    out = [tuple(p) for p in c]
    for i in range(len(c)):
        a, b = c[i], c[(i + 1) % len(c)]
        e = b - a; L = np.linalg.norm(e)
        if L < 1e-9:
            continue
        nin = np.array([-e[1], e[0]]) / L          # inward normal for CCW
        a2, b2 = a + nin * d, b + nin * d
        t = e / L
        quad = [tuple(a2 - t * 5), tuple(b2 + t * 5), tuple(b2 + t * 5 + nin * 5), tuple(a2 - t * 5 + nin * 5)]
        out = clip_convex(out, quad)
        if len(out) < 3:
            break
    return np.array(out)


def clip_convex(poly, clip):
    """Sutherland-Hodgman: poly clipped by CCW convex polygon clip"""
    out = [tuple(p) for p in poly]
    C = np.asarray(clip)
    for i in range(len(C)):
        a, b = C[i], C[(i + 1) % len(C)]
        inp = out; out = []
        if not inp:
            break
        side = lambda p: (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        for j in range(len(inp)):
            P, Q = np.array(inp[j - 1]), np.array(inp[j])
            sp, sq = side(P), side(Q)
            if sq >= 0:
                if sp < 0:
                    out.append(tuple(P + (Q - P) * sp / (sp - sq)))
                out.append(tuple(Q))
            elif sp >= 0:
                out.append(tuple(P + (Q - P) * sp / (sp - sq)))
    # drop duplicate points
    res = []
    for p in out:
        if not res or math.hypot(p[0] - res[-1][0], p[1] - res[-1][1]) > 1e-7:
            res.append(p)
    if len(res) > 1 and math.hypot(res[0][0] - res[-1][0], res[0][1] - res[-1][1]) < 1e-7:
        res.pop()
    return res


def hole_union_outline():
    """unwarped outline of the opening (union of the parts): traced explicitly"""
    L, Rr, Bt = parts()
    # build from the vb description: left arc+line down to cut, tooth cut, right line up + arc, right side down,
    # bottom arcs, left side up
    pv = _parts_vb()
    left, right, bottom = pv
    R = R_VB
    vcut = left[-1][1]
    # left[:-1]: arc (x0,30)->top->p0, then (xl(vcut),vcut). right (mirrored reversed) starts at (64-xl, vcut)
    seq = left[:-1] + right[1:-1]
    # right[:-1] ends at (64-x0, 30) (= x1, 30); go down the right side to the bottom arc
    seq += bottom[2:]
    w = np.array([vb_to_world(u, v) for u, v in seq])
    if _area(w) < 0:
        w = w[::-1]
    return w


# ---------------------------------------------------------------- warp field (position only)
_rng = np.random.default_rng(SEED)
_K = []
for lam, amp in ((0.045, 1.0), (0.022, 0.7), (0.011, 0.45), (0.006, 0.25)):
    for _ in range(4):
        th = _rng.uniform(0, 2 * np.pi)
        _K.append((2 * np.pi / lam * np.array([math.cos(th), math.sin(th)]), amp, _rng.uniform(0, 2 * np.pi, 2)))
_KN = sum(a for _, a, _ in _K)


def _seg_dist(P, poly):
    poly = np.asarray(poly); A = poly; B = np.roll(poly, -1, 0)
    AB = B - A
    t = np.clip(np.einsum('nij,ij->ni', P[:, None, :] - A[None], AB) / (np.sum(AB * AB, 1)[None] + 1e-12), 0, 1)
    C = A[None] + t[..., None] * AB[None]
    return np.min(np.linalg.norm(P[:, None, :] - C, axis=2), axis=1)


_OL = None


def warp(P):
    """smooth 2D displacement: ~1.5 mm everywhere (jagged cracks), chips up to ~6 mm along the outline,
    a big irregular break (~1 cm) at the tooth tip"""
    global _OL
    if _OL is None:
        _OL = hole_union_outline()
    P = np.atleast_2d(np.asarray(P, np.float64))
    v = np.zeros_like(P)
    for k, a, ph in _K:
        s = P @ k
        v[:, 0] += a * np.sin(s + ph[0]); v[:, 1] += a * np.sin(1.3 * s + ph[1])
    v /= _KN
    d = _seg_dist(P, _OL)
    amp = 0.0022 + 0.0075 * np.clip(1 - d / 0.012, 0, 1)
    tooth = np.clip(1 - np.abs(P[:, 0]) / 0.07, 0, 1) * np.clip(1 - np.abs(P[:, 1] - Z_CUT) / 0.02, 0, 1)
    amp = amp + 0.014 * tooth
    out = P + v * amp[:, None] * 2.2
    return out


def densify(poly, sp=SPACING):
    """canonical densification: the same edge gives the same points from either side"""
    poly = [tuple(np.round(p, 7)) for p in poly]
    out = []
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        L = math.hypot(b[0] - a[0], b[1] - a[1]); n = max(1, int(math.ceil(L / sp)))
        lo, hi = (a, b) if a < b else (b, a)
        pts = [(lo[0] + (hi[0] - lo[0]) * k / n, lo[1] + (hi[1] - lo[1]) * k / n) for k in range(n)]
        if a > b:
            pts = [hi] + pts[1:][::-1]
        out += pts
    return np.array(out)


def hole_outline():
    return warp(densify(hole_union_outline()))


def _hash01(a, b, k=0):
    h = (int(round(a * 1e5)) * 73856093) ^ (int(round(b * 1e5)) * 19349663) ^ (k * 83492791)
    h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFF) / float(0x1000000)


_PIECES = None
APEX = np.array(vb_to_world(32, 50.5))


def pieces():
    """Voronoi pre-fracture: a few big chunks (sparse seeds on the legs / band) + rubble (dense around the apex)"""
    global _PIECES
    if _PIECES is not None:
        return _PIECES
    rng = np.random.default_rng(SEED + 7)
    P = parts()
    allp = np.vstack(P); lo = allp.min(0) - 0.05; hi = allp.max(0) + 0.05
    seeds = []
    # big chunks: legs (2 each), band (3) ; rubble round the apex (dense)
    fixed = [(20, 35), (20, 47), (44, 36), (44, 48), (26, 57), (38, 57.5), (32, 44), (25, 40), (39, 41)]
    for u, v in fixed:
        x, z = vb_to_world(u + rng.uniform(-1.5, 1.5), v + rng.uniform(-1.5, 1.5)); seeds.append((x, z))
    tries = 0
    while len(seeds) < 24 and tries < 5000:
        tries += 1
        c = APEX + rng.normal(0, 0.075, 2)
        if not any(_inside(c, p) for p in P):
            continue
        dmin = min(math.hypot(c[0] - s[0], c[1] - s[1]) for s in seeds)
        if dmin > 0.035 + 0.25 * np.linalg.norm(c - APEX) * 0.3:
            seeds.append(tuple(c))
    seeds = np.array(seeds)
    box = [(lo[0], lo[1]), (hi[0], lo[1]), (hi[0], hi[1]), (lo[0], hi[1])]
    out = []
    for i, s in enumerate(seeds):
        cell = box
        for j, q in enumerate(seeds):
            if i == j:
                continue
            m = (s + q) / 2; n = q - s
            # half plane {p: (p-m).n <= 0} as a big CCW quad
            t = np.array([-n[1], n[0]]) / np.linalg.norm(n)
            nn = n / np.linalg.norm(n)
            quad = [tuple(m - t * 5), tuple(m + t * 5), tuple(m + t * 5 - nn * 5), tuple(m - t * 5 - nn * 5)]
            if _area(quad) < 0:
                quad = quad[::-1]
            cell = clip_convex(cell, quad)
        for p in P:
            c = clip_convex(cell, p)
            if len(c) >= 3 and abs(_area(c)) > 2e-5:
                out.append(np.array(c))
    res = []
    for k, c in enumerate(out):
        if _area(c) < 0:
            c = c[::-1]
        w = warp(densify(c))
        A = abs(_area(c)); cen = c.mean(0)
        depth = 0.10 + 0.04 * _hash01(*cen, 2)
        res.append(dict(name=f'Piece{k:02d}', cpoly=c, poly=w, area=A, centroid=cen, depth=depth))
    # cascade: lower / central pieces first (2.60 -> ~2.90)
    sc = np.array([r['centroid'][1] - 0.25 + 0.6 * abs(r['centroid'][0]) for r in res])
    rank = np.argsort(np.argsort(sc)) / max(1, len(res) - 1)
    for r, k in zip(res, rank):
        r['t_rel'] = COLLAPSE_T0 + 0.30 * k + 0.02 * _hash01(*r['centroid'], 4)
        dap = np.linalg.norm(r['centroid'] - APEX)
        r['t_crack'] = CRACK_T0 + 0.02 + 0.14 * min(1.0, dap / 0.2)
    _PIECES = res
    return res


def smooth01(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def _rot(axis, ang):
    x, y, z = axis / (np.linalg.norm(axis) + 1e-12)
    c, s = math.cos(ang), math.sin(ang); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def crack_mat(p, t):
    """hairline cracks: each piece shifts 0.6-2 mm (out/down) and tilts a hair, staggered from the apex"""
    k = smooth01((t - p['t_crack']) / 0.12)
    c = np.array([p['centroid'][0], p['depth'] / 2, p['centroid'][1]])
    r = [_hash01(*p['centroid'], kk) for kk in range(10, 16)]
    off = np.array([(r[0] - 0.5) * 0.0012, -(0.0006 + 0.0014 * r[1]), -(0.0003 + 0.0010 * r[2])]) * k
    R = _rot(np.array([r[3] - 0.5, 0.3 * (r[4] - 0.5), r[5] - 0.5]), math.radians(0.25) * k)
    M = np.eye(4); M[:3, :3] = R; M[:3, 3] = c - R @ c + off
    return M


_SIM = None


def _sim():
    global _SIM
    if _SIM is None and os.path.exists(SIM_PATH):
        d = np.load(SIM_PATH); _SIM = dict(t=d['t'], mats=d['mats'], land=d['land'])
    return _SIM


def _quat(R):
    w = math.sqrt(max(0.0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2
    x = math.copysign(math.sqrt(max(0.0, 1 + R[0, 0] - R[1, 1] - R[2, 2])) / 2, R[2, 1] - R[1, 2])
    y = math.copysign(math.sqrt(max(0.0, 1 - R[0, 0] + R[1, 1] - R[2, 2])) / 2, R[0, 2] - R[2, 0])
    z = math.copysign(math.sqrt(max(0.0, 1 - R[0, 0] - R[1, 1] + R[2, 2])) / 2, R[1, 0] - R[0, 1])
    return np.array([w, x, y, z])


def _qmat(q):
    w, x, y, z = q / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def sim_mats(t):
    s = _sim()
    if s is None:
        return None
    ts, M = s['t'], s['mats']
    t = min(max(t, ts[0]), ts[-1])
    i = min(int(np.searchsorted(ts, t, 'right')) - 1, len(ts) - 2)
    a = (t - ts[i]) / (ts[i + 1] - ts[i])
    out = []
    for k in range(M.shape[1]):
        A, B = M[i, k], M[i + 1, k]
        qa, qb = _quat(A[:3, :3]), _quat(B[:3, :3])
        if np.dot(qa, qb) < 0:
            qb = -qb
        X = np.eye(4); X[:3, :3] = _qmat((1 - a) * qa + a * qb); X[:3, 3] = (1 - a) * A[:3, 3] + a * B[:3, 3]
        out.append(X)
    return out


def door_state(t):
    """mats: per-piece world matrix (rest = identity); dim: fill cooling per piece (0 = full glow .. 0.75)"""
    ps = pieces()
    S = sim_mats(t)
    s = _sim()
    mats, dim = [], []
    for i, p in enumerate(ps):
        C = crack_mat(p, min(t, p['t_rel']))
        if S is None or t <= p['t_rel']:
            M = C
        else:
            k = smooth01((t - p['t_rel']) / 0.08)       # crack offset fades into the sim pose
            q = _quat(C[:3, :3]) * (1 - k) + np.array([1.0, 0, 0, 0]) * k
            X = np.eye(4); X[:3, :3] = _qmat(q); X[:3, 3] = C[:3, 3] * (1 - k)
            M = S[i] @ X
        mats.append(M)
        land = s['land'][i] if s is not None else 99.0
        dim.append(0.75 * smooth01((t - land) / 1.0))
    return dict(mats=mats, dim=dim, crack=smooth01((t - CRACK_T0) / 0.2),
                open=smooth01((t - COLLAPSE_T0) / 0.6), haze=0.25 + 0.75 * smooth01((t - 2.55) / 0.7))


# crumbs: a few small chips that drop out of the cracks during 2.45-2.62 (procedural ballistic, settle on the floor)
def crumbs():
    rng = np.random.default_rng(SEED + 3)
    out = []
    ps = pieces()
    for k in range(9):
        p = ps[int(rng.integers(0, len(ps)))]
        e = p['poly'][int(rng.integers(0, len(p['poly'])))]
        out.append(dict(name=f'Crumb{k}', p0=np.array([e[0], -0.004, e[1]]), size=rng.uniform(0.005, 0.012),
                        t0=CRACK_T0 + 0.05 + 0.17 * rng.random(), v=np.array([rng.normal(0, 0.08), -rng.uniform(0.05, 0.25), 0.0]),
                        spin=rng.normal(0, 8, 3)))
    return out


def crumb_mat(c, t):
    M = np.eye(4)
    dt = t - c['t0']
    if dt <= 0:
        return M, False
    g = 9.81; z0 = c['p0'][2] - c['size']
    tl = math.sqrt(2 * z0 / g)
    if dt < tl:
        pos = c['p0'] + c['v'] * dt + np.array([0, 0, -0.5 * g * dt * dt])
    else:  # one small bounce/slide then rest
        tt = min(dt - tl, 0.25)
        pos = c['p0'] + c['v'] * (tl + tt * 0.6) + np.array([0, 0, -z0])
        dt = tl + tt * 0.3
    R = _rot(c['spin'], np.linalg.norm(c['spin']) * dt * 0.2)
    M[:3, :3] = R; M[:3, 3] = pos - c['p0'] + c['p0'] - R @ c['p0'] + (R @ c['p0'] - c['p0']) * 0
    M[:3, 3] = pos - R @ c['p0']
    return M, True


if __name__ == '__main__':
    from PIL import Image, ImageDraw
    ps = pieces(); ol = hole_outline()
    print(len(ps), 'pieces; areas cm2', sorted(round(p['area'] * 1e4, 1) for p in ps))
    tooth = ol[(np.abs(ol[:, 0]) < 0.09) & (ol[:, 1] > 0.40) & (ol[:, 1] < 0.6)]
    print('hole x', ol[:, 0].min(), ol[:, 0].max(), 'z', ol[:, 1].min(), ol[:, 1].max())
    # lowest point of the tooth = highest z of the outline points in the middle above the band
    mid = ol[np.abs(ol[:, 0]) < 0.06]
    print('tooth lowest z', mid[mid[:, 1] > 0.4][:, 1].min())
    im = Image.open(os.path.join(OUT, 'A3_idle_master.png')).convert('RGB'); d = ImageDraw.Draw(im)
    f = lambda p: (p[0] * PX_PER_M + RES / 2, RES / 2 - (p[1] - CAM_HEIGHT) * PX_PER_M)
    for p in ps:
        d.polygon([f(q) for q in p['poly']], outline=(255, int(255 * (p['t_rel'] - 2.6) / 0.32), 40))
    d.line([f(q) for q in ol] + [f(ol[0])], fill=(0, 220, 255), width=1)
    os.makedirs(os.path.join(OUT, 'iter5'), exist_ok=True)
    im.crop((560, 520, 1040, 960)).resize((960, 880)).save(os.path.join(OUT, 'iter5', 'vm_layout.png'))
