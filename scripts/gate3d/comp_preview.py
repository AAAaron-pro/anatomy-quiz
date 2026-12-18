"""Rebuild stills purely from the light-group passes (linear EXRs), proving the animation can be composited.
    python3 comp_preview.py [--lg out/lg] [--lg-idle out/lg_idle] [--gains ambient_moon=1,paw_v=1,...]
A = ambient_moon only, B = ambient_moon + paw_legs + paw_v + flame_0..3 (each with an optional gain, e.g. for
animating the fill / flicker). Same linear post as the direct renders (common.post: bloom + vignette), then the
scene's AgX view transform/look/exposure via Image.save_render. Prints the difference against direct renders.
"""
import sys, os, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from common import *

ap = argparse.ArgumentParser()
ap.add_argument('--lg', default=os.path.join(OUT, 'lg3'))
ap.add_argument('--lg-idle', default=os.path.join(OUT, 'lg3_idle'))
ap.add_argument('--ref', default='3', help='direct renders to compare against: A<ref>_idle / B<ref>_lit')
ap.add_argument('--gains', default='')
ap.add_argument('--out', default=os.path.join(OUT, 'comp3'))
a = ap.parse_args()
gains = {g: 1.0 for g in LIGHTGROUPS}
for kv in filter(None, a.gains.split(',')):
    k, v = kv.split('='); gains[k] = float(v)


def load(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(h, w, 4)[..., :3].copy()


sc = bpy.context.scene
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = LOOK; sc.view_settings.exposure = EXPOSURE


def save_png(rgb, path):
    h, w = rgb.shape[:2]
    px = np.concatenate([rgb, np.ones((h, w, 1), np.float32)], -1)
    im = bpy.data.images.new('c', w, h, float_buffer=True); im.pixels.foreach_set(px.ravel())
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '8'
    im.save_render(path, scene=sc); bpy.data.images.remove(im)
    from PIL import Image
    m = Image.open(path); k = m.size[0] / RES
    stem = path[:-len('_master.png')]
    m.crop(tuple(int(round(v * k)) for v in CROP_LANDSCAPE)).save(stem + '_landscape.png')
    m.crop(tuple(int(round(v * k)) for v in CROP_PORTRAIT)).save(stem + '_portrait.png')
    return np.asarray(m, np.float32)


def compare(png_a, direct_png, label):
    if not os.path.exists(direct_png):
        print(label, 'no direct render to compare'); return
    from PIL import Image
    d = np.asarray(Image.open(direct_png).convert('RGB'), np.float32)
    diff = np.abs(png_a[..., :3] - d)
    psnr = 10 * np.log10(255 ** 2 / max(1e-9, (diff ** 2).mean()))
    print(f'{label}: mean |diff| {diff.mean():.2f}/255, 99th pct {np.percentile(diff, 99):.1f}/255, max {diff.max():.0f}, PSNR {psnr:.1f} dB')


os.makedirs(os.path.dirname(a.out) or '.', exist_ok=True)
lg = {g: load(os.path.join(a.lg, g + '.exr')) for g in LIGHTGROUPS if os.path.exists(os.path.join(a.lg, g + '.exr'))}
print('passes:', sorted(lg))
# B: everything on
B = sum(gains[g] * lg[g] for g in lg)
pB = save_png(post(B), a.out + '_B_master.png')
compare(pB, os.path.join(OUT, f'B{a.ref}_lit_master.png'), f'B rebuilt vs direct B{a.ref}')
# A from the same all-on frame (channel already holds the unlit fill)
pA1 = save_png(post(lg['ambient_moon'] * gains['ambient_moon']), a.out + '_A_fromlit_master.png')
compare(pA1, os.path.join(OUT, f'A{a.ref}_idle_master.png'), f'A rebuilt from all-on frame vs direct A{a.ref}')
# A from the idle frame's ambient pass (empty channel = true idle plate)
pi = os.path.join(a.lg_idle, 'ambient_moon.exr')
if os.path.exists(pi):
    pA = save_png(post(load(pi)), a.out + '_A_master.png')
    compare(pA, os.path.join(OUT, f'A{a.ref}_idle_master.png'), f'A rebuilt from idle ambient pass vs direct A{a.ref}')
