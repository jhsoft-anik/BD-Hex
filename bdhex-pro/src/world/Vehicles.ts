import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { softDiscTexture } from '../rendering/Textures';

export type VehicleKey = 'taxi' | 'sedan' | 'police' | 'cng' | 'rickshaw';

const PATHS: Record<VehicleKey, string> = {
  taxi: './assets/models/vehicles/car_taxi.glb',
  sedan: './assets/models/vehicles/car_sedan.glb',
  police: './assets/models/vehicles/car_police.glb',
  cng: './assets/models/vehicles/cng.glb',
  rickshaw: './assets/models/vehicles/rickshaw.glb',
};
const LENGTHS: Record<VehicleKey, number> = {
  taxi: 4.4,
  sedan: 4.4,
  police: 4.4,
  cng: 2.8,
  rickshaw: 2.5,
};

export interface LoadedVehicle {
  group: THREE.Group;
  length: number;
  width: number;
  wheels: THREE.Object3D[];
  headlightMats: THREE.MeshStandardMaterial[];
  taillightMats: THREE.MeshStandardMaterial[];
}

let sharedContactTex: THREE.Texture | null = null;
function contactTex(): THREE.Texture {
  if (!sharedContactTex) sharedContactTex = softDiscTexture();
  return sharedContactTex;
}

/**
 * Single GLB factory for every vehicle/pedestrian in the pro build:
 * offline DRACO, Box3 normalization to real metres with ground at
 * y=0, PBR upgrades by node/material name (glass->tinted physical,
 * tire->matte, body->clearcoat paint, lights->emissive), wheel
 * pivots at wheel centres, soft contact shadow under the model.
 */
export class VehicleFactory {
  private readonly loader: GLTFLoader;
  private readonly cache = new Map<string, Promise<THREE.Group>>();

  constructor() {
    this.loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('./draco/gltf/');
    this.loader.setDRACOLoader(draco);
  }

  private async loadTemplate(path: string, targetLength?: number, targetHeight?: number): Promise<THREE.Group> {
    const gltf = await this.loader.loadAsync(path);
    const inner = gltf.scene;
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner, true);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    let factor = 1;
    if (targetHeight !== undefined && size.y > 1e-6) factor = targetHeight / size.y;
    else if (targetLength !== undefined) factor = targetLength / Math.max(size.z, size.x, 1e-6);
    inner.position.set(-center.x, -box.min.y, -center.z);
    const wrap = new THREE.Group();
    wrap.add(inner);
    wrap.scale.setScalar(factor);
    wrap.updateMatrixWorld(true);
    return wrap;
  }

  private template(path: string, targetLength?: number, targetHeight?: number): Promise<THREE.Group> {
    const key = `${path}|${targetLength ?? targetHeight ?? 0}`;
    let p = this.cache.get(key);
    if (!p) {
      p = this.loadTemplate(path, targetLength, targetHeight);
      this.cache.set(key, p);
    }
    return p;
  }

  async loadVehicle(key: VehicleKey): Promise<LoadedVehicle> {
    const tpl = await this.template(PATHS[key], LENGTHS[key]);
    const group = tpl.clone(true) as THREE.Group;
    const lights = this.upgradeMaterials(group);
    const wheels = this.prepareWheels(group);
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = key !== 'rickshaw';
      }
    });
    const box = new THREE.Box3().setFromObject(group, true);
    const size = box.getSize(new THREE.Vector3());
    this.addContactShadow(group, size.x + 1.0, size.z + 1.0);
    return { group, length: size.z, width: size.x, wheels, ...lights };
  }

  async loadPerson(path: string): Promise<{ group: THREE.Group; limbs: Record<string, THREE.Object3D> }> {
    const tpl = await this.template(path, undefined, 1.75);
    const group = tpl.clone(true) as THREE.Group;
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });
    this.addContactShadow(group, 1.1, 1.1);
    const limbs: Record<string, THREE.Object3D> = {};
    group.traverse((o) => {
      const n = o.name.toLowerCase();
      if (n === 'leg_l' || n === 'leg_r' || n === 'arm_l' || n === 'arm_r') limbs[n] = o;
    });
    return { group, limbs };
  }

  private addContactShadow(group: THREE.Group, w: number, d: number): void {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: contactTex(), transparent: true, depthWrite: false }),
    );
    mesh.name = 'contactShadow';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.05;
    mesh.renderOrder = 3;
    group.add(mesh);
  }

  private prepareWheels(group: THREE.Group): THREE.Object3D[] {
    group.updateMatrixWorld(true);
    const all: THREE.Object3D[] = [];
    group.traverse((o) => {
      if (o.name.toLowerCase().includes('wheel')) all.push(o);
    });
    const pivotsExisting = all.filter((o) => o.name.toLowerCase().includes('pivot'));
    if (pivotsExisting.length > 0) {
      for (const p of pivotsExisting) p.rotation.order = 'YXZ';
      return pivotsExisting;
    }
    // Wrap each wheel mesh in a pivot at its own centre so rotation
    // spins in place instead of orbiting the model centre.
    const pivots: THREE.Object3D[] = [];
    for (const w of all) {
      if (w instanceof THREE.Mesh && w.parent) {
        const box = new THREE.Box3().setFromObject(w, true);
        if (box.isEmpty()) {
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
      } else {
        w.rotation.order = 'YXZ';
        pivots.push(w);
      }
    }
    return pivots;
  }

  private upgradeMaterials(root: THREE.Object3D): {
    headlightMats: THREE.MeshStandardMaterial[];
    taillightMats: THREE.MeshStandardMaterial[];
  } {
    const headlightMats: THREE.MeshStandardMaterial[] = [];
    const taillightMats: THREE.MeshStandardMaterial[] = [];
    const wheelRoots = new Set<THREE.Object3D>();
    root.traverse((o) => {
      if (o.name.toLowerCase().includes('wheel')) wheelRoots.add(o);
    });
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
        if (base.map) base.map.colorSpace = THREE.SRGBColorSpace;
        if (name.includes('tail') || (name.includes('rear') && name.includes('light'))) {
          const mat = base.clone();
          mat.emissive = new THREE.Color('#ff2a1e');
          mat.emissiveIntensity = 0.8;
          mat.roughness = 0.35;
          taillightMats.push(mat);
          return mat;
        }
        if (name.includes('head') && name.includes('light')) {
          const mat = base.clone();
          mat.emissive = new THREE.Color('#ffe6b0');
          mat.emissiveIntensity = 0.3;
          mat.roughness = 0.3;
          headlightMats.push(mat);
          return mat;
        }
        if (name.includes('lamp')) {
          const mat = base.clone();
          mat.emissive = new THREE.Color(name.includes('tail') ? '#ff2a1e' : '#ffe6b0');
          mat.emissiveIntensity = 0.5;
          taillightMats.push(mat);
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
        return new THREE.MeshPhysicalMaterial({
          map: base.map ?? null,
          color: base.color ? base.color.clone() : new THREE.Color('#ffffff'),
          roughness: 0.36,
          metalness: 0.25,
          clearcoat: 1,
          clearcoatRoughness: 0.14,
          envMapIntensity: 1.2,
        });
      });
      o.material = Array.isArray(o.material) ? upgraded : upgraded[0];
    });
    return { headlightMats, taillightMats };
  }
}
