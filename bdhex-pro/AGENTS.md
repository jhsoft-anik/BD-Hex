# BD Hex Pro — Professional Web Build

Branch: `game/professional-web`. This folder is a fresh, lightweight
rebuild. The merged-in `bdhex-web/` (full-map port) and the Kotlin app
stay untouched as reference. Do not copy its heavy boot path over.

## Hard performance budgets (phone-first, this is why we rebuilt)

- Boot payload: vehicle+character GLBs only (~0.5 MB total). No
  full-country terrain/district prebuild at startup.
- Draw calls target < 120, visible triangles < 200k, one shadow light.
- DPR: Low 0.85 / Medium 1.0 / High 1.5 (touch starts at Medium).
  Auto-step-down when FPS < 25 sustained 2 s (see `core/Quality.ts`).
- Shadows: Low off, Medium/High 1024 map, ±45 m box following player.
- Static city content is instanced or merged (buildings, roofs, trees,
  lights, poles, sidewalks) — never one mesh per building.
- No EffectComposer post chain on mobile tiers. Look comes from
  ACES tone mapping + sky/fog + materials, readable with no post.
- Textures: procedural canvas sets, power-of-two, anisotropy ≤ 4.
  Total public assets must stay < 5 MB unless a texture is opt-in.

## Visual rules (same as game-wide rules)

- PBR standard materials with map/roughness/bump detail; no flat
  neon-green ground, no bare white/grey ribbons, no solid-colour hero
  surfaces. Every vehicle/pedestrian/prop gets a soft contact shadow.
- Vehicles are real GLBs via `world/Vehicles.ts` (normalize to real
  metre scale, ground at y=0, PBR upgrades by material name).
  Primitive geometry only for instanced distant props (poles, tanks),
  never as hero car/building substitutes in the hero view.
- FogExp2 colour always matches the sky horizon colour.

## Verify every phase

`npm run build` (tsc strict + vite) zero errors, then browser check:
FPS + draw calls from the debug panel, drive test, screenshot.
Report measured numbers, not assumptions.
