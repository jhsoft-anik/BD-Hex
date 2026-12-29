# BD Hex (Three.js + Capacitor Android) — Engineering & Realism Rules

> Scope: this file governs `bdhex-web/` only (branch `feat/threejs-pbr`).
> The legacy Kotlin app at the repo root keeps its own `AGENTS.md`; do
> not mix the two stacks' instructions. Kotlin sources under
> `../app/src/main/java/com/bdhex/game/` are reference/data sources for
> ports — read them, never invent their data.

## 1. Visual Realism & Art Direction (STRICT)
- Never render bare untextured `MeshBasicMaterial` or solid flat `MeshStandardMaterial` surfaces for roads, ground, or hero buildings.
- Always enforce physically-based rendering: `WebGLRenderer` with `ACESFilmicToneMapping`, `SRGBColorSpace` output, `PCFSoftShadowMap`, `PMREMGenerator` environment lighting, `HemisphereLight` fill, and atmospheric `FogExp2` matching the sky horizon color.
- NEVER leave the underside of vehicles, trees, or buildings without grounding: always include a soft radial contact shadow plane under every vehicle/prop AND directional sun shadows following the player camera frustum.
- If real photo textures (`.jpg`/`.png`/`.webp`) or `.hdr` files are not yet placed in `public/assets/`, generate tiled procedural PBR `CanvasTexture` sets (`map`, `roughnessMap`, `normalMap`/`bumpMap`, `aoMap`) with realistic grit, cracks, lane wear, concrete seams, and glass window reflections—never pure solid green or white ribbons.
- Never silently mix incompatible visual art styles in the same block (e.g., chunky toy `kaykit_*` right next to flat untextured `citykit_*` boxes). Route every model through `public/assets/manifest.json` so assets can be swapped 1-to-1 with photorealistic PBR `.glb` models without changing code.
- Never fall back silently to invisible/unlogged primitive boxes if a `.glb` fails to load; log a clear warning with the exact failing path and show a subtle textured debug wireframe/placeholder label in dev mode.

## 2. Mobile WebView & APK Performance Budgets
- Target Android mid-range WebView at 30–60 FPS.
- Clamp renderer DPR: `Math.min(window.devicePixelRatio, qualityPreset.maxDpr)` (default max `1.5`, low preset `1.0`).
- Use `InstancedMesh` for repeated streetlights, trees, electric poles, curbs, and background buildings.
- Tightly fit the directional shadow camera around the player vehicle (e.g. `±45m` to `±60m` frustum) and move it with the player each frame so shadows stay sharp on a `1024x1024` (or `2048x2048` High preset) shadow map.
- Dispose geometries, materials, and textures properly when unloading chunks.
- Keep `MeshPhysicalMaterial` (clearcoat/transmission) strictly for hero vehicle paint/glass or close water; never apply it across hundreds of background buildings.

## 3. Paths, Capacitor & Fullscreen Safety
- Set `base: './'` in `vite.config.ts`. Always reference static files via relative paths (`./assets/...`). Never use leading-slash `/assets/...` URLs.
- Use CSS `env(safe-area-inset-*)` and Capacitor / Android edge-to-edge immersive fullscreen configuration so there are no black notch borders or white navigation bars.
- Support multi-touch cleanly (`touch-action: none` on controls, track `pointerId` per button so steering + throttle work simultaneously).

## 4. Code Discipline & Verification
- TypeScript strict mode. Modular files; do not dump the entire game into one file.
- Install latest stable compatible npm packages rather than hardcoding stale versions; verify `npm run build` passes with zero TypeScript errors after every phase.
- Copy legacy game data/rules from the existing Kotlin files in `../app/src/main/java/com/bdhex/game/` only after reading them—never invent district coordinates or mission rules.
- Maintain a single consistent UI language (default: clean Bengali labels, configurable in one `i18n.ts` map).
