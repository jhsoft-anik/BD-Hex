# BD Hex — QA Evidence & Gate Status (JH Game Director)

Evidence rule (pack): a gate is passed only with observable evidence.
Unknown = not passed. Update this table in the same commit as a change.

Stack: native Kotlin + Compose + custom OpenGL ES (see `AGENTS.md`
mapping). Landscape only (`sensorLandscape`); portrait gate N/A.

## Baseline recorded 2026-12-29 (v0.1.20, run 52598911730)

- CI build + unit tests: PASS (`gh run watch` exit 0, release v0.1.20).
- Device screenshots: UNAVAILABLE — Android Automation accessibility
  service off/not running on the test phone (install/launch/screenshot
  tools refused). Re-enable "AntiGem Android Automation" in
  Settings → Accessibility, then capture hero-view evidence.
- Sustained device FPS/thermal: NOT MEASURED (no diagnostics overlay;
  do not claim FPS).

## Gate audit (code inspection 2026-12-29/30)

| Gate | Status | Evidence / defect |
|---|---|---|
| 0 Integrity | PASS (code) | Architecture inspected & preserved; native stack kept per pack rule. Baseline CI green (v0.1.20). |
| 1 Scale/composition | PARTIAL | `SCALE-STANDARD.md` enforced in `CityScene.specs` (human 1.75 m, towers 30–50 m, cars 4.4 m). No screenshot → silhouette/framing unverified. |
| 2 Asset quality | PARTIAL | Hero content = curated GLB catalog w/ measured native dims + loader normalization/grounding; textures decoded ≤1024px. Per-asset licenses for several packs unverified in `ASSET-INVENTORY.md` → license sub-gate UNKNOWN. |
| 3 Environment | FAIL (known) | Terrain = flat vertex colours (no texture/detail); highways = flat ribbons; vegetation = only 2 Kenney tree GLBs repeated city-wide + towns/villages + 320 scattered. Fix path: curated GLB tree variants + terrain detail, one representative segment first. |
| 4 Lighting/render | PARTIAL | Sun+hemisphere+filmic grade; sky/fog unified v0.1.20 (device-confirm pending). No shadow maps; feathered blob contact shadows added for taxi+player this batch — visual confirmation pending screenshot. |
| 5 Gameplay/animation | PARTIAL | Touch controls (Compose), dt-based sim w/ clamp, GPU skeletal walk/run/idle for player, traffic signals + spacing, colliders. Car-exit crash reported by user pre-v0.1.19 fix — user re-test still pending. On-foot placement-cull bug (culled around parked car) fixed this batch. |
| 6 Mobile performance | PARTIAL | Placement cull 220 m; traffic/pedestrian/ship draw cull 350 m added this batch (were drawn map-wide every frame). DPR NOT capped, no quality tiers, no sustained thermal test → those sub-gates FAIL/UNKNOWN. |
| 7 Release evidence | PARTIAL | CI build+tests pass per release; screenshots unavailable (above); landscape-only by design. Unit tests: example + `GeoWorldTest` (64 districts, lat/lon round-trip, flat city centre, finite placements/colliders). |

## This batch (2026-12-30, one CI build)

1. `GameRenderer`: soft feathered blob contact shadows (new blob
   shader program, blended, depth-write off) under taxi + on-foot
   player; placement cull now centred on followed entity (foot/car).
2. `TrafficSystem`/`PedestrianSystem`: 350 m draw cull (player-relative).
3. `GeoWorldTest`: real JVM unit tests for geo/terrain/city invariants.
4. JH pack installed (`docs/`, `.opencode/skills/`, `scripts/jh-qa/`),
   `AGENTS.md` adapted to native stack; this evidence file created.

## Next evidence needed (in order)

1. Device screenshots: spawn hero view (city avenue), on-foot walk
   (blob shadow + no vanishing buildings), highway/district town.
2. User confirmations carried over: car-exit crash gone? sky fixed?
   character animation sane? (v0.1.19 / v0.1.20 reports pending)
3. FPS/frame-time on device (add diagnostics readout first if needed),
   then decide DPR cap / quality tiers with measured data.
4. Tree-variant GLBs (curate+measure per glb-pipeline) to close Gate 3
   vegetation repetition — one segment first, then expand.
