---
name: JH Mobile Gameplay
description: Implement mobile-first Three.js gameplay, camera systems, touch controls, movement, physics integration, and responsive HUD behavior.
---

# JH Mobile Gameplay

Read `docs/ARCHITECTURE.md` and `docs/MOBILE_BUDGETS.md`.

## Input
- Support touch gestures and multi-touch intentionally.
- Provide large, reachable controls with safe-area padding.
- Prevent page scroll/zoom only over the active game surface when required.
- Handle pointer cancellation, orientation changes, and lost focus.
- Keep keyboard/gamepad input optional and non-breaking.

## Simulation
- Use delta time for render-rate-independent movement.
- Use fixed or semi-fixed timestep for physics.
- Clamp large frame gaps after background/resume.
- Separate input sampling, simulation, animation, and rendering.
- Use simple collision proxies where possible.

## Camera
- Avoid camera clipping through geometry.
- Preserve player visibility and navigation readability.
- Smooth follow using time-based damping, not frame-dependent interpolation.
- Test portrait and landscape if both are supported.

## Acceptance
Test on a touch viewport. Verify controls remain responsive after orientation changes, tab switching, and pause/resume.
