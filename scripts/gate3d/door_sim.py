"""Round 5: Bullet rigid-body collapse of the VM plug pieces.
python3 scripts/door_sim.py [--preview out/iter5/sim_preview.png]  -> cache/door_sim5.npz
  {t: (F,), mats: (F, N, 4, 4) world matrices (rest = identity), land: (N,) landing time per piece}

Collision proxies (render meshes only follow the baked matrices):
- pieces: the CONVEX unwarped Voronoi cell, shrunk 3 mm toward its centroid, depth-6 mm -> no hull overlaps at rest
- wall: passive MESH reveal tube along the unwarped outline grown 1.5 mm (+ the tooth), passive box for the wall
  below the sill, passive floor box (top z = 0)
Pieces are kinematic until door.pieces()[i]['t_rel'] (cascade 2.60 -> 2.90, lower/central first); a hidden
kinematic 'ram' behind the upper part of each piece nudges it outward at release so it tips toward the camera
and falls (gravity does the rest).  2400 kg/m^3, friction 0.8, restitution 0.05, margin 1 mm, 48 fps, 20 substeps.
"""
import sys, os, math, argparse, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from mathutils import Matrix, Vector
from common import *
import door

ap = argparse.ArgumentParser(); ap.add_argument('--preview', default=''); ap.add_argument('--dur', type=float, default=1.6)
a = ap.parse_args()
t0 = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
FPS = door.SIM_FPS
sc.render.fps = FPS
F0 = 1
NF = int(round(a.dur * FPS)) + 1
sc.frame_start = F0; sc.frame_end = F0 + NF
bpy.ops.rigidbody.world_add()
rw = sc.rigidbody_world
rw.substeps_per_frame = 20; rw.solver_iterations = 30
rw.point_cache.frame_start = F0; rw.point_cache.frame_end = F0 + NF
col = bpy.data.collections.new('RB'); sc.collection.children.link(col)
rw.collection = col
T0 = door.SIM_T0
PUSHK = float(os.environ.get('PUSHK', '0.9'))
VK = float(os.environ.get('VK', '1.0'))
fr_of = lambda t: F0 + (t - T0) * FPS


def link(o):
    sc.collection.objects.link(o)


def add(o, kind, shape, mass=1.0, kinematic=False, fric=1.0):
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.rigidbody.object_add(type=kind)
    rb = o.rigid_body
    rb.collision_shape = shape; rb.use_margin = True; rb.collision_margin = 0.001
    rb.friction = fric; rb.restitution = 0.02
    if kind == 'ACTIVE':
        rb.mass = mass; rb.linear_damping = float(os.environ.get('LD', '0.3')); rb.angular_damping = float(os.environ.get('AD', '0.9'))
        rb.kinematic = kinematic
    o.select_set(False)
    return rb


def prism(name, poly, y0, y1):
    poly = [tuple(p) for p in poly]; n = len(poly)
    v = [(x, y0, z) for x, z in poly] + [(x, y1, z) for x, z in poly]
    f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update()
    return me


ps = door.pieces()
sill0 = float(door.hole_union_outline()[:, 1].min())
objs = []
for i, p in enumerate(ps):
    c = np.asarray(p['cpoly']); cen = c.mean(0)
    sh = door.offset_convex(c, 0.004)
    if len(sh) < 3:
        sh = cen + (c - cen) * 0.5
    me = prism(p['name'] + '_rb', sh - cen, 0.003 - p['depth'] / 2, p['depth'] / 2 - 0.003)
    o = bpy.data.objects.new(p['name'], me); link(o)
    o.matrix_world = Matrix.Translation((cen[0], p['depth'] / 2, cen[1]))
    mass = 2400 * p['area'] * p['depth']
    add(o, 'ACTIVE', 'CONVEX_HULL', mass, kinematic=False)
    # starts asleep (holds in place) until the ram or a falling neighbour touches it
    if 'nodeact' not in os.environ.get('SIMDBG', ''):
        o.rigid_body.use_deactivation = True; o.rigid_body.use_start_deactivated = True
    fr = fr_of(p['t_rel'])
    objs.append(o)
    # ram behind the upper part of the piece
    zmin, zmax = c[:, 1].min(), c[:, 1].max(); xmin, xmax = c[:, 0].min(), c[:, 0].max()
    w = max(0.01, (xmax - xmin) * 0.4); hh = max(0.01, (zmax - zmin) * 0.3)
    hx, hy, hz = w / 2, 0.01, hh / 2
    rv_ = [(sx * hx, sy * hy, sz * hz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    rme = bpy.data.meshes.new(f'Ram{i}'); rme.from_pydata(rv_, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); rme.update()
    ram = bpy.data.objects.new(f'Ram{i}', rme); link(ram)
    yr = 0.14 + 0.03          # behind the deepest piece (a ram must not overlap any piece at rest)
    gap = yr - 0.01 - p['depth']
    ram.location = (cen[0], yr, zmax - hh / 2 - 0.25 * (zmax - zmin))
    if 'noram' not in os.environ.get('SIMDBG', ''):
        add(ram, 'ACTIVE', 'BOX', 1.0, kinematic=True)
    v = (0.75 + 0.25 * door._hash01(*cen, 6)) * VK
    on_sill = zmin < sill0 + 0.03
    push = ((0.065 if on_sill else 0.012) + 0.02 * door._hash01(*cen, 7)) * PUSHK
    fs = max(F0 + 2, int(round(fr - gap / v * FPS)))           # ram touches the piece at its release time
    ram.keyframe_insert('location', frame=F0); ram.keyframe_insert('location', frame=fs)
    nfp = max(2, int(round((gap + push) / v * FPS)))
    ram.location.y = yr - (gap + push); ram.keyframe_insert('location', frame=fs + nfp)
    ram.location.y = yr + 0.3; ram.keyframe_insert('location', frame=fs + nfp + 3)

# wall proxy: reveal tube along the unwarped outline grown 1.5 mm
ol = door.hole_union_outline()
cen = ol.mean(0)
tng = np.roll(ol, -1, 0) - np.roll(ol, 1, 0)
nrm = np.stack([tng[:, 1], -tng[:, 0]], 1); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
olg = ol + nrm * 0.001
n = len(olg)
v = [(x, 0.0, z) for x, z in olg] + [(x, 0.20, z) for x, z in olg]
f = [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
me = bpy.data.meshes.new('RevealRB'); me.from_pydata(v, [], f); me.update()
rv = bpy.data.objects.new('RevealRB', me); link(rv)
if 'noreveal' not in os.environ.get('SIMDBG', ''):
    add(rv, 'PASSIVE', 'MESH')
sill = float(olg[:, 1].min())
bpy.ops.mesh.primitive_cube_add(size=1)
wb = bpy.context.object
for cl in list(wb.users_collection):
    cl.objects.unlink(wb)
link(wb); wb.name = 'WallBelowRB'; wb.scale = (3.5, 0.3, sill - 0.004); wb.location = (0, 0.15, (sill - 0.004) / 2)
add(wb, 'PASSIVE', 'BOX')
bpy.ops.mesh.primitive_cube_add(size=1)
fl = bpy.context.object
for cl in list(fl.users_collection):
    cl.objects.unlink(fl)
link(fl); fl.name = 'FloorRB'; fl.scale = (6, 6, 0.2); fl.location = (0, -2.0, -0.1 - 0.02)
add(fl, 'PASSIVE', 'BOX', fric=1.0)
# the real cobbles (same displacement map/tiling as the render floor) as a passive heightfield in front of the
# door: rubble catches on the stones instead of sliding on a flat plane
from PIL import Image
import glob as _g
dimg = np.asarray(Image.open(_g.glob(os.path.join(ASSETS, 'cobblestone_floor_08', 'cobblestone_floor_08_disp_2k.*'))[0]).convert('L'), np.float32) / 255
H_, W_ = dimg.shape
xs = np.arange(-0.8, 0.8001, 0.008); ys = np.arange(-1.0, 0.0501, 0.008)
gx, gy = np.meshgrid(xs, ys)
# floor object coords: plane at (0,-1.55) -> object x = world x, object y = world y + 1.55 ; uv = obj / FLOOR_TILE
u = ((gx) / FLOOR_TILE) % 1.0; vv = ((gy + 1.55) / FLOOR_TILE) % 1.0
hz = (dimg[((1 - vv) * (H_ - 1)).astype(int), (u * (W_ - 1)).astype(int)] - 0.5) * FLOOR_DISP
nyy, nxx = gx.shape
verts = [(float(gx[j, i]), float(gy[j, i]), float(hz[j, i])) for j in range(nyy) for i in range(nxx)]
faces = [(j * nxx + i, j * nxx + i + 1, (j + 1) * nxx + i + 1, (j + 1) * nxx + i) for j in range(nyy - 1) for i in range(nxx - 1)]
cme = bpy.data.meshes.new('CobblesRB'); cme.from_pydata(verts, [], faces); cme.update()
cob = bpy.data.objects.new('CobblesRB', cme); link(cob); add(cob, 'PASSIVE', 'MESH', fric=1.0)

for ob in list(sc.objects):
    if ob.name.startswith('Ram') and ob.animation_data:
        try:
            for fc in ob.animation_data.action.fcurves:  # noqa
                for kp in fc.keyframe_points:
                    kp.interpolation = 'LINEAR'
        except Exception:
            pass

sc.frame_set(F0)
bpy.ops.ptcache.free_bake_all()
bpy.ops.ptcache.bake_all(bake=True)
ts = []; mats = []
rest = [np.array(Matrix.Translation((p['cpoly'].mean(0)[0], p['depth'] / 2, p['cpoly'].mean(0)[1]))) for p in ps]
for fidx in range(F0, F0 + NF + 1):
    sc.frame_set(fidx)
    ts.append(T0 + (fidx - F0) / FPS)
    mats.append([np.array(o.matrix_world) @ np.linalg.inv(rest[i]) for i, o in enumerate(objs)])
mats = np.array(mats, np.float64); ts = np.array(ts)
# rolling resistance of the wet, uneven cobbles (post-process, documented): after a piece first reaches the floor,
# its further horizontal travel is scaled by ROLL_K (Bullet has no rolling friction; compact chunks kept rolling
# on into the rabbit's spot)
ROLL_K = float(os.environ.get('ROLLK', '0.2'))
rest_c = np.array([r[:3, 3] for r in rest])
posw = mats[:, :, :3, 3] + np.einsum('fnij,nj->fni', mats[:, :, :3, :3], rest_c)
for i in range(len(ps)):
    low = np.nonzero((posw[:, i, 2] < 0.12) & (ts > ps[i]['t_rel']))[0]
    if len(low) == 0:
        continue
    fl_ = low[0]
    d = posw[fl_:, i, :2] - posw[fl_, i, :2]
    mats[fl_:, i, :2, 3] -= d * (1 - ROLL_K)
# landing time: first time after release when the piece is low and nearly still
land = []
pos = mats[:, :, :3, 3] + np.einsum('fnij,nj->fni', mats[:, :, :3, :3], np.array([r[:3, 3] for r in rest]))
for i, p in enumerate(ps):
    vel = np.linalg.norm(np.gradient(pos[:, i], ts, axis=0), axis=1)
    ok = (ts > p['t_rel'] + 0.1) & (vel < 0.12) & (pos[:, i, 2] < rest[i][2, 3] - 0.05)
    land.append(float(ts[np.argmax(ok)]) if ok.any() else float(ts[-1]))
np.savez(door.SIM_PATH, t=ts, mats=mats, land=np.array(land))
fin = pos[-1]
print('final y range', fin[:, 1].min().round(3), fin[:, 1].max().round(3), 'z range', fin[:, 2].min().round(3), fin[:, 2].max().round(3))
print('min dist to rabbit spot (0.05,-0.55):', np.min(np.hypot(fin[:, 0] - 0.05, fin[:, 1] + 0.55)).round(3))
print('land times', np.round(land, 2))
spd = np.linalg.norm(np.diff(pos, axis=0), axis=2) * FPS
print('max speed m/s', spd.max().round(2), 'max displacement', np.linalg.norm(pos - pos[0], axis=2).max().round(2))
print('still moving at end:', int((spd[-1] > 0.05).sum()))
print('sim done', round(time.time() - t0, 1), 's, frames', len(ts))
if a.preview:
    from PIL import Image, ImageDraw
    W = 1600; im = Image.new('RGB', (W, 420), 'black'); d = ImageDraw.Draw(im)
    for k, fi in enumerate(np.linspace(0, len(ts) - 1, 8).astype(int)):
        ox = k * 200
        for i, p in enumerate(ps):   # side view (y horizontal, z vertical)
            P_ = pos[fi, i]
            d.ellipse([ox + 150 + P_[1] * 300 - 3, 400 - P_[2] * 500 - 3, ox + 150 + P_[1] * 300 + 3, 400 - P_[2] * 500 + 3], fill=(255, 120, 60))
        d.line([(ox + 150, 400), (ox + 150, 50)], fill=(90, 90, 90)); d.line([(ox, 400), (ox + 200, 400)], fill=(90, 90, 90))
        d.line([(ox + 150 - 0.45 * 300, 400), (ox + 150 - 0.45 * 300, 380)], fill=(0, 200, 0))
        d.text((ox + 5, 5), f't={ts[fi]:.2f}', fill='white')
    im.save(a.preview)
