import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

export interface MaterialOverrides {
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  emissiveMap?: string;
  emissiveIntensity?: number;
}

export interface ManifestEntry {
  key: string;
  path?: string;
  kind: 'vehicle' | 'building' | 'prop' | 'character';
  procedural?: boolean;
  textureSet?: string;
  notes?: string;
  targetLength?: number;
  targetHeight?: number;
  scaleOverride?: number;
  yOffset?: number;
  yawCorrectionDeg?: number;
  materialOverrides?: MaterialOverrides;
}

interface Manifest {
  version: number;
  assets: ManifestEntry[];
  textureSets?: Record<string, string>;
  sounds?: Record<string, string>;
}

export interface NormalizedTemplate {
  group: THREE.Group;
  length: number;
  height: number;
  width: number;
  entry: ManifestEntry;
}

/** File-based PBR set dropped into public/assets/textures/<name>/. */
export interface LoadedPbrSet {
  map: THREE.Texture;
  roughnessMap?: THREE.Texture;
  normalMap?: THREE.Texture;
  aoMap?: THREE.Texture;
}

export interface VehicleLightMats {
  headlightMats: THREE.MeshStandardMaterial[];
  taillightMats: THREE.MeshStandardMaterial[];
}

const TEXTURE_EXTS = ['jpg', 'jpeg', 'png', 'webp'];

/**
 * Manifest-driven GLB pipeline (Phase 2): logical keys from
 * public/assets/manifest.json, DRACO + GLTF loading with an offline
 * decoder path, Box3 grounding to y=0, manifest scale/yaw/Y-offset
 * normalization, sRGB + anisotropy fixes, per-entry material
 * overrides, vehicle PBR material heuristics, soft contact shadows,
 * and automatic file-PBR texture sets with procedural fallback.
 * Load failures log the exact path and yield a wireframe placeholder.
 */
export class AssetManager {
  private readonly entries = new Map<string, ManifestEntry>();
  private readonly templates = new Map<string, Promise<NormalizedTemplate>>();
  private readonly loader: GLTFLoader;
  private readonly maxAniso: number;
  private textureSets: Record<string, string> = {};
  sounds: Record<string, string> = {};

  constructor(
    renderer?: THREE.WebGLRenderer,
    private readonly manifestUrl = './assets/manifest.json',
  ) {
    this.loader = new GLTFLoader();
    // Offline-safe: decoder files ship in public/draco/gltf/ and are
    // copied verbatim into dist/draco/gltf/ by Vite (no CDN fetch).
    const draco = new DRACOLoader();
    draco.setDecoderPath('./draco/gltf/');
    this.loader.setDRACOLoader(draco);
    this.maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  }

  async init(): Promise<void> {
    const res = await fetch(this.manifestUrl);
    if (!res.ok) throw new Error(`manifest fetch failed: ${this.manifestUrl} (${res.status})`);
    const manifest = (await res.json()) as Manifest;
    for (const e of manifest.assets) this.entries.set(e.key, e);
    this.textureSets = manifest.textureSets ?? {};
    this.sounds = manifest.sounds ?? {};
  }

  entry(key: string): ManifestEntry | undefined {
    return this.entries.get(key);
  }

  ids(kind: ManifestEntry['kind']): string[] {
    return [...this.entries.values()].filter((e) => e.kind === kind).map((e) => e.key);
  }

  template(key: string): Promise<NormalizedTemplate> {
    let pending = this.templates.get(key);
    if (!pending) {
      pending = this.loadTemplate(key);
      this.templates.set(key, pending);
    }
    return pending;
  }

  private async loadTemplate(key: string): Promise<NormalizedTemplate> {
    const entry = this.entries.get(key);
    if (!entry) throw new Error(`[AssetManager] unknown asset key: ${key}`);
    if (!entry.path) {
      console.warn(`[AssetManager] ${key} is procedural (no GLB path); returning placeholder template`);
      return this.placeholderTemplate(entry);
    }
    let gltf: GLTF;
    try {
      gltf = await this.loader.loadAsync(entry.path);
    } catch (err) {
      console.warn(`[AssetManager] FAILED to load ${entry.path} (key=${key})`, err);
      return this.placeholderTemplate(entry);
    }
    const inner = gltf.scene;
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner, true);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    let factor = 1;
    if (entry.targetHeight !== undefined && size.y > 1e-6) {
      factor = entry.targetHeight / size.y;
    } else if (entry.targetLength !== undefined) {
      const len = Math.max(size.z, size.x, 1e-6);
      factor = entry.targetLength / len;
    }
    factor *= entry.scaleOverride ?? 1;

    this.fixMaterialTextures(inner);
    await this.applyMaterialOverrides(inner, entry);
    this.applyShadowPolicy(inner, entry.kind);

    inner.position.set(-center.x, -box.min.y + (entry.yOffset ?? 0), -center.z);
    const yawWrap = new THREE.Group();
    yawWrap.add(inner);
    if (entry.yawCorrectionDeg) {
      yawWrap.rotation.y = THREE.MathUtils.degToRad(entry.yawCorrectionDeg);
    }
    const group = new THREE.Group();
    group.name = entry.key;
    group.add(yawWrap);
    group.scale.setScalar(factor);
    group.updateMatrixWorld(true);
    return {
      group,
      length: size.z * factor,
      height: size.y * factor,
      width: size.x * factor,
      entry,
    };
  }

  private placeholderTemplate(entry: ManifestEntry): NormalizedTemplate {
    const geo = new THREE.BoxGeometry(2, 2, 2);
    geo.translate(0, 1, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ff8800', wireframe: true }));
    mesh.name = `placeholder:${entry.path ?? entry.key}`;
    const group = new THREE.Group();
    group.name = entry.key;
    group.add(mesh);
    return { group, length: 2, height: 2, width: 2, entry };
  }

  /** sRGB for color maps, linear for data maps, capped anisotropy everywhere. */
  private fixMaterialTextures(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) {
          std.map.colorSpace = THREE.SRGBColorSpace;
          std.map.anisotropy = this.maxAniso;
        }
        for (const t of [std.roughnessMap, std.metalnessMap, std.normalMap, std.bumpMap, std.aoMap]) {
          if (t) {
            t.colorSpace = THREE.NoColorSpace;
            t.anisotropy = this.maxAniso;
          }
        }
      }
    });
  }

  private async applyMaterialOverrides(root: THREE.Object3D, entry: ManifestEntry): Promise<void> {
    const ov = entry.materialOverrides;
    if (!ov) return;
    let emissiveTex: THREE.Texture | undefined;
    if (ov.emissiveMap) {
      try {
        emissiveTex = await new THREE.TextureLoader().loadAsync(ov.emissiveMap);
        emissiveTex.colorSpace = THREE.SRGBColorSpace;
      } catch (err) {
        console.warn(`[AssetManager] emissiveMap failed for ${entry.key}: ${ov.emissiveMap}`, err);
      }
    }
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (ov.roughness !== undefined) std.roughness = ov.roughness;
        if (ov.metalness !== undefined) std.metalness = ov.metalness;
        if (ov.envMapIntensity !== undefined) std.envMapIntensity = ov.envMapIntensity;
        if (emissiveTex) {
          std.emissiveMap = emissiveTex;
          std.emissive = new THREE.Color('#ffffff');
          std.emissiveIntensity = ov.emissiveIntensity ?? 1;
        }
      }
    });
  }

  private applyShadowPolicy(root: THREE.Object3D, kind: ManifestEntry['kind']): void {
    const receive = kind !== 'character';
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = receive;
      }
    });
  }

  async instantiate(key: string): Promise<THREE.Group> {
    const t = await this.template(key);
    return t.group.clone(true) as THREE.Group;
  }

  async instantiateCharacter(key: string): Promise<THREE.Group> {
    const t = await this.template(key);
    return skeletonClone(t.group) as THREE.Group;
  }

  async animations(key: string): Promise<THREE.AnimationClip[]> {
    const entry = this.entries.get(key);
    if (!entry?.path) return [];
    try {
      const gltf = await this.loader.loadAsync(entry.path);
      return gltf.animations;
    } catch {
      return [];
    }
  }

  /**
   * PBR heuristic upgrade for vehicle GLBs (by material/object name):
   * glass/window -> dark tinted glossy physical glass; tire/wheel ->
   * matte rubber (rims metallic); body/paint/other -> clearcoat paint;
   * light/lamp -> emissive lenses. Returns lens materials so callers
   * can toggle glow at night. Materials are cloned per instance.
   */
  upgradeVehicleMaterials(root: THREE.Object3D): VehicleLightMats {
    const headlightMats: THREE.MeshStandardMaterial[] = [];
    const taillightMats: THREE.MeshStandardMaterial[] = [];
    const wheelRoots = new Set<THREE.Object3D>(AssetManager.findWheels(root));
    const inWheel = (o: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = o;
      while (cur) {
        if (wheelRoots.has(cur)) return true;
        cur = cur.parent;
      }
      return false;
    };
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const meshName = o.name.toLowerCase();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const upgraded = mats.map((m) => {
        const name = `${meshName} ${m.name ?? ''}`.toLowerCase();
        const base = m as THREE.MeshStandardMaterial;
        if (name.includes('tail') || (name.includes('rear') && name.includes('light'))) {
          const mat = base.clone();
          mat.emissive = new THREE.Color('#ff2a1e');
          mat.emissiveIntensity = 0.7;
          mat.roughness = 0.35;
          taillightMats.push(mat);
          return mat;
        }
        if (name.includes('head') && name.includes('light')) {
          const mat = base.clone();
          mat.emissive = new THREE.Color('#ffe6b0');
          mat.emissiveIntensity = 0.25;
          mat.roughness = 0.3;
          headlightMats.push(mat);
          return mat;
        }
        if (inWheel(o) || name.includes('tire') || name.includes('tyre') || name.includes('wheel')) {
          const mat = base.clone();
          if (!name.includes('rim') && !name.includes('hub')) {
            mat.color = new THREE.Color('#171717');
            mat.roughness = 0.96;
            mat.metalness = 0;
          } else {
            mat.roughness = 0.45;
            mat.metalness = 0.7;
          }
          return mat;
        }
        if (name.includes('glass') || name.includes('window') || name.includes('windshield')) {
          return new THREE.MeshPhysicalMaterial({
            color: '#131c26',
            roughness: 0.06,
            metalness: 0.1,
            clearcoat: 1,
            clearcoatRoughness: 0.06,
            envMapIntensity: 1.7,
          });
        }
        const paint = new THREE.MeshPhysicalMaterial({
          map: base.map ?? null,
          color: base.color ? base.color.clone() : new THREE.Color('#ffffff'),
          roughness: 0.34,
          metalness: 0.28,
          clearcoat: 1,
          clearcoatRoughness: 0.12,
          envMapIntensity: 1.25,
        });
        return paint;
      });
      o.material = Array.isArray(o.material) ? upgraded : upgraded[0];
    });
    return { headlightMats, taillightMats };
  }

  /** Soft radial contact shadow plane under an instance (idempotent). */
  addContactShadow(group: THREE.Object3D, width: number, depth: number, tex: THREE.Texture): THREE.Mesh {
    const old = group.getObjectByName('contactShadow');
    if (old) group.remove(old);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    mesh.name = 'contactShadow';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.05;
    mesh.renderOrder = 3;
    group.add(mesh);
    return mesh;
  }

  /**
   * Load a file PBR set from public/assets/textures/<name>/ if present
   * (albedo/normal/roughness/ao.*). Returns null when no albedo exists
   * so callers fall back cleanly to ProceduralPbrFactory sets. Probing
   * uses fetch HEAD so missing files never throw JS errors.
   */
  async loadPbrSet(name: string): Promise<LoadedPbrSet | null> {
    const dir = this.textureSets[name] ?? `assets/textures/${name}/`;
    const probe = async (field: string): Promise<string | null> => {
      for (const ext of TEXTURE_EXTS) {
        const url = `./${dir}${field}.${ext}`;
        try {
          const res = await fetch(url, { method: 'HEAD' });
          // SPA fallbacks (vite preview) answer 200 text/html for missing
          // files — only accept real image responses.
          const ct = res.headers.get('content-type') ?? '';
          if (res.ok && ct.startsWith('image/')) return url;
        } catch {
          return null;
        }
      }
      return null;
    };
    const albedoUrl = await probe('albedo');
    if (!albedoUrl) return null;
    try {
      return await this.loadPbrSetFromUrls(name, dir, albedoUrl, probe);
    } catch {
      return null; // any loader failure -> procedural fallback (pack rule)
    }
  }

  private async loadPbrSetFromUrls(
    name: string,
    dir: string,
    albedoUrl: string,
    probe: (field: string) => Promise<string | null>,
  ): Promise<LoadedPbrSet | null> {
    void name;
    void dir;
    const loader = new THREE.TextureLoader();
    const loadTex = async (field: string, srgb: boolean): Promise<THREE.Texture | undefined> => {
      const url = await probe(field);
      if (!url) return undefined;
      const t = await loader.loadAsync(url);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = this.maxAniso;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      return t;
    };
    const map = await loader.loadAsync(albedoUrl);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = this.maxAniso;
    map.colorSpace = THREE.SRGBColorSpace;
    return {
      map,
      roughnessMap: await loadTex('roughness', false),
      normalMap: await loadTex('normal', false),
      aoMap: await loadTex('ao', false),
    };
  }

  /** Build a standard material from a file PBR set (repeat applied to all maps). */
  static materialFromFiles(
    set: LoadedPbrSet,
    repeatX: number,
    repeatY: number,
    extra: Partial<THREE.MeshStandardMaterialParameters> = {},
  ): THREE.MeshStandardMaterial {
    for (const t of [set.map, set.roughnessMap, set.normalMap, set.aoMap]) {
      if (t) t.repeat.set(repeatX, repeatY);
    }
    return new THREE.MeshStandardMaterial({
      map: set.map,
      roughnessMap: set.roughnessMap,
      normalMap: set.normalMap,
      aoMap: set.aoMap,
      roughness: 1,
      metalness: 0,
      ...extra,
    });
  }

  /**
   * Wrap each wheel node in a pivot at its true bounds centre so spin
   * rotates around the axle even when GLB vertices are baked in car
   * space (OBJ-converted KayKit wheels orbit otherwise — the broken
   * wheel bug). Pivot Euler order YXZ: yaw-steer then spin.
   */
  static wrapWheels(group: THREE.Object3D): THREE.Object3D[] {
    group.updateMatrixWorld(true);
    const wheels = AssetManager.findWheels(group);
    const pivots: THREE.Object3D[] = [];
    for (const w of wheels) {
      const box = new THREE.Box3().setFromObject(w, true);
      if (box.isEmpty() || !w.parent) {
        pivots.push(w);
        continue;
      }
      const center = box.getCenter(new THREE.Vector3());
      const pivot = new THREE.Group();
      pivot.name = `${w.name}_pivot`;
      pivot.rotation.order = 'YXZ';
      const parent = w.parent;
      parent.add(pivot);
      pivot.position.copy(parent.worldToLocal(center.clone()));
      pivot.attach(w);
      pivots.push(pivot);
    }
    return pivots;
  }

  /**
   * Box with 2 material groups (sides=0, top/bottom=1) instead of 6 —
   * a district full of buildings costs 2 draws each, not 6.
   */
  static makeBuildingGeometry(w: number, h: number, d: number): THREE.BoxGeometry {
    const geo = new THREE.BoxGeometry(w, h, d);
    const idx = geo.index;
    if (idx) {
      const a = Array.from(idx.array);
      idx.array.set([...a.slice(0, 12), ...a.slice(24, 36), ...a.slice(12, 24)]);
      idx.needsUpdate = true;
    }
    geo.clearGroups();
    geo.addGroup(0, 24, 0);
    geo.addGroup(24, 12, 1);
    return geo;
  }

  static findWheels(group: THREE.Object3D): THREE.Object3D[] {
    // KayKit-style GLBs nest the wheel mesh under a *_pivot group placed
    // at the wheel centre; rotating the inner mesh (whose origin is the
    // model centre) would orbit the geometry. Prefer pivots.
    const all: THREE.Object3D[] = [];
    group.traverse((o) => {
      if (o.name.toLowerCase().includes('wheel')) all.push(o);
    });
    const pivots = all.filter((o) => o.name.toLowerCase().includes('pivot'));
    return pivots.length > 0 ? pivots : all;
  }

  static findByName(group: THREE.Object3D, name: string): THREE.Object3D | null {
    let found: THREE.Object3D | null = null;
    group.traverse((o) => {
      if (!found && o.name.toLowerCase().includes(name)) found = o;
    });
    return found;
  }

  static setShadowFlags(group: THREE.Object3D, cast = true, receive = true): void {
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = cast;
        o.receiveShadow = receive;
      }
    });
  }
}
