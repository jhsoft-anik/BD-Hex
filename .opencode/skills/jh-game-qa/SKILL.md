---
name: JH Game QA
description: Verify Three.js game builds, mobile controls, visual quality, scene integrity, asset correctness, and release readiness with evidence-based quality gates.
---

# JH Game QA

Read `docs/QUALITY_GATES.md`.

## Test layers
1. Static: typecheck, lint, unit tests, dependency audit if configured.
2. Build: production build and asset path validation.
3. Runtime: startup, loading/error handling, scene transitions, pause/resume.
4. Input: touch, pointer cancel, orientation changes.
5. Visual: screenshots at target viewport; inspect silhouette, scale, material, lighting, repetition, clipping, and readability.
6. Performance: physical Android run, sustained session, frame-time and memory observations.
7. Release: verify no debug overlays, secrets, broken asset URLs, or unlicensed content.

## Evidence rules
- A successful build is not proof of visual quality.
- A desktop run is not proof of Android performance.
- Missing screenshot/device evidence must be reported as unavailable.
- Unknown checklist items remain open.
- Record exact commands and pass/fail results.

## Final report
Summarize passed gates, blocked gates, evidence location, device tested, and remaining risks.
