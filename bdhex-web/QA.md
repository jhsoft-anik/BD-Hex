# BD Hex Web (Three.js + Capacitor) — QA Evidence

Branch `feat/threejs-pbr`. Legacy Kotlin app stays untouched on `main`
and is the data source for ports (GeoMap, TerrainBuilder border,
MissionSystem, SignalClock, CityScene catalog, TrafficSystem rules).

## Verified locally (this machine)

- `npm install` (three 0.188.0, @capacitor/core+android+cli 9.2.1,
  vite 8.4.6, typescript 7.1.2) — OK in internal-storage work copy
  (sdcard cannot hold pnpm symlinks; CI uses normal fs).
- `tsc --noEmit` (strict, noUnusedLocals/Parameters) — PASS after
  import fixes (AssetManager value imports, PostPipeline uniform cast).
- `vite build` — PASS; output uses relative `./assets/...` paths
  (Capacitor-safe), main bundle ~732 kB (gzip ~189 kB), dist ~8.9 MB
  incl. copied GLB/sound assets (7.1 MB) + DRACO decoder (0.75 MB).
- Data port check: districtData.ts generated from GeoMap.kt +
  TerrainBuilder.kt — 64 districts, 7 rivers, 45 border points.

## Not yet verified (screenshot/device gate unavailable)

- Android Automation accessibility service is off on the test phone,
  so WebView runtime + gameplay screenshots could not be captured.
  Visual gates (GLB orientation/front, sky/fog look, contact shadow
  look, HUD safe-area) remain UNKNOWN until a device run.
- Capacitor APK build is CI-only (`.github/workflows/build-web-apk.yml`);
  first run on this branch is the evidence. Signing reuses the repo
  `DEBUG_KEYSTORE_BASE64` secret so the web APK keeps applicationId
  `com.bdhex.game` and can install over legacy builds.
- Highway traffic graph (RoadNetwork edge agents) is NOT ported yet —
  city avenue traffic is. Terrain heights use the ported heightAt();
  roadHeightAt currently equals heightAt (highway ribbons not built).

## Known limitations (honest list)

- Trees in PropScatter are instanced distant-prop cones; hero trees
  should swap to manifest GLB instancing next phase (Gate 3).
- Mission beacon column base is at y=0; in hill districts it may
  intersect terrain — cosmetic, fix with heightAt() anchoring.
- No minimap north arrow/player heading yet; HUD is Bangla (i18n.ts).
