---
name: JH Environment Art
description: Build believable Three.js game environments including terrain, roads, architecture, vegetation, props, set dressing, and world composition.
---

# JH Environment Art

Read `docs/ART_DIRECTION.md`, `docs/GRAPHICS_STANDARDS.md`, and `docs/MOBILE_BUDGETS.md`.

## Build order
1. Terrain silhouette and playable boundaries.
2. Road network and major landmarks.
3. Building massing and skyline.
4. Hero architecture and street-level facade detail.
5. Vegetation and natural transitions.
6. Props, decals, wear, and environmental storytelling.
7. Lighting and atmosphere.

## Rules
- Use real-world scale and plausible construction logic.
- Avoid identical building footprints, rooflines, window patterns, and prop spacing.
- Break long surfaces with physically plausible joints, patches, drains, curbs, and transitions.
- Use terrain layers and controlled noise; random noise alone is not believable terrain.
- Vegetation must vary in species, scale, silhouette, orientation, and density.
- Use instancing for repeated small props, not as an excuse for obvious repetition.
- Keep gameplay navigation and sightlines clear.
- Stream world chunks and dispose unloaded resources.

## Acceptance
A representative street/landscape segment must look convincing from the actual gameplay camera before the world is expanded.
