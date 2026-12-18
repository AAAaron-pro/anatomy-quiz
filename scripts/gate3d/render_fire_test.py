"""Fire motion check: render N consecutive sim frames (480x480 crop of the master around the paw,
low samples) and assemble out/fire_test.mp4.  python3 render_fire_test.py [--start 27 --n 24 --samples 8]"""
import subprocess, sys, os, argparse, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import OUT
ap = argparse.ArgumentParser(); ap.add_argument('--start', type=int, default=27); ap.add_argument('--n', type=int, default=24); ap.add_argument('--samples', type=int, default=8)
a = ap.parse_args()
d = os.path.join(OUT, 'fire_test_frames'); os.makedirs(d, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
t0 = time.time()
for i in range(a.n):
    f = a.start + i
    subprocess.run([sys.executable, os.path.join(here, 'render_still.py'), '--state', 'lit', '--res', '1600', '--samples', str(a.samples),
                    '--border', '560,420,1040,900', '--fire-frame', str(f), '--out', os.path.join(d, f'f{i:03d}')], check=True,
                   stdout=subprocess.DEVNULL)
    os.remove(os.path.join(d, f'f{i:03d}.exr'))
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '24', '-i', os.path.join(d, 'f%03d_master.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', os.path.join(OUT, 'fire_test.mp4')], check=True)
print(f'fire test: {a.n} frames in {time.time() - t0:.1f}s')
