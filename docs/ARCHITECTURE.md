# Recommended Runtime Architecture

```text
src/
  app/
    GameApp.ts
    GameConfig.ts
  core/
    Renderer.ts
    SceneManager.ts
    Clock.ts
    AssetManager.ts
    QualityController.ts
    Diagnostics.ts
  world/
    WorldManager.ts
    Chunk.ts
    TerrainSystem.ts
    EnvironmentSpawner.ts
  entities/
    Entity.ts
    Player/
    Vehicles/
    NPC/
  gameplay/
    GameLoop.ts
    Input/
    Camera/
    Physics/
  rendering/
    Materials/
    Lighting/
    Shadows/
    PostProcessing/
    LOD/
  ui/
    HUD/
    TouchControls/
  audio/
  data/
    asset-manifest.ts
  tests/
```

## Ownership
- `core`: lifecycle, renderer, time, assets, diagnostics.
- `world`: chunk lifetime, terrain, environment composition.
- `entities`: runtime entities and their presentation.
- `gameplay`: input, camera, physics, rules.
- `rendering`: visual systems only.
- `ui`: DOM/UI and touch controls.
- `data`: explicit asset metadata and provenance.

## Game loop
Use one authoritative animation loop. Update simulation with delta time and clamp large frame gaps after tab suspension. Render once per frame. Separate fixed-step physics from variable-rate rendering if physics integration requires it.

## Scene streaming
World chunks need explicit load, activate, deactivate, and dispose phases. Use deterministic seeds. Keep a bounded active radius and preload the next chunk based on player velocity.

## Asset contract
Every asset manifest entry should include:
`id`, `uri`, `type`, `scale`, `rotation`, `license`, `attribution`, `textureBudget`, `lods`, `animations`, `loadPriority`.

## Diagnostics
Expose FPS/frame-time sampling, renderer info, active chunk count, visible objects, draw calls, triangles, texture count, and quality tier. Diagnostics must be removable or disabled in production.
