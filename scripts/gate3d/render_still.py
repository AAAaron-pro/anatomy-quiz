"""Render a still:  python3 render_still.py --state idle|lit --res 1600 --samples N --out out/A2_idle [--crops]
       [--border x0,y0,x1,y1] [--lg-dir out/lg]
Writes <out>.exr (linear, scene-referred, after bloom+vignette), <out>_master.png (AgX through the scene view
transform) and with --crops <out>_landscape.png / <out>_portrait.png.
--lg-dir: also writes every Cycles light-group pass, each denoised separately with OIDN in the compositor
(Denoise node fed with the Denoising Albedo/Normal passes), as <lg-dir>/<group>.exr (linear, raw = no bloom).
"""
import sys, os, time, argparse, glob, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from common import *
import build_scene

ap = argparse.ArgumentParser()
ap.add_argument('--state', default='idle')
ap.add_argument('--res', type=int, default=400)
ap.add_argument('--samples', type=int, default=64)
ap.add_argument('--out', required=True)
ap.add_argument('--bloom', type=float, default=1.0)
ap.add_argument('--crops', action='store_true')
ap.add_argument('--border', default='')   # "x0,y0,x1,y1" in master px (render region only)
ap.add_argument('--exposure', type=float, default=None)
ap.add_argument('--lg-dir', default='')
ap.add_argument('--t', type=float, default=3.4)
ap.add_argument('--mblur', action='store_true')
ap.add_argument('--seq-settings', action='store_true', help='sequence render settings: bounces 4/2/2, clamp 4')
ap.add_argument('--rabbit', action='store_true', help='round 5: pose the rabbit (scripts/rabbit.py, other agent) at --t')
ap.add_argument('--camera', action='store_true', help='round 5: apply build_scene.camera_state(--t) (push-in after 5.7 s)')
a = ap.parse_args()


def load_rgb(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(h, w, 4)


def save_png(rgb, sc, path):
    h, w = rgb.shape[:2]
    px = np.concatenate([rgb, np.ones((h, w, 1), np.float32)], -1)
    out_im = bpy.data.images.new('final', w, h, float_buffer=True)
    out_im.pixels.foreach_set(px.ravel())
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '8'
    out_im.save_render(path, scene=sc)
    bpy.data.images.remove(out_im)


def save_exr(rgb, path):
    h, w = rgb.shape[:2]
    px = np.concatenate([rgb, np.ones((h, w, 1), np.float32)], -1)
    im = bpy.data.images.new('exr', w, h, float_buffer=True)
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw = path; im.file_format = 'OPEN_EXR'; im.save()
    bpy.data.images.remove(im)


def setup_lightgroup_outputs(sc, tmpdir):
    vl = sc.view_layers[0]
    vl.cycles.denoising_store_passes = True
    sc.render.compositor_device = 'CPU'; sc.render.compositor_denoise_device = 'CPU'; sc.render.compositor_precision = 'FULL'
    ng = bpy.data.node_groups.new('Comp', 'CompositorNodeTree')
    sc.compositing_node_group = ng
    rl = ng.nodes.new('CompositorNodeRLayers'); rl.scene = sc
    fo = ng.nodes.new('CompositorNodeOutputFile')
    fo.directory = tmpdir; fo.file_name = 'lg_'
    fo.format.media_type = 'IMAGE'; fo.format.file_format = 'OPEN_EXR'; fo.format.color_depth = '32'
    outs = {o.name: o for o in rl.outputs}
    for g in [l.name for l in vl.lightgroups]:
        src = outs.get('Combined_' + g)
        if src is None:
            print('missing pass', g, list(outs)); continue
        dn = ng.nodes.new('CompositorNodeDenoise')
        dn.inputs['HDR'].default_value = True
        ng.links.new(src, dn.inputs['Image'])
        ng.links.new(outs['Denoising Albedo'], dn.inputs['Albedo'])
        ng.links.new(outs['Denoising Normal'], dn.inputs['Normal'])
        fo.file_output_items.new('RGBA', g)
        ng.links.new(dn.outputs[0], fo.inputs[g])
    # keep the regular output path working
    go = ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    gout = ng.nodes.new('NodeGroupOutput')
    ng.links.new(outs['Image'], gout.inputs[0])


t0 = time.time()
sc = build_scene.build(a.state, a.res, a.samples, t=a.t, motion_blur=a.mblur)
if a.seq_settings:
    cy = sc.cycles; cy.max_bounces = 4; cy.diffuse_bounces = 2; cy.glossy_bounces = 2; cy.transmission_bounces = 4; cy.sample_clamp_indirect = 4.0
if a.camera:
    build_scene.apply_camera(sc, a.t)
if a.rabbit:
    rh = build_scene.rabbit_hook(sc)
    if rh is not None:
        rh[0].pose(rh[1], a.t)
if a.exposure is not None:
    sc.view_settings.exposure = a.exposure
if a.border:
    x0, y0, x1, y1 = [float(v) / RES for v in a.border.split(',')]
    sc.render.use_border = True; sc.render.use_crop_to_border = True
    sc.render.border_min_x, sc.render.border_max_x = x0, x1
    sc.render.border_min_y, sc.render.border_max_y = 1 - y1, 1 - y0
os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
tmpdir = a.out + '_lgtmp'
if a.lg_dir:
    shutil.rmtree(tmpdir, ignore_errors=True); os.makedirs(tmpdir)
    setup_lightgroup_outputs(sc, tmpdir)
raw = a.out + '_raw.exr'
sc.render.image_settings.file_format = 'OPEN_EXR'
sc.render.image_settings.color_depth = '32'
sc.render.filepath = raw
tb = time.time()
bpy.ops.render.render(write_still=True)
t_render = time.time() - tb

px = load_rgb(raw)
rgb = post(px[..., :3].copy(), a.bloom)
save_exr(rgb, a.out + '.exr')
save_png(rgb, sc, a.out + '_master.png')
os.remove(raw)
if a.lg_dir:
    os.makedirs(a.lg_dir, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(tmpdir, '*.exr'))):
        name = os.path.basename(f)
        for g in [l.name for l in sc.view_layers[0].lightgroups]:
            if g in name:
                shutil.move(f, os.path.join(a.lg_dir, g + '.exr'))
    shutil.rmtree(tmpdir, ignore_errors=True)
    print('light groups:', sorted(os.listdir(a.lg_dir)))
if a.crops:
    from PIL import Image
    m = Image.open(a.out + '_master.png')
    k = m.size[0] / RES
    m.crop(tuple(int(round(v * k)) for v in CROP_LANDSCAPE)).save(a.out + '_landscape.png')
    m.crop(tuple(int(round(v * k)) for v in CROP_PORTRAIT)).save(a.out + '_portrait.png')
msg = f'{a.state}{(" t=%.2f" % a.t) if a.state == "door" else ""} res {a.res} samples {a.samples}{" +lightgroups" if a.lg_dir else ""}: render {t_render:.1f}s, total {time.time() - t0:.1f}s'
print(msg)
with open(os.path.join(OUT, 'render_times.log'), 'a') as fh:
    fh.write(msg + f'  -> {a.out}\n')
