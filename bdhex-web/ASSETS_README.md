# BD Hex Web — Asset Drop-In Guide (Phase 2)

Copy files into exactly these paths; code picks them up by manifest
key / folder-name convention — no code edits needed for swaps.
Originals in `../app/src/main/assets/` and `../assets-src/kaykit/`
stay untouched; this folder holds the web copies.

## 1. Models (GLB, binary glTF with embedded textures)

Directory: `public/assets/models/`

| File | Manifest key | Size rule (loader normalizes to this) |
|---|---|---|
| `vehicles/car_taxi.glb` | `hero_taxi` | length 4.4 m (player car) |
| `vehicles/car_sedan.glb` | `traffic_sedan` | length 4.4 m |
| `vehicles/car_police.glb` | `traffic_police` | length 4.4 m |
| `vehicles/cng.glb` | `traffic_cng` | length 2.8 m |
| `vehicles/rickshaw.glb` | `traffic_rickshaw` | length 2.5 m |
| `vehicles/ship.glb` | `boat_ship` | length 32 m, yOffset −0.35 m |
| `characters/person.glb` (`person2`, `person3`) | `pedestrian_1/2/3` | height 1.75 m |
| `characters/biz.glb` (`casual2`, `farmer`) | `player_biz` (`player_casual`, `player_farmer`) | height 1.75 m |
| `props/tree.glb`, `props/tree-pine.glb` | `prop_tree_round`, `prop_tree_pine` | height 6.5 m / 7 m |

Requirements for replacement photoreal GLBs:
- Binary `.glb` (JSON `.gltf` + external files are NOT supported),
  textures embedded, Draco compression allowed (decoder ships in
  `public/draco/gltf/`).
- Ground-origin: model bottom at y=0, centred XZ (loader re-grounds
  anyway, but pivots for wheels/doors must be sane).
- Texture budget: embedded images ≤1024×1024 for vehicles/props,
  ≤2048×2048 only for a single hero vehicle. No 4K textures.
- Front direction: vehicles face +Z after `yawCorrectionDeg` in the
  manifest (adjust that one number per replacement file, verify visually).
- Naming for PBR heuristics: keep `wheel*`, `*glass*`/`*window*`,
  `*tire*`, `*headlight*`/`*taillight*` in node/material names so the
  automatic clearcoat/rubber/glass upgrade hits the right parts.
- Triangle budget: ≤30k triangles per vehicle, ≤15k per pedestrian,
  ≤8k per prop (mobile WebView).

To add a NEW model: drop the file, add one entry to
`public/assets/manifest.json` (`key`, `path`, `kind`, `targetLength`
or `targetHeight`, optional `scaleOverride`, `yOffset`,
`yawCorrectionDeg`, `materialOverrides`), then reference the key.

## 2. PBR texture sets (photo textures override procedural)

Directory: `public/assets/textures/<setname>/` — auto-loaded when
`albedo.*` exists, else the procedural CanvasTexture set is used.

| Set folder | Used for | Required files | Resolution |
|---|---|---|---|
| `asphalt/` | road surface | `albedo.jpg`, `normal.jpg`, `roughness.jpg`, `ao.jpg` (ao optional) | 1024×1024 tileable (min 512) |
| `concrete/` | sidewalks + building concrete | same names | 1024×1024 tileable |
| `grass/` | terrain ground | same names | 1024×1024 tileable, repeat 320×380 — keep contrast low |
| `brick/` | brick material option | same names | 1024×1024 tileable |
| `facade_plaster/` | future facade photo set | same names | 1024×1024 (one facade face) |
| `facade_brick/` | future facade photo set | same names | 1024×1024 (one facade face) |

Rules:
- Extensions accepted: `.jpg`, `.jpeg`, `.png`, `.webp` (same ext for
  all four files in a set is safest).
- `albedo` = sRGB; `normal`/`roughness`/`ao` = linear data maps.
  Normal map must be tangent-space OpenGL-style (green up); do not
  pre-multiply alpha. PNG with alpha is fine if opaque.
- Must be seamless/tileable (except facade sets, which map one face).
- Texture memory: keep each file ≤ ~1.5 MB; total textures/ folder
  target ≤ 25 MB for the APK.

## 3. HDRI environment

`public/assets/hdri/env.hdr` — equirectangular HDR (Radiance .hdr),
≤2048×1024, ≤4 MB. When present it replaces the generated Sky PMREM
environment automatically; lighting/fog presets still apply.

## 4. Sounds (already wired)

`public/assets/sounds/` — `engine.wav`, `horn.wav`, `crash.wav`,
`cash.wav`, `pickup.wav`, `splash.wav`. Mono or stereo WAV, 22050 Hz
or 44100 Hz, ≤2 s each (engine loop ≤4 s seamless). Replacements
with the same filenames are picked up automatically; missing files
fall back to synthesized Web Audio.

## 5. Buildings note

Active street buildings are the procedural PBR facades (Phase 1).
Do not drop `citykit_*` / `kaykit_building_*` / `pack_*` GLBs into
the street scene — styles clash with the facade block. If you add a
photoreal building GLB later, register it as a new
`building_dhaka_mid_*` key with `targetHeight` = real height in
metres and place it only where its style matches (see QA.md).
