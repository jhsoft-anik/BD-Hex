---
name: JH Asset Pipeline
description: Import, validate, optimize, license-track, and integrate GLB/glTF models and PBR textures into Three.js mobile games.
---

# JH Asset Pipeline

Read `docs/GRAPHICS_STANDARDS.md` and `docs/ARCHITECTURE.md`.

## Asset intake checklist
- Confirm asset source and license allow the intended use.
- Record attribution and source URL in the asset manifest.
- Validate units, scale, forward axis, origin/pivot, transforms, normals, UVs, material slots, and animation clips.
- Inspect texture dimensions and color-space assignments.
- Check for hidden meshes, duplicate geometry, excessive material slots, and unused textures.
- Test the asset in the actual game lighting, not only in a model viewer.

## Optimization
- Prefer GLB for delivery.
- Use LODs for large/distant assets.
- Use Meshopt/Draco only when decoder integration is configured and tested.
- Use KTX2/Basis only when the transcoder and target-device path are tested.
- Reduce material count and texture memory without damaging hero appearance.
- Do not blindly decimate skinned/animated meshes.

## Integration
- Keep asset loading asynchronous with visible loading/error states.
- Cache shared resources safely.
- Dispose resources only when no consumers remain.
- Preserve animation names and document the state mapping.
- Never invent license metadata.

## Output
Report asset provenance, license, optimization changes, texture/triangle budgets, and known visual defects.
