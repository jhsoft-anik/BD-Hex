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

/** Cheap placement record generated at boot; meshes built lazily. */
interface BuildingSpot {
  wx: number;
  wz: number;
  groundY: number;
  yawDeg: number;
  floors: number;
  cols: number;
  signIdx: number;
  base: string;
  brick: boolean;
  w: number;
  h: number;
  d: number;
}

interface TownGroup {
  x: number;
  z: number;
  group: THREE.Group;
  built: boolean;
  spots: BuildingSpot[];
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
 *
 * Boot only generates placement records + colliders (no meshes, no
 * materials): town meshes instantiate lazily on first entry within
 * the 360 m stream radius and stay resident afterwards (shared unit
 * geometry + cached facade materials), so boot stays light and
 * teleporting between districts never rebuilds the world.
 */
export class DistrictWorld {
  readonly group = new THREE.Group();
  readonly colliders: BoxCollider[] = [];
  private readonly towns: TownGroup[] = [];
  private readonly facadeMats: THREE.MeshStandardMaterial[] = [];
  private readonly matCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly unitBuildingGeo = AssetManager.makeBuildingGeometry(1, 1, 1);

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

  /** Consumes rnd in the exact legacy addBuilding order. */
  private planBuilding(rnd: () => number, wx: number, wz: number): BuildingSpot | null {
    const groundY = heightAt(wx, wz);
    const floorsTotal = 2 + Math.floor(rnd() * 4); // 2..5 in district towns
    const h = floorsTotal * 3.1;
    const w = 8 + rnd() * 6;
    const d = 8 + rnd() * 6;
    const yawDeg = Math.floor(rnd() * 4) * 90;
    const base = BASES[Math.floor(rnd() * BASES.length)];
    const brick = rnd() < 0.3;
    const signIdx = Math.floor(rnd() * SIGNS.length);
    const spot: BuildingSpot = {
      wx,
      wz,
      groundY,
      yawDeg,
      floors: Math.max(1, floorsTotal - 1),
      cols: Math.max(2, Math.round(w / 3)),
      signIdx,
      base,
      brick,
      w,
      h,
      d,
    };
    const swap = yawDeg === 90 || yawDeg === 270;
    const fw = swap ? d : w;
    const fd = swap ? w : d;
    this.colliders.push({ minX: wx - fw / 2, maxX: wx + fw / 2, minZ: wz - fd / 2, maxZ: wz + fd / 2 });
    return spot;
  }

  private instantiateSpot(town: TownGroup, spot: BuildingSpot): void {
    const front = this.facadeMaterial(spot.floors, spot.cols, spot.signIdx, spot.base, spot.brick);
    const roof = this.sideMaterial(spot.base, spot.brick);
    const mesh = new THREE.Mesh(this.unitBuildingGeo, [front, roof]);
    mesh.scale.set(spot.w, spot.h, spot.d);
    mesh.position.set(spot.wx - town.x, spot.groundY + spot.h / 2, spot.wz - town.z);
    mesh.rotation.y = THREE.MathUtils.degToRad(spot.yawDeg);
    mesh.castShadow = false; // town buildings never cast (shadow cam is +-50m anyway)
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    town.group.add(mesh);
  }

  private async buildTowns(rnd: () => number): Promise<void> {
    let townIdx = 0;
    for (const district of DISTRICTS) {
      if (++townIdx % 4 === 0) await new Promise<void>((r) => setTimeout(r, 0));
      const tcx = lonToWorldX(district.lon);
      const tcz = latToWorldZ(district.lat);
      if (Math.hypot(tcx, tcz) < 230) continue; // Dhaka = Phase-1 demo street
      const spots: BuildingSpot[] = [];
      for (let ox = -50; ox <= 50; ox += 20) {
        for (let oz = -50; oz <= 50; oz += 20) {
          const bx = tcx + ox + (rnd() - 0.5) * 6;
          const bz = tcz + oz + (rnd() - 0.5) * 6;
          const bh = heightAt(bx, bz);
          if (bh <= -0.2) continue;
          const roll = rnd();
          if (roll < 0.55) {
            const spot = this.planBuilding(rnd, bx, bz);
            if (spot) spots.push(spot);
          }
        }
      }
      const group = new THREE.Group();
      group.position.set(tcx, 0, tcz);
      group.visible = false;
      this.group.add(group);
      this.towns.push({ x: tcx, z: tcz, group, built: false, spots });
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
      const spots: BuildingSpot[] = [];
      const houses = 3 + Math.floor(rnd() * 4);
      for (let hIdx = 0; hIdx < houses; hIdx++) {
        const hx = vx + (rnd() - 0.5) * 34;
        const hz = vz + (rnd() - 0.5) * 34;
        const hh = heightAt(hx, hz);
        if (hh < 0.2) continue;
        const spot = this.planBuilding(rnd, hx, hz);
        if (spot) spots.push(spot);
      }
      const group = new THREE.Group();
      group.position.set(vx, 0, vz);
      group.visible = false;
      this.group.add(group);
      this.towns.push({ x: vx, z: vz, group, built: false, spots });
    }
  }

  /** Night: lit windows + shopfronts glow via facade emissive maps. */
  setNightGlow(on: boolean): void {
    for (const m of this.facadeMats) m.emissiveIntensity = on ? 1.5 : 0;
  }

  /**
   * Chunk activation: nearby town groups instantiate their meshes on
   * first entry, then toggle visibility. Distant groups cost nothing.
   */
  update(playerX: number, playerZ: number): void {
    for (const t of this.towns) {
      const dx = t.x - playerX;
      const dz = t.z - playerZ;
      const near = dx * dx + dz * dz < STREAM_RADIUS_SQ;
      t.group.visible = near;
      if (near && !t.built) {
        t.built = true;
        for (const spot of t.spots) this.instantiateSpot(t, spot);
      }
    }
  }

  /** Diagnostics: towns whose meshes exist (lazy-instantiated). */
  builtTownCount(): number {
    return this.towns.filter((t) => t.built).length;
  }

  totalTownCount(): number {
    return this.towns.length;
  }
}
