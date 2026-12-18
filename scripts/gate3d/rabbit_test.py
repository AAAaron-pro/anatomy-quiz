"""Light-weight stand-in for the gate scene to develop / render the rabbit.
python scripts/rabbit_test.py --t 5.0 --out out/rabbit/x.png [--closeup|--side] [--res 1600] [--samples 64]
python scripts/rabbit_test.py --seq 3.2 5.9 --fps 24 --out out/rabbit/frames/f_ [--crop-landscape]
"""
import sys, os, math, time, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector, Matrix
import common as C
import rabbit


def kelvin(k):
    n = bpy.data.node_groups  # unused
    # approximate blackbody -> linear rgb
    t = k / 100.0
    if t <= 66:
        r = 255; g = 99.47 * math.log(t) - 161.1
        b = 0 if t <= 19 else 138.5 * math.log(t - 10) - 305.0
    else:
        r = 329.7 * (t - 60) ** -0.1332; g = 288.1 * (t - 60) ** -0.0755; b = 255
    c = [min(max(x, 0), 255) / 255 for x in (r, g, b)]
    return tuple((x ** 2.2) for x in c)


def mat(name, col, rough, spec=0.5, noise=False):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF') or nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    if noise:
        tx = nt.nodes.new('ShaderNodeTexNoise'); tx.inputs['Scale'].default_value = 6.0
        tx.inputs['Detail'].default_value = 8
        bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.4
        nt.links.new(tx.outputs['Fac'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
        ramp = nt.nodes.new('ShaderNodeMapRange')
        nt.links.new(tx.outputs['Fac'], ramp.inputs['Value'])
        ramp.inputs['To Min'].default_value = 0.6; ramp.inputs['To Max'].default_value = 1.3
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs['A'].default_value = (*col, 1)
        nt.links.new(ramp.outputs[0], mix.inputs['B'])
        nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    return m


def box(name, x0, x1, y0, y1, z0, z1, m):
    me = bpy.data.meshes.new(name)
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me.from_pydata(v, [], f)
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def light(name, typ, loc, energy, col, size=0.05, aim=None, spot=None):
    ld = bpy.data.lights.new(name, typ)
    ld.energy = energy; ld.color = col
    if typ in ('POINT', 'SPOT'):
        ld.shadow_soft_size = size
    if typ == 'AREA':
        ld.size = size
    if spot:
        ld.spot_size = spot; ld.spot_blend = 0.6
    o = bpy.data.objects.new(name, ld)
    o.location = loc
    if aim is not None:
        d = Vector(aim) - Vector(loc)
        o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def camera(loc, aim, lens, name='cam'):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens; cd.sensor_width = C.SENSOR; cd.sensor_fit = 'HORIZONTAL'
    cd.clip_start = 0.02
    o = bpy.data.objects.new(name, cd)
    o.location = loc
    d = Vector(aim) - Vector(loc)
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def build_stage():
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    stone = mat('stone', (0.10, 0.10, 0.105), 0.85, noise=True)
    hx, z0, z1, depth = 0.185, 0.257, 0.647, 0.16
    box('wall_l', -1.75, -hx, 0, depth, -0.05, 2.15, stone)
    box('wall_r', hx, 1.75, 0, depth, -0.05, 2.15, stone)
    box('wall_b', -hx, hx, 0, depth, -0.05, z0, stone)
    box('wall_t', -hx, hx, 0, depth, z1, 2.15, stone)
    floor = mat('floor', (0.035, 0.035, 0.04), 0.12, noise=True)
    box('floor', -3, 3, -4, 0.0, -0.1, 0.0, floor)
    # sunlit room behind the hole
    warm = kelvin(5800)
    room = mat('room', (0.6, 0.55, 0.5), 0.8)
    box('room_floor', -1, 1, depth, 2, 0.0, z0, room)
    em = bpy.data.materials.new('sun_em')
    nt = em.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*warm, 1)
    e.inputs['Strength'].default_value = 30.0
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    box('sun_card', -1, 1, 1.2, 1.25, -0.1, 2.0, em)
    light('sun_area', 'AREA', (0, 0.45, 0.45), 60.0, warm, size=0.4, aim=(0, -1.5, 0.0))
    light('pool', 'SPOT', (0, 0.6, 0.62), 120.0, warm, size=0.15, aim=(0, -0.7, 0.0), spot=math.radians(40))
    # moon
    light('moon', 'SPOT', C.MOON_LOC, C.MOON_W, C.MOON_COLOR, size=0.4, aim=C.MOON_AIM, spot=math.radians(70))
    fc = kelvin(C.FLAME_LIGHT_K)
    for p in [(-0.27, -0.12, 0.85), (0.27, -0.12, 0.85), (-0.1, -0.12, 0.98), (0.1, -0.12, 0.98)]:
        light('flame', 'POINT', p, C.FLAME_LIGHT_W, fc, size=C.FLAME_LIGHT_RADIUS)
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (*C.WORLD_COLOR, 1)
    bg.inputs['Strength'].default_value = C.FILL_STRENGTH
    gate = camera((0, -C.CAM_DIST, C.CAM_HEIGHT), (0, 0, C.CAM_HEIGHT), C.FOCAL, 'gate_cam')
    return gate


def setup_render(res, samples, crop_landscape=False):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 2
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    sc.cycles.max_bounces = 6
    sc.cycles.use_adaptive_sampling = True
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = C.LOOK
    except Exception:
        pass
    sc.view_settings.exposure = C.EXPOSURE
    sc.cycles_curves.shape = 'THICK'
    sc.cycles_curves.subdivisions = 2
    if crop_landscape:
        l, t, r, b = C.CROP_LANDSCAPE
        sc.render.use_border = True; sc.render.use_crop_to_border = True
        sc.render.border_min_x = 0.0; sc.render.border_max_x = 1.0
        sc.render.border_min_y = 1 - b / C.RES; sc.render.border_max_y = 1 - t / C.RES
    else:
        sc.render.use_border = False


def render(path, t, h):
    sc = bpy.context.scene
    fps = 24
    sc.render.fps = fps
    rabbit.pose(h, t)
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    return time.time() - t0


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--t', type=float, default=5.0)
    ap.add_argument('--seq', type=float, nargs=2)
    ap.add_argument('--fps', type=float, default=24)
    ap.add_argument('--step', type=float, default=None)
    ap.add_argument('--closeup', action='store_true')
    ap.add_argument('--side', action='store_true')
    ap.add_argument('--res', type=int, default=800)
    ap.add_argument('--samples', type=int, default=32)
    ap.add_argument('--out', default=os.path.join(C.OUT, 'rabbit', 'test.png'))
    ap.add_argument('--crop-landscape', action='store_true')
    ap.add_argument('--nofur', action='store_true')
    ap.add_argument('--tele', type=float, default=0)
    ap.add_argument('--norabbit', action='store_true')
    a = ap.parse_args(argv)
    gate = build_stage()
    t0 = time.time()
    h = rabbit.build()
    print('BUILD %.1fs strands=%d points=%d verts=%d tris=%d' % (time.time() - t0, h['strands'], h['points'], h['verts'], h['tris']))
    if a.nofur:
        h['fur'].hide_render = True
        h['fur'] = h['body']
    sc = bpy.context.scene
    cam = gate
    if a.closeup or a.side:
        rabbit.pose(h, a.t if not a.seq else 4.6)
        if a.closeup:
            tgt = Vector((0.05, -0.55, 0.15))
            cam = camera((tgt.x - 0.55, tgt.y - 0.75, 0.34), tgt, 70, 'close_cam')
        else:
            cam = camera((1.9, -1.0, 0.25), (0.15, -1.0, 0.18), 24, 'side_cam')
    if a.tele:
        cam = camera((0, -C.CAM_DIST, C.CAM_HEIGHT), (0.05, -0.55, 0.15), a.tele, 'tele_cam')
    sc.camera = cam
    setup_render(a.res, a.samples, a.crop_landscape and not (a.closeup or a.side))
    if a.side and a.crop_landscape:
        sc.render.resolution_y = int(a.res * 9 / 16)
    if a.norabbit:
        rabbit.pose(h, 0.0)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    if a.seq:
        step = a.step or 1.0 / a.fps
        n = int(round((a.seq[1] - a.seq[0]) / step)) + 1
        tot = 0
        for i in range(n):
            t = a.seq[0] + i * step
            if a.norabbit:
                t = 0.0
            dt = render('%s%04d.png' % (a.out, i), t, h)
            tot += dt
            print('FRAME %d t=%.3f %.1fs' % (i, t, dt), flush=True)
        print('TOTAL %.1fs' % tot)
    else:
        t = 0.0 if a.norabbit else a.t
        dt = render(a.out, t, h)
        print('RENDER %.1fs' % dt)


if __name__ == '__main__':
    main()
