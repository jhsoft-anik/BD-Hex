# Android Mobile Budgets

These are initial engineering guardrails, not universal hardware guarantees. Benchmark on the actual target phone and revise with measured data.

## Starting targets
| Metric | Initial target |
|---|---:|
| Frame time | 33.3 ms target for 30 FPS |
| DPR | 1.0–1.5, adaptive |
| Hero texture | 1K where needed |
| Common props | 256–512 px where appropriate |
| Shadow-casting directional lights | 1 |
| Real-time shadowed point/spot lights | Avoid by default |
| Active world | Chunked around player |
| Transparent overdraw | Keep low |
| Draw calls | Measure; reduce repeated objects via instancing |
| Texture memory | Establish a device-tested cap |
| Physics | Fixed timestep; simple colliders |

## Poco M3-class baseline
Treat older mid-range Android devices as a constrained tier:
- Start at DPR 1.0.
- Prefer 512px textures for common props; reserve 1K for hero assets.
- Keep post-processing disabled initially.
- Use one directional shadow source or baked alternatives.
- Reduce foliage density and particle count by distance.
- Use simplified collision meshes.
- Test after sustained play to detect thermal throttling.

## Adaptive quality
Quality controller may reduce DPR, shadow resolution, effects, foliage density, and view distance based on measured frame-time windows. Avoid oscillation: use hysteresis and cooldown periods. Never change quality every frame.

## Profiling evidence
Record device model, Android version, browser/WebView version, scene, viewport, quality tier, warm-up duration, median frame time, 1% low if available, memory observations, and thermal state if accessible.
