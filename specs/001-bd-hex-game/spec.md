# Feature Spec: BD Hex — Bangladesh Open-World Explore/Drive/Survive

**Status**: Draft for owner approval · **Name**: BD Hex (temporary)
**Stack**: Custom Kotlin Android (Jetpack Compose UI + custom OpenGL ES 3D
engine), Forma/Sculta-generated + curated ready-made GLB assets,
GitHub Actions APK builds.

## Summary

A stylized low-poly **open-world exploration game set in real-shaped
Bangladesh**. The player drives/roams between all 8 divisions and 64
districts placed at their true relative positions (scaled from real
lat/lon), discovers landmarks, completes tasks, and survives the road
(hunger/thirst/energy, weather, day-night) while earning upgrades.

## User Stories (priority order)

- **US1 (P1) Explore Bangladesh**: As a player I can drive/walk from
  Teknaf to Tetulia and recognise the country's shape, rivers and
  district towns at their real relative positions; the full map shows
  the real border outline and my exact location.
- **US2 (P1) Drive**: As a player I can drive cars, rickshaws, CNGs,
  trucks, boats and aircraft with correct steering (including reverse),
  fuel use, collision and damage feedback.
- **US3 (P1) Survival tasks**: As a player I complete tasks (deliveries,
  taxi rides, explore-photography, fetch quests) that advance
  hunger/thirst/energy management and economy progression.
- **US4 (P2) Landmark discovery**: Visiting real landmarks (Sangsad
  Bhaban, Lalbagh, Ahsan Manzil, Mahasthan, Puthia, Shat Gombuj,
  Jaflong, Ratargul, Nilgiri, Kuakata, Saint Martin...) stamps them in
  a collection journal with rewards.
- **US5 (P3) Deep systems**: fishing at rivers/haors, ferry crossings,
  seasonal monsoon road flooding, camping/rest, vehicle upgrades.

## Functional Requirements (core)

- FR-001: World generated from real BD lat/lon data (bbox
  88.01°E–92.68°E, 20.6°N–26.64°N mapped to a ~2600×3000 m stylized
  world; 1 unit = 1 m in-game). Border polygon, rivers (Padma, Jamuna,
  Brahmaputra, Ganges, Surma, Karnaphuli) and coastline derive from the
  same geo data as the 3D terrain — map and world always agree.
- FR-002: All 8 divisions present; district HQ towns at geo positions
  for all 64 districts (procedural town generation around each pin).
- FR-003: Segmented terrain by region: eastern hills (CHT), Sylhet
  hills/haors, Barind dry plain (west), central floodplain, southern
  delta + coast. Rivers are water geometry the player can swim/boat.
- FR-004: Driving: keyboard/touch steering correct in forward **and**
  reverse, wheel spin where wheel meshes are separate, fuel, damage
  smoke/fire, repair garages. Vehicle roster built with Forma scripts
  in `tools/sculta/` plus curated ready GLBs (with procedural fallbacks).
- FR-005: Survival loop: hunger, thirst, energy, health; food/water
  sources at tong stalls, markets, tubewells; rest points; day-night
  cycle and rain weather; hospital respawn.
- FR-006: Task system: delivery, taxi/ride-share, explore (visit +
  photograph landmark), fetch, race — with money/XP rewards and a
  phone-style task journal.
- FR-007: Economy: taka earnings, vehicle buying, upgrades
  (speed/strength), property/rest-house purchasing per district.
- FR-008: Minimap is a player-centred local radar; full map shows the
  real BD outline with division labels, accurate pins and tap-to-GPS.
- FR-009: Save system (local persistence, versioned) survives updates;
  updates install in place (stable signing key in GitHub Secrets).
- FR-010: Asset packs: lean base APK + mandatory first-launch download
  gate for large content packs hosted on a GitHub Release.

## Key Entities

- `GeoMap`: lat/lon → world transform, border polygon, river polylines,
  elevation regions, district table (name, lat, lon, division).
- `District`: HQ town generated around its geo pin (houses, shops,
  landmarks from catalog by division style).
- `VehicleType`, `TaskDef`, `LandmarkDef`, `SurvivalState`,
  `AssetPackManifest` (like JO Land's proven systems, written clean).

## Success Criteria (measurable)

- SC-001: Player can drive Dhaka → Cox's Bazar → Saint Martin relay
  entirely on roads/ferry without falling through terrain or hitting
  invisible walls; reverse steering feels correct.
- SC-002: Full map outline is recognisably Bangladesh and every
  landmark pin sits at its true relative position (±5% of world size).
- SC-003: All 64 district pins exist on the map; each has a generated
  town the player can enter.
- SC-004: Survival loop playable for 20+ minutes: hunger/thirst drain,
  refill at sources, rest restores energy, damage/respawn works.
- SC-005: Stable ≥30 FPS on a low-end phone in Dhaka with GLB city
  content within cull range (measured on device by owner).
- SC-006: APK installs as an update over previous releases (same key).

## Assumptions / Non-goals

- Scale is **stylized** (~40× compression), not 1:1 metres — true scale
  would make travel take hours and is out of scope.
- No multiplayer, no photoreal graphics, no rigid-body deformation
  physics in v1 — arcade driving polished well beats half-done realism.
- Satellite imagery is **not** used (licensing); the map is geometry
  traced from real geo coordinates.
- Temporary name "BD Hex" may change; applicationId is set at project
  creation and then kept forever.

## Revision 2026-12-12 (owner direction)

- **All-in-one open world**: one game containing city building, village
  life simulation, flood rescue, train/metro, delivery driving — the
  systems layer into the same world instead of separate modes.
- **City first milestone**: a single dense big city with 10–15 storey
  towers is built before the full geo country, using the user's zip
  packs (CityKit, KayKit, Kenney road tiles, City Pack) at the
  human-accurate sizes in `SCALE-STANDARD.md` (human 1.75 m, floor
  3.4 m, per-family scale factors measured from the files).
- **Reference-based generation**: when a model must be created new,
  the user's pack assets are the style reference and Forma/Sculta
  produces simple same-style low-poly models.
- Full asset inventory (392+ items, verified 2026-12-12):
  `ASSET-INVENTORY.md` in the project root.
