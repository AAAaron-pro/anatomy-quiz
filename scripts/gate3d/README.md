# gate3d — look-dev for the stone-wall gate opening (Blender 5.3.1 `bpy`, Cycles CPU)

All key numbers (framing, sizes, light strengths, colours, fire domain) live in `scripts/common.py`.
World: wall = XZ plane at y=0 facing -Y, floor at z=0, camera at (0, -3.5, 0.5) looking +Y, 45 mm lens on a
36 mm sensor, so 2.8 m spans the frame width at the wall; floor/wall junction at y≈1085 px, paw square
450 px centred at (800, 752).

## Round 2 (look-dev v2) — what changed
- **Wall = the scan as it is.** `medieval_blocks_03` diff (sRGB, untouched) x its AO map, `nor_gl` at strength 1.0,
  `rough` map, real 2.0 m tile. Only grading: a gentle large-scale damp darkening near the floor and a very soft
  large-scale grime multiply (noise, 0.6/m) to break repetition. No reconstructed height, no synthetic joints, no speckle.
  True (adaptive) displacement is used ONLY for the carved paw (`displacement_method = BOTH`).
- **Carving**: pad 2 cm (`paw_pad_depth.png` with a noise-jittered worn bevel), channel floor slightly lighter/smoother
  (normal strength 0.45, roughness -0.15), contact darkening at the inner corners. Toes 4.5 mm, identical treatment for all
  four (subtle dust darkening + smoother normal), so they read as engravings under raking light.
- **Idle light**: cool spot "moon" raking from the upper left (~25 deg to the wall), soft falloff to the lower right,
  weak warm-neutral disk bounce from the lower right (no glossy), faint cool world, numpy vignette. Exposure -1.6, AgX
  Medium High Contrast, identical for idle and lit (passes are additive).
- **Lit paw**: emissive Principled sheets inside the channel (fill level 5 mm below the face) with a coat layer, ripple +
  meniscus bump, darker toward the channel walls, brighter core and faint veins. Legs = #c3cad4 hue with saturation pushed
  (linear 0.26/0.55/1.0), V = #ff6b5c. Coloured spill: indirect rays see the fill 2x brighter (Light Path), plus a hidden
  diffuse-only copy of each sheet 2.5 cm in front of the wall (same light group). A glossy-only soft "sky window" behind
  the camera, light-linked to the fill only, gives it real reflections.
- **No fire geometry**: each flame = warm 2100 K soft point light (3 W, r 5 cm) 12 cm in front of the wall, 15 cm above
  the toe, invisible to camera and glossy. Fire will be composited from footage.
- **Light-group passes**: `ambient_moon` (moon + bounce + world + fill reflection window), `paw_legs`, `paw_v`,
  `flame_0..3`. `render_still.py --lg-dir DIR` builds a CPU compositor graph: each `Combined_<group>` pass is denoised
  separately with OIDN (Denoise node fed with Denoising Albedo/Normal, HDR) and written as `DIR/<group>.exr` (linear,
  32-bit, no bloom). NB: the compositor must be set to CPU (`render.compositor_device='CPU'`) headless, otherwise it
  tries to open a GPU context and aborts.
- `scripts/comp_preview.py` rebuilds A/B from the passes (sum in linear, same `common.post` bloom + vignette, same AgX)
  and prints the difference against the direct renders. `--gains paw_v=0.5,flame_2=1.3` for animation tests.
- The old fire tooling (`fire_sim_numpy.py`, `bake_fire.py`, `render_fire_test.py`) is no longer used by the build and
  was not updated for the new `common.py` (it referenced removed constants).
- Round-1 scripts backed up in `cache/*_round1.py.bak`.

## Scripts (run in this order; all plain `python3`)
| script | what it does | time |
|---|---|---|
| `scripts/prep_textures.py` | numpy/Pillow only. Rasterises the paw.js geometry (M legs, V, 4 flame-shaped toes) at 2048² with noisy chiselled edges and blurred bevels → `cache/paw_*.png`. (Round-1 wall height reconstruction removed.) | ~3 s |
| `scripts/fire_sim_numpy.py` | **fire simulation** (stands in for Mantaflow, see below). A small 3D Eulerian gas/fire solver in numpy: semi-Lagrangian advection, buoyancy, vorticity confinement, curl-noise turbulence, Jacobi pressure projection, fuel→heat combustion, wall boundary at +Y. 172×32×160 grid (5 mm voxels), 3 substeps per frame. Writes `cache/fire_np3/frame_####.npz` (flame/temp/smoke, float16). | ~1.5–2 s per frame, 60 frames ≈ 90 s |
| `scripts/bake_fire.py` | The Mantaflow setup (domain plus 4 fire-flow emitters with animated noise), kept for when Mantaflow works. **It fails in this build** (see below). | – |
| `scripts/build_scene.py` | `build(state='idle'|'lit', res, samples)` builds everything from scratch (see Round 2 notes above). | ~1–2 s |
| `scripts/render_still.py --state idle|lit --res 1600 --samples N --out out/X [--crops] [--border x0,y0,x1,y1] [--lg-dir out/lg]` | Renders, applies `common.post` (bloom + vignette) to the linear image, saves `X.exr` and `X_master.png` (AgX); `--crops` writes landscape/portrait; `--lg-dir` writes per-light-group OIDN-denoised EXRs. Times → `out/render_times.log`. | see below |
| `scripts/render_fire_test.py` | Renders 24 consecutive sim frames as 480² crops around the paw at 6 spp and builds `out/fire_test.mp4`. | ~15 s/frame |

Light groups: see Round 2 notes; passes are written with `--lg-dir`.

## Caches
- `cache/wall_height.png` (16-bit), `cache/paw_*.png` (masks and depths), previews `cache/*preview*.png`
- `cache/fire_np3/` = the fire sim in use (60 frames; the still uses frame 50). `fire_np`, `fire_np2` are earlier tuning runs.

## Known failures in headless bpy 5.3.1
- **Mantaflow is unusable**: `bpy.ops.fluid.bake_all()` dies inside the generated manta Python script
  (`AttributeError: 'LevelsetGrid' object has no attribute 'setConst'`, then a C++ abort). Replay-cache stepping fails with
  `NameError: fluid_data_dict_final_s2`, which looks like the embedded manta scripts not working with this Python 3.13 build.
  There is also no `openvdb` Python module to write VDBs, hence the numpy solver + atlas-texture volume.
- CUEW warning (no CUDA) is harmless. OIDN, adaptive subdivision and light groups work.
- The compositor is not used: bloom is done in numpy on the linear float buffer, and the PNG is written through `Image.save_render` so the AgX view transform is applied.

## Timings (4-core CPU)
see `out/render_times.log`. Iteration: 500² at 32 spp ≈ 13 s (idle); 900² crop at 16 spp ≈ 40–47 s (lit).

## Round 2 timings (measured, 4-core CPU)
- Iteration: 800² @ 16 spp ≈ 17 s (idle or lit); 1600-scale border crop 400–480 px wide @ 16 spp ≈ 21–27 s.
- Final B2 (lit, 1600² @ 64 spp adaptive, all 7 light-group passes + per-group OIDN denoise in the compositor): render 238 s, total 241 s.
- Final A2 (idle, 1600² @ 64 spp, + lg_idle passes): render 223 s, total 226 s.
- `comp_preview.py` (load 7 EXRs, sum, bloom, AgX, crops, comparisons): ~12 s.
- Pass rebuild check: B rebuilt vs direct B2 = mean |diff| 1.2/255, 99th pct 11/255, PSNR 40 dB (difference = per-group vs
  whole-image denoising). A from the idle frame's ambient pass = identical to direct A2 (only one group contributes, so
  both denoise the same data). A from the all-on frame's ambient pass differs only inside the channel (unlit fill there).

## Round 3 (look-dev v3) — door, idle readability, liquid fill
New file `scripts/door.py` (pure numpy; `python3 scripts/door.py` writes `out/door_layout.png`). Round-2 scripts backed
up in `cache/*_round2.py.bak`.

### Door (state `door`)
- **Outline** `door_outline()`: seeded angular broken portal, 1.25 m wide, floor (z=-0.03, under the floor surface) to
  z=1.215 m (row ~392, i.e. >35 px inside the landscape crop), centred on the paw. 15 key points + 1-2 sharp kinks per
  segment, densified to 2.5 cm with chisel jitter.
- **Shards** `door_shards()`: 13 Voronoi cells (6 spread seeds for the big pieces + 7 clustered around the paw for the
  small ones) clipped to the outline (Sutherland-Hodgman), crack edges densified with canonical direction and warped by a
  global wobble field + position-hashed jitter, so neighbouring shards share exactly the same jagged edge. Each shard is a
  12 cm slab: front = `WallMat` (same object==world coordinates, so scan UVs, carved paw displacement and paw fill continue
  exactly), sides/back = `BrokenMat` (scan albedo box-projected, darker/desaturated, rough, rock bump + displacement fading
  to 0 at the front/back edges). The wall gets the matching hole with a 12 cm broken rim (`BrokenMat`).
  The lit paw fill and spill sheets are cut into per-shard pieces that travel with their shard.
- **Light behind**: closed "sun chamber" behind the wall (5800 K emissive back 60, sides 15) + 15 kW 5800 K area light
  aimed through the opening; haze = homogeneous Principled Volume box in front of the wall, density 0.06/m, anisotropy 0.55,
  **door state only**, ramped in from t=2.4 to 2.8, and light-linked so that ONLY the door light scatters in it (moon,
  bounce, flame lights exclude it) -> the idle/lit look is not fogged. All in light group `door_light` (also the crack
  glow emission of the fracture faces = light scattered inside the hairline cracks, `CRACK_GLOW` x crack(t)).
- **Animation** `door_state(t, shards)` (deterministic, seconds):
  - crack 2.4->3.6: per shard staggered by distance from the paw, a few mm forward/outward, <=0.6 deg rotation and a 1.6 %
    contraction (opens 1-3 mm gaps on every edge, including the outline); crack glow ramps 0->1 by 3.7.
  - break 3.7->~4.6: procedural (fallback, see below): small/central pieces first, heavier later; tip forward about the
    front-bottom edge, pushed out toward the camera, ballistic fall after 0.12 s, slight spin, clamped on the floor.
  - push/white 4.4->5.4: compositing (not done here).
- **Rigid body**: Bullet bake via `bpy.ops.ptcache.bake_all` WORKS headless (30 frames of 13 convex-hull shards in 0.02 s,
  test `/tmp/rb_test.py`-style), but a naive setup explodes because touching convex hulls of the pre-fractured shards
  inter-penetrate (pieces fly 2-3 m sideways). Not integrated in this round; recipe for next round: shrink shards 2 mm,
  collision margin 0.001, wall rim = passive MESH shape, shards `kinematic` (keyed `rigid_body.kinematic`) during the crack
  phase, switched to dynamic at t=3.7 with an initial forward push, cache from frame 58 (t=2.4) at 24 fps.
- Render any t: `python3 scripts/render_still.py --state door --t 3.4 --res 1600 --samples 24 --crops [--mblur] --out out/X`
  (`--mblur`: object motion blur, keys at t +-1/24 s, shutter 0.25).
- Memory: adaptive subdivision on skinny tessellated triangles blew 15 GB at 1600^2. Fix: true displacement only on the
  shards that carry the paw, `cycles.max_subdivisions = 7` in the door state, wall-with-hole without adaptive subdivision.
  The idle/lit states still use the original single-quad wall (no hole) — identical look to round 2 outside the carving.

### Idle (A3) / lit (B3)
- Channel floor = paler, finer grey inlay (`CHANNEL_PALE`, normal map flattened x2.2 there), side walls slightly darker;
  moon `shadow_soft_size` 0.12 -> 0.45 (`MOON_SOFT`) so the cast shadow no longer hides half of the M. Toes unchanged.
- Fill: emission ~half (`LEGS_EMIT` 1.1, `V_EMIT` 1.25) with spill gains doubled so the coloured light on the stone stays;
  sharper core falloff (dark toward the channel walls); meniscus bump (rises steeply at the walls) + distorted-wave flow
  ripples; base roughness 0.12, coat 0.02; glossy-only flame twins (`FlameSpec0..3`, 60 W, light-linked to the fill only,
  same `flame_i` group) for warm specular highlights on the liquid.

### Light groups
`LIGHTGROUPS` now also has `door_light`. `out/lg3/` = per-group OIDN-denoised EXRs of the final B3 frame,
`out/lg3_idle/` = idle frame passes. `python3 scripts/comp_preview.py` (defaults now lg3 / lg3_idle / ref 3) rebuilds A3/B3
-> `out/comp3_*`.

### Round 3 timings (measured, 4-core CPU, 1600^2, adaptive sampling + OIDN)
- C2_break (t=4.15, 24 spp, motion blur, haze): render 280 s. C1_cracks (t=3.4, 24 spp, haze): render 334 s.
- B3_lit (40 spp + 8 light-group passes): 155 s. A3_idle (40 spp + passes): 148 s. comp_preview: ~15 s
  (B rebuilt vs direct B3 PSNR 38 dB; A from idle passes identical).
- Iteration: door 400^2 @ 16 spp ≈ 13-35 s; 760x720 border crop at 1600 scale @ 16 spp ≈ 69 s.
- Door sequence budget (~55 frames, t 2.4->4.7): ~5-5.5 min/frame as is ≈ 5 h. To get under ~3 min/frame:
  render region = door + floor (`--border 380,330,1220,1600`, ~45 % of the frame; the rest of the wall comes from the idle
  plate since only door_light/haze change there — but NB the haze glow spreads over the whole wall in the break phase, so
  use the region only for 2.4-3.7), 16 spp (OIDN copes; the haze is homogeneous so no volume stepping cost),
  `max_bounces 4 / diffuse 2 / glossy 2`, `sample_clamp_indirect 4`, motion blur only from t>=3.7, light tree on (default).

## Round 4 (look-dev v4) — ashlar-block door, liquid fill
Round-3 scripts backed up in `cache/*_round3.py.bak` (+ `cache/README_round3.md.bak`).

### Door = whole stone blocks of the scan (`scripts/door.py`, `scripts/door_sim.py`)
- **Joint layout measured, not invented**: the `medieval_blocks_03` albedo was mapped into master-frame space with the exact
  wall UV (`x/2+0.31, z/2+0.12`), course joints located from row minima (rows 539 / 777 / 1006; floor 1085.7) and vertical
  joints per course from column minima, then hand-checked/corrected against the approved A3 render
  (`out/iter4/joint_overlay.png`, `out/iter4/door_layout4.png`; `python3 scripts/door.py` redraws it).
- **7 whole blocks** (`door.BLOCK_PX`): course A (rows 539-777) x 469-879 / 879-1098, course B (777-1006) x 386-802 / 802-1303,
  course C (1006-floor) x 452-654 / 654-1033 / 1033-1185. The scan's blocks are big (0.4-0.9 m), so only 7 whole blocks fit
  the 1.2-1.6 m x <=1.22 m brief (the next course up would put the top above row 364). Stepped opening 1.60 m wide x 0.96 m
  high (top at row 539), all four paw blocks included.
- **Block geometry** (`build_scene.block_mesh`): 16 cm deep gridded box, 3 mm rounded arrises, noise + 9 chip "bites" on the
  sides/back; front vertices only move in-plane near the edge, so the front keeps the identical `WallMat` mapping (carved
  paw with true displacement only on the 4 paw blocks, adaptive subdivision, `max_subdivisions 7`). **Hollow-bedded
  (tapered) backs**: like real ashlar the joint is tight at the face (2 mm) and opens toward the back (2.5 cm per side); the
  wall hole widens the same way (2 cm). Without this the camera cannot see through a 2 mm x 16 cm joint off-axis.
  Side/back = `BrokenMat`: rough dressed stone, patchy pale lime-mortar remnants, bump only, **no emission**.
- **Mortar plugs**: each of the 26 joints has a 3 cm strip at y = 7 mm (the tight front lip) with its own material:
  opaque pale mortar -> ragged holes (noise threshold driven by `fail`) -> gone at the break. All leak light is the real
  5800 K sun chamber + area light (`door_light`) seen through those holes. Failure order: joints round the paw first, the
  outline last (all started by 3.22 s), `fail` saturates at 0.6-0.9 (mortar still partly blocks) until the break.
- **Crack motion** (`door.crack_mats`): each block shifts 1-4 mm (mostly toward the camera, slight settle) and tilts
  0.1-0.4 deg as its joints fail.
- **Break = Bullet rigid body** (`python3 scripts/door_sim.py [--preview out/iter4/sim_preview.png]`, 0.4 s): convex hulls,
  2400 kg/m^3 (60-135 kg per block), friction 0.75, restitution 0.08, margin 1 mm, 48 fps, 20 substeps, 30 iterations; wall
  with the hole = passive MESH, floor = passive box. Blocks are kinematic (keyed `rigid_body.kinematic`) until release:
  A course at 3.80 s, B 3.94, C 4.10 (+ small per-block offsets); a hidden kinematic ram behind each block's upper part
  shoves it out (1.3/1.2/0.8 m/s) -> the A and B blocks tip forward, fall and tumble onto the floor, C blocks slide out
  ~25 cm. Stable (no explosions). Baked to `cache/door_sim.npz`; `door.door_state(t)` interpolates it (the small crack
  offsets fade out over 0.15 s after 3.7). Pitfall fixed: a ram must not move in the first two sim frames, otherwise its
  block starts interpenetrating and explodes.
- **Haze**: density 0.022/m (x1.6 when open), anisotropy 0.72, lit only by the door light (light linking as before).
- `build_scene.update_t(sc, t)` re-poses an already built door scene (blocks, fill pieces, mortar, haze).

### Liquid fill (Task 2)
- Same flat sheet 5 mm below the face, new material: uniform colour (V `#ff6b5c`, legs = 50/50 of the pushed ice-blue and
  `#c3cad4`), low self-glow (`FILL_EMIT_V 0.42`, `FILL_EMIT_LEGS 0.16` camera rays; x6 for indirect rays = spill),
  roughness 0.05 + coat 0.6, subsurface 0.35, flat surface with a narrow concave meniscus + gentle flow ripples, thin dark
  contact line (`cache/paw_fill_edge.png`, `scripts/prep_fill.py`). The fake tube shading (dark-edge body, hot core) is gone.
- Big fix: the hidden spill sheets used to light the liquid itself (flat bright paint look); now they are light-linked to
  exclude the fill (`PawFillExcl`). The glossy "sky window" is smaller/dimmer (`REFL_W 30`, 0.9 x 0.35 m).
- `out/lg4/fill_flow.npy` / `.exr` (+ `_preview.png`): frame-space path distance along the channel from the fill pixel
  nearest the paw centre (832, 774) = 0 to the farthest end = 1, NaN (EXR: 0, alpha 0) outside.

### Sequence
`python3 scripts/render_sequence.py --t0 2.4 --t1 4.7 --fps 24 --out out/seq` builds once, renders 56 frames
(frame = round(t*24), 58..113), skips frames already on disk, writes `out/seq/exr/door_####.exr` (linear beauty incl.
`door_light`, pre-bloom) + `out/seq/door_####.png` (AgX after bloom/vignette), times in `out/seq/times.log`.
Defaults = recommended settings: 1600^2, 20 spp adaptive + OIDN, bounces 4 (diffuse 2, glossy 2, transmission 4),
indirect clamp 4, no motion blur. `--times a,b,c --sheet x.png` makes contact sheets (`out/door_sheet.png`: 480 px, 12 spp).

### Round 4 timings (measured, 4-core CPU shared with another job, 1600^2)
- C1b_cracks (t=3.4) with the sequence settings (20 spp, bounces 4/2/2, clamp 4, haze): **render 157 s** (161 s total).
- C2b_break (t=4.15), same settings: **render 116 s** (119 s total). -> the 56-frame sequence is ~2-2.7 min/frame,
  ~2.2 h total (no border render needed). Build once ~4 s; rigid-body bake 0.4 s.
- B4_lit (40 spp + 8 light-group passes): 158 s. Idle passes (40 spp): 151 s.
- Iteration: 480^2 @ 12 spp door frame 7-10 s; 1600-scale 980x600 border @ 12 spp ~30 s; paw crop 480x440 @ 16 spp ~25 s.
- Outputs: `out/C1b_cracks_*`, `out/C2b_break_*`, `out/B4_lit_*`, `out/door_sheet.png`, `out/lg4/` (B4 frame passes; the
  `door_light` pass is black there because the door is closed and has no leaks) + `fill_flow.*`, `out/lg4_idle/`.

## Round 5 — the VM itself is the door
Round-4 scripts backed up in `cache/*_round4.py.bak` (+ `cache/README_round4.md.bak`). The ashlar-block door
(`door.py`/`door_sim.py` round 4, `cache/door_sim.npz`) is retired; the old block/mortar functions are still in
`build_scene.py` but no longer called. Idle look untouched (`out/lg4_idle/` stays valid); wall/floor/moon/framing unchanged.
All renders this round: Cycles `threads_mode FIXED, threads = 2` (machine shared) -> times are ~2x a solo 4-thread run.

### Opening + plug (`scripts/door.py`, pure numpy; `python3 scripts/door.py` -> `out/iter5/vm_layout.png`)
- Opening = M silhouette (legs + V strokes at the outer edge of the carved channel, `R_VB = 3.55` vb units), including the
  triangles below the V and the band between the leg bottoms, excluding the wedge above the V (hanging tooth). Tooth tip broken
  off at `Z_CUT`: lowest tooth point z = 0.483 m; sill z = 0.241; lower band 0.40 m wide -> 0.24 m clearance.
- Built as the union of 3 CONVEX parts (left/right upper, lower band) so every Voronoi cell clipped to a part is convex.
  24 seeds (9 sparse "big chunk" seeds on legs/band, the rest dense round the V apex) -> 30 pieces (1-140 cm^2), 10-14 cm deep.
- One smooth position-only warp field (`door.warp`) bends every boundary: ~2 mm everywhere (jagged cracks), chips up to
  ~1 cm along the outline, a big irregular break at the tooth tip. Hole outline and pieces use the same field -> exact fit.
- `build_scene.build_vm_door`: wall = the original single-quad wall with the hole cut by an alpha mask
  (`cache/vm_hole_mask.png`, `WallMatHole`), rough 16 cm reveal tube (`FractureMat`, noise-displaced, no caps);
  pieces = rough prisms, front = `WallMat` (object coords == world at rest), sides/back = `FractureMat` (fresh, slightly
  lighter/dustier broken stone, bump, not emissive). Fill/spill sheets are split per piece and follow it.
- Crack phase 2.40-2.60 (`door.crack_mat`): pieces shift 0.6-2 mm out/down and tilt <=0.25 deg, staggered from the V apex
  -> dark hairlines that open slivers of the back light; 9 procedural crumbs drop out of the cracks 2.45-2.62.
- Fill cooling: object property `dim` (0 .. 0.75) read by the fill + spill materials, ramps over 1 s after each piece lands.

### Rigid body (`python3 scripts/door_sim.py [--preview out/iter5/sim_preview.png]`, ~1.5 s) -> `cache/door_sim5.npz`
- Proxies: each piece = its convex unwarped cell offset 4 mm inward (true edge offset), depth-6 mm; wall = passive MESH tube
  along the unwarped outline grown 1 mm + passive box under the sill; floor = passive box + a passive heightfield of the real
  cobbles (same disp map/tiling as the render floor) in front of the door.
- Pieces are dynamic but `use_start_deactivated` (asleep = held in place); a hidden kinematic ram behind each piece (all rams
  behind the deepest piece) touches it at its release time (cascade 2.60-2.90, lower/central first): sill pieces get 6 cm of
  push so they tip over the sill, the rest ~1-3 cm; neighbours wake each other. 2400 kg/m^3, friction 1.0, restitution 0.02,
  damping 0.3/0.9, 48 fps, 20 substeps, 30 iterations. Deterministic, stable (no explosions).
- Pitfalls found: (1) rams made with `primitive_cube_add` exploded the sim (rams are now plain meshes); (2) a spurious segment in
  the outline tracing made the tube cut through the pieces; (3) kinematic->dynamic keyed switching left pieces floating.
- Rolling resistance (documented post-process): Bullet has no rolling friction and compact chunks rolled into the rabbit's spot,
  so after a piece first reaches the floor its further horizontal travel is scaled by 0.2. Result: all pieces down by 3.6 s
  (a few small rotations until ~3.9), rubble within y >= -0.456, nearest piece 0.21 m from (0.05, -0.55).

### Light through the door (`door_light`)
- Chamber back now has a blinding core and a warm (4300 K) falloff toward the edges; a 0.7 m 5800 K area "sun" behind/above the
  hole (`SUN5_*`) aims down through it -> shafts in the haze (0.012/m, anisotropy 0.82, only door light scatters) and a pool +
  long reflections on the wet cobbles; rim light on rubble/tooth is real light from it.

### Camera / comp / rabbit hook
- `build_scene.camera_state(t)`: static until 5.7, eased dolly along the line to (0,0,0.37), 1.3 m from the wall at 6.9, the
  view rotates from level to the aim with the same ease. `render_sequence.py` applies it every frame (`render_still.py --camera`).
- `common.comp_white(rgb, t)`: +7 stops exposure and growing bloom 6.1 -> 6.9 to pure white, white hold to 7.15 (applied to the
  sequence PNGs; EXRs stay raw; `--no-white` to skip).
- `--rabbit` on `render_still.py` / `render_sequence.py`: lazily imports `scripts/rabbit.py` (`build() -> handle`,
  `pose(handle, t)`); missing file or an exception -> printed and ignored, nothing changes.

### Lit fill (Task 2)
- Self-luminous liquid: dark body albedo, colour from emission (`FILL5_EMIT_V 1.05`, `FILL5_EMIT_LEGS 0.72`, indirect x6 = spill),
  hotter (and slightly warmer) along the channel centre line, slow distorted flow bands + voronoi caustic mottling, thin dark
  contact line, coat 0.5. V `#ff6b5c` pushed slightly more saturated for AgX, legs pale ice-blue (62 % pushed blue / 38 % #c3cad4).
- `out/lg5/` = B5 light-group passes (same groups as lg4) + `fill_flow.*` (copied: channel geometry unchanged).

### Displacement bug found and fixed this round
- Some warped piece prisms came out inside-out after `recalc_face_normals`, so their fronts faced +Y and the WallMat carving
  displaced TOWARD the camera, burying the fill (looked like "no displacement"/stripes). Fix: `_front_face_minus_y` forces every
  front face to -Y and smooth-shades it. Piece fronts are pre-refined to ~3 mm (`_refine_front`) and use plain (non-adaptive)
  true displacement of their vertices; the wall quad keeps adaptive subdivision. `_bake_carving` (Python carving from
  `paw_pad_depth.png`) is kept but off (`VM_BAKE_CARVE=1` to use it).
- Light linking was not copied to the per-piece spill sheets (they lit the liquid -> milky paint): fixed in `split_glow_to_shards`.

### Round 5 timings (measured with 2 Cycles threads on a 4-core machine shared with another job: ~2x a solo 4-thread run)
- B5_lit 1600^2, 12 spp + 8 light-group passes: render 128 s (131 s total).
- Door frames 1600^2, 8 spp, sequence settings (bounces 4/2/2, clamp 4, haze): collapse t=2.95 ~178 s, open t=3.7 ~187 s
  (first pass; see `out/render_times.log` for the final D1/D2 numbers).
- 480^2 @ 8 spp door frame ~17-23 s; 640x360 (landscape border of a 640 master) @ 4 spp ~9.5 s; rigid-body bake ~1.5 s; build ~1-4 s.
- Recommended final sequence (t 2.4 -> 7.15, 115 frames at 24 fps): 1600^2, 12 spp adaptive + OIDN, sequence bounce settings,
  `render_sequence.py --t0 2.4 --t1 7.15 --samples 12 --out out/seq5 [--rabbit]` -> ~4.5 min/frame at 2 threads
  (~2.2 min solo at 4 threads) = ~8.5 h shared / ~4.3 h solo. Frames after ~6.6 s are mostly white from the comp ramp: render them
  at 6 spp. The 2.4-2.6 crack frames can use a border render of the M region (`--border 560,480,1040,1100`) over a B5-like plate.
