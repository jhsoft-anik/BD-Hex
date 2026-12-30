# BD Hex Web (Three.js + Capacitor) — QA Evidence

Branch `feat/threejs-pbr`. Legacy Kotlin app stays untouched on `main`
and is the data source for ports (GeoMap, TerrainBuilder border,
MissionSystem, SignalClock, CityScene catalog, TrafficSystem rules).

## Phase 1 slice (2026-12-30): 300 m demo street

Boot now renders the Phase-1 vertical slice instead of the full map:
physical `Sky` addon + PMREM environment (Morning / Golden Hour /
Night presets), optional `./assets/hdri/env.hdr` with silent fallback,
player-following ±50 m sun shadow (bias −0.0002, normalBias 0.08),
warm-ground/cool-sky hemisphere fill, matching FogExp2.

Street content (all procedural PBR until photo assets land):
- 10 m asphalt road texture: tire-wear bands, cracks, edge dirt,
  painted edge lines + worn dashed centre line; raised sidewalks with
  expansion joints; alternating red/white curb blocks (instanced).
- Instanced streetlights (emissive globes, brighter at night), power
  poles with crossarms, layered leaf-card trees (no cones/spheres).
- Cohesive facade block both sides: 3–8 floors, plaster/brick PBR
  facades with recessed glossy windows, grime streaks, Bengali
  shopfront signs; parapet roofs, instanced water tanks / AC units /
  balcony slabs.
- Hero taxi via manifest GLB, upgraded in code: clearcoat paint,
  tinted reflective glass (MeshPhysicalMaterial, hero only), matte
  rubber tires, emissive head/tail lights, contact shadow.
- Collapsible debug panel: time of day, quality tier, fog density,
  exposure, live FPS. WASD/arrows + touch drive; on-foot mode kept.

Full-map modules (DistrictWorld, TrafficManager highway agents,
MissionManager, PedestrianManager) remain in `src/` for later phases
but are not booted in Phase 1.

## Verified locally (this machine)

- `tsc --noEmit` (strict, noUnusedLocals/Parameters) — PASS.
- `vite build` — PASS; relative `./assets/...` output (Capacitor-safe).
- Data port check: districtData.ts from GeoMap.kt + TerrainBuilder.kt
  — 64 districts, 7 rivers, 45 border points (unchanged this phase).

## Not yet verified (screenshot/device gate unavailable)

- Android Automation accessibility service is off on the test phone,
  so WebView runtime + gameplay screenshots could not be captured.
  Visual gates (sky brightness/exposure balance, facade look, GLB
  orientation) remain UNKNOWN until a device run.
- Capacitor APK build is CI-only (`.github/workflows/build-web-apk.yml`);
  see Actions run for this commit. Signing reuses the repo
  `DEBUG_KEYSTORE_BASE64` secret (applicationId `com.bdhex.game`).

## Phase 2 (2026-12-30): asset pipeline & manifest v2

- Sounds copied to `public/assets/sounds/` (MD5-identical to Kotlin
  assets); AudioManager now plays the real WAVs (engine loop pitch by
  speed) with synthesized fallback until samples decode.
- Manifest v2 logical keys (`hero_taxi`, `traffic_cng`, …,
  `building_dhaka_mid_*`, `prop_*`, `pedestrian_*`) with
  scaleOverride / yOffset / yawCorrectionDeg / materialOverrides.
  Toy building GLBs removed from the web copy + manifest (originals
  intact in `../app/src/main/assets/buildings/`); Phase-1 procedural
  facades remain the active street buildings.
- AssetManager: offline DRACO (`public/draco/gltf/`), Box3 grounding,
  sRGB/anisotropy fixes, vehicle PBR heuristics (glass/tire/paint/
  lights), contact shadows, file-PBR auto-load from
  `textures/<name>/` with procedural fallback.
- StreetTraffic places CNG + rickshaw loops, parked sedan/police and
  3 pedestrians on the demo street for side-by-side inspection.
- `ASSETS_README.md` lists exact drop-in filenames/resolutions.
- Verified: `tsc --noEmit` PASS, `vite build` PASS. Device visual
  check still pending (accessibility service off).

## Known limitations (honest list)

- Trees are layered leaf cards (distant-prop geometry), hero trees
  should swap to manifest GLB instancing in a later phase.
- Terrain still uses the full Bangladesh heightfield under the slice;
  highway ribbons/traffic graph are not ported yet.
- Facade windows are texture relief (bump), not real recessed geometry.

## Phase 3+4 (2026-12-30): full world port + cinematic polish + Android pipeline

### Ported legacy rules (source -> TS)
- GeoMap: PER_DEG 650, centre 23.6/90.35, 64 districts (generated
  districtData.ts from GeoMap.kt), 7 rivers, border polygon (45 pts),
  elevation bumps + ripple (geo.ts elevationAt).
- TerrainBuilder: river carve (rd<22 toward 0.35, web-shifted −2.2 so
  water y=0), city plateau (300-450 m smoothstep), outside sea −2.2,
  vertex shore colours (sand→land blend rd 7..18, river bed), slope
  shading implicit via normals. Grid-bilinear 25 m sampling replaced
  by analytic heightAt() (single source; ±ripple-scale differences).
- RoadNetwork: Prim MST (root Dhaka idx 0) + NN extras, ACROSS
  [-4.5,-1.9,0,1.9,4.5] max-height+0.3, bridge lift rd<26 (deck
  max+1.0, ramps 0.65/0.30), 1 smoothing pass, visibility skips
  (city 280 m / towns 60 m), bridge pillars every 3rd sample.
  Palette replaced by asphalt/concrete PBR textures (Phase-4 rule).
- TrafficSystem: 27 highway + 6 city agents (counts/speeds/radii
  exact), left-hand lane −2.3·dirSign, queue gaps 7.5/6.5 clamp,
  dodge/slow reactions, capsule collision test, city signal stop
  (NS != green, stopZ −6.5·dirZ, ease /9, hard clamp), ships
  Meghna 3.0/ph0.25 + Karnaphuli 2.2/ph0.6 (web y=−0.45 waterline).
- PedestrianSystem: 22 walkers (seed 1234), 1.3-1.9 m/s, lanes ±5.4,
  ping-pong ±188, phase rate 4.4, bob 0.05. Uses light person*.glb.
- MissionSystem: rescue every 3rd (missionsDone%3==2), pickup offsets
  (+10/+16 district, +8/+8 river), dest gate 400..1800 m/40 tries,
  rewards max(150,80+1.2d) / max(250,80+1.8d), completion <22 m,
  localStorage bdhex-web-save (money/missions).
- SignalClock: 14 s cycle, green <5.9, amber <7.0, EW offset 7.
- MainActivity/GameRenderer: touch steer/throttle, horn, enter/exit
  (exit left 2.1 m, enter <4.5 m + yaw inherit), sprint/jump/swim
  rules (swim 2.4 / sprint 9.5 / walk 4.6, jump vy 7.2 g22), camera
  drag (0.0045/0.035, clamp −2..9), district teleport (exact geo
  coords, yaw 0, camera snap, mode unchanged), start menu with
  character variants, minimap whole-world with rivers.
- CityScene: avenue pitch concept kept for the demo street; GLB
  building plots replaced by cohesive procedural facades (Phase 2
  rule) with the same district-town/village placement rolls.

### Gaps left for manual assets / later phases
- Photo PBR textures + HDRI: drop into texturess/<name>/ (see
  ASSETS_README.md); procedural sets remain until then.
- District building variety beyond procedural facades; interiors.
- Highway streetlights (only demo street has lights/pools).
- Mission destination fallback = farthest among tried candidates
  (Kotlin: farthest overall when no in-range candidate in 40 tries).
- Terrain analytic height vs legacy 25 m bilinear grid (visual only).

### Phase 4 verified locally
- tsc strict PASS, vite build PASS (see run log). Post chain is
  High-only (FXAA + bloom threshold 1.0); auto-quality steps down
  after <25 FPS sustained 3 s. Monsoon wet-road + rain disabled on Low.
- Android project generated + committed (bdhex-web/android/):
  landscape, hardwareAccelerated, edge-to-edge immersive +
  cutout-always, Kotlin launcher icons/adaptive icon copied.
  CI workflow renamed to build-threejs-apk.yml (version offset 20020,
  0.3.x tags) — see Actions run for this commit as build evidence.

## Phase 5A (2026-12-30): terrain LOD rings, splatting, water, grass

- geo.ts: ridged-FBM detail (4 octaves, ~420m/130m wavelengths,
  amplitude mask*(ridge-0.45)*7 + fine *1.6) masked ONLY to hill
  bumps (Chittagong/Sylhet/foothills). Visual approximation noted in
  code — not hydraulic erosion. Plains/cities unchanged (mask 0).
- TerrainSystem: LOD0 central heightfield (32.6k tris) + LOD1 far
  underlay 16km (6.3k tris, -0.8m, same analytic heights + shared
  splat material) so no horizon cutoff; far water disc to 16km.
- Splatting (onBeforeCompile): shore mud (alt<1.1m flat), rock
  (slope>0.20-0.42, alt>17-30m), urban soil (Dhaka r<480m), per-cell
  hash anti-tiling breakup. Textures: ProceduralPbrFactory
  makeMudMap/makeRockMap (+ file overrides still win for base map).
- Water: 4400m near plane (96x96) vertex-depth alpha shoreline,
  vertex wave displacement (3 sine sum), dual counter-scroll
  normal+bump, clearcoat Fresnel + PMREM env. Tuning API
  setWaterTuning({waveHeight .07, speed 1, scale 1, clarity .65});
  Low preset drops normal/bump/displacement/clearcoat.
- GrassSystem: 5-blade tapered clusters (15 tris), wind sway shader,
  5m snap-grid ring re-scatter, slope/river/road-corridor rejection,
  edge fade. Budgets: Low 0, Medium 300 clusters (~1,500 blades,
  r=20m), High 800 clusters (~4,000 blades, r=28m). 1 draw call.
- Loop watchdog: manual tick fallback if rAF stalls >300ms (some
  WebViews pause rAF; previously froze camera/sim in browser test).
- Quality: touch devices now start at Medium (High DPR1.5+bloom
  first-frame GPU timeout observed); WebGL context-loss auto-restore.

### Estimated cost per tier (added over Phase 4 baseline ~300 calls)
| Tier | Added draws | Added tris | Grass |
| Low | +2 (far terrain/water) | ~25k | 0 |
| Medium | +3 | ~29k | 300 clusters / 4.5k tris |
| High | +3 | ~37k | 800 clusters / 12k tris |

### Verification status
- tsc strict PASS, vite build PASS.
- Browser runtime: scene rendered (303 calls measured) but the test
  browser's software GPU process died (CONTEXT_LOST) under the old
  High-first-frame; GPU stayed down across tabs. Visual confirmation
  of splat/water/grass deferred to device APK run — do not treat the
  browser crash as a phone result (real GPU + Medium start + context
  restore mitigate). Loop watchdog verified live (camera followed
  teleport after rAF stall).
