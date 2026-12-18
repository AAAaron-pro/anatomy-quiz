"""round 4: liquid-fill helper maps (numpy/Pillow; EXR via bpy).
cache/paw_fill_edge.png : 1 in the open liquid, falling to ~0.5 at the channel wall over ~2 mm (meniscus/contact line)
out/lg4/fill_flow.npy/.exr : frame-space (1600^2) normalised path distance along the channel network from the fill
pixel nearest the paw centre (0) to the farthest end (1); NaN outside the fill.   python3 scripts/prep_fill.py
"""
import sys, os, heapq, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from common import *


def box(a, r):
    for ax in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(2)], mode='edge'), axis=ax)
        a = (np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)
    return a


ml = np.asarray(Image.open(os.path.join(CACHE, 'paw_legs_mask.png')).convert('L'), np.float32) / 255
mv = np.asarray(Image.open(os.path.join(CACHE, 'paw_v_mask.png')).convert('L'), np.float32) / 255
m = np.maximum(ml, mv)
b = box(box(m, 3), 3)                       # ~2.6 mm soft falloff inside the edge (0.385 mm/px)
edge = np.clip(np.where(m > 0.5, b, 0), 0, 1)
Image.fromarray((edge * 255).astype(np.uint8)).save(os.path.join(CACHE, 'paw_fill_edge.png'))

# ---- flow distance in frame space
N = PAW_PX
small = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((N, N), Image.BILINEAR), np.float32) / 255 > 0.5
yy, xx = np.nonzero(small)
c = N / 2
k = np.argmin((yy - c) ** 2 + (xx - c) ** 2)
src = (yy[k], xx[k])
dist = np.full((N, N), np.inf); dist[src] = 0; pq = [(0.0, src)]
nb = [(dy, dx, math.hypot(dy, dx)) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx]
while pq:
    d, (y, x) = heapq.heappop(pq)
    if d > dist[y, x]:
        continue
    for dy, dx, w in nb:
        Y, X = y + dy, x + dx
        if 0 <= Y < N and 0 <= X < N and small[Y, X] and d + w < dist[Y, X]:
            dist[Y, X] = d + w; heapq.heappush(pq, (d + w, (Y, X)))
fin = np.isfinite(dist)
print('source px (frame)', src[1] + PAW_CX_PX - N // 2, src[0] + PAW_CY_PX - N // 2, 'unreached fill px', int((small & ~fin).sum()))
dn = np.where(fin, dist / dist[fin].max(), np.nan).astype(np.float32)
full = np.full((RES, RES), np.nan, np.float32)
y0 = int(PAW_CY_PX - N // 2); x0 = int(PAW_CX_PX - N // 2)
full[y0:y0 + N, x0:x0 + N] = dn
os.makedirs(os.path.join(OUT, 'lg4'), exist_ok=True)
np.save(os.path.join(OUT, 'lg4', 'fill_flow.npy'), full)
prev = np.nan_to_num(full, nan=0.0)
Image.fromarray((prev * 255).astype(np.uint8)).save(os.path.join(OUT, 'lg4', 'fill_flow_preview.png'))
try:
    import bpy
    im = bpy.data.images.new('flow', RES, RES, float_buffer=True)
    px = np.zeros((RES, RES, 4), np.float32); px[..., 0] = px[..., 1] = px[..., 2] = prev[::-1]; px[..., 3] = np.isfinite(full[::-1])
    im.pixels.foreach_set(px.ravel()); im.filepath_raw = os.path.join(OUT, 'lg4', 'fill_flow.exr'); im.file_format = 'OPEN_EXR'; im.save()
    print('wrote fill_flow.exr')
except Exception as e:
    print('exr skipped', e)
