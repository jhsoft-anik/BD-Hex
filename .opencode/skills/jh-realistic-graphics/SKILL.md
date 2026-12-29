---
name: JH Realistic Graphics
description: Design and implement realistic Three.js geometry, PBR materials, lighting, shadows, color management, and restrained post-processing for Android-class GPUs.
---

# JH Realistic Graphics

Read `docs/GRAPHICS_STANDARDS.md` and `docs/ART_DIRECTION.md`.

## Process
1. Inspect the current renderer and scene before changing it.
2. Request or locate visual references for the target object/scene.
3. Identify scale, silhouette, construction, material, light direction, and camera.
4. Establish a no-post baseline that already reads well.
5. Implement geometry/material/light changes in isolated modules.
6. Inspect screenshots at gameplay distance and close-up.
7. Profile before adding expensive effects.

## Geometry
Use detailed authored meshes or licensed GLB assets for hero objects. Add bevels and depth to hard surfaces. Use primitives only for blockout, collision proxies, debug helpers, or intentionally primitive distant assets. Do not leave blockout geometry in hero views.

## PBR
Use physically plausible albedo, roughness, metalness, and normal response. Set color maps to sRGB and data maps to non-color. Avoid arbitrary metallic values and uniformly low roughness. Use environment reflections for metals where affordable.

## Lighting
Use motivated key/fill/environment lighting. Keep shadow casters limited. Tune shadow-camera bounds. Use baked/contact solutions for static grounding where practical.

## Post
Start without post-processing. Add only measured, restrained effects. Never use bloom or grading to conceal weak geometry/materials.

## Output
Provide before/after screenshots when possible, list changed rendering parameters, and record device performance impact. Never call the result realistic without visual evidence.
