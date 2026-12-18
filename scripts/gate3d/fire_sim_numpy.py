"""Fallback fire solver (Mantaflow is broken in this headless bpy 5.3.1 build, see README).
Small 3D Eulerian smoke/fire solver in numpy: semi-Lagrangian advection, buoyancy,
vorticity confinement, turbulent noise forcing, Jacobi pressure projection, fuel combustion
(fuel -> heat + smoke).  The wall is the +Y side of the domain (no-through boundary).
Output: cache/fire_np/frame_####.npz with float16 fields flame, temp, smoke  (shape X,Y,Z; Z up)
Usage: python3 fire_sim_numpy.py [--dx 0.006] [--frames 72]
"""
import numpy as np, os, sys, time, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import FIRE_DOMAIN_MIN, FIRE_DOMAIN_MAX, TOE_WORLD, CACHE

ap = argparse.ArgumentParser()
ap.add_argument('--dx', type=float, default=0.006)
ap.add_argument('--frames', type=int, default=72)
ap.add_argument('--fps', type=int, default=24)
ap.add_argument('--substeps', type=int, default=3)
ap.add_argument('--out', default=os.path.join(CACHE, 'fire_np'))
ap.add_argument('--seed', type=int, default=7)
A = ap.parse_args()
os.makedirs(A.out, exist_ok=True)
rng = np.random.default_rng(A.seed)

mn, mx = np.array(FIRE_DOMAIN_MIN), np.array(FIRE_DOMAIN_MAX)
dx = A.dx
NX, NY, NZ = [int(round(v)) for v in (mx - mn) / dx]
print('grid', NX, NY, NZ, NX * NY * NZ)
shape = (NX, NY, NZ)
X, Y, Z = np.meshgrid(np.arange(NX), np.arange(NY), np.arange(NZ), indexing='ij')
Xf, Yf, Zf = X.astype(np.float32), Y.astype(np.float32), Z.astype(np.float32)

u = np.zeros(shape, np.float32); v = np.zeros(shape, np.float32); w = np.zeros(shape, np.float32)
fuel = np.zeros(shape, np.float32); temp = np.zeros(shape, np.float32); smoke = np.zeros(shape, np.float32)
flame = np.zeros(shape, np.float32)

# --- physical-ish parameters (SI, metres / seconds) ---
BUOY = 6.5          # m/s^2 per unit temperature
COOL = 4.0          # 1/s temperature decay
BURN = 2.6          # 1/s fuel consumption (sets flame length)
HEAT = 1.0
VORT = 3.5          # vorticity confinement strength
TURB = 3.0          # m/s^2 curl-noise forcing amplitude
DRAG = 0.4

# sources: ellipsoids in the toe bowls
srcs = []
for (x, z) in TOE_WORLD:
    cx, cy, cz = (x - mn[0]) / dx, (-0.012 - mn[1]) / dx, (z - mn[2]) / dx
    r = np.sqrt(((Xf - cx) / (0.048 / dx)) ** 2 + ((Yf - cy) / (0.03 / dx)) ** 2 + ((Zf - cz) / (0.022 / dx)) ** 2)
    srcs.append(np.clip(1.2 - r, 0, 1).astype(np.float32))


def trilerp(fields, px, py, pz):
    px = np.clip(px, 0, NX - 1.001); py = np.clip(py, 0, NY - 1.001); pz = np.clip(pz, 0, NZ - 1.001)
    x0 = px.astype(np.int32); y0 = py.astype(np.int32); z0 = pz.astype(np.int32)
    fx = px - x0; fy = py - y0; fz = pz - z0
    base = (x0 * NY + y0) * NZ + z0
    out = []
    sx, sy, sz = NY * NZ, NZ, 1
    w000 = (1 - fx) * (1 - fy) * (1 - fz); w100 = fx * (1 - fy) * (1 - fz)
    w010 = (1 - fx) * fy * (1 - fz); w110 = fx * fy * (1 - fz)
    w001 = (1 - fx) * (1 - fy) * fz; w101 = fx * (1 - fy) * fz
    w011 = (1 - fx) * fy * fz; w111 = fx * fy * fz
    for f in fields:
        ff = f.ravel()
        r = (ff[base] * w000 + ff[base + sx] * w100 + ff[base + sy] * w010 + ff[base + sx + sy] * w110 +
             ff[base + sz] * w001 + ff[base + sx + sz] * w101 + ff[base + sy + sz] * w011 + ff[base + sx + sy + sz] * w111)
        out.append(r.astype(np.float32))
    return out


def grad(p):
    gx = np.zeros_like(p); gy = np.zeros_like(p); gz = np.zeros_like(p)
    gx[1:-1] = (p[2:] - p[:-2]) * 0.5; gy[:, 1:-1] = (p[:, 2:] - p[:, :-2]) * 0.5; gz[:, :, 1:-1] = (p[:, :, 2:] - p[:, :, :-2]) * 0.5
    return gx, gy, gz


def smooth_noise(scale_cells, t):
    # cheap animated band-limited noise via FFT-filtered white noise (regenerated slowly)
    n = rng.standard_normal(shape).astype(np.float32)
    F = np.fft.rfftn(n)
    kx = np.fft.fftfreq(NX)[:, None, None]; ky = np.fft.fftfreq(NY)[None, :, None]; kz = np.fft.rfftfreq(NZ)[None, None, :]
    F *= np.exp(-(kx ** 2 + ky ** 2 + kz ** 2) * (np.pi * scale_cells) ** 2)
    r = np.fft.irfftn(F, s=shape).astype(np.float32)
    return r / (r.std() + 1e-6)


noiseA = [smooth_noise(5, 0) for _ in range(3)]
noiseB = [smooth_noise(5, 0) for _ in range(3)]
pressure = np.zeros(shape, np.float32)
dt = 1.0 / A.fps / A.substeps
t0 = time.time()
step = 0
for frame in range(1, A.frames + 1):
    tf = time.time()
    for s in range(A.substeps):
        step += 1
        # --- sources (flickering inflow) ---
        for i, sm in enumerate(srcs):
            flick = 0.75 + 0.25 * np.sin(step * dt * (11 + 3 * i) + i) + 0.15 * rng.standard_normal()
            fuel = np.maximum(fuel, sm * np.clip(flick, 0.3, 1.2))
            temp = np.maximum(temp, sm * 1.0)
            w += sm * 0.6 * dt * 30
        # --- forces ---
        w += dt * BUOY * (temp - 0.15 * smoke)
        # turbulence: blend between two noise fields, refresh periodically
        ph = (step % 12) / 12.0
        if step % 12 == 0:
            noiseA = noiseB; noiseB = [smooth_noise(4.5, step) for _ in range(3)]
        hot = np.clip(temp * 2, 0, 1)
        for vel, a_, b_ in zip((u, v, w), noiseA, noiseB):
            vel += dt * TURB * hot * ((1 - ph) * a_ + ph * b_)
        # vorticity confinement
        _, wy_, wz_ = grad(w); ux_, uy_, uz_ = grad(u); vx_, vy_, vz_ = grad(v); wx_ = grad(w)[0]
        ox = (wy_ - vz_) / dx; oy = (uz_ - wx_) / dx; oz = (vx_ - uy_) / dx
        mag = np.sqrt(ox * ox + oy * oy + oz * oz)
        gx, gy, gz = grad(mag)
        gn = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-6
        Nx, Ny, Nz = gx / gn, gy / gn, gz / gn
        cvx = Ny * oz - Nz * oy; cvy = Nz * ox - Nx * oz; cvz = Nx * oy - Ny * ox
        k = VORT * dx * hot
        u += dt * k * cvx; v += dt * k * cvy; w += dt * k * cvz
        u *= (1 - DRAG * dt); v *= (1 - DRAG * dt); w *= (1 - DRAG * dt * 0.5)
        # --- advect (semi-Lagrangian) ---
        px = Xf - u * dt / dx; py = Yf - v * dt / dx; pz = Zf - w * dt / dx
        u, v, w, fuel, temp, smoke = trilerp((u, v, w, fuel, temp, smoke), px, py, pz)
        # wall at +Y (no-through) ; free elsewhere
        v[:, -1, :] = np.minimum(v[:, -1, :], 0); v[:, -2, :] = np.minimum(v[:, -2, :], 0)
        # --- projection ---
        div = np.zeros(shape, np.float32)
        div[1:-1, 1:-1, 1:-1] = 0.5 * ((u[2:, 1:-1, 1:-1] - u[:-2, 1:-1, 1:-1]) + (v[1:-1, 2:, 1:-1] - v[1:-1, :-2, 1:-1]) + (w[1:-1, 1:-1, 2:] - w[1:-1, 1:-1, :-2])) / dx
        p = pressure * 0.9
        for it in range(30):
            pn = np.zeros_like(p)
            pn[1:-1, 1:-1, 1:-1] = (p[2:, 1:-1, 1:-1] + p[:-2, 1:-1, 1:-1] + p[1:-1, 2:, 1:-1] + p[1:-1, :-2, 1:-1] + p[1:-1, 1:-1, 2:] + p[1:-1, 1:-1, :-2] - div[1:-1, 1:-1, 1:-1] * dx * dx) / 6
            pn[:, -1, :] = pn[:, -2, :]     # Neumann at the wall
            p = pn
        pressure = p
        gx, gy, gz = grad(p)
        u -= gx / dx; v -= gy / dx; w -= gz / dx
        # --- combustion ---
        burn = np.minimum(fuel, BURN * dt * fuel + 0.02 * dt) * (temp > 0.25)
        fuel -= burn
        temp += HEAT * burn * 2.0
        temp *= (1 - COOL * dt)
        smoke = smoke * (1 - 1.2 * dt) + burn * 0.6
        temp = np.clip(temp, 0, 1.5)
    flame = fuel * np.clip(temp * 1.6, 0, 1)
    np.savez_compressed(os.path.join(A.out, f'frame_{frame:04d}.npz'), flame=flame.astype(np.float16),
                        temp=temp.astype(np.float16), smoke=smoke.astype(np.float16))
    print(f'frame {frame} {time.time() - tf:.2f}s  max flame {flame.max():.2f} temp {temp.max():.2f} wmax {w.max():.2f}', flush=True)
tot = time.time() - t0
with open(os.path.join(A.out, 'bake_log.txt'), 'w') as fh:
    fh.write(f'grid {NX}x{NY}x{NZ} dx {dx} frames {A.frames} substeps {A.substeps} total {tot:.1f}s per_frame {tot / A.frames:.2f}s\n')
print('done', tot)
