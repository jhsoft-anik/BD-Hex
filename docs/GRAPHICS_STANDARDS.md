# Graphics Standards

## Renderer baseline
- Use Three.js `WebGLRenderer` and verify WebGL 2 support on target Android devices.
- Set output color space and tone mapping intentionally; document the selected exposure.
- Cap pixel ratio using a measured mobile budget (start at `Math.min(devicePixelRatio, 1.5)` and tune on device).
- Resize using the drawing buffer dimensions; avoid unnecessary renderer recreation.
- Handle context loss and restore gracefully where feasible.

## Geometry
- Use authored meshes or optimized GLB assets for hero and midground objects.
- Use bevels/chamfers on hard-surface assets where they catch light.
- Keep topology clean; avoid excessive coplanar surfaces and z-fighting.
- Use mesh simplification and LODs for distance.
- Use primitives only for blockout, collision, debug, or intentionally primitive art.

## PBR
- Prefer `MeshStandardMaterial` for most opaque physically based surfaces.
- Use `MeshPhysicalMaterial` only when clearcoat, transmission, sheen, or other advanced effects justify their cost.
- Correct texture color spaces: color maps are sRGB; data maps (normal, roughness, metalness, AO) are non-color data.
- Use realistic roughness variation. Metals require metalness and environment reflections to read correctly.
- Avoid arbitrary high metalness on concrete, wood, soil, fabric, rubber, and painted surfaces.
- Validate normal-map orientation and tangent-space correctness.

## Lighting and shadows
- Use a motivated key light and environment illumination.
- Limit shadow-casting lights and shadow-map resolution.
- Tune shadow camera bounds tightly.
- Prefer baked lighting/AO or contact-shadow techniques for static scenes when practical.
- Avoid relying on post-processing to hide poor lighting.

## Post-processing
- Add effects only when they improve readability or atmosphere.
- Mobile default: no expensive multi-pass chain until measured.
- Bloom must be subtle and restricted to genuinely emissive highlights.
- Use restrained tone mapping, exposure, and color grading.
- Provide a clean no-post baseline.

## Asset pipeline
- Prefer GLB/glTF.
- Validate scale, origin, orientation, materials, texture dimensions, animation clips, and licensing.
- Compress geometry with Meshopt or Draco only when the runtime decoder and pipeline are configured.
- Use KTX2/Basis Universal textures only when the transcoder and device support path are tested.
- Generate mipmaps where appropriate; avoid huge uncompressed textures.
- Keep a manifest with asset source, license, attribution, dimensions, and optimization status.

## Quality tiers
Quality tiers must change actual settings, not just labels:
- Low: capped DPR 1.0, low shadow cost or disabled shadows, conservative LOD distances, reduced particles.
- Medium: capped DPR 1.25, one controlled shadow source, moderate LOD and particles.
- High: capped DPR 1.5 (device-tested), better shadow map and effects within measured budget.
Provide a safe fallback for WebGL/context failure.
