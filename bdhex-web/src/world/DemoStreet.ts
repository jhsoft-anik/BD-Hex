import * as THREE from 'three';
import type { ProceduralPbrFactory, PbrSet } from '../rendering/ProceduralPbrFactory';
import type { BoxCollider } from './DistrictWorld';
import { mulberry32 } from './geo';
import { BASE_Y, STREET_HALF_LEN } from './RoadBuilder';

interface FacadeVariant {
  floors: number;
  cols: number;
  signText: string;
  signColor: string;
  base: string;
  brick: boolean;
}

const SIGNS: Array<[string, string]> = [
  ['চায়ের দোকান', '#0d7377'],
  ['মোবাইল রিপেয়ার', '#144d8f'],
  ['হোটেল ও রেস্টুরেন্ট', '#8f2d23'],
  ['ওষুধের দোকান', '#1e7a46'],
  ['বেকারি ও মিষ্টি', '#7a4a12'],
  ['কম্পিউটার ও প্রিন্ট', '#3d348b'],
  ['বস্ত্রালয়', '#932b6e'],
  ['স্টেশনারি ও ফটোকপি', '#14524d'],
];
const BASES = ['#cbb99b', '#d3c3a5', '#b98d6f', '#c9b8a3', '#a98a76', '#bf9b7a'];

/**
 * One cohesive Phase-1 city block flanking the demo street: textured
 * facade buildings (3–8 floors, consistent plaster/brick family with
 * Bengali shopfronts), parapet roofs, rooftop water tanks, façade AC
 * units and balcony slabs — instanced where repeated. No GLB style
 * mixing in the hero view; GLB city returns in a later phase.
 */
export class DemoStreet {
  readonly group = new THREE.Group();
  readonly colliders: BoxCollider[] = [];
  private readonly facadeMats: THREE.MeshStandardMaterial[] = [];

  constructor(scene: THREE.Scene, factory: ProceduralPbrFactory) {
    const rng = mulberry32(4242);
    const facadeCache = new Map<string, THREE.MeshStandardMaterial>();
    const sideCache = new Map<string, THREE.MeshStandardMaterial>();

    const concrete = factory.makeConcrete(1);
    const roofMat = new THREE.MeshStandardMaterial({
      map: concrete.map,
      roughnessMap: concrete.roughnessMap,
      bumpMap: concrete.bumpMap,
      color: '#8b867e',
      roughness: 1,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#9a958a', roughness: 0.95 });

    const frontX = 9.6;
    const parapetMats: THREE.Matrix4[] = [];
    const tankMats: THREE.Matrix4[] = [];
    const acMats: THREE.Matrix4[] = [];
    const balconyMats: THREE.Matrix4[] = [];
    const railMats: THREE.Matrix4[] = [];

    const m4 = new THREE.Matrix4();
    const q0 = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);

    const facadeMaterial = (v: FacadeVariant): THREE.MeshStandardMaterial => {
      const key = `${v.floors}|${v.cols}|${v.signText}|${v.brick ? 'b' : 'p'}|${v.base}`;
      let mat = facadeCache.get(key);
      if (!mat) {
        const set: PbrSet = factory.cachedFacade({
          seed: 1000 + v.floors * 37 + v.cols * 11 + v.signText.length * 7,
          base: v.base,
          floors: v.floors,
          cols: v.cols,
          signText: v.signText,
          signColor: v.signColor,
          brick: v.brick,
        });
        mat = new THREE.MeshStandardMaterial({
          map: set.map,
          roughnessMap: set.roughnessMap,
          bumpMap: set.bumpMap,
          bumpScale: 0.9,
          emissiveMap: set.emissiveMap,
          emissive: new THREE.Color('#ffcf9a'),
          emissiveIntensity: 0,
          roughness: 1,
          metalness: 0.06,
          envMapIntensity: 0.9,
        });
        this.facadeMats.push(mat);
        facadeCache.set(key, mat);
      }
      return mat;
    };

    const sideSets = {
      brick: factory.makeBrick(2),
      plaster: factory.makeConcrete(2),
    };
    const sideMaterial = (base: string, brick: boolean): THREE.MeshStandardMaterial => {
      const key = `${base}|${brick ? 'b' : 'p'}`;
      let mat = sideCache.get(key);
      if (!mat) {
        const set = brick ? sideSets.brick : sideSets.plaster;
        mat = new THREE.MeshStandardMaterial({
          map: set.map,
          roughnessMap: set.roughnessMap,
          bumpMap: set.bumpMap,
          bumpScale: 0.7,
          color: base,
          roughness: 1,
          metalness: 0.02,
        });
        sideCache.set(key, mat);
      }
      return mat;
    };

    for (const side of [-1, 1]) {
      let z = -STREET_HALF_LEN + 2;
      while (z < STREET_HALF_LEN - 8) {
        const frontage = 11 + rng() * 6;
        const depth = 9 + rng() * 5;
        const floorsTotal = 3 + Math.floor(rng() * 6); // 3..8
        const h = floorsTotal * 3.1;
        const cx = side * (frontX + depth / 2);
        const cz = z + frontage / 2;
        const base = BASES[Math.floor(rng() * BASES.length)];
        const brick = rng() < 0.3;
        const [signText, signColor] = SIGNS[Math.floor(rng() * SIGNS.length)];
        const variant: FacadeVariant = {
          floors: Math.max(2, floorsTotal - 1),
          cols: Math.max(3, Math.round(frontage / 3)),
          signText,
          signColor,
          base,
          brick,
        };
        const front = facadeMaterial(variant);
        const sideM = sideMaterial(base, brick);
        // Box material order: [+x, -x, +y, -y, +z, -z]
        const mats =
          side < 0
            ? [front, sideM, roofMat, roofMat, sideM, sideM]
            : [sideM, front, roofMat, roofMat, sideM, sideM];
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(depth, h, frontage), mats);
        mesh.position.set(cx, BASE_Y + h / 2, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.colliders.push({
          minX: cx - depth / 2,
          maxX: cx + depth / 2,
          minZ: cz - frontage / 2,
          maxZ: cz + frontage / 2,
        });

        // Parapet rim (instanced thin boxes around the roof edge).
        const topY = BASE_Y + h;
        const px = frontX + depth;
        const pz = frontage;
        const rim = (
          lx: number,
          lz: number,
          sx: number,
          sz: number,
        ): void => {
          m4.compose(new THREE.Vector3(cx + lx, topY + 0.28, cz + lz), q0, one);
          m4.elements[0] = sx / 1;
          m4.elements[5] = 0.55;
          m4.elements[10] = sz / 1;
          parapetMats.push(m4.clone());
        };
        rim(-depth / 2 + 0.125, 0, 0.25, pz);
        rim(depth / 2 - 0.125, 0, 0.25, pz);
        rim(0, -frontage / 2 + 0.125, px, 0.25);
        rim(0, frontage / 2 - 0.125, px, 0.25);

        // Rooftop water tank on ~55% of roofs.
        if (rng() < 0.55) {
          m4.compose(
            new THREE.Vector3(cx + (rng() - 0.5) * depth * 0.5, topY + 0.58, cz + (rng() - 0.5) * frontage * 0.5),
            q0,
            one,
          );
          tankMats.push(m4.clone());
        }

        // Façade AC units + balconies on the street face.
        const upperFloors = Math.max(1, floorsTotal - 1);
        const acCount = 1 + Math.floor(rng() * 3);
        for (let a = 0; a < acCount; a++) {
          const fl = 1 + Math.floor(rng() * upperFloors);
          const fy = BASE_Y + (fl - 0.5) * 3.1 + 0.9;
          const fz = cz + (rng() - 0.5) * frontage * 0.8;
          m4.compose(new THREE.Vector3(side * (frontX - 0.22), fy, fz), q0, one);
          acMats.push(m4.clone());
        }
        if (floorsTotal >= 4 && rng() < 0.7) {
          const balCount = 1 + Math.floor(rng() * 3);
          for (let b = 0; b < balCount; b++) {
            const fl = 2 + Math.floor(rng() * (upperFloors - 1));
            const fy = BASE_Y + (fl - 1) * 3.1 + 0.15;
            const fz = cz + (rng() - 0.5) * frontage * 0.7;
            m4.compose(new THREE.Vector3(side * (frontX - 0.55), fy, fz), q0, one);
            balconyMats.push(m4.clone());
            m4.compose(new THREE.Vector3(side * (frontX - 1.05), fy + 0.55, fz), q0, one);
            railMats.push(m4.clone());
          }
        }
        z += frontage + 0.6;
      }
    }

    // End-of-street invisible walls keep the slice bounded.
    this.colliders.push(
      { minX: -7, maxX: 7, minZ: -STREET_HALF_LEN - 1, maxZ: -STREET_HALF_LEN + 0.5 },
      { minX: -7, maxX: 7, minZ: STREET_HALF_LEN - 0.5, maxZ: STREET_HALF_LEN + 1 },
    );

    const fillInstanced = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      mats: THREE.Matrix4[],
      cast = true,
    ): void => {
      if (mats.length === 0) return;
      const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
      mats.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };

    const parapetGeo = new THREE.BoxGeometry(1, 1, 1);
    fillInstanced(parapetGeo, trimMat, parapetMats);
    const tankGeo = new THREE.CylinderGeometry(0.85, 0.85, 1.15, 14);
    const tankMat = new THREE.MeshStandardMaterial({ color: '#1d1d20', roughness: 0.65 });
    fillInstanced(tankGeo, tankMat, tankMats);
    const acGeo = new THREE.BoxGeometry(0.45, 0.62, 0.9);
    const acMat = new THREE.MeshStandardMaterial({ color: '#b9bcbe', roughness: 0.8, metalness: 0.3 });
    fillInstanced(acGeo, acMat, acMats);
    const balGeo = new THREE.BoxGeometry(1.1, 0.18, 2.3);
    fillInstanced(balGeo, trimMat, balconyMats);
    const railGeo = new THREE.BoxGeometry(0.06, 0.9, 2.3);
    fillInstanced(railGeo, trimMat, railMats, false);

    scene.add(this.group);
  }

  /** Night: lit windows + shopfronts glow via facade emissive maps. */
  setNightGlow(on: boolean): void {
    for (const m of this.facadeMats) m.emissiveIntensity = on ? 1.6 : 0;
  }
}
