import * as THREE from 'three';
import type { ProceduralPbrFactory } from '../rendering/ProceduralPbrFactory';
import { AssetManager, type LoadedPbrSet } from './AssetManager';
import type { BoxCollider } from './DistrictWorld';
import { heightAt, mulberry32 } from './geo';

/** Legacy city avenue lines (kept for DistrictWorld/legacy modules). */
export const AVENUES = [-192, -128, -64, 0, 64, 128, 192];
export const CITY_HALF = 192;

/** Phase-1 demo street: one 300 m urban road along Z at x = 0. */
export const STREET_LENGTH = 300;
export const STREET_HALF_LEN = STREET_LENGTH / 2;
export const ROAD_WIDTH = 10;
export const BASE_Y = heightAt(0, 0);

const ROAD_LEN = STREET_LENGTH;

/**
 * 300 m vertical-slice street: 10 m two-lane asphalt road with painted
 * markings (texture), raised sidewalks, alternating red/white curb
 * blocks, instanced streetlights with emissive globes, instanced power
 * poles with crossarms, and layered leaf-card trees — every prop also
 * gets a soft contact-shadow instance and a small collider.
 */
export class RoadBuilder {
  readonly group = new THREE.Group();
  readonly colliders: BoxCollider[] = [];
  private globeMat!: THREE.MeshStandardMaterial;
  private poolMat: THREE.MeshBasicMaterial | null = null;
  private roadMatRef: THREE.MeshStandardMaterial | null = null;
  private wet = false;

  constructor(
    scene: THREE.Scene,
    factory: ProceduralPbrFactory,
    contactTex: THREE.Texture,
    pbr?: { asphalt?: LoadedPbrSet | null; sidewalk?: LoadedPbrSet | null },
  ) {
    const roadMat = pbr?.asphalt
      ? AssetManager.materialFromFiles(pbr.asphalt, 1, 25, { envMapIntensity: 0.35 })
      : (() => {
          const road = factory.makeAsphaltRoad();
          return new THREE.MeshStandardMaterial({
            map: road.map,
            roughnessMap: road.roughnessMap,
            bumpMap: road.bumpMap,
            bumpScale: 0.6,
            roughness: 1,
            metalness: 0,
            envMapIntensity: 0.35,
          });
        })();
    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, ROAD_LEN, 1, 30);
    roadGeo.rotateX(-Math.PI / 2);
    this.roadMatRef = roadMat;
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.y = BASE_Y + 0.03;
    roadMesh.receiveShadow = true;
    roadMesh.name = 'demo-road';
    this.group.add(roadMesh);

    // Raised sidewalks (boxes so the edge reads solid from street level).
    const walkMat = pbr?.sidewalk
      ? AssetManager.materialFromFiles(pbr.sidewalk, 1, 60, {})
      : (() => {
          const walk = factory.makeSidewalk();
          return new THREE.MeshStandardMaterial({
            map: walk.map,
            roughnessMap: walk.roughnessMap,
            bumpMap: walk.bumpMap,
            bumpScale: 0.4,
            roughness: 1,
            metalness: 0,
          });
        })();
    const walkGeo = new THREE.BoxGeometry(2.6, 0.16, ROAD_LEN);
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(walkGeo, walkMat);
      m.position.set(s * 6.3, BASE_Y + 0.08, 0);
      m.receiveShadow = true;
      m.castShadow = false;
      this.group.add(m);
    }

    this.buildCurbs(factory);
    this.buildStreetlights(contactTex);
    this.buildPowerPoles(factory, contactTex);
    this.buildTrees(factory, contactTex);
    scene.add(this.group);
  }

  setNightLights(on: boolean): void {
    this.globeMat.emissiveIntensity = on ? 2.4 : 0.22;
    if (this.poolMat) this.poolMat.opacity = on ? 0.75 : 0;
  }

  /** Monsoon wet road: lower asphalt roughness + stronger env reflection. */
  setWet(wet: boolean): void {
    this.wet = wet;
    if (this.roadMatRef) {
      this.roadMatRef.roughness = wet ? 0.32 : 1;
      this.roadMatRef.envMapIntensity = wet ? 1.5 : 0.35;
      this.roadMatRef.color.set(wet ? '#9a9da2' : '#ffffff');
    }
  }

  isWet(): boolean {
    return this.wet;
  }

  private contactInstances(
    list: Array<{ x: number; y: number; z: number; w: number; d: number }>,
    tex: THREE.Texture,
  ): void {
    if (list.length === 0) return;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4();
    list.forEach((s, i) => {
      m4.compose(
        new THREE.Vector3(s.x, s.y, s.z),
        new THREE.Quaternion(),
        new THREE.Vector3(s.w, 1, s.d),
      );
      mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.renderOrder = 2;
    this.group.add(mesh);
  }

  private buildCurbs(factory: ProceduralPbrFactory): void {
    void factory;
    const blockGeo = new THREE.BoxGeometry(0.35, 0.24, 1.9);
    const redMat = new THREE.MeshStandardMaterial({ color: '#a63a30', roughness: 0.92 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#ddd9d0', roughness: 0.92 });
    const positionsRed: THREE.Vector3[] = [];
    const positionsWhite: THREE.Vector3[] = [];
    let i = 0;
    for (let z = -STREET_HALF_LEN + 1; z < STREET_HALF_LEN; z += 2, i++) {
      for (const s of [-1, 1]) {
        const p = new THREE.Vector3(s * 5.18, BASE_Y + 0.1, z);
        if (i % 2 === 0) positionsRed.push(p);
        else positionsWhite.push(p);
      }
    }
    const fill = (mat: THREE.Material, list: THREE.Vector3[]): void => {
      const mesh = new THREE.InstancedMesh(blockGeo, mat, list.length);
      const m4 = new THREE.Matrix4();
      list.forEach((p, idx) => {
        m4.makeTranslation(p.x, p.y, p.z);
        mesh.setMatrixAt(idx, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    fill(redMat, positionsRed);
    fill(whiteMat, positionsWhite);
  }

  private buildStreetlights(contactTex: THREE.Texture): void {
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 6.2, 8);
    poleGeo.translate(0, 3.1, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#3f4448', roughness: 0.6, metalness: 0.65 });
    const armGeo = new THREE.BoxGeometry(1.5, 0.08, 0.08);
    armGeo.translate(-0.7, 6.05, 0);
    const globeGeo = new THREE.SphereGeometry(0.19, 12, 10);
    globeGeo.translate(-1.42, 5.92, 0);
    this.globeMat = new THREE.MeshStandardMaterial({
      color: '#fff6dd',
      emissive: '#ffd9a0',
      emissiveIntensity: 0.22,
      roughness: 0.35,
    });

    const spots: Array<{ x: number; z: number; yaw: number }> = [];
    for (let z = -STREET_HALF_LEN + 12; z < STREET_HALF_LEN; z += 25) {
      spots.push({ x: -5.9, z, yaw: 0 }); // arm reaches +x? geometry extends -x; yaw flips below
      spots.push({ x: 5.9, z: z + 12.5, yaw: Math.PI });
    }
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, spots.length);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, spots.length);
    const globes = new THREE.InstancedMesh(globeGeo, this.globeMat, spots.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const contacts: Array<{ x: number; y: number; z: number; w: number; d: number }> = [];
    spots.forEach((s, idx) => {
      // West side (x<0) arm must reach over road (+x): rotate PI.
      const yaw = s.x < 0 ? Math.PI : 0;
      e.set(0, yaw, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(s.x, BASE_Y + 0.16, s.z), q, one);
      poles.setMatrixAt(idx, m4);
      arms.setMatrixAt(idx, m4);
      globes.setMatrixAt(idx, m4);
      contacts.push({ x: s.x, y: BASE_Y + 0.18, z: s.z, w: 1.2, d: 1.2 });
      this.colliders.push({ minX: s.x - 0.18, maxX: s.x + 0.18, minZ: s.z - 0.18, maxZ: s.z + 0.18 });
    });
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    globes.instanceMatrix.needsUpdate = true;
    poles.castShadow = true;
    this.group.add(poles, arms, globes);
    this.contactInstances(contacts, contactTex);
    this.buildLightPools(spots);
  }

  private buildLightPools(spots: Array<{ x: number; z: number }>): void {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255,200,120,0.9)');
    grad.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    this.poolMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const geo = new THREE.PlaneGeometry(7, 7);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.InstancedMesh(geo, this.poolMat, spots.length);
    const m4 = new THREE.Matrix4();
    spots.forEach((s, idx) => {
      const towardRoad = s.x < 0 ? 1.4 : -1.4;
      m4.makeTranslation(s.x + towardRoad, BASE_Y + 0.07, s.z);
      mesh.setMatrixAt(idx, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.renderOrder = 2;
    mesh.name = 'streetlight-pools';
    this.group.add(mesh);
  }

  private buildPowerPoles(factory: ProceduralPbrFactory, contactTex: THREE.Texture): void {
    const concrete = factory.makeConcrete(1);
    const woodMat = new THREE.MeshStandardMaterial({
      map: concrete.map,
      bumpMap: concrete.bumpMap,
      color: '#7a6248',
      roughness: 1,
    });
    const poleGeo = new THREE.CylinderGeometry(0.13, 0.19, 8.4, 8);
    poleGeo.translate(0, 4.2, 0);
    const crossGeo = new THREE.BoxGeometry(1.9, 0.12, 0.12);
    crossGeo.translate(0, 7.9, 0);
    const cross2Geo = new THREE.BoxGeometry(1.5, 0.1, 0.1);
    cross2Geo.translate(0, 7.25, 0);

    const rng = mulberry32(555);
    const spots: Array<{ x: number; z: number; tilt: number }> = [];
    for (let z = -STREET_HALF_LEN + 15; z < STREET_HALF_LEN; z += 30) {
      spots.push({ x: 7.05, z: z + (rng() - 0.5) * 4, tilt: (rng() - 0.5) * 0.03 });
    }
    const poles = new THREE.InstancedMesh(poleGeo, woodMat, spots.length);
    const crosses = new THREE.InstancedMesh(crossGeo, woodMat, spots.length);
    const crosses2 = new THREE.InstancedMesh(cross2Geo, woodMat, spots.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const contacts: Array<{ x: number; y: number; z: number; w: number; d: number }> = [];
    spots.forEach((s, idx) => {
      e.set(s.tilt, 0, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(s.x, BASE_Y + 0.16, s.z), q, one);
      poles.setMatrixAt(idx, m4);
      crosses.setMatrixAt(idx, m4);
      crosses2.setMatrixAt(idx, m4);
      contacts.push({ x: s.x, y: BASE_Y + 0.18, z: s.z, w: 1.4, d: 1.4 });
      this.colliders.push({ minX: s.x - 0.25, maxX: s.x + 0.25, minZ: s.z - 0.25, maxZ: s.z + 0.25 });
    });
    poles.instanceMatrix.needsUpdate = true;
    crosses.instanceMatrix.needsUpdate = true;
    crosses2.instanceMatrix.needsUpdate = true;
    poles.castShadow = true;
    crosses.castShadow = true;
    this.group.add(poles, crosses, crosses2);
    this.contactInstances(contacts, contactTex);
  }

  private buildTrees(factory: ProceduralPbrFactory, contactTex: THREE.Texture): void {
    const rng = mulberry32(777);
    const leafTex = factory.makeLeafTexture();
    const leafMat = new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 1,
      metalness: 0,
    });
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.3, 3.0, 8);
    trunkGeo.translate(0, 1.5, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5d4630', roughness: 1 });
    const cardGeo = new THREE.PlaneGeometry(3.4, 3.2);
    cardGeo.translate(0, 4.3, 0);

    const spots: Array<{ x: number; z: number; s: number; yaw: number }> = [];
    for (const side of [-1, 1]) {
      let z = -STREET_HALF_LEN + 8;
      while (z < STREET_HALF_LEN - 6) {
        z += 9 + rng() * 7;
        if (rng() < 0.18) continue; // gaps keep rhythm natural
        spots.push({
          x: side * (8.35 + (rng() - 0.5) * 0.5),
          z: z + (rng() - 0.5) * 3,
          s: 0.85 + rng() * 0.45,
          yaw: rng() * Math.PI,
        });
      }
    }

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const layers: THREE.InstancedMesh[] = [];
    for (let l = 0; l < 3; l++) {
      layers.push(new THREE.InstancedMesh(cardGeo, leafMat, spots.length));
    }
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const contacts: Array<{ x: number; y: number; z: number; w: number; d: number }> = [];
    spots.forEach((t, idx) => {
      e.set(0, t.yaw, 0);
      q.setFromEuler(e);
      const pos = new THREE.Vector3(t.x, BASE_Y + 0.04, t.z);
      const scl = new THREE.Vector3(t.s, t.s, t.s);
      m4.compose(pos, q, scl);
      trunks.setMatrixAt(idx, m4);
      for (let l = 0; l < 3; l++) {
        e.set(0, t.yaw + (l * Math.PI) / 3, 0);
        q.setFromEuler(e);
        const vert = new THREE.Vector3(1, 1 + l * 0.14, 1).multiplyScalar(t.s);
        m4.compose(pos, q, vert);
        layers[l].setMatrixAt(idx, m4);
      }
      contacts.push({ x: t.x, y: BASE_Y + 0.06, z: t.z, w: 3.6 * t.s, d: 3.6 * t.s });
      this.colliders.push({ minX: t.x - 0.35, maxX: t.x + 0.35, minZ: t.z - 0.35, maxZ: t.z + 0.35 });
    });
    trunks.instanceMatrix.needsUpdate = true;
    trunks.castShadow = true;
    this.group.add(trunks);
    for (const layer of layers) {
      layer.instanceMatrix.needsUpdate = true;
      layer.castShadow = true;
      this.group.add(layer);
    }
    this.contactInstances(contacts, contactTex);
  }
}
