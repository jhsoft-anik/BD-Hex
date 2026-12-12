# Plan: BD Hex

## Architecture (new, modular — lessons from JO Land applied)

```
BD-Hex/
  .specify/                  constitution + templates history
  specs/001-bd-hex-game/     this spec / plan / tasks
  tools/sculta/             Forma model scripts (.forma sources)
  app/src/main/java/com/bdhex/
    engine/     renderer, shaders, mesh builders, GLB loaders
    world/      GeoMap (latlon->world), terrain gen, rivers, roads,
                district layout, placement + colliders
    game/       state, survival, tasks, economy, persistence (models)
    ui/         Compose screens: intro/lobby, HUD, minimap, full map,
                download gate, shop/garage/journal
  app/src/main/assets/
    vehicles/   Forma + curated GLB vehicles
    city/       GLB buildings/props/trees (curated)
    landmarks/  Forma-generated landmark models
  .github/workflows/         APK build + release (one per big phase)
```

Key design decisions:

- **GeoMap is the single source of truth.** One lat/lon→world transform;
  terrain, rivers, roads, district pins, minimap and full map all derive
  from it, so the map can never disagree with the world.
- **Terrain as heightfield tiles**, not giant boxes: a grid mesh with
  vertex-colour/slope blends and region elevation profiles (hills east,
  haor wetlands NE, delta south). Floodplain stays drivable.
- **Roads as a graph** between district HQs and landmarks (simplified
  real highway corridors), rendered from the graph; driving between any
  two district towns follows graph edges across rivers via bridges.
- **GLB loaders written fresh but simple**: static loader
  (vehicles/buildings/props, height-or-length normalization, wheel-spin
  support for separate wheel meshes) and animated loader (skinned NPCs/
  animals/fish) ported in concept from JO Land, not copied wholesale.
- **Editorial content via Forma**: vehicles and landmarks that have no
  ready GLB (rickshaw, CNG, ferry, landmark shapes) are generated with
  Sculta scripts committed in `tools/sculta/`; ready GLBs from the
  user's packs are curated in second.
- **Builds**: GitHub Actions only (JDK 21, Android SDK 36, Gradle),
  one build per completed phase. Signing key generated once, stored as
  GitHub Secret + one local backup outside the repo.

## Phases (each ends with ONE CI build + owner device check)

- **P0 Skeleton**: Android project, empty GL scene, CI pipeline,
  GitHub repo creation. Verify: installable hello-world APK.
- **P1 Geo world**: GeoMap + border terrain + rivers + elevation,
  district pins (64), ring/highway graph, full-map accurate outline.
  Verify: drive Dhaka→Chattogram→Cox on roads; map pins match places.
- **P2 Driving**: one Forma car + rickshaw/CNG, steering incl. reverse,
  fuel/damage/repair, traffic on graph edges, blob shadows, wheel spin.
- **P3 Survival + tasks**: hunger/thirst/energy, food/water sources,
  rest, day-night + rain, delivery/taxi/explore tasks, economy, save.
- **P4 Landmarks & towns**: Forma landmark set 1 (Sangsad-style,
  Shaheed Minar, mosque, palace, bridge), district town dressing,
  interior rooms (shop/café/bank) via teleport system.
- **P5 Life & polish**: animated NPCs/animals/fish, boat/ferry,
  aircraft, minimap radar polish, audio (engine loops), perf pass.
- **P6 Content packs**: remaining districts' landmark models,
  downloadable nature/city packs via the gate manifest.

## Verification per phase

- CI: compile + unit tests (geo transform round-trip, road-collider
  overlap = zero, district count = 64 pins inside polygon).
- Device (owner): drive the phase's showcase route; screenshot/render
  previews for every new GLB before integration.

## Revision 2026-12-12 — City first, all-in-one

Phase order revised by owner direction (supersedes P1–P6 order above
where they conflict):

- **P0 Skeleton** (unchanged): project + CI + hello APK.
- **P1 BIG CITY (first playable milestone)**: one dense city on a
  16 m block grid — Kenney road tiles (8 m), KayKit buildings
  (×4.7 family), CityKit skyscrapers (38–52 m towers), City Pack
  houses/shops; human-scale props/NPCs; driving on city roads;
  local-radar minimap. Verify: street-level drive-by feels right-
  sized (human 1.75 m vs 15-storey tower 51 m).
- **P2 Geo Bangladesh**: border terrain, rivers, district towns on
  the geo grid, village life (farms, boats, markets).
- **P3 Survival + tasks**: hunger/thirst/energy, delivery/taxi/explore.
- **P4 Rail + metro**: train pack + Kenney rail tiles, elevated metro
  viaduct (Forma), stations.
- **P5 Flood rescue + water**: boats/ferry, swimming, monsoon mode.
- **P6 Life & polish**: animals/fish/NPC density, interiors, audio,
  performance pass, downloadable content packs.
