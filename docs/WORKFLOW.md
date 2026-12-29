# OpenCode Workflow

## Broad task
1. Load `@jh-game-director`.
2. Inspect current implementation and user constraints.
3. Write a bounded implementation plan in the response or task note.
4. Select relevant specialist skills.
5. Implement the smallest complete playable increment.
6. Run typecheck, tests, and build.
7. Capture/inspect visual evidence when graphics changed.
8. Update QA evidence and known risks.

## Visual task
Load `@jh-realistic-graphics` and `@jh-asset-pipeline` as needed. Compare against reference images. Fix silhouette and scale before texture polish. Never generate an entire city before one representative street segment passes review.

## Performance task
Load `@jh-mobile-performance`. Profile first, optimize the measured bottleneck, then remeasure on target hardware.

## Existing project
Do not scaffold over an existing app. Inspect first, map the current structure, preserve conventions, and make incremental changes.
