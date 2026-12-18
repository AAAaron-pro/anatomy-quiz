"""Procedural photoreal white rabbit: mesh (metaball body + modelled ears/eyes), armature,
Cycles hair curves that follow the skinned surface, and a deterministic pose(handle, t).

Interface:
    h = build()          # creates all objects in the current scene, hidden
    pose(h, t)           # t = video seconds; stateless
    T_ENTER, T_GONE
Rabbit local frame (rest = sitting): forward +Y, up +Z, ground z=0, left = -X.
"""
import math
import bpy
import numpy as np
from mathutils import Matrix, Vector, Quaternion, Euler

T_ENTER = 3.3
T_GONE = 5.8
FLOOR_Z = 0.02
FUR_COUNT = 70000
C_LOCAL = Vector((0.0, -0.01, 0.11))     # body pivot in rest space

# ----------------------------------------------------------------------------- helpers

def _sm(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def _seg(t, a, b):
    return min(max((t - a) / (b - a), 0.0), 1.0)


def _lerp(a, b, u):
    return a + (b - a) * u


# ----------------------------------------------------------------------------- model

# metaball elements: (type, co, radius, size xyz, rotation euler deg, stiffness)
META = [
    # haunches / pelvis
    ('ELLIPSOID', (0.0, -0.075, 0.095), 0.10, (0.95, 1.00, 0.95), (0, 0, 0), 2.0),
    ('ELLIPSOID', (0.042, -0.06, 0.085), 0.07, (0.85, 1.25, 1.0), (0, 0, 0), 1.6),
    ('ELLIPSOID', (-0.042, -0.06, 0.085), 0.07, (0.85, 1.25, 1.0), (0, 0, 0), 1.6),
    # torso rising to shoulders
    ('ELLIPSOID', (0.0, -0.01, 0.115), 0.095, (0.85, 1.15, 0.95), (-15, 0, 0), 2.0),
    ('ELLIPSOID', (0.0, 0.055, 0.125), 0.07, (0.85, 0.95, 1.05), (-30, 0, 0), 2.0),
    # chest / dewlap
    ('ELLIPSOID', (0.0, 0.075, 0.085), 0.055, (0.9, 0.9, 1.1), (0, 0, 0), 1.5),
    # neck
    ('ELLIPSOID', (0.0, 0.085, 0.16), 0.05, (0.9, 0.9, 1.0), (0, 0, 0), 1.5),
    # head (cranium, cheeks, muzzle)
    ('ELLIPSOID', (0.0, 0.112, 0.205), 0.062, (1.0, 1.05, 0.9), (-10, 0, 0), 2.0),
    ('ELLIPSOID', (0.024, 0.132, 0.186), 0.036, (1.0, 1.0, 1.0), (0, 0, 0), 1.5),
    ('ELLIPSOID', (-0.024, 0.132, 0.186), 0.036, (1.0, 1.0, 1.0), (0, 0, 0), 1.5),
    ('ELLIPSOID', (0.0, 0.150, 0.184), 0.036, (1.05, 0.85, 0.85), (-15, 0, 0), 1.5),
    # hind feet (long, flat)
    ('ELLIPSOID', (0.052, -0.045, 0.026), 0.05, (0.48, 1.5, 0.5), (2, 0, -3), 1.4),
    ('ELLIPSOID', (-0.052, -0.045, 0.026), 0.05, (0.48, 1.5, 0.5), (2, 0, 3), 1.4),
    # front legs
    ('CAPSULE', (0.026, 0.092, 0.055), 0.022, (0.045, 1, 1), (0, 90, -80), 1.2),
    ('CAPSULE', (-0.026, 0.092, 0.055), 0.022, (0.045, 1, 1), (0, 90, -80), 1.2),
    ('ELLIPSOID', (0.026, 0.112, 0.014), 0.024, (0.8, 1.3, 0.55), (0, 0, 0), 1.2),
    ('ELLIPSOID', (-0.026, 0.112, 0.014), 0.024, (0.8, 1.3, 0.55), (0, 0, 0), 1.2),
    # tail
    ('BALL', (0.0, -0.155, 0.09), 0.034, (1, 1, 1), (0, 0, 0), 1.2),
]

EAR_BASE = Vector((0.019, 0.098, 0.228))
EAR_LEN = 0.098
EYE_POS = Vector((0.031, 0.138, 0.213))
EYE_R = 0.0098


def _ear_dir(side):
    # up, tilted back ~18 deg and out ~12 deg
    d = Vector((0.0, 0.0, 1.0))
    d.rotate(Euler((math.radians(-18), math.radians(12 * side), 0)))
    return d.normalized()


def _metaball_mesh(res=0.0045):
    mb = bpy.data.metaballs.new('rabbit_meta')
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = 0.6
    ob = bpy.data.objects.new('rabbit_meta', mb)
    bpy.context.scene.collection.objects.link(ob)
    for typ, co, r, sz, rot, stiff in META:
        e = mb.elements.new(type=typ)
        e.co = co
        e.radius = r
        e.stiffness = stiff
        e.rotation = Euler([math.radians(a) for a in rot]).to_quaternion()
        if typ == 'ELLIPSOID':
            e.size_x, e.size_y, e.size_z = sz
        elif typ == 'CAPSULE':
            e.size_x = sz[0]
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    v = np.zeros(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    me.calc_loop_triangles()
    tri = np.zeros(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', tri)
    tri = tri.reshape(-1, 3)
    bpy.data.objects.remove(ob)
    bpy.data.metaballs.remove(mb)
    bpy.data.meshes.remove(me)
    return v.astype(np.float64), tri


def _latlong(nu, nv, fn):
    """closed surface; fn(u in [0,1] pole->pole, a in [0,2pi)) -> xyz"""
    verts = [fn(0.0, 0.0)]
    for i in range(1, nu):
        u = i / nu
        for j in range(nv):
            verts.append(fn(u, 2 * math.pi * j / nv))
    verts.append(fn(1.0, 0.0))
    tris = []
    for j in range(nv):
        tris.append((0, 1 + j, 1 + (j + 1) % nv))
    for i in range(nu - 2):
        r0, r1 = 1 + i * nv, 1 + (i + 1) * nv
        for j in range(nv):
            a, b = r0 + j, r0 + (j + 1) % nv
            c, d = r1 + j, r1 + (j + 1) % nv
            tris += [(a, c, d), (a, d, b)]
    last = len(verts) - 1
    r0 = 1 + (nu - 2) * nv
    for j in range(nv):
        tris.append((r0 + j, last, r0 + (j + 1) % nv))
    return np.array(verts, np.float64), np.array(tris, np.int32)


def _ear(side):
    W, T = 0.034, 0.007

    def fn(u, a):
        # u: base(0) -> tip(1); leaf profile, cupped inner (local -y = front/inner)
        w = 0.5 * W * (math.sin(math.pi * min(u * 0.92 + 0.06, 1.0)) ** 0.6) * (1.0 - 0.25 * u)
        ca, sa = math.cos(a), math.sin(a)
        x = w * ca
        y = 0.5 * T * sa * (0.4 + 0.6 * (1 - u))
        cup = 0.55 * w * (1 - (ca * ca)) * (1.0 if sa < 0 else 0.25)
        y += cup  # inner face pushed back -> concave front
        y -= 0.35 * w * (1 - ca * ca)
        z = u * EAR_LEN - 0.012
        return (x, y, z)

    v, t = _latlong(14, 18, fn)
    inner = v[:, 1] < np.median(v[:, 1])
    # orient: local z -> ear dir, local -y faces forward(+Y)/slightly out
    d = _ear_dir(side)
    rot = Vector((0, 0, 1)).rotation_difference(d).to_matrix()
    rot = rot @ Matrix.Rotation(math.radians(180 + 25 * side), 3, 'Z')
    v = (np.array(rot) @ v.T).T + np.array(EAR_BASE * Vector((side, 1, 1)))
    return v, t, inner


def _sphere(center, r, nu=10, nv=14, scale=(1, 1, 1)):
    def fn(u, a):
        th = math.pi * u
        return (r * scale[0] * math.sin(th) * math.cos(a), r * scale[1] * math.sin(th) * math.sin(a),
                r * scale[2] * math.cos(th))
    v, t = _latlong(nu, nv, fn)
    return v + np.array(center), t


BONES = [
    # name, head, tail, parent
    ('root', (0, -0.02, 0.0), (0, 0.06, 0.0), None),
    ('hips', (0, -0.10, 0.10), (0, -0.01, 0.115), 'root'),
    ('spine', (0, -0.01, 0.115), (0, 0.07, 0.135), 'hips'),
    ('neck', (0, 0.07, 0.135), (0, 0.10, 0.185), 'spine'),
    ('head', (0, 0.10, 0.185), (0, 0.19, 0.18), 'neck'),
    ('tail', (0, -0.135, 0.08), (0, -0.185, 0.085), 'hips'),
]


def _side_bones():
    out = []
    for s, sx in (('L', -1), ('R', 1)):
        eb = EAR_BASE * Vector((sx, 1, 1))
        d = _ear_dir(sx)
        out += [
            ('ear1.' + s, tuple(eb), tuple(eb + d * 0.045), 'head'),
            ('ear2.' + s, tuple(eb + d * 0.045), tuple(eb + d * 0.088), 'ear1.' + s),
            ('femur.' + s, (0.042 * sx, -0.05, 0.10), (0.05 * sx, -0.005, 0.06), 'hips'),
            ('tibia.' + s, (0.05 * sx, -0.005, 0.06), (0.052 * sx, -0.10, 0.022), 'femur.' + s),
            ('foot.' + s, (0.052 * sx, -0.10, 0.022), (0.048 * sx, 0.035, 0.012), 'tibia.' + s),
            ('humerus.' + s, (0.028 * sx, 0.075, 0.11), (0.027 * sx, 0.07, 0.065), 'spine'),
            ('radius.' + s, (0.027 * sx, 0.07, 0.065), (0.026 * sx, 0.10, 0.018), 'humerus.' + s),
            ('paw.' + s, (0.026 * sx, 0.10, 0.018), (0.026 * sx, 0.128, 0.01), 'radius.' + s),
        ]
    return out


def _seg_dist(p, a, b):
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)


def _mat(name, kind):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    if kind == 'skin':
        b = nt.nodes.new('ShaderNodeBsdfPrincipled')
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = 'skin_col'
        nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = 0.6
        b.inputs['Sheen Weight'].default_value = 0.8
        b.inputs['Sheen Roughness'].default_value = 0.4
        b.inputs['Subsurface Weight'].default_value = 0.1
        b.inputs['Subsurface Radius'].default_value = (0.01, 0.007, 0.006)
        b.inputs['Subsurface Scale'].default_value = 0.6
        nt.links.new(b.outputs[0], out.inputs[0])
    elif kind == 'eye':
        b = nt.nodes.new('ShaderNodeBsdfPrincipled')
        b.inputs['Base Color'].default_value = (0.018, 0.008, 0.004, 1)
        b.inputs['Roughness'].default_value = 0.35
        b.inputs['Coat Weight'].default_value = 1.0
        b.inputs['Coat Roughness'].default_value = 0.02
        nt.links.new(b.outputs[0], out.inputs[0])
    elif kind == 'fur':
        h = nt.nodes.new('ShaderNodeBsdfHairPrincipled')
        h.parametrization = 'MELANIN'
        h.inputs['Melanin'].default_value = 0.015
        h.inputs['Melanin Redness'].default_value = 0.3
        h.inputs['Tint'].default_value = (0.92, 0.95, 1.0, 1)
        h.inputs['Roughness'].default_value = 0.32
        h.inputs['Radial Roughness'].default_value = 0.55
        h.inputs['Coat'].default_value = 0.15
        h.inputs['Random Roughness'].default_value = 0.2
        h.inputs['Random Color'].default_value = 0.1
        # pink-tinted strands on the ears (attribute 'pink' per curve)
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = 'pink'
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.inputs['A'].default_value = (0.92, 0.95, 1.0, 1)
        mix.inputs['B'].default_value = (1.0, 0.55, 0.55, 1)
        nt.links.new(a.outputs['Fac'], mix.inputs['Factor'])
        nt.links.new(mix.outputs['Result'], h.inputs['Tint'])
        nt.links.new(h.outputs[0], out.inputs[0])
    return m


def build():
    scene = bpy.context.scene
    coll = bpy.data.collections.new('Rabbit')
    scene.collection.children.link(coll)
    rng = np.random.default_rng(7)

    # ---------------- geometry
    bv, bt = _metaball_mesh()
    parts = [(bv, bt, 0, 'body')]
    inner_flags = []
    for sx in (-1, 1):
        ev, et, einner = _ear(sx)
        inner_flags.append(einner)
        parts.append((ev, et, 0, 'ear' + ('L' if sx < 0 else 'R')))
        sv, st = _sphere(EYE_POS * Vector((sx, 1, 1)), EYE_R, scale=(0.6, 1, 1))
        parts.append((sv, st, 1, 'eye'))
    V, T, M, P = [], [], [], []
    off = 0
    for i, (v, t, mi, tag) in enumerate(parts):
        V.append(v); T.append(t + off); M.append(np.full(len(t), mi)); P.append(np.full(len(v), i))
        off += len(v)
    V = np.concatenate(V); T = np.concatenate(T); MI = np.concatenate(M); PART = np.concatenate(P)
    nV, nT = len(V), len(T)

    me = bpy.data.meshes.new('rabbit_mesh')
    me.vertices.add(nV)
    me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    me.loops.add(nT * 3)
    me.loops.foreach_set('vertex_index', T.ravel())
    me.polygons.add(nT)
    me.polygons.foreach_set('loop_start', np.arange(0, nT * 3, 3))
    me.polygons.foreach_set('loop_total', np.full(nT, 3))
    me.polygons.foreach_set('material_index', MI)
    me.polygons.foreach_set('use_smooth', np.ones(nT, bool))
    me.update(calc_edges=True)
    me.validate()
    # unique per-triangle UV atlas (needed for hair surface attachment)
    G = int(math.ceil(math.sqrt(nT)))
    cell = 1.0 / G
    ci = np.arange(nT)
    cx, cy = (ci % G) * cell, (ci // G) * cell
    tri_uv = np.array([[0.1, 0.1], [0.9, 0.1], [0.1, 0.9]])
    uv = np.zeros((nT, 3, 2))
    uv[:, :, 0] = cx[:, None] + tri_uv[None, :, 0] * cell
    uv[:, :, 1] = cy[:, None] + tri_uv[None, :, 1] * cell
    uvl = me.uv_layers.new(name='UVMap')
    uvl.data.foreach_set('uv', uv.astype(np.float32).ravel())

    # skin colour: white, pink inner ear, pink-grey nose, dark eye area
    col = np.ones((nV, 4)) * np.array([0.82, 0.80, 0.80, 1])
    for k, idx in enumerate((1, 3)):
        m = np.nonzero(PART == idx)[0]
        col[m[inner_flags[k]]] = (0.86, 0.50, 0.50, 1)
    nose = np.array([0, 0.186, 0.184])
    dn = np.linalg.norm(V - nose, axis=1)
    col[dn < 0.012] = (0.62, 0.42, 0.42, 1)
    ca = me.color_attributes.new('skin_col', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', col.astype(np.float32).ravel())
    me.materials.append(_mat('rabbit_skin', 'skin'))
    me.materials.append(_mat('rabbit_eye', 'eye'))

    # ---------------- armature
    arm = bpy.data.armatures.new('rabbit_arm')
    arm_ob = bpy.data.objects.new('rabbit_rig', arm)
    coll.objects.link(arm_ob)
    bones = BONES + _side_bones()
    # edit bones need edit mode; do it via a temporary context-free approach
    bpy.context.view_layer.objects.active = arm_ob
    arm_ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    for name, h, tl, par in bones:
        eb = arm.edit_bones.new(name)
        eb.head, eb.tail = h, tl
        eb.roll = 0.0
        if par:
            eb.parent = arm.edit_bones[par]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')

    # ---------------- skin weights
    deform = [b for b in bones if b[0] != 'root']
    D = np.stack([_seg_dist(V, np.array(h), np.array(tl)) for (_, h, tl, _) in deform], 1)
    names = [b[0] for b in deform]
    W = 1.0 / (D + 0.006) ** 3
    # parts: ears -> ear bones only, eyes -> head
    for i, (v, t, mi, tag) in enumerate(parts):
        m = PART == i
        allowed = None
        if tag == 'earL':
            allowed = ['ear1.L', 'ear2.L', 'head']
        elif tag == 'earR':
            allowed = ['ear1.R', 'ear2.R', 'head']
        elif tag == 'eye':
            allowed = ['head']
        else:
            allowed = [n for n in names if not n.startswith('ear')]
        mask = np.array([n in allowed for n in names])
        W[np.ix_(m, ~mask)] = 0
        if tag == 'body':
            vx, vy, vz = V[:, 0], V[:, 1], V[:, 2]
            for j, n in enumerate(names):
                if n.startswith(('humerus', 'radius', 'paw')):
                    bad = m & ~((vz < 0.085) & (vy > 0.045))
                    if n.startswith('humerus'):
                        bad = m & ~((vz < 0.11) & (vy > 0.04))
                    W[bad, j] = 0
                elif n.startswith(('tibia', 'foot')):
                    W[m & ~(vz < 0.055), j] = 0
                elif n.startswith('femur'):
                    W[m & ~(vy < 0.03), j] = 0
        W[W.sum(1) == 0, names.index('spine')] = 1.0
    # keep top 3
    order = np.argsort(-W, axis=1)
    keep = np.zeros_like(W, bool)
    np.put_along_axis(keep, order[:, :3], True, axis=1)
    W = np.where(keep, W, 0)
    W /= W.sum(1, keepdims=True)
    ob = bpy.data.objects.new('rabbit_body', me)
    coll.objects.link(ob)
    for j, n in enumerate(names):
        vg = ob.vertex_groups.new(name=n)
        nz = np.nonzero(W[:, j] > 0.01)[0]
        for vi in nz:
            vg.add([int(vi)], float(W[vi, j]), 'REPLACE')
    ob.parent = arm_ob
    ob.add_rest_position_attribute = True   # needed by Deform Curves on Surface
    mod = ob.modifiers.new('arm', 'ARMATURE')
    mod.object = arm_ob

    # ---------------- IK rig
    empt = {}
    for nm in ['heel.L', 'heel.R', 'toe.L', 'toe.R', 'wrist.L', 'wrist.R', 'ptoe.L', 'ptoe.R']:
        e = bpy.data.objects.new('rabbit_tgt_' + nm, None)
        e.empty_display_size = 0.01
        coll.objects.link(e)
        empt[nm] = e
    for s in 'LR':
        pb = arm_ob.pose.bones['tibia.' + s]
        c = pb.constraints.new('IK'); c.target = empt['heel.' + s]; c.chain_count = 2
        pb = arm_ob.pose.bones['foot.' + s]
        c = pb.constraints.new('DAMPED_TRACK'); c.target = empt['toe.' + s]
        pb = arm_ob.pose.bones['radius.' + s]
        c = pb.constraints.new('IK'); c.target = empt['wrist.' + s]; c.chain_count = 2
        pb = arm_ob.pose.bones['paw.' + s]
        c = pb.constraints.new('DAMPED_TRACK'); c.target = empt['ptoe.' + s]
    for pb in arm_ob.pose.bones:
        pb.rotation_mode = 'QUATERNION'

    # ---------------- fur
    fur_ob, nstrands, npts = _build_fur(ob, V, T, MI, PART, uv, rng, coll)

    for o in (ob, fur_ob):
        o.hide_render = True
        o.hide_viewport = True
    arm_ob.hide_render = True
    h = dict(arm=arm_ob, body=ob, fur=fur_ob, tg=empt, rest_bones={b[0]: (Vector(b[1]), Vector(b[2])) for b in bones},
             strands=nstrands, points=npts, verts=nV, tris=nT)
    pose(h, 0.0)
    return h


def _build_fur(ob, V, T, MI, PART, uv, rng, coll):
    # candidate triangles: skin (not eyes)
    ok = MI == 0
    A = V[T[:, 0]]; B = V[T[:, 1]]; C = V[T[:, 2]]
    cr = np.cross(B - A, C - A)
    area = 0.5 * np.linalg.norm(cr, axis=1)
    fn = cr / (np.linalg.norm(cr, axis=1, keepdims=True) + 1e-12)
    cen = (A + B + C) / 3
    tpart = PART[T[:, 0]]
    # density weights: ears sparse, avoid eye surroundings
    dens = np.ones(len(T))
    ear = (tpart == 1) | (tpart == 3)
    dens[ear] = 0.0
    dens[(cen[:, 1] > 0.085) & (cen[:, 2] > 0.15) & ~ear] = 1.8
    for sx in (-1, 1):
        de = np.linalg.norm(cen - np.array(EYE_POS * Vector((sx, 1, 1))), axis=1)
        dens[de < EYE_R * 1.25] = 0.0
    dn = np.linalg.norm(cen - np.array([0, 0.186, 0.184]), axis=1)
    dens[dn < 0.008] = 0.0
    p = area * dens * ok
    p /= p.sum()
    N = FUR_COUNT
    ti = rng.choice(len(T), size=N, p=p)
    r1, r2 = rng.random(N), rng.random(N)
    flip = r1 + r2 > 1
    r1[flip], r2[flip] = 1 - r1[flip], 1 - r2[flip]
    root = A[ti] + (B[ti] - A[ti]) * r1[:, None] + (C[ti] - A[ti]) * r2[:, None]
    n = fn[ti]
    # outward check (metaball normals should be outward)
    # uv at root
    ruv = uv[ti, 0] + (uv[ti, 1] - uv[ti, 0]) * r1[:, None] + (uv[ti, 2] - uv[ti, 0]) * r2[:, None]

    x, y, z = root[:, 0], root[:, 1], root[:, 2]
    # length field (m)
    L = np.full(N, 0.015)
    head = (y > 0.085) & (z > 0.15)
    L[head] = 0.0095
    face = (y > 0.13) & (z > 0.15)
    L[face] = 0.0072
    chest = (y > 0.03) & (z < 0.15) & (z > 0.04) & ~head
    L[chest] = 0.021
    haunch = (y < -0.02) & (np.abs(x) > 0.035) & (z > 0.04)
    L[haunch] = 0.019
    feet = z < 0.035
    L[feet] = 0.009
    tail = np.linalg.norm(root - np.array([0, -0.165, 0.085]), axis=1) < 0.04
    L[tail] = 0.03
    earm = ear[ti]
    L[earm] = 0.0035
    L *= 0.8 + 0.4 * rng.random(N)

    # flow field: head -> tail, down the flanks, down the legs; tail radial
    flow = np.zeros((N, 3))
    flow[:, 1] = -1.0
    flow[:, 2] = -0.25 - 0.6 * np.clip(np.abs(x) / 0.07, 0, 1)
    flow[feet | (z < 0.06) & (y > 0.06)] = (0, 0.3, -1)          # legs downward
    flow[feet & (y < 0.06)] = (0, 1.0, -0.2)                    # hind feet fur toward toes
    flow[earm] = (0, 0, 1)
    eh = np.array([[0, 0, 1]])
    flow[earm] = eh
    flow = flow - (np.sum(flow * n, 1, keepdims=True)) * n
    flow /= np.linalg.norm(flow, axis=1, keepdims=True) + 1e-9
    lift = np.full(N, 0.35)
    lift[chest | haunch] = 0.45
    lift[tail] = 0.85
    lift[face] = 0.15
    lift[head & ~face] = 0.3
    lift[earm] = 0.1
    flow[tail] = n[tail]
    lift += rng.normal(0, 0.08, N)

    K = 5
    u = np.linspace(0, 1, K)
    pts = np.zeros((N, K, 3))
    jitter = rng.normal(0, 0.25, (N, 3))
    d0 = n * lift[:, None] + flow * (1 - lift[:, None]) + jitter * 0.3
    d0 /= np.linalg.norm(d0, axis=1, keepdims=True)
    d1 = n * (lift[:, None] * 0.2) + flow + jitter * 0.2
    d1 /= np.linalg.norm(d1, axis=1, keepdims=True)
    pos = root.copy()
    pts[:, 0] = root - n * 0.0008       # root slightly inside the skin
    for k in range(1, K):
        w = (k - 0.5) / (K - 1)
        d = d0 * (1 - w) + d1 * w
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        pos = pos + d * (L / (K - 1))[:, None]
        pts[:, k] = pos
    # clumping: pull tips toward cell mean tip
    q = np.floor(root / 0.005).astype(np.int64)
    key = q[:, 0] * 1000003 + q[:, 1] * 1009 + q[:, 2]
    _, inv = np.unique(key, return_inverse=True)
    cnt = np.bincount(inv)
    for k in range(2, K):
        mean = np.stack([np.bincount(inv, weights=pts[:, k, a]) / cnt for a in range(3)], 1)[inv]
        s = 0.35 * ((k - 1) / (K - 1)) ** 1.5
        pts[:, k] += (mean - pts[:, k]) * s

    cu = bpy.data.hair_curves.new('rabbit_fur')
    cu.add_curves([K] * N)
    cu.position_data.foreach_set('vector', pts.astype(np.float32).ravel())
    rad = np.zeros((N, K))
    r0 = 0.00022
    rad[:] = r0 * (1 - 0.8 * u[None, :] ** 1.3)
    rad[earm] *= 0.6
    ra = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')
    ra.data.foreach_set('value', rad.astype(np.float32).ravel())
    sa = cu.attributes.new('surface_uv_coordinate', 'FLOAT2', 'CURVE')
    sa.data.foreach_set('vector', ruv.astype(np.float32).ravel())
    pk = cu.attributes.new('pink', 'FLOAT', 'CURVE')
    pink = np.zeros(N)
    # inner-ear side strands pink-tinted (front-facing ear normals)
    pink[earm & (n[:, 1] > 0.0)] = 0.8
    pk.data.foreach_set('value', pink.astype(np.float32))
    cu.surface = ob
    cu.surface_uv_map = 'UVMap'
    cu.materials.append(_mat('rabbit_fur', 'fur'))
    fo = bpy.data.objects.new('rabbit_fur', cu)
    coll.objects.link(fo)
    fo.parent = ob
    # geometry nodes: deform curves on surface
    ng = bpy.data.node_groups.new('rabbit_fur_deform', 'GeometryNodeTree')
    ng.interface.new_socket(name='Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket(name='Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    gi = ng.nodes.new('NodeGroupInput'); go = ng.nodes.new('NodeGroupOutput')
    dfm = ng.nodes.new('GeometryNodeDeformCurvesOnSurface')
    ng.links.new(gi.outputs[0], dfm.inputs[0])
    ng.links.new(dfm.outputs[0], go.inputs[0])
    md = fo.modifiers.new('deform', 'NODES')
    md.node_group = ng
    return fo, N, N * K


# ----------------------------------------------------------------------------- animation

P_START = np.array([0.45, -2.40])
P_END = np.array([0.05, -0.55])
P_CTRL = np.array([0.34, -1.25])
HOPS = [(3.30, 3.73, 0.42), (3.73, 4.14, 0.33), (4.14, 4.55, 0.25)]   # (t0, t1, fraction of path)


def _bez(s):
    return (1 - s) ** 2 * P_START + 2 * (1 - s) * s * P_CTRL + s * s * P_END


_ARC = None


def _arc_table():
    global _ARC
    if _ARC is None:
        ss = np.linspace(0, 1, 401)
        p = np.array([_bez(s) for s in ss])
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        _ARC = (ss, d)
    return _ARC


def _path(dist):
    """point and heading on the path at arc length dist (extrapolates linearly)."""
    ss, d = _arc_table()
    L = d[-1]
    dd = min(max(dist, 0.0), L)
    s = float(np.interp(dd, d, ss))
    p = _bez(s)
    p2 = _bez(min(s + 0.01, 1.0)); p1 = _bez(max(s - 0.01, 0.0))
    tg = (p2 - p1); tg /= np.linalg.norm(tg)
    p = p + tg * (dist - dd)
    psi = math.atan2(-tg[0], tg[1])
    return p, psi, tg


def _path_len():
    return _arc_table()[1][-1]


def _body_matrix(center, psi, pitch=0.0, roll=0.0):
    return (Matrix.Translation(center) @ Matrix.Rotation(psi, 4, 'Z') @ Matrix.Rotation(roll, 4, 'Y')
            @ Matrix.Rotation(pitch, 4, 'X') @ Matrix.Translation(-C_LOCAL))


def _ground_frame(xy, psi):
    return Matrix.Translation((xy[0], xy[1], FLOOR_Z - 0.0)) @ Matrix.Rotation(psi, 4, 'Z')


REST_FEET = {
    'heel': Vector((0.052, -0.10, 0.022)), 'toe': Vector((0.048, 0.035, 0.012)),
    'wrist': Vector((0.026, 0.10, 0.018)), 'ptoe': Vector((0.026, 0.128, 0.010)),
}


def _foot_local(kind, s):
    v = REST_FEET[kind].copy()
    v.x *= (-1 if s == 'L' else 1)
    return v


def _rot(pb, rest_m3, axis, ang, acc):
    """accumulate rotation about an armature-space (rest) axis into dict acc[name]."""
    q = Quaternion(axis, ang)
    acc[pb] = acc.get(pb, Quaternion()) @ q


def _apply_rots(h, acc, scales):
    arm = h['arm']
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)
    for name, q in acc.items():
        pb = arm.pose.bones[name]
        R = pb.bone.matrix_local.to_3x3()
        ql = (R.inverted() @ q.to_matrix() @ R).to_quaternion()
        pb.rotation_quaternion = ql
    for name, sc in scales.items():
        arm.pose.bones[name].scale = sc


def _set_visible(h, vis):
    for o in (h['body'], h['fur']):
        o.hide_render = not vis
        o.hide_viewport = not vis


def _hop_state(t):
    """returns dict with body centre (world), psi, pitch, roll, foot targets, spine flex, ears back."""
    Ltot = _path_len()
    starts = [0.0]
    for (_, _, f) in HOPS:
        starts.append(starts[-1] + f * Ltot)
    # find hop index
    k = 0
    for i, (a, b, f) in enumerate(HOPS):
        if t >= a:
            k = i
    a, b, f = HOPS[k]
    ph = min(max((t - a) / (b - a), 0.0), 1.0)
    D = f * Ltot
    s0 = starts[k]
    # body progress: slow at contacts, fast in flight
    prog = ph - 0.12 * math.sin(2 * math.pi * ph) / (2 * math.pi) * 2
    dist = s0 + D * prog
    xy, psi, tg = _path(dist)
    if k == len(HOPS) - 1:
        psi = _lerp(psi, PSI_SIT, _sm(ph / 0.9))
    scale = D / 0.8
    # height of body centre
    zc = 0.10 + (0.035 + 0.06 * scale) * math.sin(math.pi * min(max((ph - 0.12) / 0.62, 0), 1)) ** 1.2
    zc -= 0.012 * math.exp(-((ph - 0.95) / 0.06) ** 2)   # compression as hinds land
    zc -= 0.01 * math.exp(-((ph - 0.04) / 0.05) ** 2)
    if k == len(HOPS) - 1:
        zc = _lerp(zc, 0.11, _sm((ph - 0.85) / 0.15))
    # pitch (+ = nose up)
    pitch = math.radians(_interp_keys(ph, [(0, 4), (0.22, 7), (0.42, 1), (0.62, -11), (0.8, -5), (1.0, 3)]) * min(1.0, 0.5 + scale * 0.7))
    if k == len(HOPS) - 1:
        pitch *= 1 - _sm((ph - 0.8) / 0.2)
    # body roll into the curve (path bends to -x)
    roll = -0.08 * scale
    # spine flex: + = arched (flexed) ; - = stretched
    flex = _interp_keys(ph, [(0, 0.3), (0.2, -0.3), (0.45, -0.5), (0.65, 0.1), (0.9, 0.7), (1.0, 0.4)])
    stretch = 1.0 + 0.07 * max(0.0, -flex)
    ears_back = 0.9
    if k == len(HOPS) - 1:
        flex = _lerp(flex, 0.0, _sm((ph - 0.85) / 0.15))
        ears_back = _lerp(0.9, 0.2, _sm((ph - 0.5) / 0.5))
        stretch = _lerp(stretch, 1.0, _sm((ph - 0.85) / 0.15))

    # feet: planted positions in world
    def hind_plant(j):
        d = starts[j] if j < len(starts) else starts[-1]
        p, ps, _ = _path(d)
        return _ground_frame(p, PSI_SIT if j >= len(HOPS) else ps)

    def front_plant(j):
        if j >= len(HOPS) - 1:
            p, ps, _ = _path(starts[-1])
            return _ground_frame(p, PSI_SIT)
        Dj = HOPS[j][2] * Ltot
        p, ps, _ = _path(starts[j] + 0.55 * Dj + 0.02)
        return _ground_frame(p, ps)

    feet = {}
    # hind: planted 0..0.28 at hind_plant(k); swing to hind_plant(k+1) arriving at 1.0
    HP0, HP1 = hind_plant(k), hind_plant(k + 1)
    if ph < 0.28:
        heel_lift = _sm(ph / 0.28)
        for s in 'LR':
            toe = HP0 @ _foot_local('toe', s)
            heel = HP0 @ _foot_local('heel', s)
            # heel rises and rotates about toe during push
            hv = heel - toe
            ang = 0.55 * heel_lift
            axis = (HP0.to_3x3() @ Vector((1, 0, 0))).normalized()
            hv.rotate(Quaternion(axis, -ang))
            feet['heel.' + s] = toe + hv
            feet['toe.' + s] = toe + (toe - heel).normalized() * 0.0
            feet['toe.' + s] = toe
    else:
        u = (ph - 0.28) / 0.72
        Mb = _body_matrix(Vector((xy[0], xy[1], zc + FLOOR_Z)), psi, pitch, roll)
        b = _sm(u / 0.22) * (1 - _sm((u - 0.78) / 0.22))
        g = _sm((u - 0.35) / 0.45)       # extended back -> gathered forward
        for s in 'LR':
            sx = -1 if s == 'L' else 1
            ue = _sm(u)
            h0, h1 = HP0 @ _foot_local('heel', s), HP1 @ _foot_local('heel', s)
            t0, t1 = HP0 @ _foot_local('toe', s), HP1 @ _foot_local('toe', s)
            hw = h0.lerp(h1, ue); tw = t0.lerp(t1, ue)
            hl = Vector((0.05 * sx, -0.15, 0.065)).lerp(Vector((0.066 * sx, -0.05, 0.045)), g)
            tl = Vector((0.05 * sx, -0.245, 0.04)).lerp(Vector((0.07 * sx, 0.085, 0.03)), g)
            feet['heel.' + s] = hw.lerp(Mb @ hl, b)
            feet['toe.' + s] = tw.lerp(Mb @ tl, b)
    # front: planted [0.62, 1.0] of hop k at front_plant(k); airborne before, coming from front_plant(k-1)
    FP1 = front_plant(k)
    FP0 = front_plant(k - 1) if k > 0 else _ground_frame(_path(-0.35)[0], _path(-0.35)[1])
    for s in 'LR':
        if ph >= 0.62:
            w = FP1 @ _foot_local('wrist', s); pt = FP1 @ _foot_local('ptoe', s)
        else:
            plant_end = 0.12  # front still on ground at very start of the hop
            if ph < plant_end:
                w = FP0 @ _foot_local('wrist', s); pt = FP0 @ _foot_local('ptoe', s)
                lift = _sm(ph / plant_end)
                w = w + Vector((0, 0, 0.01 * lift))
            else:
                u = (ph - plant_end) / (0.62 - plant_end)
                ue = _sm(u)
                arc = Vector((0, 0, (0.05 + 0.03 * scale) * math.sin(math.pi * u)))
                w = (FP0 @ _foot_local('wrist', s)).lerp(FP1 @ _foot_local('wrist', s), ue) + arc
                pt = (FP0 @ _foot_local('ptoe', s)).lerp(FP1 @ _foot_local('ptoe', s), ue) + arc * 0.8
                Mb = _body_matrix(Vector((xy[0], xy[1], zc + FLOOR_Z)), psi, pitch, roll)
                bb = _sm(u / 0.25) * (1 - _sm((u - 0.7) / 0.3))
                sx = -1 if s == 'L' else 1
                reach = _sm((u - 0.2) / 0.6)
                wl = Vector((0.027 * sx, 0.06, 0.04)).lerp(Vector((0.027 * sx, 0.16, 0.035)), reach)
                pl = wl + Vector((0, 0.022, -0.012 + 0.008 * reach))
                w = w.lerp(Mb @ wl, bb)
                pt = pt.lerp(Mb @ pl, bb)
        feet['wrist.' + s] = w
        feet['ptoe.' + s] = pt
    center = Vector((xy[0], xy[1], zc + FLOOR_Z))
    return dict(center=center, psi=psi, pitch=pitch, roll=roll, flex=flex, stretch=stretch, ears=ears_back,
                feet=feet, head_yaw=0.0, head_pitch=-0.6 * pitch, tail=0.5 + 0.4 * max(0, -flex), phase=ph, k=k)


def _interp_keys(x, keys):
    xs = [k[0] for k in keys]; ys = [k[1] for k in keys]
    if x <= xs[0]:
        return ys[0]
    for i in range(len(xs) - 1):
        if x <= xs[i + 1]:
            u = _sm((x - xs[i]) / (xs[i + 1] - xs[i]))
            return _lerp(ys[i], ys[i + 1], u)
    return ys[-1]


def _sit_feet(xy, psi):
    G = _ground_frame(xy, psi)
    f = {}
    for s in 'LR':
        for kind in ('heel', 'toe', 'wrist', 'ptoe'):
            f[kind + '.' + s] = G @ _foot_local(kind, s)
    return f


def _sit_state(t):
    xy, psi, _ = _path(_path_len())
    psi = PSI_SIT
    # settle -> rise -> look back
    rise = _sm(_seg(t, 4.55, 4.78))
    breath = 0.5 - 0.5 * math.cos(2 * math.pi * (t - 4.55) / 0.55)
    zc = 0.11 + 0.005 * rise + 0.0015 * breath - 0.006 * math.exp(-((t - 4.6) / 0.05) ** 2)
    pitch = math.radians(-1 + 4 * rise)
    look = _sm(_seg(t, 4.74, 4.93)) * (1 - _sm(_seg(t, 5.35, 5.43)))
    # overshoot on the turn
    look *= 1 + 0.08 * math.sin(math.pi * _seg(t, 4.86, 5.02))
    ears = _lerp(0.2, -0.15, _sm(_seg(t, 4.55, 4.75)))
    f = _sit_feet(xy, psi)
    return dict(center=Vector((xy[0], xy[1], zc + FLOOR_Z)), psi=psi, pitch=pitch, roll=0.0, flex=0.1 - 0.15 * rise,
                stretch=1.0, ears=ears, feet=f, look=look, head_pitch=math.radians(-6 * rise), tail=0.3,
                twitch=math.sin(2 * math.pi * t * 7.0) * _seg(t, 4.95, 5.3) * (1 - _seg(t, 5.25, 5.3)),
                swivel=math.sin(math.pi * _seg(t, 5.0, 5.28)), breath=breath)


T_CROUCH, T_TAKEOFF = 5.35, 5.47
PSI_SIT = 0.08


def _leap_state(t):
    xy0, psi, _ = _path(_path_len())
    psi = PSI_SIT
    sit = _sit_state(min(t, 5.43))
    if t < T_TAKEOFF:
        c = _sm(_seg(t, T_CROUCH, T_TAKEOFF))
        st = sit
        st['center'] = st['center'] + Vector((0, 0, -0.03 * c))
        st['pitch'] = st['pitch'] * (1 - c) + math.radians(6) * c
        st['flex'] = 0.1 + 0.5 * c
        st['ears'] = _lerp(st['ears'], 0.6, c)
        return st
    u = _seg(t, T_TAKEOFF, T_GONE)
    # path from (xy0) to (0, 0.4) passing y=0 with centre z = 0.37 + (stretched body)
    y0, y1 = xy0[1], 0.40
    ue = u ** 0.85
    y = _lerp(y0, y1, ue)
    x = _lerp(xy0[0], 0.0, min(1.0, ue / 0.58))
    # quadratic through (0, 0.09) (us, 0.385) (1, 0.30) in terms of y-progress
    us = (0 - y0) / (y1 - y0)
    zs = [0.10, 0.385, 0.31]
    # solve z = a + b s + c s^2
    a_ = zs[0]
    Mx = np.array([[us, us * us], [1, 1]])
    bc = np.linalg.solve(Mx, np.array([zs[1] - a_, zs[2] - a_]))
    sp = (y - y0) / (y1 - y0)
    zc = a_ + bc[0] * sp + bc[1] * sp * sp
    dz = bc[0] + 2 * bc[1] * sp
    pitch = math.atan2(dz, (y1 - y0)) * 0.9
    pitch = max(min(pitch, math.radians(35)), math.radians(-20))
    # near the hole force level
    lev = math.exp(-((y - 0.03) / 0.18) ** 2)
    pitch *= 1 - lev
    center = Vector((x, y, zc + FLOOR_Z))
    M = _body_matrix(center, _lerp(PSI_SIT, 0.0, _sm(u / 0.5)), pitch)
    push = 1 - _sm(_seg(t, T_TAKEOFF, T_TAKEOFF + 0.07))
    f = {}
    if push > 0.01:
        G = _ground_frame(xy0, psi)
        for s in 'LR':
            f['toe.' + s] = G @ _foot_local('toe', s)
            f['heel.' + s] = (G @ _foot_local('heel', s)).lerp(M @ Vector((0.05 * (1 if s == 'R' else -1), -0.20, 0.07)), 1 - push)
    else:
        for s in 'LR':
            sx = 1 if s == 'R' else -1
            f['heel.' + s] = M @ Vector((0.05 * sx, -0.20, 0.075))
            f['toe.' + s] = M @ Vector((0.045 * sx, -0.30, 0.07))
    for s in 'LR':
        sx = 1 if s == 'R' else -1
        f['wrist.' + s] = M @ Vector((0.027 * sx, 0.15, 0.075))
        f['ptoe.' + s] = M @ Vector((0.026 * sx, 0.17, 0.07))
    return dict(center=center, psi=_lerp(PSI_SIT, 0.0, _sm(u / 0.5)), pitch=pitch, roll=0.0, flex=-0.6, stretch=1.16, ears=1.0, feet=f,
                head_pitch=0.35, neck_pitch=-0.5, tail=0.9)


def pose(handle, t):
    h = handle
    vis = T_ENTER <= t < T_GONE
    _set_visible(h, vis)
    arm = h['arm']
    if not vis:
        arm.matrix_world = Matrix.Translation((5.0, 5.0, -5.0))
        tt = 4.6
    else:
        tt = t
    if tt < 4.55:
        st = _hop_state(tt)
    elif tt < T_CROUCH:
        st = _sit_state(tt)
    else:
        st = _leap_state(tt)
    M = _body_matrix(st['center'], st['psi'], st['pitch'], st['roll'])
    if vis:
        arm.matrix_world = M
    else:
        M = arm.matrix_world.copy()
        # keep targets consistent when hidden: rest relative
        st['feet'] = {k: M @ (v - Vector((0, 0, 0))) for k, v in _sit_feet(Vector((0, 0)), 0.0).items()}
    for k, v in st['feet'].items():
        h['tg'][k].location = v

    acc, sc = {}, {}
    X, Z, Yax = Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, 1, 0))
    flex = st['flex']
    # spine: + flex arches (nose down / hips tucked)
    acc['hips'] = Quaternion(X, -0.25 * flex)
    acc['spine'] = Quaternion(X, -0.25 * flex)
    sc['spine'] = (1, st['stretch'], 1)
    sc['hips'] = (1, 1 + (st['stretch'] - 1) * 0.6, 1)
    look = st.get('look', 0.0)
    acc['spine'] = acc['spine'] @ Quaternion(Z, 0.35 * look)
    acc['neck'] = Quaternion(Z, 0.65 * look) @ Quaternion(X, 0.15 * flex + 0.25 * st['head_pitch'] + st.get('neck_pitch', 0.0))
    acc['head'] = Quaternion(Z, 0.62 * look) @ Quaternion(X, 0.75 * st['head_pitch']) @ Quaternion(Yax, -0.12 * look)
    # ears: + back
    eb = st['ears']
    sw = st.get('swivel', 0.0)
    for s, sx in (('L', -1), ('R', 1)):
        swiv = Quaternion(Z, (0.35 * sw * (1 if s == 'L' else 0.4)) * sx)
        acc['ear1.' + s] = swiv @ Quaternion(X, 0.95 * eb) @ Quaternion(Yax, 0.15 * sx * eb)
        acc['ear2.' + s] = Quaternion(X, 0.35 * eb)
    acc['tail'] = Quaternion(X, 0.25 * st['tail'])
    if 'twitch' in st:
        sc['head'] = (1, 1 + 0.01 * st['twitch'], 1)
    _apply_rots(h, acc, sc)
    bpy.context.view_layer.update()
