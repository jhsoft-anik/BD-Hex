# BD Hex — Project Constitution

Working agreements for this project, distilled from the previous game
(JO Land) so the same mistakes are not repeated.

## Principles

1. **Spec first.** New features and big changes go through
   `specs/NNN-name/` (spec → plan → tasks) with owner approval between
   phases. No code before the spec is approved.
2. **Surgical changes.** Touch only what the task needs; match existing
   style; no drive-by refactors. Every changed line traces to a task.
3. **Batch builds.** Accumulate a whole phase locally, then push once and
   build once on GitHub Actions. No push-per-small-fix (Actions minutes
   are limited). APKs are built on GitHub Actions only — no local SDK.
4. **Verify assets empirically.** Never trust a GLB's orientation, scale,
   origin, skins or clips. Measure bounds, determine front direction
   (wheel nodes / longitudinal profile / side render), and render a
   preview before integrating. Diff any copied quaternion/matrix code
   against a known-good implementation.
5. **Ground everything.** Models are normalized (ground at Y=0) and
   placed at terrain height, with real-footprint colliders that never
   overlap roads. Keep the road-collider unit test green.
6. **Fallbacks.** Every GLB integration keeps a procedural fallback so a
   failed load can never break the game.
7. **Assets are curated.** User-supplied files are read-only originals;
   copy curated picks into the project, dedupe by MD5, check licenses
   for unknown sources, and prefer Forma/Sculta-generated models
   (scripts kept in `tools/sculta/`) for new content.
8. **Performance is a feature.** Low-end phones are the target: shared
   GPU meshes, distance culling, texture budgets, lean base APK with
   big content in downloadable packs.
9. **Geo-accuracy.** The map is scaled from real Bangladesh lat/lon;
   districts/landmarks sit at their true relative positions. The
   full-map polygon must match the real border shape and the in-world
   layout at all times.
10. **Signing keys are sacred.** The release signing key lives in GitHub
    Secrets; never rotate it casually (updates must install in place).
