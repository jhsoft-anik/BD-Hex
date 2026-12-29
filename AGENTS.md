# BD Hex — OpenCode Instructions (JH Game Director system, BD-Hex adaptation)

Installed from `JH-Realistic-Game-Dev-System.zip` (see `docs/` and
`.opencode/skills/`). The pack was written for Three.js; BD Hex is a
native Android game, so this file maps the pack's rules onto the real
stack. **Preserve the existing architecture — do not replace the engine
without explicit user authorization** (pack rule, applies here foremost).

## Real stack (do not confuse with the pack's Three.js defaults)

| Pack (Three.js) concept | BD Hex equivalent |
|---|---|
| Three.js + TypeScript + Vite, WebGL 2 | Kotlin + Jetpack Compose + custom OpenGL ES engine (`engine/GameRenderer.kt`, `engine/GlbLoader.kt`), Gradle, GitHub Actions build |
| `MeshStandardMaterial` PBR | `TexturedShaderProgram` in `GlbLoader.kt` (diffuse sun + hemisphere ambient + filmic grade, exponential fog) |
| `WebGLRenderer`, capped DPR | `GLSurfaceView` (landscape, `sensorLandscape`); DPR cap = Gate 6 item, not yet implemented — do not claim it |
| npm typecheck/lint/test/build | CI: `:app:assembleDebug` + `:app:testDebugUnitTest` (`.github/workflows/build-and-release.yml`). No local Android SDK; CI is the compiler |
| GLB via three/examples GLTFLoader | Own loader `GlbModel.loadFromAsset` (embedded textures ≤1024px, colour-factor → 1×1, skins + GPU animation) |
| `docs/ARCHITECTURE.md` module tree | Actual modules: `engine/` (renderer, GLB loader, traffic, pedestrians, missions), `world/` (`CityScene`, `GeoMap`, `RoadNetwork`, `TerrainBuilder`, `SignalClock`), `MainActivity.kt` (Compose UI + touch controls) |

The `jh-*` skills in `.opencode/skills/` are pack reference text written
for Three.js. Apply their *principles* (gates, budgets, evidence rules)
through the mapping above. For GLB work on this stack also follow the
global `glb-pipeline` skill; for project history/workflow the global
`game-dev` skill (batch-then-build-once, CI signing, sdcard git quirks).

## Mandatory first actions (per pack, adapted)

1. Inspect the repo, `CityScene.specs` catalog, renderer, asset
   pipeline, controls, and tests before editing.
2. Read `docs/ART_DIRECTION.md`, `docs/GRAPHICS_STANDARDS.md`,
   `docs/MOBILE_BUDGETS.md`, `docs/QUALITY_GATES.md`, and
   `docs/QA-EVIDENCE.md` (current gate status + known defects).
3. Load `@jh-game-director` for broad tasks; load only needed specialists.
4. Read `SCALE-STANDARD.md` (human 1.75 m, floor 3.4 m) and
   `ASSET-INVENTORY.md` before any asset change.
5. Smallest complete increment; one representative street/hero view
   must pass review before expanding content (pack workflow).

## Non-negotiable visual rules (pack, unchanged)

- No primitive cubes/planes/cylinders as finished hero assets or final
  buildings. Primitives only for blockout, colliders, debug, distant
  simple props. Never label blockout as finished art.
- BD Hex hero content is licensed/curated GLB (`CityScene.specs`:
  Kenney, KayKit, CityKit, CityPack, Quaternius-style, Forma/Sculta
  generated). Procedural colour meshes (terrain, highway ribbons,
  bridges, poles, sky dome) are environment systems, not hero assets —
  known Gate 3 limitations are recorded in `docs/QA-EVIDENCE.md`;
  do not silently expand primitive content in hero views.
- No repeated copy-paste buildings/trees/props in hero views without
  variation (two tree types everywhere is a known defect — fix by
  adding curated GLB variants, never by tinting copies).
- Correct real-world scale (`SCALE-STANDARD.md`), ground-snap every
  placement (`TerrainBuilder.heightAt` / road surface), real footprint
  colliders matching the visual footprint.
- Lighting must read with effects off. Current: sun + hemisphere +
  filmic grade; contact grounding via feathered blob shadows for hero
  entities (no shadow maps on this engine).
- Never fabricate asset provenance/licenses. Record source in
  `ASSET-INVENTORY.md`; unknown license = unknown gate, not a pass.

## Performance rules (pack, adapted)

- Profile on the physical phone; desktop/CI success is not a mobile
  perf proof. Never promise FPS without measured evidence.
- Culling: placements 220 m around the followed entity; traffic /
  pedestrian / ship agents 350 m. Keep new systems inside equivalent
  culls. Share one loaded `GlbModel` across placements.
- Style target is low-end Android (sustained play, thermal). Texture
  decode already caps embedded textures at 1024px (`GlbLoader`).
- DPR cap / quality tiers: **not implemented yet** (Gate 6 open item in
  `docs/QA-EVIDENCE.md`). Implement only with device screenshot+fps
  evidence; do not claim tiers that only relabel.

## Workflow & verification (pack + BD-Hex batch rule)

1. Inspect → bounded plan → implement → checks → inspect evidence.
2. **Batch big updates, build once.** Accumulate a phase locally,
   review compile risks (CI is the only compiler), push once, watch
   the single Actions run. Never push per small fix.
3. Run `node scripts/jh-qa/check-project.mjs` after pack/project
   structure changes (Three.js dependency lines report WARN on this
   native project — expected, not a failure of the gates).
4. Visual changes need device screenshots (landscape, gameplay camera)
   or an explicit "unavailable" note in `docs/QA-EVIDENCE.md`.
   Unknown ≠ passed.
5. Keep `docs/QA-EVIDENCE.md` gate table current in the same commit
   as the change. Signing: stable `DEBUG_KEYSTORE_BASE64` secret —
   never rotate; never commit `.env`/keystores/build outputs.
