"""Shared constants for the gate scene (all key numbers in one place).
World: wall = XZ plane at y=0 facing -Y; floor = z=0; camera on -Y looking +Y.
"""
import os, math
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets/polyhaven')
CACHE = os.path.join(ROOT, 'cache')
OUT = os.path.join(ROOT, 'out')
FIRE_CACHE = os.path.join(CACHE, 'fire_np3')

# ---- framing (master 1600x1600) ----
RES = 1600
VIS_WIDTH = 2.8                 # m visible at wall plane
CAM_DIST = 3.5                  # m camera -> wall
CAM_HEIGHT = 0.5                # m above floor; horizon at image centre
SENSOR = 36.0
FOCAL = SENSOR * CAM_DIST / VIS_WIDTH      # 45 mm
PX_PER_M = RES / VIS_WIDTH                 # 571.43
FLOOR_Y_PX = RES / 2 + CAM_HEIGHT * PX_PER_M   # 1085.7 px
PAW_PX = 450
PAW_CX_PX, PAW_CY_PX = 800, 752
PAW_SIZE = PAW_PX / PX_PER_M               # 0.7875 m
PAW_CX = (PAW_CX_PX - RES / 2) / PX_PER_M  # 0
PAW_CZ = CAM_HEIGHT + (RES / 2 - PAW_CY_PX) / PX_PER_M   # 0.584 m
VB = 64.0
U = PAW_SIZE / VB                          # metres per viewBox unit
CROP_LANDSCAPE = (0, 329, 1600, 1229)      # box (l, t, r, b) exclusive
CROP_PORTRAIT = (350, 0, 1250, 1600)


def vb_to_world(u, v):
    """paw.js viewBox coords (y down) -> world (x, z) on the wall plane."""
    return PAW_CX + (u - VB / 2) * U, PAW_CZ + (VB / 2 - v) * U

TOES = [(10.5, 27, -38, 0.82, -1), (24, 16, -10, 1, -1), (40, 16, 10, 1, 1), (53.5, 27, 38, 0.82, 1)]
# toe "bowl" (fuel source) = centroid of the flame-shaped engraving, slightly below the toe origin
TOE_WORLD = [vb_to_world(x, y + 1.0) for (x, y, r, k, s) in TOES]

# ---- wall ----
WALL_TILE = 2.0                 # m (medieval_blocks_03, real size)
PAD_DEPTH = 0.02                # m carved pad channel
TOE_DEPTH = 0.0045              # m toe engraving
WALL_X = (-1.75, 1.75)
WALL_Z = (-0.05, 2.15)
WALL_NORMAL_STRENGTH = 1.0
FILL_LEVEL = 0.005              # m below the wall face: surface of the molten fill in the channel

# ---- floor ----
FLOOR_TILE = 1.5                # cobbles scaled down 25 %
FLOOR_DISP = 0.04
WATER_PCT = 46                  # puddle surface at this percentile of cobble height

# ---- lights / colours ----
MOON_COLOR = (0.52, 0.66, 1.0)
MOON_W = 4400.0                 # spot, raking from upper left
MOON_LOC = (-3.0, -1.5, 2.6)
MOON_AIM = (0.4, 0.0, 0.5)
BOUNCE_W = 40.0                 # weak warm-neutral bounce (area, lower right, front)
BOUNCE_COLOR = (1.0, 0.86, 0.70)
FILL_STRENGTH = 0.010           # world background
WORLD_COLOR = (0.16, 0.20, 0.28)
LEGS_COLOR = '#c3cad4'
SPILL_SHEET_Y = -0.025          # hidden diffuse-only copy of each glow sheet, in front of the wall
SPILL_SHEET_GAIN = 8.0
REFL_W = 30.0                   # glossy-only soft 'sky window' behind camera, linked to the molten fill only
LEGS_GLOW = (0.26, 0.55, 1.0)   # linear: #c3cad4 hue (214 deg) with saturation pushed so it reads as coloured light
V_COLOR = '#ff6b5c'
LEGS_EMIT = 1.1
V_EMIT = 1.25
SPILL_GAIN = 4.0              # emission seen by non-camera rays (light on walls/stone) relative to camera rays
FLAME_LIGHT_W = 3.0             # per flame light (soft sphere)
FLAME_LIGHT_K = 2100
FLAME_LIGHT_RADIUS = 0.05
FLAME_FRONT = 0.12              # m in front of the wall
FLAME_UP = 0.15                 # m above the toe centre
EXPOSURE = -1.6                 # stops, same for idle and lit (passes are additive)
LOOK = 'AgX - Medium High Contrast'
VIGNETTE = 0.28
LIGHTGROUPS = ['ambient_moon', 'paw_legs', 'paw_v', 'flame_0', 'flame_1', 'flame_2', 'flame_3', 'door_light']

# ---- fire sim ----
FIRE_DOMAIN_MIN = (-0.43, -0.16, 0.56)
FIRE_DOMAIN_MAX = (0.43, 0.0, 1.36)
FIRE_RES = 160
FIRE_FRAMES = (1, 72)
FIRE_STILL_FRAME = 50


def hex_lin(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def post(rgb, bloom=1.0):
    """linear post shared by render_still and comp_preview: bloom of very bright parts + vignette"""
    import numpy as np
    h, w = rgb.shape[:2]
    if bloom > 0:
        lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        bright = rgb * np.clip((lum - 0.8) / 2.0, 0, 1)[..., None]
        acc = np.zeros_like(rgb)
        fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
        for sigma, wgt in ((0.004, 0.5), (0.015, 0.3), (0.05, 0.2)):
            s = sigma * w
            g = np.exp(-2 * (np.pi * s) ** 2 * (fx ** 2 + fy ** 2)).astype(np.float32)
            for c in range(3):
                acc[..., c] += wgt * np.real(np.fft.ifft2(np.fft.fft2(bright[..., c]) * g))
        rgb = rgb + 0.10 * bloom * acc
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    r2 = ((xx / w - 0.5) ** 2 + (yy / h - 0.47) ** 2) / 0.5
    rgb = rgb * (1 - VIGNETTE * np.clip(r2, 0, 1) ** 1.3)[..., None]
    return rgb.astype(np.float32)

# ---- round 3: door ----
DOOR_W = 1.25
DOOR_TOP = 1.215                # m above floor (row ~392; landscape crop top 329 + 35 = 364)
DOOR_BOTTOM = -0.03             # below the floor surface (wall bottom is -0.05)
DOOR_THICK = 0.16                # round 4: whole ashlar blocks 16 cm deep
CRACK_T0 = 2.4
BREAK_T0 = 3.7
SUN_K = 5800
SUN_STRENGTH = 3.5             # emissive backdrop behind the wall (far brighter than anything else)
SUN_AREA_W = 22000.0            # area light inside the chamber, pointing at the opening
HAZE_DENSITY = 0.012            # 1/m, only in the door state (round 4: thinner, forward scattering)
HAZE_ANISO = 0.82
CRACK_GLOW = 14.0               # emission of fracture faces from scattered light inside the cracks (door_light)
CHANNEL_PALE = 0.50             # round 3: blend of the channel floor toward a pale fine grey inlay
MOON_SOFT = 0.45                # round 3: larger moon -> softer cast shadow inside the channel (was 0.12)
FLAME_SPEC_W = 60.0            # glossy-only flame twins (specular highlights on the liquid fill)

# ---- round 4: liquid fill (flat surface 5 mm below the face, low self-glow) ----
FILL_EMIT_LEGS = 0.16          # self-glow (camera rays), legs
FILL_EMIT_V = 0.42             # self-glow, V (brightest, most saturated element)
FILL_SPILL_GAIN = 6.0          # indirect rays see the fill brighter (coloured spill on stone / puddles)

# ---- round 5: the VM is the door ----
CAM_PUSH_T0 = 5.7
CAM_PUSH_T1 = 6.9
CAM_AIM = (0.0, 0.0, 0.37)
CAM_END_DIST = 1.3              # m from the wall at the end of the push
WHITE_T0, WHITE_T1, WHITE_HOLD = 6.1, 6.9, 7.15
# round 5 fill: self-luminous liquid (between round 3 and round 4 glow)
FILL5_EMIT_LEGS = 0.72
FILL5_EMIT_V = 1.05
FILL5_SPILL_GAIN = 6.0


def comp_white(rgb, t):
    """comp white-out: exposure + bloom ramp 6.1 -> 6.9 to pure white, white hold to 7.15 (linear in, linear out)"""
    import numpy as np
    if t <= WHITE_T0:
        return rgb
    k = min(1.0, (t - WHITE_T0) / (WHITE_T1 - WHITE_T0))
    k = k * k * (3 - 2 * k)
    rgb = rgb * (2.0 ** (7.0 * k))                     # +7 stops
    rgb = post(rgb, bloom=1.0 + 12.0 * k) if k > 0 else rgb
    return (rgb * (1 - k) + 1000.0 * k).astype(np.float32) if k >= 1.0 else (rgb + 50.0 * k ** 3).astype(np.float32)
SUN5_W = 900.0                 # round 5: area 'sun' behind the VM hole (the hole is ~0.4 m, much smaller than round 4's)
SUN5_LOC = (0.0, 0.85, 1.05)
SUN5_AIM = (0.0, -0.75, 0.0)
