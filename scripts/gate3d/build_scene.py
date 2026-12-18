"""Build the gate scene from scratch (deterministic).  build(state='idle'|'lit', fire_frame=N)
World: wall = XZ plane (y=0) facing -Y, floor z=0, camera at y=-CAM_DIST looking +Y.
"""
import sys, os, math, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector
from common import *

P = lambda *a: os.path.join(*a)


def tex_path(set_id, kind):
    g = glob.glob(P(ASSETS, set_id, f'{set_id}_{kind}_2k.*'))
    return g[0]


class NB:
    """tiny node-building helper"""
    def __init__(self, mat):
        mat.use_nodes = True
        self.nt = mat.node_tree; self.n = self.nt.nodes; self.l = self.nt.links
        self.n.clear(); self.x = 0

    def node(self, t, **kw):
        nd = self.n.new(t)
        for k, v in kw.items():
            if k.startswith('in_'):
                nd.inputs[k[3:].replace('__', ' ')].default_value = v
            else:
                setattr(nd, k, v)
        return nd

    def link(self, a, b):
        self.l.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        m = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                m.inputs[i].default_value = v
            else:
                self.link(v, m.inputs[i])
        return m.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        m = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
            if isinstance(v, (int, float)):
                sock.default_value = v
            elif isinstance(v, tuple):
                sock.default_value = v
            else:
                self.link(v, sock)
        return m.outputs[2]

    def img(self, path, vec, cs='Non-Color', ext='REPEAT', interp='Linear'):
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = cs
        t = self.node('ShaderNodeTexImage', image=im, extension=ext, interpolation=interp)
        self.link(vec, t.inputs[0])
        return t

    def noise(self, vec, scale, detail=4, rough=0.55, dim='3D'):
        t = self.node('ShaderNodeTexNoise', noise_dimensions=dim)
        t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = detail; t.inputs['Roughness'].default_value = rough
        self.link(vec, t.inputs['Vector'])
        return t

    def ramp(self, fac, stops):
        r = self.node('ShaderNodeValToRGB')
        el = r.color_ramp.elements
        while len(el) > 2:
            el.remove(el[-1])
        for i, (p, c) in enumerate(stops):
            e = el[i] if i < 2 else el.new(p)
            e.position = p; e.color = c if len(c) == 4 else (*c, 1)
        self.link(fac, r.inputs[0])
        return r

    def combine(self, x, y, z=0.0):
        c = self.node('ShaderNodeCombineXYZ')
        for i, v in enumerate((x, y, z)):
            if isinstance(v, (int, float)):
                c.inputs[i].default_value = v
            else:
                self.link(v, c.inputs[i])
        return c.outputs[0]


def smoothstep(nb, e0, e1, x):
    m = nb.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    for i, e in ((1, e0), (2, e1)):
        if isinstance(e, (int, float)):
            m.inputs[i].default_value = e
        else:
            nb.link(e, m.inputs[i])
    nb.link(x, m.inputs[0])
    return m.outputs[0]


# ------------------------------------------------------------------ scene

def setup_render(sc, res=400, samples=64):
    sc.render.engine = 'CYCLES'
    cy = sc.cycles
    cy.device = 'CPU'
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.015
    cy.use_denoising = True
    cy.denoiser = 'OPENIMAGEDENOISE'
    cy.max_bounces = 8; cy.diffuse_bounces = 3; cy.glossy_bounces = 4; cy.transmission_bounces = 6
    cy.volume_bounces = 0; cy.transparent_max_bounces = 16
    cy.volume_step_rate = 1.0
    cy.dicing_rate = 1.0
    cy.blur_glossy = 0.6
    cy.sample_clamp_indirect = 8.0
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = 0.0
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 2


def add_camera(sc):
    cam = bpy.data.cameras.new('Cam')
    cam.lens = FOCAL; cam.sensor_width = SENSOR; cam.sensor_fit = 'HORIZONTAL'
    cam.clip_start = 0.05; cam.clip_end = 50
    o = bpy.data.objects.new('Cam', cam)
    o.location = (0, -CAM_DIST, CAM_HEIGHT)
    o.rotation_euler = (math.radians(90), 0, 0)
    sc.collection.objects.link(o); sc.camera = o
    return o


def grid_plane(name, sx, sz, loc, rot):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name
    o.scale = (sx, sz, 1)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return o


def adaptive(o, levels=7):
    m = o.modifiers.new('Subd', 'SUBSURF')
    m.subdivision_type = 'SIMPLE'
    m.use_adaptive_subdivision = True
    m.levels = levels; m.render_levels = levels
    return m


def build_wall(sc, state):
    """Wall = the photo-scanned medieval_blocks_03 maps used as they are (albedo sRGB, nor_gl normal map
    at strength 1, rough map, AO multiplied into the albedo). True displacement ONLY for the carved paw.
    state 'door': the wall gets the jagged door hole (thick broken rim) and the door is built from shards."""
    o = grid_plane('Wall', WALL_X[1] - WALL_X[0], WALL_Z[1] - WALL_Z[0],
                   ((WALL_X[0] + WALL_X[1]) / 2, 0, (WALL_Z[0] + WALL_Z[1]) / 2), (math.radians(-90), 0, 0))
    if o.data.polygons[0].normal.y > 0:
        o.rotation_euler = (math.radians(180), 0, 0); bpy.ops.object.transform_apply(rotation=True)
    adaptive(o)
    o.data.materials.append(wall_material(cut=(state == 'door')))
    return o


def wall_material(cut=False):
    """object coordinates == world coordinates (wall/shard origins at the world origin at rest).
    cut=True (round 5): same material + the VM hole cut out with an alpha mask (cache/vm_hole_mask.png)"""
    name = 'WallMatHole' if cut else 'WallMat'
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.displacement_method = 'BOTH'
    nb = NB(mat)
    tc = nb.node('ShaderNodeTexCoord')
    sep = nb.node('ShaderNodeSeparateXYZ'); nb.link(tc.outputs['Object'], sep.inputs[0])
    wx, wz = sep.outputs[0], sep.outputs[2]
    # tile UV in metres / 2.0 m; offset chosen so the paw sits on a block course, not on a joint grid corner
    uv = nb.combine(nb.math('ADD', nb.math('DIVIDE', wx, WALL_TILE), 0.31), nb.math('ADD', nb.math('DIVIDE', wz, WALL_TILE), 0.12))
    sid = 'medieval_blocks_03'
    diff = nb.img(tex_path(sid, 'diff'), uv, 'sRGB')
    rough = nb.img(tex_path(sid, 'rough'), uv)
    nor = nb.img(tex_path(sid, 'nor_gl'), uv)
    ao = nb.img(tex_path(sid, 'ao'), uv)
    # paw square UV
    pu = nb.math('ADD', nb.math('DIVIDE', nb.math('SUBTRACT', wx, PAW_CX), PAW_SIZE), 0.5)
    pv = nb.math('ADD', nb.math('DIVIDE', nb.math('SUBTRACT', wz, PAW_CZ), PAW_SIZE), 0.5)
    puv = nb.combine(pu, pv)
    pad = nb.img(P(CACHE, 'paw_pad_depth.png'), puv, ext='CLIP').outputs[0]
    toe = nb.img(P(CACHE, 'paw_toe_depth.png'), puv, ext='CLIP').outputs[0]
    wpos = nb.combine(wx, 0.0, wz)
    n_big = nb.noise(wpos, 0.6, 2, 0.5).outputs[0]
    n_fine = nb.noise(wpos, 60.0, 3, 0.6).outputs[0]
    # worn, slightly irregular bevel: jitter the carve profile with fine noise near its edge
    pad_j = nb.math('ADD', pad, nb.math('MULTIPLY', nb.math('SUBTRACT', n_fine, 0.5), nb.math('MULTIPLY', smoothstep(nb, 0.0, 0.25, pad), 0.22)), clamp=True)
    pad_j = nb.math('MULTIPLY', pad_j, smoothstep(nb, 0.02, 0.12, pad))
    pad_bottom = smoothstep(nb, 0.78, 0.97, pad_j)
    pad_side = nb.math('MULTIPLY', smoothstep(nb, 0.08, 0.5, pad_j), nb.math('SUBTRACT', 1.0, pad_bottom))
    corner = nb.math('MULTIPLY', smoothstep(nb, 0.55, 0.85, pad_j), smoothstep(nb, 1.0, 0.85, pad_j))   # inner corner wall/floor
    # --- albedo: the scan, untouched, x AO
    col = nb.mix(1.0, diff.outputs[0], ao.outputs[0], 'MULTIPLY')
    # gentle large-scale damp toward the floor + very soft large grime to break tile repetition
    damp = nb.math('MULTIPLY', smoothstep(nb, 0.45, 0.0, nb.math('ADD', wz, nb.math('MULTIPLY', nb.math('SUBTRACT', n_big, 0.5), 0.3))), 0.35)
    col = nb.mix(damp, col, (0.55, 0.53, 0.5, 1), 'MULTIPLY')
    col = nb.mix(nb.math('MULTIPLY', smoothstep(nb, 0.35, 0.7, n_big), 0.18), col, (0.75, 0.73, 0.7, 1), 'MULTIPLY')
    # carving: freshly cut channel floor a touch lighter; contact darkening in the corners; dust in the toes
    # round 3: the channel floor reads as a paler, finer freshly-cut grey stone (whole M visible as grey)
    inlay = nb.mix(nb.math('MULTIPLY', smoothstep(nb, 0.3, 0.7, n_fine), 0.25), (0.40, 0.39, 0.375, 1), (0.31, 0.30, 0.29, 1))
    col = nb.mix(nb.math('MULTIPLY', pad_bottom, CHANNEL_PALE), col, inlay)
    col = nb.mix(nb.math('MULTIPLY', pad_side, 0.35), col, (0.42, 0.41, 0.40, 1))
    col = nb.mix(nb.math('ADD', nb.math('MULTIPLY', corner, 0.45), nb.math('MULTIPLY', pad_side, 0.15)), col, (0.45, 0.43, 0.41, 1), 'MULTIPLY')
    col = nb.mix(nb.math('MULTIPLY', smoothstep(nb, 0.05, 0.6, toe), 0.55), col, (0.45, 0.43, 0.41, 1), 'MULTIPLY')
    # roughness from the scan; cut floor slightly smoother, damp slightly glossier
    r = nb.math('ADD', rough.outputs[0], nb.math('ADD', nb.math('MULTIPLY', pad_bottom, -0.15), nb.math('MULTIPLY', damp, -0.4)), clamp=True)
    nm = nb.node('ShaderNodeNormalMap'); nb.link(nor.outputs[0], nm.inputs['Color'])
    nb.link(nb.math('SUBTRACT', WALL_NORMAL_STRENGTH, nb.math('MULTIPLY', nb.math('MAXIMUM', nb.math('MULTIPLY', pad_bottom, 2.2), smoothstep(nb, 0.3, 0.8, toe)), 0.35)), nm.inputs['Strength'])
    bsdf = nb.node('ShaderNodeBsdfPrincipled')
    nb.link(col, bsdf.inputs['Base Color']); nb.link(r, bsdf.inputs['Roughness']); nb.link(nm.outputs[0], bsdf.inputs['Normal'])
    bsdf.inputs['Specular IOR Level'].default_value = 0.4
    out = nb.node('ShaderNodeOutputMaterial')
    if cut:
        hm = nb.img(P(CACHE, 'vm_hole_mask.png'), puv, ext='CLIP', interp='Cubic').outputs[0]
        tr = nb.node('ShaderNodeBsdfTransparent'); mxs = nb.node('ShaderNodeMixShader')
        nb.link(smoothstep(nb, 0.45, 0.55, hm), mxs.inputs[0]); nb.link(bsdf.outputs[0], mxs.inputs[1]); nb.link(tr.outputs[0], mxs.inputs[2])   # hm=1 -> transparent
        nb.link(mxs.outputs[0], out.inputs['Surface'])
    else:
        nb.link(bsdf.outputs[0], out.inputs['Surface'])
    # displacement: paw only (metres, negative = into the wall)
    grain = nb.math('MULTIPLY', nb.math('SUBTRACT', n_fine, 0.5), 0.0015)
    h = nb.math('MULTIPLY', pad_j, -PAD_DEPTH)
    h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', toe, TOE_DEPTH))
    h = nb.math('ADD', h, nb.math('MULTIPLY', grain, smoothstep(nb, 0.05, 0.4, nb.math('ADD', pad, toe))))
    disp = nb.node('ShaderNodeDisplacement'); disp.inputs['Midlevel'].default_value = 0.0; disp.inputs['Scale'].default_value = 1.0
    nb.link(h, disp.inputs['Height']); nb.link(disp.outputs[0], out.inputs['Displacement'])
    return mat


def floor_water_level():
    from PIL import Image
    d = np.asarray(Image.open(tex_path('cobblestone_floor_08', 'disp')).convert('L'), np.float32) / 255
    return float((np.percentile(d, WATER_PCT) - 0.5) * FLOOR_DISP)


def build_floor(sc):
    o = grid_plane('Floor', 4.0, 3.2, (0, -1.55, 0), (0, 0, 0))
    adaptive(o)
    mat = bpy.data.materials.new('FloorMat'); o.data.materials.append(mat)
    mat.displacement_method = 'DISPLACEMENT'
    nb = NB(mat)
    tc = nb.node('ShaderNodeTexCoord')
    sep = nb.node('ShaderNodeSeparateXYZ'); nb.link(tc.outputs['Object'], sep.inputs[0])
    uv = nb.combine(nb.math('DIVIDE', sep.outputs[0], FLOOR_TILE), nb.math('DIVIDE', sep.outputs[1], FLOOR_TILE))
    sid = 'cobblestone_floor_08'
    diff = nb.img(tex_path(sid, 'diff'), uv, 'sRGB'); rough = nb.img(tex_path(sid, 'rough'), uv)
    nor = nb.img(tex_path(sid, 'nor_gl'), uv); dsp = nb.img(tex_path(sid, 'disp'), uv)
    wl = floor_water_level()
    hgt = nb.math('MULTIPLY', nb.math('SUBTRACT', dsp.outputs[0], 0.5), FLOOR_DISP)
    wpos = nb.combine(sep.outputs[0], sep.outputs[1], 0.0)
    n_big = nb.noise(wpos, 0.7, 3).outputs[0]
    soak = smoothstep(nb, wl + 0.010, wl - 0.002, hgt)
    soak = nb.math('MAXIMUM', soak, nb.math('MULTIPLY', smoothstep(nb, 0.45, 0.6, n_big), 0.6))
    hsv = nb.node('ShaderNodeHueSaturation'); hsv.inputs['Saturation'].default_value = 0.85; hsv.inputs['Value'].default_value = 0.40
    nb.link(diff.outputs[0], hsv.inputs['Color'])
    col = nb.mix(nb.math('MULTIPLY', soak, 0.65), hsv.outputs[0], (0.3, 0.3, 0.3, 1), 'MULTIPLY')
    r = nb.math('MULTIPLY', rough.outputs[0], nb.math('SUBTRACT', 1.0, nb.math('MULTIPLY', soak, 0.7)))
    nm = nb.node('ShaderNodeNormalMap'); nb.link(nor.outputs[0], nm.inputs['Color'])
    bsdf = nb.node('ShaderNodeBsdfPrincipled')
    nb.link(col, bsdf.inputs['Base Color']); nb.link(r, bsdf.inputs['Roughness']); nb.link(nm.outputs[0], bsdf.inputs['Normal'])
    out = nb.node('ShaderNodeOutputMaterial'); nb.link(bsdf.outputs[0], out.inputs['Surface'])
    disp = nb.node('ShaderNodeDisplacement'); disp.inputs['Midlevel'].default_value = 0.0; disp.inputs['Scale'].default_value = 1.0
    nb.link(hgt, disp.inputs['Height']); nb.link(disp.outputs[0], out.inputs['Displacement'])
    # --- water surface (flat sheet, mirror-like with faint micro ripple)
    w = grid_plane('Water', 4.0, 3.2, (0, -1.55, wl), (0, 0, 0))
    wm = bpy.data.materials.new('WaterMat'); w.data.materials.append(wm)
    nb = NB(wm)
    tc = nb.node('ShaderNodeTexCoord')
    n1 = nb.noise(tc.outputs['Object'], 9.0, 3, 0.5)
    bump = nb.node('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.03; bump.inputs['Distance'].default_value = 0.004
    nb.link(n1.outputs[0], bump.inputs['Height'])
    b = nb.node('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (0.55, 0.55, 0.5, 1)
    b.inputs['Roughness'].default_value = 0.01
    b.inputs['IOR'].default_value = 1.333
    b.inputs['Transmission Weight'].default_value = 1.0
    nb.link(bump.outputs[0], b.inputs['Normal'])
    out = nb.node('ShaderNodeOutputMaterial'); nb.link(b.outputs[0], out.inputs['Surface'])
    return o, w


def add_lightgroup(vl, name):
    if name not in vl.lightgroups:
        vl.lightgroups.add(name=name)
    return name


def build_lights(sc, state):
    vl = sc.view_layers[0]
    for g in LIGHTGROUPS:
        add_lightgroup(vl, g)
    world = bpy.data.worlds.new('World'); sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (*WORLD_COLOR, 1); bg.inputs['Strength'].default_value = FILL_STRENGTH
    world.lightgroup = 'ambient_moon'
    # moon: soft spot raking across the wall from the upper left at a shallow angle
    L = bpy.data.lights.new('Moon', 'SPOT')
    L.energy = MOON_W; L.color = MOON_COLOR
    L.spot_size = math.radians(80); L.spot_blend = 1.0; L.shadow_soft_size = MOON_SOFT
    o = bpy.data.objects.new('Moon', L); sc.collection.objects.link(o)
    o.location = MOON_LOC
    o.rotation_euler = (Vector(MOON_AIM) - o.location).to_track_quat('-Z', 'Y').to_euler()
    o.lightgroup = 'ambient_moon'
    # weak warm-neutral bounce from the lower right / front so shadows are not dead
    B = bpy.data.lights.new('Bounce', 'AREA'); B.shape = 'DISK'; B.size = 3.0
    B.energy = BOUNCE_W; B.color = BOUNCE_COLOR
    ob = bpy.data.objects.new('Bounce', B); sc.collection.objects.link(ob)
    ob.location = (1.8, -2.6, 0.2)
    ob.rotation_euler = (Vector((0.2, 0, 0.9)) - ob.location).to_track_quat('-Z', 'Y').to_euler()
    ob.visible_glossy = False; ob.visible_camera = False
    ob.lightgroup = 'ambient_moon'
    return world


def build_paw_glow(sc):
    """molten fill of the pad channel: glossy coated liquid surface over a deep emissive body"""
    vl = sc.view_layers[0]
    objs = []
    for part, lin, strength in (('legs', LEGS_GLOW, LEGS_EMIT), ('v', hex_lin(V_COLOR), V_EMIT)):
        y = FILL_LEVEL + (0.0006 if part == 'legs' else 0.0)
        o = grid_plane(f'Paw_{part}', PAW_SIZE, PAW_SIZE, (PAW_CX, y, PAW_CZ), (math.radians(90), 0, 0))
        if o.data.polygons[0].normal.y > 0:
            o.rotation_euler = (math.radians(180), 0, 0); bpy.ops.object.transform_apply(rotation=True)
        mat = bpy.data.materials.new(f'PawGlow_{part}'); o.data.materials.append(mat)
        nb = NB(mat)
        tc = nb.node('ShaderNodeTexCoord')
        sep = nb.node('ShaderNodeSeparateXYZ'); nb.link(tc.outputs['Object'], sep.inputs[0])
        pu = nb.math('ADD', nb.math('DIVIDE', sep.outputs[0], PAW_SIZE), 0.5)
        pv = nb.math('ADD', nb.math('DIVIDE', sep.outputs[2], PAW_SIZE), 0.5)
        puv = nb.combine(pu, pv)
        mask = nb.img(P(CACHE, f'paw_{part}_mask.png'), puv, ext='CLIP').outputs[0]
        core = nb.img(P(CACHE, f'paw_{part}_core.png'), puv, ext='CLIP').outputs[0]
        if part == 'legs':   # the V sits on top where they overlap
            vmask = nb.img(P(CACHE, 'paw_v_mask.png'), puv, ext='CLIP').outputs[0]
            mask = nb.math('MULTIPLY', mask, nb.math('SUBTRACT', 1.0, vmask), clamp=True)
        p3 = nb.combine(sep.outputs[0], 0.0, sep.outputs[2])
        # round 4: FLAT liquid surface (the sheet sits FILL_LEVEL below the face), uniform colour, low self-glow.
        # edge: 1 in the open liquid -> ~0.5 at the stone (2-3 mm) = concave meniscus + thin dark contact line
        edge = nb.img(P(CACHE, 'paw_fill_edge.png'), puv, ext='CLIP').outputs[0]
        rim = smoothstep(nb, 0.95, 0.55, edge)                 # 0 open liquid .. 1 at the wall
        contact = smoothstep(nb, 0.86, 0.55, edge)             # very thin band right at the stone
        # round 5: self-luminous liquid (molten glass / luminous pigment): the colour comes from emission, the body
        # albedo is dark; slightly hotter along the centre line, slow flow streaks + caustic-like mottling,
        # thin dark contact line at the stone; cools (object property 'dim', set per frame) on fallen pieces
        wn = nb.noise(p3, 6.0, 2, 0.5).outputs[0]
        att = nb.node('ShaderNodeAttribute', attribute_type='OBJECT', attribute_name='dim')
        alive = nb.math('SUBTRACT', 1.0, att.outputs['Fac'])
        hot = nb.math('ADD', 0.62, nb.math('MULTIPLY', smoothstep(nb, 0.15, 0.95, core), 0.62))
        # flow streaks: stretched, distorted wave bands along the stroke + voronoi caustic mottling
        sw = nb.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction='DIAGONAL')
        sw.inputs['Scale'].default_value = 7.0; sw.inputs['Distortion'].default_value = 6.0
        sw.inputs['Detail'].default_value = 3.0; sw.inputs['Detail Scale'].default_value = 0.8; nb.link(p3, sw.inputs['Vector'])
        vc = nb.node('ShaderNodeTexVoronoi', feature='SMOOTH_F1'); vc.inputs['Scale'].default_value = 38.0
        vc.inputs['Smoothness'].default_value = 0.6; nb.link(p3, vc.inputs['Vector'])
        streak = nb.math('ADD', nb.math('MULTIPLY', smoothstep(nb, 0.25, 0.85, sw.outputs['Fac']), 0.30),
                         nb.math('MULTIPLY', smoothstep(nb, 0.05, 0.5, vc.outputs['Distance']), 0.22))
        var = nb.math('ADD', 0.72, nb.math('ADD', streak, nb.math('MULTIPLY', wn, 0.12)))
        stren = nb.math('MULTIPLY', nb.math('MULTIPLY', hot, var), nb.math('SUBTRACT', 1.0, nb.math('MULTIPLY', contact, 0.9)))
        stren = nb.math('MULTIPLY', stren, alive)
        if part == 'v':
            bcol = (1.0, 0.115, 0.078)          # #ff6b5c pushed slightly more saturated (AgX desaturates bright reds)
            hcol = (1.0, 0.30, 0.17)            # hotter core shifts a touch toward orange
        else:
            bcol = tuple(0.62 * a_ + 0.38 * b_ for a_, b_ in zip(lin, hex_lin(LEGS_COLOR)))   # pale ice-blue
            hcol = (0.70, 0.86, 1.0)
        base = nb.mix(nb.math('MULTIPLY', contact, 0.8), tuple(c * 0.22 for c in bcol) + (1,), (0.015, 0.012, 0.01, 1))
        bsdf = nb.node('ShaderNodeBsdfPrincipled')
        nb.link(base, bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = 0.06
        bsdf.inputs['Specular IOR Level'].default_value = 0.5
        bsdf.inputs['IOR'].default_value = 1.5
        bsdf.inputs['Coat Weight'].default_value = 0.5; bsdf.inputs['Coat Roughness'].default_value = 0.02
        ecol = nb.mix(nb.math('MULTIPLY', smoothstep(nb, 0.5, 1.0, core), 0.35), (*bcol, 1), (*hcol, 1))
        nb.link(ecol, bsdf.inputs['Emission Color'])
        lp = nb.node('ShaderNodeLightPath')
        gain = nb.math('ADD', FILL5_SPILL_GAIN, nb.math('MULTIPLY', lp.outputs['Is Camera Ray'], 1.0 - FILL5_SPILL_GAIN))
        nb.link(nb.math('MULTIPLY', nb.math('MULTIPLY', stren, FILL5_EMIT_V if part == 'v' else FILL5_EMIT_LEGS), gain), bsdf.inputs['Emission Strength'])
        nb.link(mask, bsdf.inputs['Alpha'])
        # surface: flat + small concave meniscus (rises only in the last ~2 mm) + gentle flow ripples
        bump = nb.node('ShaderNodeBump'); bump.inputs['Strength'].default_value = 1.0; bump.inputs['Distance'].default_value = 0.004
        wv = nb.node('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = 9.0; wv.inputs['Distortion'].default_value = 4.0
        wv.inputs['Detail'].default_value = 1.5; wv.inputs['Detail Scale'].default_value = 1.2; nb.link(p3, wv.inputs['Vector'])
        rip = nb.noise(p3, 30.0, 2, 0.5).outputs[0]
        hgt = nb.math('ADD', nb.math('MULTIPLY', nb.math('POWER', rim, 2.0), 1.0),
                      nb.math('MULTIPLY', nb.math('ADD', nb.math('MULTIPLY', wv.outputs['Fac'], 0.30), nb.math('MULTIPLY', rip, 0.10)), nb.math('SUBTRACT', 1.0, rim)))
        nb.link(hgt, bump.inputs['Height'])
        nb.link(bump.outputs[0], bsdf.inputs['Normal']); nb.link(bump.outputs[0], bsdf.inputs['Coat Normal'])
        out = nb.node('ShaderNodeOutputMaterial'); nb.link(bsdf.outputs[0], out.inputs['Surface'])
        o.lightgroup = f'paw_{part}'
        objs.append(o)
        # hidden spill sheet: same shape, a little in front of the wall, seen only by diffuse rays -> coloured
        # light on the bevels and the stone around the channel (part of the same light group)
        sp = o.copy(); sp.data = o.data.copy(); sc.collection.objects.link(sp); sp.name = f'PawSpill_{part}'
        sp.location.y = SPILL_SHEET_Y - y
        smat = bpy.data.materials.new(f'PawSpill_{part}'); sp.data.materials.clear(); sp.data.materials.append(smat)
        nb2 = NB(smat)
        tc2 = nb2.node('ShaderNodeTexCoord')
        sep2 = nb2.node('ShaderNodeSeparateXYZ'); nb2.link(tc2.outputs['Object'], sep2.inputs[0])
        puv2 = nb2.combine(nb2.math('ADD', nb2.math('DIVIDE', sep2.outputs[0], PAW_SIZE), 0.5), nb2.math('ADD', nb2.math('DIVIDE', sep2.outputs[2], PAW_SIZE), 0.5))
        m2 = nb2.img(P(CACHE, f'paw_{part}_mask.png'), puv2, ext='CLIP').outputs[0]
        em2 = nb2.node('ShaderNodeEmission'); em2.inputs['Color'].default_value = (*lin, 1)
        att2 = nb2.node('ShaderNodeAttribute', attribute_type='OBJECT', attribute_name='dim')
        nb2.link(nb2.math('MULTIPLY', nb2.math('SUBTRACT', 1.0, att2.outputs['Fac']), strength * SPILL_SHEET_GAIN * 0.75), em2.inputs['Strength'])
        tr2 = nb2.node('ShaderNodeBsdfTransparent')
        mx2 = nb2.node('ShaderNodeMixShader'); nb2.link(m2, mx2.inputs[0]); nb2.link(tr2.outputs[0], mx2.inputs[1]); nb2.link(em2.outputs[0], mx2.inputs[2])
        out2 = nb2.node('ShaderNodeOutputMaterial'); nb2.link(mx2.outputs[0], out2.inputs['Surface'])
        sp.visible_camera = False; sp.visible_glossy = False; sp.visible_transmission = False; sp.visible_shadow = False
        sp.lightgroup = f'paw_{part}'
    # glossy-only soft window behind the camera, light-linked to the fill: real reflections on the liquid surface
    coll = bpy.data.collections.new('PawFill'); sc.collection.children.link(coll)
    for o in objs:
        coll.objects.link(o)
    # round 4: the hidden spill sheets light the stone, NOT the liquid itself (they made it a flat bright paint)
    ex = bpy.data.collections.new('PawFillExcl')
    for o in objs:
        ex.objects.link(o)
    for sp in [o for o in sc.objects if o.name.startswith('PawSpill_')]:
        sp.light_linking.receiver_collection = ex
    for item in ex.collection_objects:
        item.light_linking.link_state = 'EXCLUDE'
    R = bpy.data.lights.new('FillReflect', 'AREA'); R.shape = 'RECTANGLE'; R.size = 0.9; R.size_y = 0.35
    R.energy = REFL_W; R.color = (0.75, 0.82, 1.0)
    ro = bpy.data.objects.new('FillReflect', R); sc.collection.objects.link(ro)
    ro.location = (-0.9, -4.5, 1.6)
    ro.rotation_euler = (Vector((0, 0, PAW_CZ)) - ro.location).to_track_quat('-Z', 'Y').to_euler()
    ro.visible_camera = False; ro.visible_diffuse = False
    ro.light_linking.receiver_collection = coll
    ro.lightgroup = 'ambient_moon'
    return objs


def build_flame_lights(sc):
    """Fire is composited later from footage; here each flame is represented only by its light:
    a warm soft sphere ~12 cm in front of the wall and ~15 cm above the toe, invisible to camera/glossy."""
    lights = []
    for i, (tx, tz) in enumerate(TOE_WORLD):
        Ld = bpy.data.lights.new(f'Flame{i}', 'POINT')
        Ld.energy = FLAME_LIGHT_W
        Ld.shadow_soft_size = FLAME_LIGHT_RADIUS
        Ld.use_temperature = True; Ld.temperature = FLAME_LIGHT_K
        lo_ = bpy.data.objects.new(f'Flame{i}', Ld); sc.collection.objects.link(lo_)
        lo_.location = (tx, -FLAME_FRONT, tz + FLAME_UP)
        lo_.visible_glossy = False; lo_.visible_camera = False
        lo_.lightgroup = f'flame_{i}'
        lights.append(lo_)
        # round 3: glossy-only twin, light-linked to the liquid fill -> real specular flame highlights on it
        coll = bpy.data.collections.get('PawFill')
        if coll is not None:
            Lg = bpy.data.lights.new(f'FlameSpec{i}', 'POINT'); Lg.energy = FLAME_SPEC_W
            Lg.shadow_soft_size = 0.05; Lg.use_temperature = True; Lg.temperature = FLAME_LIGHT_K
            go = bpy.data.objects.new(f'FlameSpec{i}', Lg); sc.collection.objects.link(go)
            go.location = lo_.location
            go.visible_diffuse = False; go.visible_camera = False
            go.light_linking.receiver_collection = coll
            go.lightgroup = f'flame_{i}'

    return lights


# ------------------------------------------------------------------ round 3: door
def broken_material():
    """round 4: fracture/bed faces of the ashlar blocks and of the hole rim: rough dressed stone (the scan albedo
    box-projected, darker, desaturated) with patchy pale lime-mortar remnants. NOT emissive. Bump only (memory)."""
    if 'BrokenMat' in bpy.data.materials:
        return bpy.data.materials['BrokenMat']
    mat = bpy.data.materials.new('BrokenMat'); mat.displacement_method = 'BUMP'
    nb = NB(mat)
    tc = nb.node('ShaderNodeTexCoord')
    vec = nb.node('ShaderNodeVectorMath', operation='SCALE'); vec.inputs['Scale'].default_value = 1.0 / WALL_TILE
    nb.link(tc.outputs['Object'], vec.inputs[0])
    im = bpy.data.images.load(tex_path('medieval_blocks_03', 'diff'), check_existing=True)
    t = nb.node('ShaderNodeTexImage', image=im, projection='BOX', projection_blend=0.3)
    nb.link(vec.outputs[0], t.inputs[0])
    hsv = nb.node('ShaderNodeHueSaturation'); hsv.inputs['Saturation'].default_value = 0.7; hsv.inputs['Value'].default_value = 0.8
    nb.link(t.outputs[0], hsv.inputs['Color'])
    n1 = nb.noise(tc.outputs['Object'], 22.0, 6, 0.65).outputs[0]
    n2 = nb.noise(tc.outputs['Object'], 7.0, 4, 0.6).outputs[0]
    vor = nb.node('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 45.0; nb.link(tc.outputs['Object'], vor.inputs['Vector'])
    col = nb.mix(nb.math('MULTIPLY', smoothstep(nb, 0.3, 0.7, n1), 0.35), hsv.outputs[0], (0.33, 0.32, 0.30, 1), 'MULTIPLY')
    # mortar remnants: pale, fine, patchy (crusts left on the bed/joint faces)
    mort = nb.math('MULTIPLY', smoothstep(nb, 0.52, 0.62, n2), smoothstep(nb, 0.35, 0.6, n1))
    mcol = nb.mix(nb.math('MULTIPLY', n1, 0.5), (0.50, 0.48, 0.44, 1), (0.36, 0.35, 0.33, 1))
    col = nb.mix(mort, col, mcol)
    bsdf = nb.node('ShaderNodeBsdfPrincipled')
    nb.link(col, bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = 0.9
    bsdf.inputs['Specular IOR Level'].default_value = 0.3
    rock = nb.math('ADD', nb.math('MULTIPLY', n1, 0.7), nb.math('MULTIPLY', vor.outputs['Distance'], 0.5))
    rock = nb.math('ADD', rock, nb.math('MULTIPLY', mort, 0.25))
    bump = nb.node('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.9; bump.inputs['Distance'].default_value = 0.006
    nb.link(rock, bump.inputs['Height']); nb.link(bump.outputs[0], bsdf.inputs['Normal'])
    out = nb.node('ShaderNodeOutputMaterial'); nb.link(bsdf.outputs[0], out.inputs['Surface'])
    return mat


def mortar_material(name, seed, horizontal):
    """mortar strip that plugs a joint: pale lime mortar with holes where it has failed. The failure value
    (0 = intact .. 1 = gone) lives in the Value node 'fail' (set per frame by door_pose)."""
    mat = bpy.data.materials.new(name)
    nb = NB(mat)
    tc = nb.node('ShaderNodeTexCoord')
    sep = nb.node('ShaderNodeSeparateXYZ'); nb.link(tc.outputs['Object'], sep.inputs[0])
    along = sep.outputs[0] if horizontal else sep.outputs[2]
    across = sep.outputs[2] if horizontal else sep.outputs[0]
    p = nb.combine(nb.math('ADD', along, seed * 17.0), nb.math('MULTIPLY', across, 0.35), 0.0)
    n = nb.noise(p, 9.0, 5, 0.62)          # ~10 cm blades, ragged
    n2 = nb.noise(p, 55.0, 3, 0.6)          # crumbly edges
    fail = nb.node('ShaderNodeValue'); fail.name = 'fail'; fail.outputs[0].default_value = 0.0
    h = nb.math('ADD', nb.math('MULTIPLY', n.outputs[0], 0.8), nb.math('MULTIPLY', n2.outputs[0], 0.2))
    # open where h < threshold(fail); partially open band -> uneven brightness (mortar still partly blocks)
    thr = nb.math('ADD', -0.12, nb.math('MULTIPLY', fail.outputs[0], 0.72))
    opn = smoothstep(nb, nb.math('ADD', thr, 0.05), nb.math('SUBTRACT', thr, 0.02), h)
    opn = nb.math('MAXIMUM', opn, smoothstep(nb, 0.93, 1.0, fail.outputs[0]))
    tr = nb.node('ShaderNodeBsdfTransparent')
    df = nb.node('ShaderNodeBsdfDiffuse'); df.inputs['Color'].default_value = (0.52, 0.50, 0.46, 1)
    mx = nb.node('ShaderNodeMixShader'); nb.link(opn, mx.inputs[0]); nb.link(df.outputs[0], mx.inputs[1]); nb.link(tr.outputs[0], mx.inputs[2])
    out = nb.node('ShaderNodeOutputMaterial'); nb.link(mx.outputs[0], out.inputs['Surface'])
    return mat


def _mesh_obj(name, verts, faces, mats, mat_idx, sc):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', mat_idx)
    me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    return o


def _tess(poly_list):
    from mathutils.geometry import tessellate_polygon
    return tessellate_polygon([[Vector((x, z, 0)) for x, z in p] for p in poly_list])


def _front_tris(flat, tris, verts_xz, y):
    """triangles with normals facing -Y"""
    out = []
    for a, b, c in tris:
        pa, pb, pc = (np.array([verts_xz[i][0], y, verts_xz[i][1]]) for i in (a, b, c))
        n = np.cross(pb - pa, pc - pa)
        out.append((a, b, c) if n[1] < 0 else (a, c, b))
    return out


def block_mesh(name, rect, T, seed, gap=0.001, bevel=0.003, world_origin=True, taper=0.025):
    """an ashlar block: box (rect shrunk by gap) x depth T, gridded, bevelled (rounded arrises), then chipped:
    side/back/bevel vertices displaced by noise + a few chip 'bites' along the arrises; front-face vertices only
    move IN PLANE near the edge (the front keeps the exact wall mapping). Mesh in world coords (origin = world
    origin) if world_origin, else centred at the block centre (rigid-body sim)."""
    import bmesh
    from mathutils import noise as mnoise
    x0, z0, x1, z1 = rect
    x0 += gap; x1 -= gap; z1 -= gap; z0 += gap if z0 > 0.01 else 0.0
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    w, h = x1 - x0, z1 - z0
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((cx + v.co.x * w, T / 2 + v.co.y * T, cz + v.co.z * h))
    # grid: cut each edge into ~3 cm pieces (different counts per axis)
    for axis, L in ((0, w), (1, T), (2, h)):
        n = max(1, int(round(L / 0.03)) - 1)
        es = [e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co)[axis]) > 1e-6 and
              abs((e.verts[0].co - e.verts[1].co).length - abs((e.verts[0].co - e.verts[1].co)[axis])) < 1e-6]
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=n, use_grid_fill=True)
    bm.normal_update()
    sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.5]
    bmesh.ops.bevel(bm, geom=sharp + list({v for e in sharp for v in e.verts}), offset=bevel, segments=2,
                    profile=0.5, affect='EDGES', clamp_overlap=True)
    bm.normal_update()
    rng = np.random.default_rng(int(seed * 1e6) % 2 ** 31)
    # chip bites on the arrises (more on the back/sides, a couple on the front edge)
    chips = []
    for _ in range(9):
        e = rng.integers(0, 12)
        u = rng.uniform(0.05, 0.95)
        ex = [((x0, x1), 'x'), ((z0, z1), 'z'), ((0, T), 'y')][e // 4]
        a, b = (e % 4) // 2, e % 2
        if ex[1] == 'x':
            p = Vector((x0 + u * w, (0, T)[a], (z0, z1)[b]))
        elif ex[1] == 'z':
            p = Vector(((x0, x1)[a], (0, T)[b], z0 + u * h))
        else:
            p = Vector(((x0, x1)[a], u * T, (z0, z1)[b]))
        chips.append((p, rng.uniform(0.012, 0.03), rng.uniform(0.25, 0.5)))
    o3 = Vector((seed * 31.0, seed * 17.0, seed * 7.0))
    for v in bm.verts:
        p = v.co.copy()
        front = p.y < 1e-5
        dn = 0.0
        for c, r, s in chips:
            d = (p - c).length
            if d < r:
                dn += (r - d) * s
        nz = mnoise.noise(p * 28.0 + o3) * 0.0028 + mnoise.noise(p * 90.0 + o3) * 0.0010
        if front:
            # in-plane: nibble the front outline near the edge only
            ex = min(p.x - x0, x1 - p.x, p.z - z0, z1 - p.z)
            if ex < 0.02:
                dx = Vector((cx - p.x, 0, cz - p.z)); dx.normalize()
                v.co += dx * (max(0.0, nz) * 0.6 + dn * 0.25) * (1 - ex / 0.02)
        else:
            v.co -= v.normal * (dn + abs(nz) + 0.0008)
    # tapered back: the face is tight, the joint opens behind (hollow-bedded ashlar) -> leak light is visible
    tp = taper
    for v in bm.verts:
        k = max(0.0, v.co.y) / T * tp
        v.co.x = cx + (v.co.x - cx) * (1 - k / (w / 2))
        if v.co.z > cz or z0 > 0.01:
            v.co.z = cz + (v.co.z - cz) * (1 - k / (h / 2))
    mi = []
    for f in bm.faces:
        c = f.calc_center_median()
        f.material_index = 0 if (f.normal.y < -0.95 and c.y < 1e-4) else 1
        f.smooth = f.material_index == 1
    me = bpy.data.meshes.new(name)
    if not world_origin:
        for v in bm.verts:
            v.co -= Vector((cx, T / 2, cz))
    bm.to_mesh(me); bm.free()
    return me


def build_door(sc, t, motion_blur=False):
    import door
    blocks = door.door_blocks(); outline = door.door_outline(); joints = door.door_joints()
    st = door.door_state(t)
    wm = wall_material(); bm_ = broken_material()
    T = DOOR_THICK
    # ---- wall with the stepped hole + rim (visible block depth along the edge)
    rect = [(WALL_X[0], WALL_Z[0]), (WALL_X[1], WALL_Z[0]), (WALL_X[1], WALL_Z[1]), (WALL_X[0], WALL_Z[1])]
    ol = list(outline)
    allxz = rect + ol
    tris = _tess([rect, ol])
    faces = _front_tris(None, tris, allxz, 0.0)
    verts = [(x, 0.0, z) for x, z in allxz]
    mi = [0] * len(faces)
    n0 = len(verts); verts += [(x, T, z) for x, z in door.outline_back()]
    no = len(ol); cen = np.mean(np.asarray(ol), 0)
    for k in range(no):
        a, b = 4 + k, 4 + (k + 1) % no
        q = (a, b, n0 + (k + 1) % no, n0 + k)
        pa = np.array(verts[a]); pb = np.array(verts[b]); pc = np.array(verts[q[2]])
        nrm = np.cross(pb - pa, pc - pa); mid = (pa + pb) / 2
        # rim normal points into the hole: test against a point just inside the polygon edge
        e = pb - pa; inward = np.array([-e[2], 0, e[0]])
        if np.dot(nrm, inward) * (1 if door._area(ol) > 0 else -1) < 0:
            q = q[::-1]
        faces.append(q); mi.append(1)
    wall = _mesh_obj('Wall', verts, faces, [wm, bm_], mi, sc)
    # subdivide the rim a bit so it is not a CG-perfect slab: bevel modifier on the hole edge
    # ---- blocks
    objs = []
    for i, b in enumerate(blocks):
        me = block_mesh(b['name'], b['rect'], T, seed=0.137 * (i + 1))
        me.materials.append(wm); me.materials.append(bm_)
        o = bpy.data.objects.new(b['name'], me); sc.collection.objects.link(o)
        if b['carries_paw']:
            adaptive(o)          # true displacement of the carved paw only on these blocks
        objs.append(o)
    # ---- mortar strips: plane y = 0.05 across each joint (blocks rays through the 2 mm gap until it fails)
    mort = []
    ym = door.MORTAR_Y
    for k, j in enumerate(joints):
        (px_, pz_), (qx_, qz_) = j['p'], j['q']
        horiz = abs(pz_ - qz_) < 1e-9
        hw = 0.016
        if j['kind'] == 'base':          # under the bottom course: tall strip from below the floor up to 2 cm
            pz_ = qz_ = -0.005; hw = 0.025
        if horiz:
            vv = [(px_, ym, pz_ - hw), (qx_, ym, qz_ - hw), (qx_, ym, qz_ + hw), (px_, ym, pz_ + hw)]
        else:
            vv = [(px_ - hw, ym, pz_), (px_ + hw, ym, pz_), (qx_ + hw, ym, qz_), (qx_ - hw, ym, qz_)]
        m = mortar_material(f'Mortar{k:02d}', j['seed'], horiz)
        o = _mesh_obj(f'Mortar{k:02d}', vv, [(0, 1, 2, 3)], [m], [0], sc)
        mort.append(o)
    sc['door_mortar'] = [o.name for o in mort]
    return outline, [list(map(tuple, [(b['rect'][0], b['rect'][1]), (b['rect'][2], b['rect'][1]), (b['rect'][2], b['rect'][3]), (b['rect'][0], b['rect'][3])])) for b in blocks], objs, st


def door_pose(sc, t, shards, objs, motion_blur=False):
    """apply door_state(t) to the blocks (and their paw-fill pieces) + mortar failure. motion_blur: keys at
    t +-1/24 s, shutter 0.1 (stone stays readable)."""
    import door
    from mathutils import Matrix
    fps = 24
    sc.render.fps = fps
    f0 = 100
    sc.frame_set(f0)
    times = [(f0 - 1, t - 1 / fps), (f0, t), (f0 + 1, t + 1 / fps)] if motion_blur else [(f0, t)]
    for fr, tt in times:
        st = door.door_state(tt)
        for i, o in enumerate(objs):
            for ob in [o] + list(o.get('followers', [])):
                if isinstance(ob, str):
                    ob = bpy.data.objects[ob]
                rest = Matrix(ob['rest']) if 'rest' in ob else Matrix.Identity(4)
                if motion_blur:
                    ob.rotation_mode = 'QUATERNION'
                ob.matrix_world = Matrix(st['mats'][i].tolist()) @ rest
                if motion_blur:
                    ob.keyframe_insert('location', frame=fr); ob.keyframe_insert('rotation_quaternion', frame=fr)
        if fr == f0:
            for name, f in zip(sc.get('door_mortar', []), st['fail']):
                mo = bpy.data.objects.get(name)
                if mo is not None:
                    mo.active_material.node_tree.nodes['fail'].outputs[0].default_value = f
                    mo.hide_render = f > 0.99
    sc.frame_set(f0)
    if motion_blur:
        sc.render.use_motion_blur = True; sc.render.motion_blur_shutter = 0.1


def split_glow_to_shards(sc, shards, objs):
    """the lit paw fill / spill sheets are cut into one piece per block so they travel with it"""
    from mathutils import Matrix
    sheets = [o for o in sc.objects if o.name.startswith('Paw_') or o.name.startswith('PawSpill_')]
    for sh in sheets:
        Mi = sh.matrix_world.inverted(); rest = sh.matrix_world.copy()
        y = (sh.matrix_world @ sh.data.vertices[0].co).y
        if sh.name.startswith('Paw_') and False:   # (workaround no longer needed)
            # round 5 workaround: true displacement is not applied to the plug-piece meshes in this build, so the
            # fill pieces sit 1.5 mm IN FRONT of the (flat) piece face instead of 5 mm below the carved face
            y = -0.0015
        for i, poly in enumerate(shards):
            p = np.asarray(poly)
            if p[:, 0].max() < PAW_CX - PAW_SIZE / 2 or p[:, 0].min() > PAW_CX + PAW_SIZE / 2 or \
               p[:, 1].max() < PAW_CZ - PAW_SIZE / 2 or p[:, 1].min() > PAW_CZ + PAW_SIZE / 2:
                continue
            tr = _tess([poly])
            if len(tr) < len(poly) - 4:      # round 5: warped outlines can self-touch -> centroid fan
                cx_, cz_ = float(np.mean([q[0] for q in poly])), float(np.mean([q[1] for q in poly]))
                poly = list(poly) + [(cx_, cz_)]
                nn_ = len(poly) - 1
                tr = [(k, (k + 1) % nn_, nn_) for k in range(nn_)]
            v = [tuple(Mi @ Vector((x, y, z))) for x, z in poly]
            f = _front_tris(None, tr, poly, y)
            me = bpy.data.meshes.new(sh.name + f'_{i}'); me.from_pydata(v, [], f); me.update()
            for m in sh.data.materials:
                me.materials.append(m)
            o = bpy.data.objects.new(sh.name + f'_{i}', me)
            for c in sh.users_collection:
                c.objects.link(o)
            o.matrix_world = rest
            o['rest'] = [list(r) for r in rest]
            for attr in ('visible_camera', 'visible_glossy', 'visible_transmission', 'visible_shadow', 'visible_diffuse'):
                setattr(o, attr, getattr(sh, attr))
            o.lightgroup = sh.lightgroup
            o.light_linking.receiver_collection = sh.light_linking.receiver_collection   # spill must not light the fill
            o.light_linking.blocker_collection = sh.light_linking.blocker_collection
            fl = list(objs[i].get('followers', []))
            objs[i]['followers'] = fl + [o.name]
        bpy.data.objects.remove(sh)


def build_door_lights(sc, haze=1.0):
    """'sun' behind the wall: light chamber (emissive warm-white backdrop + strong area light) and a thin
    homogeneous haze box in front of the wall (door state only) -> volumetric shafts through the gaps"""
    vl = sc.view_layers[0]; add_lightgroup(vl, 'door_light')
    sun_rgb = None
    # chamber: back emitter + light-grey sides (closed except toward the hole)
    X0, X1, Y0, Y1, Z0, Z1 = -1.2, 1.2, 0.0, 1.2, -0.05, 1.8
    v = [(X0, Y0, Z0), (X1, Y0, Z0), (X1, Y1, Z0), (X0, Y1, Z0), (X0, Y0, Z1), (X1, Y0, Z1), (X1, Y1, Z1), (X0, Y1, Z1)]
    f = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 3, 7, 4), (1, 5, 6, 2), (3, 2, 6, 7)]
    me = bpy.data.meshes.new('SunChamber'); me.from_pydata(v, [], f); me.update()
    m_side = bpy.data.materials.new('ChamberSide'); nb = NB(m_side)
    bb = nb.node('ShaderNodeBlackbody'); bb.inputs[0].default_value = SUN_K
    em = nb.node('ShaderNodeEmission'); nb.link(bb.outputs[0], em.inputs['Color']); em.inputs['Strength'].default_value = SUN_STRENGTH * 0.12
    out = nb.node('ShaderNodeOutputMaterial'); nb.link(em.outputs[0], out.inputs['Surface'])
    m_back = bpy.data.materials.new('SunBack'); nb = NB(m_back)
    bb = nb.node('ShaderNodeBlackbody'); bb.inputs[0].default_value = SUN_K
    bbw = nb.node('ShaderNodeBlackbody'); bbw.inputs[0].default_value = 4300
    # round 5: not a flat white card: blinding core behind the hole, soft warm falloff toward the edges
    tc = nb.node('ShaderNodeTexCoord'); sp = nb.node('ShaderNodeSeparateXYZ'); nb.link(tc.outputs['Object'], sp.inputs[0])
    r2 = nb.math('ADD', nb.math('MULTIPLY', sp.outputs[0], sp.outputs[0]), nb.math('MULTIPLY', nb.math('SUBTRACT', sp.outputs[2], 0.62), nb.math('SUBTRACT', sp.outputs[2], 0.62)))
    core = nb.math('EXPONENT', nb.math('MULTIPLY', r2, -14.0))
    em = nb.node('ShaderNodeEmission'); nb.link(nb.mix(core, bbw.outputs[0], bb.outputs[0]), em.inputs['Color'])
    c4 = nb.math('POWER', core, 4.0)
    nb.link(nb.math('MULTIPLY', nb.math('ADD', nb.math('ADD', 0.06, nb.math('MULTIPLY', core, 0.5)), nb.math('MULTIPLY', c4, 4.0)), SUN_STRENGTH), em.inputs['Strength'])
    out = nb.node('ShaderNodeOutputMaterial'); nb.link(em.outputs[0], out.inputs['Surface'])
    me.materials.append(m_side); me.materials.append(m_back)
    me.polygons.foreach_set('material_index', [0, 0, 0, 0, 1]); me.update()
    ch = bpy.data.objects.new('SunChamber', me); sc.collection.objects.link(ch)
    ch.lightgroup = 'door_light'
    # the strong 'sun' area light just behind the opening, aimed at the camera side
    # round 5: low sun behind/above the VM hole, aimed down through it -> shafts + pool of light on the wet floor
    L = bpy.data.lights.new('Sun', 'AREA'); L.shape = 'RECTANGLE'; L.size = 0.7; L.size_y = 0.7
    L.energy = SUN5_W; L.use_temperature = True; L.temperature = SUN_K; L.spread = math.radians(70)
    lo = bpy.data.objects.new('Sun', L); sc.collection.objects.link(lo)
    lo.location = SUN5_LOC
    lo.rotation_euler = (Vector(SUN5_AIM) - Vector(SUN5_LOC)).to_track_quat('-Z', 'Y').to_euler()
    lo.visible_camera = False
    lo.lightgroup = 'door_light'
    # haze
    if True:   # always built (density animated by update_t); 0 density before the crack
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -1.6, 1.1))
        hz = bpy.context.object; hz.name = 'Haze'; hz.scale = (4.4, 3.18, 2.4)
        bpy.ops.object.transform_apply(scale=True)
        hm = bpy.data.materials.new('Haze'); nb = NB(hm)
        pv = nb.node('ShaderNodeVolumePrincipled'); pv.inputs['Density'].default_value = HAZE_DENSITY * haze; pv.name = 'haze_pv'
        pv.inputs['Anisotropy'].default_value = HAZE_ANISO; pv.inputs['Color'].default_value = (0.9, 0.9, 0.9, 1)
        out = nb.node('ShaderNodeOutputMaterial'); nb.link(pv.outputs[0], out.inputs['Volume'])
        hz.data.materials.append(hm)
        # the haze is lit ONLY by the door light: every other light excludes it (light linking), so the
        # moon / flames do not fog the wall
        hc = bpy.data.collections.new('HazeOnly'); hc.objects.link(hz)
        for ob in sc.objects:
            if ob.type == 'LIGHT' and ob.lightgroup != 'door_light' and ob.light_linking.receiver_collection is None:
                ob.light_linking.receiver_collection = hc
        for item in hc.collection_objects:
            item.light_linking.link_state = 'EXCLUDE'


# ------------------------------------------------------------------ round 5: the VM itself is the door
def make_hole_mask(N=2048):
    """alpha mask of the VM hole in paw-square UV (1 = hole, 0 = wall), 4x supersampled"""
    import door
    from PIL import Image, ImageDraw
    ol = door.hole_outline()
    S = 4
    im = Image.new('L', (N * S, N * S), 0); d = ImageDraw.Draw(im)
    pts = [(((x - PAW_CX) / PAW_SIZE + 0.5) * N * S, (1 - ((z - PAW_CZ) / PAW_SIZE + 0.5)) * N * S) for x, z in ol]
    d.polygon(pts, fill=255)     # 1 = hole (CLIP extension returns 0 = wall outside the paw square)
    im = im.resize((N, N), Image.LANCZOS)
    im.save(P(CACHE, 'vm_hole_mask.png'))


def fracture_material():
    """fresh fracture faces of the plug pieces and the hole reveal: rough broken stone, slightly lighter and dustier
    than the weathered face (fresh stone not yet darkened), no mortar, not emissive. Bump only."""
    if 'FractureMat' in bpy.data.materials:
        return bpy.data.materials['FractureMat']
    mat = bpy.data.materials.new('FractureMat'); mat.displacement_method = 'BUMP'
    nb = NB(mat)
    tc = nb.node('ShaderNodeTexCoord')
    vec = nb.node('ShaderNodeVectorMath', operation='SCALE'); vec.inputs['Scale'].default_value = 1.0 / WALL_TILE
    nb.link(tc.outputs['Object'], vec.inputs[0])
    im = bpy.data.images.load(tex_path('medieval_blocks_03', 'diff'), check_existing=True)
    t = nb.node('ShaderNodeTexImage', image=im, projection='BOX', projection_blend=0.3)
    nb.link(vec.outputs[0], t.inputs[0])
    hsv = nb.node('ShaderNodeHueSaturation'); hsv.inputs['Saturation'].default_value = 0.55; hsv.inputs['Value'].default_value = 1.05
    nb.link(t.outputs[0], hsv.inputs['Color'])
    n1 = nb.noise(tc.outputs['Object'], 40.0, 6, 0.65).outputs[0]
    n2 = nb.noise(tc.outputs['Object'], 9.0, 4, 0.6).outputs[0]
    vor = nb.node('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 70.0; nb.link(tc.outputs['Object'], vor.inputs['Vector'])
    # fresh grey-beige stone with pale dust patches and darker grains
    col = nb.mix(0.5, hsv.outputs[0], (0.20, 0.19, 0.18, 1))
    col = nb.mix(nb.math('MULTIPLY', smoothstep(nb, 0.5, 0.65, n2), 0.45), col, (0.30, 0.29, 0.27, 1))
    col = nb.mix(nb.math('MULTIPLY', smoothstep(nb, 0.55, 0.75, n1), 0.4), col, (0.5, 0.48, 0.45, 1), 'MULTIPLY')
    bsdf = nb.node('ShaderNodeBsdfPrincipled')
    nb.link(col, bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = 0.92
    bsdf.inputs['Specular IOR Level'].default_value = 0.3
    rock = nb.math('ADD', nb.math('MULTIPLY', n1, 0.6), nb.math('MULTIPLY', vor.outputs['Distance'], 0.6))
    rock = nb.math('ADD', rock, nb.math('MULTIPLY', n2, 1.2))
    bump = nb.node('ShaderNodeBump'); bump.inputs['Strength'].default_value = 1.0; bump.inputs['Distance'].default_value = 0.005
    nb.link(rock, bump.inputs['Height']); nb.link(bump.outputs[0], bsdf.inputs['Normal'])
    out = nb.node('ShaderNodeOutputMaterial'); nb.link(bsdf.outputs[0], out.inputs['Surface'])
    return mat


def _rough_prism(poly, depth, seed, front_mat=0, side_mat=1, back_shrink=0.004, rings=3, inward=True, amp=0.003):
    """closed prism over the (x, z) polygon from y=0 (front, tessellated, exact outline) to y=depth (back),
    with `rings` intermediate loops displaced by noise along the in-plane normal (rough fracture faces).
    inward=True: displacement into the solid (pieces); False: away from the hole (reveal of the wall hole)."""
    from mathutils import noise as mnoise
    poly = np.asarray(poly); n = len(poly)
    cen = poly.mean(0)
    # in-plane outward normals per vertex (CCW polygon)
    tng = np.roll(poly, -1, 0) - np.roll(poly, 1, 0)
    nrm = np.stack([tng[:, 1], -tng[:, 0]], 1); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
    verts = []
    o3 = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    for r in range(rings + 2):
        y = depth * r / (rings + 1)
        fall = math.sin(math.pi * r / (rings + 1))
        for (x, z), nn in zip(poly, nrm):
            p = Vector((x, y, z))
            d = (0.5 + 0.5 * mnoise.noise(p * 30.0 + o3)) * amp * 1.5 + abs(mnoise.noise(p * 90.0 + o3)) * amp * 0.5
            d *= fall
            if r == rings + 1:
                d = back_shrink
            s = -1 if inward else 1
            verts.append((x + s * nn[0] * d, y, z + s * nn[1] * d))
    faces = []
    for r in range(rings + 1):
        for k in range(n):
            a = r * n + k; b = r * n + (k + 1) % n
            faces.append((a, b, b + n, a + n))
    tris = _tess([[tuple(p) for p in poly]])
    if len(tris) < n - 2 - 2:          # self-touching warped outline: fall back to a fan (pieces are near-convex)
        verts.append((float(cen[0]), 0.0, float(cen[1]))); verts.append((float(cen[0]), depth, float(cen[1])))
        ci = len(verts) - 2
        tris = None
    mi = [side_mat] * len(faces)
    off = (rings + 1) * n
    if tris is None:
        if front_mat is not None:
            for k in range(n):
                faces.append((k, (k + 1) % n, ci)); mi.append(front_mat)
        for k in range(n):
            faces.append((off + k, off + (k + 1) % n, ci + 1)); mi.append(side_mat)
        return verts, faces, mi
    if front_mat is not None:
        for a, b, c in tris:
            faces.append((a, b, c)); mi.append(front_mat)
    for a, b, c in tris:
        faces.append((a + off, b + off, c + off)); mi.append(side_mat)
    return verts, faces, mi


BAKE_CARVE = os.environ.get('VM_BAKE_CARVE', '0') == '1'   # not needed: the shader displacement works once the fronts face -Y
_CARVE = {}


def _bake_carving(me):
    """round 5: carve the paw channel/toes into the refined front of a plug piece in Python (same maps and depths as
    the WallMat displacement, without its fine-noise jitter): front vertices move +Y by pad*PAD_DEPTH + toe*TOE_DEPTH"""
    from PIL import Image
    if not _CARVE:
        for k in ('pad', 'toe'):
            _CARVE[k] = np.array(Image.open(P(CACHE, f'paw_{k}_depth.png')).convert('F'), np.float32)
            if _CARVE[k].max() > 1.5:
                _CARVE[k] /= 255.0 if _CARVE[k].max() <= 255.0 else 65535.0
    N = _CARVE['pad'].shape[0]
    front = set()
    for p in me.polygons:
        if p.material_index == 0:
            front.update(p.vertices)
    for vi in front:
        v = me.vertices[vi].co
        if abs(v.y) > 1e-6:
            continue
        u = (v.x - PAW_CX) / PAW_SIZE + 0.5; w = (v.z - PAW_CZ) / PAW_SIZE + 0.5
        if not (0 <= u < 1 and 0 <= w < 1):
            continue
        fx, fy = u * (N - 1), (1 - w) * (N - 1)
        x0, y0 = int(fx), int(fy); ax, ay = fx - x0, fy - y0
        x1, y1 = min(x0 + 1, N - 1), min(y0 + 1, N - 1)
        def bil(a):
            return (a[y0, x0] * (1 - ax) + a[y0, x1] * ax) * (1 - ay) + (a[y1, x0] * (1 - ax) + a[y1, x1] * ax) * ay
        pad = float(bil(_CARVE['pad'])); toe = float(bil(_CARVE['toe']))
        pad = pad * min(1.0, max(0.0, (pad - 0.02) / 0.10)) if pad < 0.12 else pad
        v.y = pad * PAD_DEPTH + toe * TOE_DEPTH
    me.update()


def _front_face_minus_y(me):
    """the real round-5 displacement bug: recalc_face_normals flipped some (warped, self-touching) prisms inside out,
    so their fronts faced +Y and the carving displaced TOWARD the camera, burying the fill. Force fronts to face -Y
    and smooth-shade them."""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    flip = [f for f in bm.faces if f.material_index == 0 and f.normal.y > 0]
    if flip:
        bmesh.ops.reverse_faces(bm, faces=flip)
    for f in bm.faces:
        f.smooth = f.material_index == 0
    bm.to_mesh(me); bm.free()


def _refine_front(me, max_len=0.009, iters=6):
    """split the long internal edges of the tessellated front (material 0) so adaptive displacement of the
    carved channel is evaluated on well-shaped triangles (skinny fan triangles let the stone poke through the fill)"""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    for _ in range(iters):
        es = [e for e in bm.edges if len(e.link_faces) == 2 and all(f.material_index == 0 for f in e.link_faces)
              and e.calc_length() > max_len]
        if not es:
            break
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=1)
        fr = [f for f in bm.faces if f.material_index == 0]
        bmesh.ops.triangulate(bm, faces=fr)
        fr = [f for f in bm.faces if f.material_index == 0]
        ie = [e for e in bm.edges if len(e.link_faces) == 2 and all(f.material_index == 0 for f in e.link_faces)]
        bmesh.ops.beautify_fill(bm, faces=fr, edges=ie)
    bm.to_mesh(me); bm.free()


def _fix_normals(me, outward=True):
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if not outward:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()


def build_vm_door(sc):
    """wall with the VM hole (alpha cut + rough 16 cm reveal) and the pre-fractured plug pieces"""
    import door
    wm = wall_material(); fm = fracture_material()
    # reveal: open tube along the warped outline, rough, displaced away from the hole
    ol = door.hole_outline()
    v, f, mi = _rough_prism(ol, 0.16, 0.77, front_mat=None, side_mat=0, back_shrink=-0.004, rings=4, inward=False, amp=0.004)
    n = len(ol); keep = [(fc, m) for fc, m in zip(f, mi) if len(fc) == 4]     # tube only (no caps)
    me = bpy.data.meshes.new('HoleReveal'); me.from_pydata(v, [], [fc for fc, _ in keep]); me.materials.append(fm); me.update()
    _fix_normals(me)
    # tube normals should face INTO the hole (toward the outline centroid)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    cen = Vector((float(ol[:, 0].mean()), 0.08, float(ol[:, 1].mean())))
    inside = sum(1 for fc in bm.faces if (cen - fc.calc_center_median()).dot(fc.normal) > 0)
    if inside < len(bm.faces) / 2:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = False
    rv = bpy.data.objects.new('HoleReveal', me); sc.collection.objects.link(rv)
    # plug pieces: front = WallMat (object coords == world at rest -> identical carving/fill), sides/back = FractureMat
    objs = []
    for i, p in enumerate(door.pieces()):
        v, f, mi = _rough_prism(p['poly'], p['depth'], 0.31 * (i + 1), front_mat=0, side_mat=1, rings=4, amp=0.008, back_shrink=0.012)
        me = bpy.data.meshes.new(p['name']); me.from_pydata(v, [], f)
        me.materials.append(wm); me.materials.append(fm)
        me.polygons.foreach_set('material_index', mi); me.update()
        _fix_normals(me)
        _refine_front(me, max_len=0.0032, iters=9)
        _front_face_minus_y(me)
        if BAKE_CARVE:
            _bake_carving(me)
            for poly_ in me.polygons:
                poly_.use_smooth = poly_.material_index == 0     # carved front: smooth (the scan normal map adds detail)
        o = bpy.data.objects.new(p['name'], me); sc.collection.objects.link(o)
        # adaptive subdivision did not displace these custom meshes in this build -> the front is pre-refined to
        # ~3 mm and Cycles' true displacement moves its vertices directly (same WallMat height = same carving)
        objs.append(o)
    # crumbs (procedural chips that drop from the cracks)
    for c in door.crumbs():
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=c['size'], location=tuple(c['p0']))
        cb = bpy.context.object; cb.name = c['name']
        for vv in cb.data.vertices:
            vv.co *= 0.7 + 0.6 * door._hash01(vv.co.x + c['p0'][0], vv.co.z, 21)
        cb.data.materials.append(fm); cb.hide_render = True
        cb['rest'] = [list(r) for r in cb.matrix_world]
    sc['vm_crumbs'] = [c['name'] for c in door.crumbs()]
    return objs


def vm_pose(sc, t):
    """apply door.door_state(t): piece matrices (+ their fill pieces), fill cooling ('dim' object property), crumbs"""
    import door
    from mathutils import Matrix
    st = door.door_state(t)
    for i, name in enumerate(_DOOR['objs']):
        o = bpy.data.objects[name]
        for ob in [o] + list(o.get('followers', [])):
            if isinstance(ob, str):
                ob = bpy.data.objects[ob]
            rest = Matrix(ob['rest']) if 'rest' in ob else Matrix.Identity(4)
            ob.matrix_world = Matrix(st['mats'][i].tolist()) @ rest
            ob['dim'] = float(st['dim'][i])
    for c in door.crumbs():
        cb = bpy.data.objects.get(c['name'])
        if cb is None:
            continue
        M, vis = door.crumb_mat(c, t)
        cb.matrix_world = Matrix(M.tolist()) @ Matrix(cb['rest'])
        cb.hide_render = not vis
    return st


def camera_state(t):
    """round 5: static until 5.7, then an eased dolly toward the opening (aim (0,0,0.37)), 1.3 m from the wall at 6.9.
    Returns (location, rotation_euler)."""
    from mathutils import Euler
    k = smooth01_py((t - CAM_PUSH_T0) / (CAM_PUSH_T1 - CAM_PUSH_T0))
    k = k * k * (3 - 2 * k) * 0.35 + k * 0.65          # a touch more ease-in/out
    p0 = Vector((0, -CAM_DIST, CAM_HEIGHT)); aim = Vector(CAM_AIM)
    p1 = aim + (p0 - aim) * (CAM_END_DIST / (aim.y - p0.y))
    loc = p0.lerp(p1, k)
    r0 = Euler((math.radians(90), 0, 0)).to_quaternion()
    r1 = (aim - p1).to_track_quat('-Z', 'Y')
    rot = r0.slerp(r1, k).to_euler()
    return loc, rot


def smooth01_py(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def apply_camera(sc, t):
    loc, rot = camera_state(t)
    sc.camera.location = loc; sc.camera.rotation_euler = rot


def rabbit_hook(sc):
    """round 5: lazily import scripts/rabbit.py (owned by the rabbit agent): build() -> handle, pose(handle, t).
    Returns (module, handle) or None if the file is missing / fails (then nothing changes)."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rabbit.py')
    if not os.path.exists(path):
        print('rabbit hook: scripts/rabbit.py not found -> no rabbit'); return None
    try:
        import importlib
        rabbit = importlib.import_module('rabbit')
        return rabbit, rabbit.build()
    except Exception as e:
        import traceback; traceback.print_exc()
        print('rabbit hook: rabbit.py failed -> no rabbit:', e); return None


_DOOR = {}


def update_t(sc, t, motion_blur=False):
    """re-pose an already built door scene for time t (render_sequence: build once, loop over frames)"""
    st = vm_pose(sc, t)
    set_haze(st)
    return st


def set_haze(st):
    hm = bpy.data.materials.get('Haze')
    if hm is not None:
        hm.node_tree.nodes['haze_pv'].inputs['Density'].default_value = HAZE_DENSITY * st['haze'] * (1 + 0.6 * st['open'])


def build(state='idle', res=400, samples=64, groups=None, t=0.0, motion_blur=False):
    """state: 'idle' (moon only) | 'lit' (moon + molten paw + 4 flame lights) |
    'door' (lit + fractured door posed by door.door_state(t), sun chamber + haze; t in seconds).
    groups: optional subset of LIGHTGROUPS to keep enabled (others' lights are removed)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    setup_render(sc, res, samples)
    add_camera(sc)
    if state == 'door':
        make_hole_mask()
    build_wall(sc, state)
    build_floor(sc)
    build_lights(sc, state)
    if state in ('lit', 'door'):
        build_paw_glow(sc)
        build_flame_lights(sc)
    if state == 'door':
        import door
        objs = build_vm_door(sc)
        split_glow_to_shards(sc, [[tuple(q) for q in p['poly']] for p in door.pieces()], objs)
        _DOOR.update(objs=[o.name for o in objs])
        st = vm_pose(sc, t)
        build_door_lights(sc, haze=1.0)
        set_haze(st)
        sc.cycles.volume_bounces = 0
        sc.cycles.max_subdivisions = 7     # 2^7 segments per patch edge max (memory)
    sc.view_settings.exposure = EXPOSURE
    sc.view_settings.look = LOOK
    return sc


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(); ap.add_argument('--state', default='idle'); ap.add_argument('--save', default='')
    a = ap.parse_args()
    build(a.state)
    if a.save:
        bpy.ops.wm.save_as_mainfile(filepath=a.save)
