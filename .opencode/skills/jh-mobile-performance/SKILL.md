---
name: JH Mobile Performance
description: Profile and optimize Three.js games for Android mobile GPUs, memory limits, frame pacing, thermal stability, LOD, culling, instancing, and adaptive quality.
---

# JH Mobile Performance

Read `docs/MOBILE_BUDGETS.md` and `docs/GRAPHICS_STANDARDS.md`.

## Measure first
Record device, OS, browser/WebView, viewport, quality tier, scene, warm-up, frame-time distribution, draw calls, triangles, textures, and memory observations where available.

## Inspect likely bottlenecks
- GPU fill rate and pixel ratio
- shadow map passes and shadowed lights
- transparent overdraw
- shader complexity and post-processing
- draw calls/material count
- geometry and skinning
- texture memory and upload stalls
- garbage collection and per-frame allocations
- world streaming and asset decode

## Optimization order
1. Reproduce and measure.
2. Identify the dominant bottleneck.
3. Change one major variable at a time.
4. Re-run the same test.
5. Confirm visual quality remains acceptable.

## Techniques
Use capped DPR, LOD, frustum culling, instancing, chunk streaming, compressed assets, simplified collision, bounded particles, and adaptive quality with hysteresis.

Never claim a device target is met without a physical-device measurement.
