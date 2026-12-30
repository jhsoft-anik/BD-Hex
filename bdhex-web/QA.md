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
