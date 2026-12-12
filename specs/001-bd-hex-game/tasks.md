# Tasks: BD Hex

Ordered by module dependency. Check off with evidence (CI green /
device screenshot) — no task is done on "it compiles" alone.

## P0 — Skeleton [blocked only on owner approval]
- [ ] T001 Create Android project (Kotlin/Compose, minSdk 24, target 36)
- [ ] T002 GitHub repo + Actions APK workflow + signing secret setup
- [ ] T003 Empty GL scene renders sky/ground; CI green, APK installs

## P1 — Geo world [US1]
- [ ] T101 GeoMap: lat/lon↔world transform + unit tests (round-trip)
- [ ] T102 District table: 64 HQ pins with real lat/lon + division labels
- [ ] T103 Border polygon terrain: landmass mesh inside BD outline,
      sea outside; elevation regions (hills E/NE, delta S, Barind W)
- [ ] T104 Rivers as water polylines (Padma, Jamuna, Brahmaputra,
      Ganges, Surma, Karnaphuli) with swim/boat areas
- [ ] T105 Highway graph between division/district HQs + bridges
- [ ] T106 Full map: accurate outline, pins at geo positions, tap-to-GPS
- [ ] T107 Minimap: player-centred local radar from GeoMap data

## P2 — Driving [US2]
- [ ] T201 Forma car (tools/sculta/car.forma) + GLB integration recipe
- [ ] T202 Forma rickshaw + CNG; curated GLB van/truck from packs
- [ ] T203 Steering incl. correct reverse behaviour + wheel spin
- [ ] T204 Fuel, damage (smoke/fire), repair garages
- [ ] T205 Traffic drives the highway graph (lane-follow + turns)
- [ ] T206 Blob shadows under vehicles/player/NPCs

## P3 — Survival + tasks [US3]
- [ ] T301 Hunger/thirst/energy/health loop + HUD bars
- [ ] T302 Sources: tong stalls, markets, tubewells, rest houses
- [ ] T303 Day-night cycle + rain weather
- [ ] T304 Task types: delivery, taxi, explore-landmark, fetch, race
- [ ] T305 Economy + save/load (versioned), hospital respawn

## P4 — Landmarks & towns [US4]
- [ ] T401 Forma landmark set 1: Shaheed Minar, mosque, palace,
      Sangsad-style assembly, river bridge (bevel + subsurf, no boxes)
- [ ] T402 District town dressing around all 64 pins (GLB + procedural)
- [ ] T403 Enterable interiors (shop/café/bank/garage) via teleport
- [ ] T404 Landmark discovery journal (visit stamps + rewards)

## P5 — Life & polish
- [ ] T501 Animated NPCs/animals/fish (GlbAnimatedModel port)
- [ ] T502 Boats + Padma ferry crossing; swimming
- [ ] T503 Aircraft (plane/heli GLBs, spinning rotors)
- [ ] T504 Engine/audio loops per vehicle, radio ambience
- [ ] T505 Perf pass: culling, texture budgets, draw-call audit

## P6 — Content packs
- [ ] T601 Landmark set 2 + remaining ready-GLB curation
- [ ] T602 Downloadable packs v2+ via gate manifest (GitHub Release)
- [ ] T603 Mono-season variant: monsoon flooding of haor/delta roads

## Revision 2026-12-12 — Big City first (supersedes phase order above)

- [ ] S001 Scale standard applied: Kenney ×8 (8 m tiles), KayKit ×4.7,
      CityKit per-type heights (sky 38–52 m), human 1.75 m
- [ ] S002 City grid renderer: Kenney straight/corner/junction tiles on
      a 16 m block grid with sidewalks
- [ ] S003 KayKit buildings A–H converted OBJ→GLB via Sculta, placed
- [ ] S004 CityKit skyscraper cluster (towers 11–15 floors) at centre
- [ ] S005 CityPack houses/shops + props, streetlights/traffic lights
- [ ] S006 NPC pedestrians at human scale; 2–3 drivable KayKit cars
- [ ] S007 Device check: tower vs human proportions at street level
