"""Bake the Mantaflow fire sim (4 toe flames, one gas domain) to cache/fire_sim.
Usage: python3 bake_fire.py [--res 160] [--frames 72] [--cache DIR]
The same function `setup_fire(scene, cache_dir, res, frames, bake=False)` is used by
build_scene.py to attach the baked cache for rendering.
"""
import sys, os, time, argparse, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from common import *


def _box(name, mn, mx):
    bpy.ops.mesh.primitive_cube_add()
    o = bpy.context.object; o.name = name
    o.location = [(a + b) / 2 for a, b in zip(mn, mx)]
    o.scale = [(b - a) / 2 for a, b in zip(mn, mx)]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return o


def setup_fire(scene, cache_dir=FIRE_CACHE, res=FIRE_RES, frames=FIRE_FRAMES):
    dom = _box('FireDomain', FIRE_DOMAIN_MIN, FIRE_DOMAIN_MAX)
    m = dom.modifiers.new('Fluid', 'FLUID'); m.fluid_type = 'DOMAIN'
    d = m.domain_settings
    d.domain_type = 'GAS'
    d.resolution_max = res
    d.cache_directory = cache_dir
    d.cache_type = 'ALL'
    d.cache_data_format = 'OPENVDB'
    d.cache_frame_start, d.cache_frame_end = frames
    d.use_adaptive_timesteps = True
    d.cfl_condition = 2.0
    d.timesteps_max = 6
    d.time_scale = 1.0
    d.vorticity = 0.12
    d.alpha = 0.0           # smoke density buoyancy
    d.beta = 2.6            # heat buoyancy -> flames rise fast like real small fires
    d.use_dissolve_smoke = True
    d.dissolve_speed = 18
    d.burning_rate = 0.85   # high = short flames
    d.flame_smoke = 0.25
    d.flame_vorticity = 1.4
    d.flame_max_temp = 3.0
    d.flame_ignition = 1.25
    d.use_noise = False
    for b in ('front', 'left', 'right', 'top', 'bottom'):
        setattr(d, f'use_collision_border_{b}', False)
    d.use_collision_border_back = True   # +Y side = the wall
    dom.display_type = 'WIRE'
    flows = []
    for i, (x, z) in enumerate(TOE_WORLD):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.022, location=(x, -0.025, z), segments=24, ring_count=12)
        f = bpy.context.object; f.name = f'FireFlow{i}'
        f.scale = (1.0, 0.7, 0.55)
        fm = f.modifiers.new('Fluid', 'FLUID'); fm.fluid_type = 'FLOW'
        fs = fm.flow_settings
        fs.flow_type = 'FIRE'
        fs.flow_behavior = 'INFLOW'
        fs.flow_source = 'MESH'
        fs.surface_distance = 0.6
        fs.volume_density = 0.0
        fs.fuel_amount = 1.3
        fs.temperature = 1.2
        fs.subframes = 1
        # turbulent emission: animated noise texture modulates the inflow
        tex = bpy.data.textures.new(f'flowtex{i}', 'CLOUDS')
        tex.noise_scale = 0.35; tex.noise_depth = 2
        fs.use_texture = True; fs.noise_texture = tex
        fs.texture_map_type = 'AUTO'; fs.texture_size = 1.0
        fs.texture_offset = i * 0.37
        # offset animated -> flicker
        fs.keyframe_insert('texture_offset', frame=frames[0])
        fs.texture_offset = i * 0.37 + 6.0
        fs.keyframe_insert('texture_offset', frame=frames[1])
        f.hide_render = True
        flows.append(f)
    return dom, flows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--res', type=int, default=FIRE_RES)
    ap.add_argument('--frames', type=int, default=FIRE_FRAMES[1])
    ap.add_argument('--cache', default=FIRE_CACHE)
    a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 24
    sc.frame_start, sc.frame_end = 1, a.frames
    os.makedirs(a.cache, exist_ok=True)
    dom, flows = setup_fire(sc, a.cache, a.res, (1, a.frames))
    bpy.context.view_layer.objects.active = dom
    t = time.time()
    with bpy.context.temp_override(scene=sc, object=dom, active_object=dom, selected_objects=[dom]):
        r = bpy.ops.fluid.bake_all()
    dt = time.time() - t
    print('bake result', r, f'{dt:.1f}s total, {dt / a.frames:.2f}s/frame, res {a.res}')
    with open(os.path.join(a.cache, 'bake_log.txt'), 'w') as fh:
        fh.write(f'res {a.res} frames {a.frames} total {dt:.1f}s per_frame {dt / a.frames:.2f}s\n')


if __name__ == '__main__':
    main()
