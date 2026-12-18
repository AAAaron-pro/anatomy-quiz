"""Render the VM-door sequence (round 5): builds the scene ONCE, then re-poses it per frame
(plug pieces from the rigid-body bake, fill cooling, crumbs, haze, camera push, optional rabbit).
python3 scripts/render_sequence.py --t0 2.4 --t1 7.15 --fps 24 --out out/seq5 [--res 1600 --samples 16]
  [--times 2.6,3.0,...  (explicit times instead of t0/t1)] [--sheet out/x.png --cols 4]
  [--landscape  (render only the landscape crop rows: border render)] [--mp4 out/x.mp4] [--rabbit] [--no-white]
Resumable: a frame whose PNG already exists is skipped. Per frame writes
  <out>/exr/door_<frame>.exr   linear scene-referred beauty (all light groups incl. door_light; before bloom/white)
  <out>/door_<frame>.png       AgX master after common.post (bloom + vignette) and common.comp_white(t)
and logs the time per frame to <out>/times.log.  Frame number = round(t * fps).
Camera: build_scene.camera_state(t) is applied every frame (static until 5.7 s, push-in to 1.3 m at 6.9 s).
"""
import sys, os, time, argparse, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from common import *
import build_scene

ap = argparse.ArgumentParser()
ap.add_argument('--t0', type=float, default=2.4); ap.add_argument('--t1', type=float, default=WHITE_HOLD)
ap.add_argument('--fps', type=int, default=24); ap.add_argument('--out', required=True)
ap.add_argument('--res', type=int, default=1600); ap.add_argument('--samples', type=int, default=16)
ap.add_argument('--times', default=''); ap.add_argument('--sheet', default=''); ap.add_argument('--cols', type=int, default=4)
ap.add_argument('--full-quality', action='store_true', help='keep the still bounce settings')
ap.add_argument('--landscape', action='store_true', help='render only the landscape crop (border)')
ap.add_argument('--mp4', default='')
ap.add_argument('--rabbit', action='store_true', help='pose scripts/rabbit.py (other agent) per frame if present')
ap.add_argument('--no-white', action='store_true', help='skip the comp white-out ramp (6.1 -> 6.9 s)')
a = ap.parse_args()
os.makedirs(os.path.join(a.out, 'exr'), exist_ok=True)
if a.times:
    times = [float(v) for v in a.times.split(',')]
else:
    f0, f1 = int(round(a.t0 * a.fps)), int(round(a.t1 * a.fps))
    times = [f / a.fps for f in range(f0, f1 + 1)]
tb = time.time()
sc = build_scene.build('door', a.res, a.samples, t=times[0])
if not a.full_quality:
    cy = sc.cycles
    cy.max_bounces = 4; cy.diffuse_bounces = 2; cy.glossy_bounces = 2; cy.transmission_bounces = 4
    cy.sample_clamp_indirect = 4.0
if a.landscape:
    x0, y0, x1, y1 = [v / RES for v in CROP_LANDSCAPE]
    sc.render.use_border = True; sc.render.use_crop_to_border = True
    sc.render.border_min_x, sc.render.border_max_x = x0, x1
    sc.render.border_min_y, sc.render.border_max_y = 1 - y1, 1 - y0
rh = build_scene.rabbit_hook(sc) if a.rabbit else None
log = open(os.path.join(a.out, 'times.log'), 'a')
log.write(f'build {time.time() - tb:.1f}s res {a.res} spp {a.samples} threads {sc.render.threads}\n'); log.flush()
pngs = []
for t in times:
    fr = int(round(t * a.fps))
    tag = f'door_{fr:04d}' if not a.times else f'door_t{t:.2f}'
    png = os.path.join(a.out, tag + '.png'); exr = os.path.join(a.out, 'exr', tag + '.exr')
    pngs.append((t, png))
    if os.path.exists(png):
        continue
    t1 = time.time()
    build_scene.update_t(sc, t)
    build_scene.apply_camera(sc, t)
    if rh is not None:
        rh[0].pose(rh[1], t)
    raw = os.path.join(a.out, tag + '_raw.exr')
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'
    sc.render.filepath = raw
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(raw); w, h = im.size
    px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
    px = px.reshape(h, w, 4)
    os.replace(raw, exr)
    rgb = post(px[..., :3].copy(), 1.0)
    if not a.no_white:
        rgb = comp_white(rgb, t)
    out_im = bpy.data.images.new('final', w, h, float_buffer=True)
    out_im.pixels.foreach_set(np.concatenate([rgb, np.ones((h, w, 1), np.float32)], -1).ravel())
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '8'
    out_im.save_render(png, scene=sc); bpy.data.images.remove(out_im)
    msg = f't={t:.3f} frame {fr}: {time.time() - t1:.1f}s'
    print(msg); log.write(msg + '\n'); log.flush()
if a.sheet:
    from PIL import Image, ImageDraw
    ims = [Image.open(p).convert('RGB') for _, p in pngs]
    W, H = ims[0].size; cols = a.cols; rows = (len(ims) + cols - 1) // cols
    sheet = Image.new('RGB', (W * cols, H * rows))
    for k, (im, (t, _)) in enumerate(zip(ims, pngs)):
        ImageDraw.Draw(im).text((8, 8), f't = {t:.2f} s', fill=(255, 255, 255))
        sheet.paste(im, ((k % cols) * W, (k // cols) * H))
    sheet.save(a.sheet)
    print('sheet', a.sheet)
if a.mp4:
    lst = os.path.join(a.out, 'frames.txt')
    with open(lst, 'w') as fh:
        for _, p in pngs:
            fh.write(f"file '{os.path.abspath(p)}'\nduration {1 / a.fps:.6f}\n")
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-r', str(a.fps),
                    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', a.mp4], check=True)
    print('mp4', a.mp4)
