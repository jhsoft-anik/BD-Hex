import * as THREE from 'three';
import type { PbrSet, ProceduralPbrFactory } from '../rendering/ProceduralPbrFactory';
import { AssetManager } from './AssetManager';
import { DISTRICTS } from './districtData';
import { heightAt, latToWorldZ, lonToWorldX, mulberry32, riverDistanceAt } from './geo';

/** Legacy compat for PropScatter (Phase-1 tree spots). */
export interface TreeSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  kind: string;
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface TownGroup {
  x: number;
  z: number;
  group: THREE.Group;
}

const STREAM_RADIUS_SQ = 360 * 360;
const SIGNS: Array<[string, string]> = [
  ['বাজারের দোকান', '#144d8f'],
  ['চায়ের দোকান', '#0d7377'],
  ['মোবাইল রিপেয়ার', '#8f2d23'],
  ['হোটেল', '#1e7a46'],
  ['ওষুধের দোকান', '#7a4a12'],
  ['বেকারি', '#3d348b'],
];
const BASES = ['#cbb99b', '#d3c3a5', '#b98d6f', '#c9b8a3', '#a98a76'];

/**
 * District towns + villages, ported from CityScene.kt placement rules
 * (seed 42, same plot rolls/heights) but built from the cohesive
 * procedural PBR facade family — no toy GLB mixing (Phase 2 rule).
 * Each town is a Group toggled by distance streaming (550 m, masked
 * by FogExp2); teleporting between districts only flips visibility,
 * never rebuilds geometry, so jumps cannot hitch.
 */
export class DistrictWorld {
  readonly group = new THREE.Group();
  readonly colliders: BoxCollider[] = [];
  private readonly towns: TownGroup[] = [];
  private readonly facadeMats: THREE.MeshStandardMaterial[] = [];
  private readonly matCache = new Map<string, THREE.MeshStandardMaterial>();

  constructor(
    scene: THREE.Scene,
    private readonly factory: ProceduralPbrFactory,
  ) {
    scene.add(this.group);
  }

  async build(onProgress: (msg: string) => void): Promise<void> {
    const rnd = mulberry32(42);
    onProgress('placing district towns…');
    await this.buildTowns(rnd);
    onProgress('placing villages…');
    await this.buildVillages(rnd);
  }

  private facadeMaterial(floors: number, cols: number, signIdx: number, base: string, brick: boolean): THREE.MeshStandardMaterial {
    const key = `${floors}|${cols}|${signIdx}|${base}|${brick ? 'b' : 'p'}`;
    let mat = this.matCache.get(key);
    if (!mat) {
      const [signText, signColor] = SIGNS[signIdx % SIGNS.length];
      const set: PbrSet = this.factory.cachedFacade({
        seed: 3000 + floors * 53 + cols * 17 + signIdx * 101,
        base,
        floors,
        cols,
        signText,
        signColor,
        brick,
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
        metalness: 0.05,
        envMapIntensity: 0.8,
      });
      this.matCache.set(key, mat);
      this.facadeMats.push(mat);
    }
    return mat;
  }

  private sideSets: { brick: PbrSet; plaster: PbrSet } | null = null;

  private sideMaterial(base: string, brick: boolean): THREE.MeshStandardMaterial {
    const key = `side|${base}|${brick ? 'b' : 'p'}`;
    let mat = this.matCache.get(key);
    if (!mat) {
      if (!this.sideSets) {
        this.sideSets = { brick: this.factory.makeBrick(2), plaster: this.factory.makeConcrete(2) };
      }
      const set = brick ? this.sideSets.brick : this.sideSets.plaster;
      mat = new THREE.MeshStandardMaterial({
        map: set.map,
        roughnessMap: set.roughnessMap,
        bumpMap: set.bumpMap,
        bumpScale: 0.6,
        color: base,
        roughness: 1,
        metalness: 0.02,
      });
      this.matCache.set(key, mat);
    }
    return mat;
  }

  private addBuilding(
    parent: THREE.Object3D,
    wx: number,
    wz: number,
    rnd: () => number,
  ): void {
    const y = heightAt(wx, wz);
    const floorsTotal = 2 + Math.floor(rnd() * 4); // 2..5 in district towns
    const h = floorsTotal * 3.1;
    const w = 8 + rnd() * 6;
    const d = 8 + rnd() * 6;
    const yawDeg = Math.floor(rnd() * 4) * 90;
    const base = BASES[Math.floor(rnd() * BASES.length)];
    const brick = rnd() < 0.3;
    const front = this.facadeMaterial(
      Math.max(1, floorsTotal - 1),
      Math.max(2, Math.round(w / 3)),
      Math.floor(rnd() * SIGNS.length),
      base,
      brick,
    );
    const side = this.sideMaterial(base, brick);
    const roof = side;
    // 2 material groups (all sides facade, top/bottom roof) = 2 draws.
    const mesh = new THREE.Mesh(AssetManager.makeBuildingGeometry(w, h, d), [front, roof]);
    mesh.position.set(wx, y + h / 2, wz);
    mesh.rotation.y = THREE.MathUtils.degToRad(yawDeg);
    mesh.castShadow = false; // town buildings never cast (shadow cam is +-50m anyway)
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    parent.add(mesh);
    const swap = yawDeg === 90 || yawDeg === 270;
    const fw = swap ? d : w;
    const fd = swap ? w : d;
    this.colliders.push({ minX: wx - fw / 2, maxX: wx + fw / 2, minZ: wz - fd / 2, maxZ: wz + fd / 2 });
  }

  private async buildTowns(rnd: () => number): Promise<void> {
    let townIdx = 0;
    for (const district of DISTRICTS) {
      if (++townIdx % 4 === 0) await new Promise<void>((r) => setTimeout(r, 0));
      const tcx = lonToWorldX(district.lon);
      const tcz = latToWorldZ(district.lat);
      if (Math.hypot(tcx, tcz) < 230) continue; // Dhaka = Phase-1 demo street
      const group = new THREE.Group();
      group.position.set(tcx, 0, tcz);
      const local = new THREE.Group();
      group.add(local);
      for (let ox = -50; ox <= 50; ox += 20) {
        for (let oz = -50; oz <= 50; oz += 20) {
          const bx = tcx + ox + (rnd() - 0.5) * 6;
          const bz = tcz + oz + (rnd() - 0.5) * 6;
          const bh = heightAt(bx, bz);
          if (bh <= -0.2) continue;
          const roll = rnd();
          if (roll < 0.55) {
            // Build in world XZ but parented under the town group at
            // (tcx,0,tcz): offset the mesh back by the group origin.
            const before = this.colliders.length;
            this.addBuilding(local, bx - tcx, bz - tcz, rnd);
            // addBuilding computed height/collider at the local coords;
            // fix collider + mesh Y grounding to world values.
            const mesh = local.children[local.children.length - 1] as THREE.Mesh;
            if (mesh) { mesh.position.y = bh + (mesh.geometry as THREE.BoxGeometry).parameters.height / 2; mesh.updateMatrix(); }
            if (this.colliders.length > before) {
              const c = this.colliders[this.colliders.length - 1];
              const dx = bx - tcx;
              const dz = bz - tcz;
              const hw = (c.maxX - c.minX) / 2;
              const hd = (c.maxZ - c.minZ) / 2;
              c.minX = bx - hw;
              c.maxX = bx + hw;
              c.minZ = bz - hd;
              c.maxZ = bz + hd;
              void dx;
              void dz;
            }
          }
        }
      }
      this.group.add(group);
      this.towns.push({ x: tcx, z: tcz, group });
    }
  }

  private async buildVillages(rnd: () => number): Promise<void> {
    let tries = 0;
    let placed = 0;
    while (placed < 45 && tries < 600) {
      tries++;
      const vx = -1600 + rnd() * 3200;
      const vz = -1950 + rnd() * 3900;
      const vh = heightAt(vx, vz);
      if (vh < 0.2) continue;
      if (riverDistanceAt(vx, vz) < 20) continue;
      if (Math.hypot(vx, vz) < 340) continue;
      let nearTown = false;
      for (const d of DISTRICTS) {
        const tx = lonToWorldX(d.lon);
        const tz = latToWorldZ(d.lat);
        if (Math.hypot(vx - tx, vz - tz) < 140) {
          nearTown = true;
          break;
        }
      }
      if (nearTown) continue;
      placed++;
      if (placed % 8 === 0) await new Promise<void>((r) => setTimeout(r, 0));
      const group = new THREE.Group();
      group.position.set(vx, 0, vz);
      const houses = 3 + Math.floor(rnd() * 4);
      for (let hIdx = 0; hIdx < houses; hIdx++) {
        const hx = vx + (rnd() - 0.5) * 34;
        const hz = vz + (rnd() - 0.5) * 34;
        const hh = heightAt(hx, hz);
        if (hh < 0.2) continue;
        const before = this.colliders.length;
        this.addBuilding(group, hx - vx, hz - vz, rnd);
        const mesh = group.children[group.children.length - 1] as THREE.Mesh;
        if (mesh) { mesh.position.y = hh + (mesh.geometry as THREE.BoxGeometry).parameters.height / 2; mesh.updateMatrix(); }
        if (this.colliders.length > before) {
          const c = this.colliders[this.colliders.length - 1];
          const hw = (c.maxX - c.minX) / 2;
          const hd = (c.maxZ - c.minZ) / 2;
          c.minX = hx - hw;
          c.maxX = hx + hw;
          c.minZ = hz - hd;
          c.maxZ = hz + hd;
        }
      }
      this.group.add(group);
      this.towns.push({ x: vx, z: vz, group });
    }
  }

  /** Night: lit windows + shopfronts glow via facade emissive maps. */
  setNightGlow(on: boolean): void {
    for (const m of this.facadeMats) m.emissiveIntensity = on ? 1.5 : 0;
  }

  /** Chunk activation: only nearby town groups stay in the render path. */
  update(playerX: number, playerZ: number): void {
    for (const t of this.towns) {
      const dx = t.x - playerX;
      const dz = t.z - playerZ;
      t.group.visible = dx * dx + dz * dz < STREAM_RADIUS_SQ;
    }
  }
}
