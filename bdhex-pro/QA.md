# BD Hex Pro — QA

Branch `game/professional-web`, folder `bdhex-pro/`. Lightweight web
rebuild after the previous full-map build hung phones (hundreds of
canvas texture sets at boot, whole-map meshes, 300+ draw calls).

## Budgets (measured where noted)

| Metric | Target | Measured |
|---|---|---|
| Boot payload (GLB assets) | < 5 MB | ~0.5 MB (5 vehicles + 3 persons) |
| dist size | < 10 MB | 3.1 MB |
| Draw calls (spawn view) | < 120 | **30** (browser probe, Low tier) |
| Triangles (spawn view) | < 200k | **53,682** |
| Boot: town meshes | lazy only | city instanced at boot, no per-building meshes |

Static city draws: terrain 1, far disc 1, river 1, roads 1,
sidewalks 1, buildings 3 (instanced variants) + roofs 3 + tanks 1,
trees 3, lights 3, poles 1, skyline 1, sky 1 ≈ 20 + vehicles/peds.

## Quality tiers (real settings, auto-degrade <25 FPS sustained 2 s)

| Tier | DPR cap | Shadows | Grass clusters | AI vehicles |
|---|---|---|---|---|
| Low | 0.85 | off | 0 | 3 |
| Medium | 1.0 | 1024 | 150 (~750 blades) | 5 |
| High | 1.5 | 1024 | 320 (~1,600 blades) | 7 |

Touch devices start at Medium. No post chain on any tier (ACES only).

## Verified

- `tsc --noEmit` strict PASS; `vite build` PASS (dist 3.1 MB).
- Browser probe: boot completes, start menu appears, drive test
  reached 55 km/h, renderer.info at spawn = 30 calls / 53,682 tris.
- Auto-quality stepped the software-rendered test browser to Low.

## Not verified (device needed)

- The in-app test browser's software GPU died repeatedly
  (CONTEXT_LOST) during long sessions, so final visual/FPS
  confirmation must happen on the phone (install CI build or open
  the preview). Phone GPU + Medium start + context-restore handler
  are the mitigations; upload an FPS screenshot from the debug panel.
- GLB wheel pivots verified by geometry centres in the previous
  build; re-check visually on device (steer + spin).

## Controls

Touch: ◀ ▶ steer, ▲▼ throttle, 🔊 horn, 🚶/🚕 enter/exit, ⤒ jump,
🏃 sprint, 🎥 camera reset, drag = camera. Keyboard: WASD/arrows,
E enter/exit, Space jump, Shift sprint, H horn.
