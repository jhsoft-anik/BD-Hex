# Graphics and Game Quality Gates

A gate is passed only with observable evidence. Unknown means not passed.

## Gate 0 — Project integrity
- [ ] Existing architecture inspected and preserved.
- [ ] Dependencies and licenses reviewed.
- [ ] Typecheck/build baseline recorded.

## Gate 1 — Scale and composition
- [ ] Character, doors, vehicles, roads, buildings use coherent scale.
- [ ] Camera framing communicates intended gameplay.
- [ ] No floating, clipping, or accidental intersections in the review view.
- [ ] Main silhouettes read at gameplay distance.

## Gate 2 — Asset quality
- [ ] Hero assets are not primitive blockouts.
- [ ] Hero assets have coherent topology, bevels, proportions, and authored detail.
- [ ] Materials have correct texture color spaces and plausible roughness/metalness.
- [ ] GLB scale, orientation, origin, and animation clips validated.
- [ ] Asset license and attribution recorded.

## Gate 3 — Environment
- [ ] Terrain has large-, mid-, and small-scale variation.
- [ ] Roads have markings, shoulders/curbs, and surface variation.
- [ ] Vegetation has varied silhouettes and non-uniform placement.
- [ ] Repetition, tiling, and obvious procedural patterns are not visible in hero views.
- [ ] Environmental storytelling supports the location.

## Gate 4 — Lighting and rendering
- [ ] Scene reads with post-processing disabled.
- [ ] Key/fill/environment lighting is motivated.
- [ ] Contact shadows ground objects.
- [ ] No severe clipping, crushed blacks, or plastic appearance.
- [ ] Tone mapping and color space are intentional.

## Gate 5 — Gameplay and animation
- [ ] Touch controls work on Android.
- [ ] Movement is delta-time independent.
- [ ] Character animation transitions are smooth.
- [ ] Vehicles/colliders do not visibly penetrate the world.
- [ ] Camera does not clip through key geometry.

## Gate 6 — Mobile performance
- [ ] DPR is capped and quality tiers affect real settings.
- [ ] LOD/culling/instancing/streaming are used where appropriate.
- [ ] GPU-heavy effects are measured and optional.
- [ ] Sustained physical-device test performed.
- [ ] No memory leak after scene reload/unload.

## Gate 7 — Release evidence
- [ ] Production build passes.
- [ ] Typecheck/lint/tests pass where configured.
- [ ] Portrait and landscape mobile viewports checked where relevant.
- [ ] Screenshots captured from actual running build.
- [ ] Known limitations and measured performance reported.

## Visual scorecard
Score each 0–5: silhouette, scale, material identity, lighting, environment variation, animation, camera, mobile readability. Any score below 3 blocks expansion of that asset family. Scores must be justified with screenshots or direct inspection notes.
