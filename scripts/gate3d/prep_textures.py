"""Texture prep (numpy/Pillow, no bpy).
Round 2: the wall uses the photo-scanned maps as they are (no reconstructed height / synthetic joints any more),
so this only rasterises the VM paw (paw.js geometry) into masks/height maps covering the
   450x450 px icon square -> cache/paw_*.png
"""
import numpy as np, os, re, math
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = os.path.join(ROOT, 'assets/polyhaven')
C = os.path.join(ROOT, 'cache'); os.makedirs(C, exist_ok=True)


def gblur(a, sigma):
    """Periodic gaussian blur via FFT (works on float arrays)."""
    H, W = a.shape
    fy = np.fft.fftfreq(H)[:, None]; fx = np.fft.fftfreq(W)[None, :]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))


def gblur2(a, sx, sy):
    H, W = a.shape
    fy = np.fft.fftfreq(H)[:, None]; fx = np.fft.fftfreq(W)[None, :]
    g = np.exp(-2 * np.pi ** 2 * ((sx * fx) ** 2 + (sy * fy) ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))


def save16(arr, path):
    a = np.clip(arr, 0, 1)
    Image.fromarray((a * 65535).astype(np.uint16)).save(path)


# ---------------- paw ----------------
FLAME = 'M0.5 -11.5C1.5 -7.5 5.2 -5 5.2 0.4C5.2 3.6 2.9 5.8 0 5.8C-2.9 5.8 -5.2 3.6 -5.2 0.4C-5.2 -2.2 -3.6 -3.6 -2.6 -5.6C-2.2 -4.4 -1.6 -3.8 -0.8 -3.4C-1.6 -6.4 -0.8 -9.4 0.5 -11.5Z'
TOES = [(10.5, 27, -38, 0.82, -1), (24, 16, -10, 1, -1), (40, 16, 10, 1, 1), (53.5, 27, 38, 0.82, 1)]
STROKE = 6.2
RES = 2048
S = RES / 64.0


def flame_pts():
    toks = re.findall(r'[MCZ]|-?\d*\.?\d+', FLAME)
    pts, i, cur = [], 0, None
    cmd = None
    while i < len(toks):
        t = toks[i]
        if t in 'MCZ':
            cmd = t; i += 1
            if t == 'Z':
                continue
        if cmd == 'M':
            cur = (float(toks[i]), float(toks[i + 1])); pts.append(cur); i += 2; cmd = 'C'
        elif cmd == 'C':
            c1 = (float(toks[i]), float(toks[i + 1])); c2 = (float(toks[i + 2]), float(toks[i + 3])); e = (float(toks[i + 4]), float(toks[i + 5])); i += 6
            for k in range(1, 25):
                t_ = k / 24
                x = (1 - t_) ** 3 * cur[0] + 3 * (1 - t_) ** 2 * t_ * c1[0] + 3 * (1 - t_) * t_ ** 2 * c2[0] + t_ ** 3 * e[0]
                y = (1 - t_) ** 3 * cur[1] + 3 * (1 - t_) ** 2 * t_ * c1[1] + 3 * (1 - t_) * t_ ** 2 * c2[1] + t_ ** 3 * e[1]
                pts.append((x, y))
            cur = e
    return pts


def stroke(draw, pts, w):
    pts = [(x * S, y * S) for x, y in pts]
    draw.line(pts, fill=255, width=int(w * S), joint='curve')
    r = w * S / 2
    for x, y in pts:
        draw.ellipse([x - r, y - r, x + r, y + r], fill=255)


def noise(shape, scale, seed):
    rng = np.random.default_rng(seed)
    small = rng.random((max(2, shape[0] // scale), max(2, shape[1] // scale))).astype(np.float32)
    return np.asarray(Image.fromarray(small).resize(shape[::-1], Image.BICUBIC))


def paw():
    legs = Image.new('L', (RES, RES)); stroke(ImageDraw.Draw(legs), [(20, 55.5), (20, 30)], STROKE); stroke(ImageDraw.Draw(legs), [(44, 30), (44, 55.5)], STROKE)
    v = Image.new('L', (RES, RES)); stroke(ImageDraw.Draw(v), [(20, 30), (32, 50.5), (44, 30)], STROKE)
    toes = Image.new('L', (RES, RES)); d = ImageDraw.Draw(toes)
    fp = flame_pts()
    toe_centres = []
    for (x, y, rot, k, side) in TOES:
        a = math.radians(rot)
        out = []
        for px, py in fp:
            px, py = px * k * side, py * k
            rx = px * math.cos(a) - py * math.sin(a); ry = px * math.sin(a) + py * math.cos(a)
            out.append(((x + rx) * S, (y + ry) * S))
        d.polygon(out, fill=255)
        toe_centres.append((x, y))
    # irregular chiselled edges: warp masks by low-frequency noise threshold
    def rough(img, seed, amt):
        m = np.asarray(img.filter(ImageFilter.GaussianBlur(S * 0.35)), np.float32) / 255
        n = noise(m.shape, 24, seed) - 0.5 + 0.5 * (noise(m.shape, 6, seed + 7) - 0.5)
        m = np.clip((m - 0.5 + amt * n) * 6 + 0.5, 0, 1)
        return m
    pad = np.maximum(np.asarray(legs), np.asarray(v)).astype(np.float32) / 255
    padm = rough(Image.fromarray((pad * 255).astype(np.uint8)), 1, 0.25)
    toem = rough(toes, 2, 0.3)
    # height (1 = surface, 0 = bottom of carve). Bevel = blur of the mask.
    def bevel(m, px):
        return np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(px)), np.float32) / 255
    padh = np.clip(bevel(padm, S * 0.55) * 1.15, 0, 1) ** 0.8            # rounded worn channel profile
    padh = padh * (0.92 + 0.08 * noise(padh.shape, 40, 3))              # uneven bottom
    toeh = bevel(toem, S * 0.3)
    save16(padh, f'{C}/paw_pad_depth.png')      # 1 = deepest
    save16(toeh, f'{C}/paw_toe_depth.png')
    legsm = rough(legs, 1, 0.25); vm = rough(v, 1, 0.25)
    # interior "distance-like" fields for brighter centres of the molten fill
    save16(bevel(np.asarray(legs, np.float32) / 255, S * 1.2), f'{C}/paw_legs_core.png')
    save16(bevel(np.asarray(v, np.float32) / 255, S * 1.2), f'{C}/paw_v_core.png')
    save16(np.clip(bevel(np.asarray(legs, np.float32) / 255, S * 0.25) * 1.3, 0, 1), f'{C}/paw_legs_mask.png')
    save16(np.clip(bevel(np.asarray(v, np.float32) / 255, S * 0.25) * 1.3, 0, 1), f'{C}/paw_v_mask.png')
    prev = np.stack([padh, toeh, padh * 0], -1)
    Image.fromarray((prev * 255).astype(np.uint8)).resize((512, 512)).save(f'{C}/paw_preview.png')
    print('paw done')


if __name__ == '__main__':
    paw()
