import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

export interface ManifestEntry {
  id: string;
  path: string;
  kind: 'vehicle' | 'building' | 'prop' | 'character';
  targetLength?: number;
  targetHeight?: number;
}

interface Manifest {
  assets: ManifestEntry[];
}

export interface NormalizedTemplate {
  group: THREE.Group;
  length: number;
  height: number;
  width: number;
}

/**
 * Manifest-driven GLB pipeline (pack asset contract): every model in
 * the game routes through public/assets/manifest.json so stylized
 * GLBs swap 1-to-1 with PBR .glb files without code changes.
 * Templates are measured (bounding box) and normalized to the
 * manifest target size with ground at y=0, centred XZ. Load failures
 * are logged with the exact path and yield a wireframe placeholder —
 * never a silent invisible box (pack §1).
 */
export class AssetManager {
  private readonly entries = new Map<string, ManifestEntry>();
  private readonly templates = new Map<string, Promise<NormalizedTemplate>>();
  private readonly loader: GLTFLoader;

  constructor(private readonly manifestUrl = './assets/manifest.json') {
    this.loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('./draco/gltf/');
    draco.setDecoderConfig({ type: 'wasm' });
    this.loader.setDRACOLoader(draco);
  }

  async init(): Promise<void> {
    const res = await fetch(this.manifestUrl);
    if (!res.ok) throw new Error(`manifest fetch failed: ${this.manifestUrl} (${res.status})`);
    const manifest = (await res.json()) as Manifest;
    for (const e of manifest.assets) this.entries.set(e.id, e);
  }

  entry(id: string): ManifestEntry | undefined {
    return this.entries.get(id);
  }

  ids(kind: ManifestEntry['kind']): string[] {
    return [...this.entries.values()].filter((e) => e.kind === kind).map((e) => e.id);
  }

  template(id: string): Promise<NormalizedTemplate> {
    let pending = this.templates.get(id);
    if (!pending) {
      pending = this.loadTemplate(id);
      this.templates.set(id, pending);
    }
    return pending;
  }

  private async loadTemplate(id: string): Promise<NormalizedTemplate> {
    const entry = this.entries.get(id);
    if (!entry) throw new Error(`[AssetManager] unknown asset id: ${id}`);
    let gltf: GLTF;
    try {
      gltf = await this.loader.loadAsync(entry.path);
    } catch (err) {
      console.warn(`[AssetManager] FAILED to load ${entry.path} (id=${id})`, err);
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
    inner.position.set(-center.x, -box.min.y, -center.z);
    const group = new THREE.Group();
    group.name = entry.id;
    group.add(inner);
    group.scale.setScalar(factor);
    group.updateMatrixWorld(true);
    return {
      group,
      length: size.z * factor,
      height: size.y * factor,
      width: size.x * factor,
    };
  }

  private placeholderTemplate(entry: ManifestEntry): NormalizedTemplate {
    const geo = new THREE.BoxGeometry(2, 2, 2);
    geo.translate(0, 1, 0);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: '#ff8800', wireframe: true }),
    );
    mesh.name = `placeholder:${entry.path}`;
    const group = new THREE.Group();
    group.name = entry.id;
    group.add(mesh);
    return { group, length: 2, height: 2, width: 2 };
  }

  /** Clone a normalized template (static props/buildings/vehicles). */
  async instantiate(id: string): Promise<THREE.Group> {
    const t = await this.template(id);
    return t.group.clone(true) as THREE.Group;
  }

  /** Clone a skinned character template with a remapped skeleton. */
  async instantiateCharacter(id: string): Promise<THREE.Group> {
    const t = await this.template(id);
    return skeletonClone(t.group) as THREE.Group;
  }

  /** Animation clips of a (character) template, if any. */
  async animations(id: string): Promise<THREE.AnimationClip[]> {
    const entry = this.entries.get(id);
    if (!entry) return [];
    try {
      const gltf = await this.loader.loadAsync(entry.path);
      return gltf.animations;
    } catch {
      return [];
    }
  }

  static findWheels(group: THREE.Object3D): THREE.Object3D[] {
    const wheels: THREE.Object3D[] = [];
    group.traverse((o) => {
      if (o.name.toLowerCase().includes('wheel')) wheels.push(o);
    });
    return wheels;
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
