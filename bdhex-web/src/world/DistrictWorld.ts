import * as THREE from 'three';
import { AssetManager } from './AssetManager';
import { DISTRICTS } from './districtData';
import { heightAt, latToWorldZ, lonToWorldX, mulberry32, riverDistanceAt } from './geo';
import { AVENUES } from './RoadBuilder';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface TreeSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  kind: string;
}

interface BuildingDims {
  id: string;
  nativeW: number;
  nativeH: number;
  nativeD: number;
  refHeight: number;
}

// Port of CityScene.specs building table (measured native dims, target
// heights from SCALE-STANDARD.md). Templates normalize to refHeight;
// per-placement scale jitter multiplies from there.
const BUILDINGS: BuildingDims[] = [
  { id: 'citykit_sky_a', nativeW: 1.24, nativeH: 2.88, nativeD: 1.24, refHeight: 30 },
  { id: 'citykit_sky_b', nativeW: 1.24, nativeH: 4.48, nativeD: 1.24, refHeight: 44 },
  { id: 'citykit_sky_d', nativeW: 1.24, nativeH: 5.5, nativeD: 1.37, refHeight: 50 },
  { id: 'citykit_large_a', nativeW: 2.04, nativeH: 1.68, nativeD: 1.24, refHeight: 16 },
  { id: 'citykit_large_g', nativeW: 2.32, nativeH: 2.48, nativeD: 1.82, refHeight: 20 },
  { id: 'citykit_low_a', nativeW: 0.5, nativeH: 1.77, nativeD: 0.5, refHeight: 16 },
  { id: 'citykit_low_c', nativeW: 0.5, nativeH: 2.22, nativeD: 0.5, refHeight: 19 },
  { id: 'citykit_small_a', nativeW: 0.84, nativeH: 1.28, nativeD: 0.94, refHeight: 13 },
  { id: 'citykit_small_e', nativeW: 1.64, nativeH: 0.88, nativeD: 0.97, refHeight: 9 },
  { id: 'kaykit_a', nativeW: 2.0, nativeH: 1.65, nativeD: 2.0, refHeight: 12 },
  { id: 'kaykit_b', nativeW: 2.0, nativeH: 1.65, nativeD: 2.0, refHeight: 12 },
  { id: 'kaykit_c', nativeW: 2.0, nativeH: 2.98, nativeD: 2.0, refHeight: 20 },
  { id: 'kaykit_d', nativeW: 2.0, nativeH: 2.97, nativeD: 2.02, refHeight: 20 },
  { id: 'kaykit_e', nativeW: 2.01, nativeH: 2.35, nativeD: 2.0, refHeight: 16 },
  { id: 'kaykit_f', nativeW: 2.01, nativeH: 2.35, nativeD: 2.0, refHeight: 16 },
  { id: 'kaykit_g', nativeW: 2.01, nativeH: 2.98, nativeD: 2.0, refHeight: 20 },
  { id: 'kaykit_h', nativeW: 2.01, nativeH: 3.05, nativeD: 2.0, refHeight: 20.5 },
  { id: 'pack_big', nativeW: 4.71, nativeH: 5.68, nativeD: 4.39, refHeight: 16 },
  { id: 'pack_brown', nativeW: 2.28, nativeH: 4.08, nativeD: 2.2, refHeight: 13 },
  { id: 'pack_green', nativeW: 2.42, nativeH: 3.48, nativeD: 1.34, refHeight: 12 },
  { id: 'pack_red', nativeW: 2.42, nativeH: 3.48, nativeD: 1.34, refHeight: 12 },
  { id: 'pack_pizza', nativeW: 1.33, nativeH: 3.47, nativeD: 1.34, refHeight: 11 },
];
const BY_ID = new Map(BUILDINGS.map((b) => [b.id, b]));
const SKY = ['citykit_sky_a', 'citykit_sky_b', 'citykit_sky_d'];
const LARGE = ['citykit_large_a', 'citykit_large_g'];
const LOW_KAY = ['citykit_low_a', 'citykit_low_c', 'kaykit_a', 'kaykit_b', 'kaykit_c', 'kaykit_d', 'kaykit_e', 'kaykit_f', 'kaykit_g', 'kaykit_h'];
const SMALL_KAY = ['citykit_small_a', 'citykit_small_e', 'pack_brown', 'pack_green', 'pack_red', 'pack_pizza', 'pack_big', 'kaykit_a', 'kaykit_b', 'kaykit_c', 'kaykit_d', 'kaykit_e', 'kaykit_f', 'kaykit_g', 'kaykit_h'];
const TREE_KINDS = ['tree', 'tree_pine'];
const TOWN_VIS_RADIUS_SQ = 420 * 420;

interface TownGroup {
  x: number;
  z: number;
  group: THREE.Group;
}

/**
 * City + district towns + villages, ported from CityScene.kt init
 * (deterministic seed 42, same plot/town/village rolls and height
 * rules in web height units). Buildings are ground-snapped clones of
 * manifest templates with matching AABB colliders. Distant town groups
 * toggle invisible beyond 420 m (chunk activation); geometry/materials
 * are shared from the templates, never duplicated per clone.
 */
export class DistrictWorld {
  readonly group = new THREE.Group();
  readonly colliders: BoxCollider[] = [];
  readonly treeSpots: TreeSpot[] = [];
  private readonly towns: TownGroup[] = [];

  constructor(private readonly assets: AssetManager) {}

  async build(onProgress: (msg: string) => void): Promise<void> {
    const rnd = mulberry32(42);
    onProgress('loading buildings…');
    for (const b of BUILDINGS) await this.assets.template(b.id);
    for (const id of [...TREE_KINDS, 'car_sedan', 'car_police', 'car_taxi']) {
      await this.assets.template(id);
    }
    await this.buildCity(rnd);
    await this.buildParkedCars();
    onProgress('placing district towns…');
    await this.buildTowns(rnd);
    onProgress('placing villages…');
    await this.buildVillagesAndTrees(rnd);
  }

  private pick(rnd: () => number, ids: string[]): string {
    return ids[Math.floor(rnd() * ids.length)];
  }

  private async placeBuilding(
    parent: THREE.Object3D,
    id: string,
    x: number,
    y: number,
    z: number,
    yawDeg: number,
    targetH: number,
  ): Promise<void> {
    const spec = BY_ID.get(id);
    if (!spec) return;
    const inst = await this.assets.instantiate(id);
    inst.scale.setScalar(targetH / spec.refHeight);
    inst.position.set(x, y, z);
    inst.rotation.y = THREE.MathUtils.degToRad(yawDeg);
    AssetManager.setShadowFlags(inst, true, true);
    parent.add(inst);
    this.addCollider(spec, x, z, yawDeg, targetH);
  }

  private addCollider(spec: BuildingDims, x: number, z: number, yawDeg: number, targetH: number): void {
    const s = targetH / spec.nativeH;
    let w = spec.nativeW * s;
    let d = spec.nativeD * s;
    const y = ((yawDeg % 360) + 360) % 360;
    if (y === 90 || y === 270) {
      const t = w;
      w = d;
      d = t;
    }
    this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  }

  private async buildCity(rnd: () => number): Promise<void> {
    const PITCH = 16;
    const HALF = 192;
    for (let gx = -HALF + PITCH * 0.5; gx <= HALF; gx += PITCH) {
      for (let gz = -HALF + PITCH * 0.5; gz <= HALF; gz += PITCH) {
        const nearV = AVENUES.some((a) => Math.abs(gx - a) < 13);
        const nearH = AVENUES.some((a) => Math.abs(gz - a) < 13);
        if (nearV || nearH) continue;
        const distC = Math.hypot(gx, gz);
        const roll = rnd();
        if (roll < 0.84) {
          let id: string;
          if (distC < 75 && rnd() < 0.55) id = this.pick(rnd, SKY);
          else if (distC < 110 && rnd() < 0.5) id = this.pick(rnd, LARGE);
          else if (distC < 150 && rnd() < 0.45) id = this.pick(rnd, LOW_KAY);
          else id = this.pick(rnd, SMALL_KAY);
          const spec = BY_ID.get(id);
          if (!spec) continue;
          const yawDeg = Math.floor(rnd() * 4) * 90;
          const targetH = spec.refHeight * (0.85 + rnd() * 0.35);
          await this.placeBuilding(this.group, id, gx, heightAt(gx, gz), gz, yawDeg, targetH);
        } else if (roll < 0.95) {
          this.treeSpots.push({
            x: gx,
            y: heightAt(gx, gz),
            z: gz,
            yaw: rnd() * Math.PI * 2,
            scale: 0.85 + rnd() * 0.4,
            kind: this.pick(rnd, TREE_KINDS),
          });
          this.colliders.push({ minX: gx - 0.4, maxX: gx + 0.4, minZ: gz - 0.4, maxZ: gz + 0.4 });
        }
      }
    }
  }

  private async buildParkedCars(): Promise<void> {
    const parked: Array<[string, number, number, number]> = [
      ['car_sedan', -2.6, 60, 0],
      ['car_police', 2.6, -44, 180],
      ['car_sedan', -2.6, -96, 0],
      ['car_taxi', 2.6, 88, 180],
    ];
    for (const [id, x, z, yawDeg] of parked) {
      const inst = await this.assets.instantiate(id);
      inst.position.set(x, heightAt(x, z), z);
      inst.rotation.y = THREE.MathUtils.degToRad(yawDeg);
      AssetManager.setShadowFlags(inst, true, true);
      this.group.add(inst);
      this.colliders.push({ minX: x - 1.0, maxX: x + 1.0, minZ: z - 2.3, maxZ: z + 2.3 });
    }
  }

  private async buildTowns(rnd: () => number): Promise<void> {
    for (const district of DISTRICTS) {
      const tcx = lonToWorldX(district.lon);
      const tcz = latToWorldZ(district.lat);
      if (Math.hypot(tcx, tcz) < 230) continue;
      const group = new THREE.Group();
      group.position.set(tcx, 0, tcz);
      for (let ox = -50; ox <= 50; ox += 20) {
        for (let oz = -50; oz <= 50; oz += 20) {
          const bx = tcx + ox + (rnd() - 0.5) * 6;
          const bz = tcz + oz + (rnd() - 0.5) * 6;
          const bh = heightAt(bx, bz);
          if (bh <= -0.2) continue;
          const lx = bx - tcx;
          const lz = bz - tcz;
          const roll = rnd();
          if (roll < 0.55) {
            const isCenter = Math.abs(ox) <= 10 && Math.abs(oz) <= 10;
            const id =
              isCenter && rnd() < 0.5
                ? this.pick(rnd, ['citykit_low_a', 'citykit_low_c'])
                : this.pick(rnd, SMALL_KAY);
            const spec = BY_ID.get(id);
            if (!spec) continue;
            const yawDeg = Math.floor(rnd() * 4) * 90;
            const targetH = spec.refHeight * (0.8 + rnd() * 0.4);
            const inst = await this.assets.instantiate(id);
            inst.scale.setScalar(targetH / spec.refHeight);
            inst.position.set(lx, bh, lz);
            inst.rotation.y = THREE.MathUtils.degToRad(yawDeg);
            AssetManager.setShadowFlags(inst, true, true);
            group.add(inst);
            this.addCollider(spec, bx, bz, yawDeg, targetH);
          } else if (roll < 0.75) {
            const inst = await this.assets.instantiate(this.pick(rnd, TREE_KINDS));
            inst.position.set(lx, bh, lz);
            inst.rotation.y = rnd() * Math.PI * 2;
            inst.scale.setScalar(0.85 + rnd() * 0.4);
            AssetManager.setShadowFlags(inst, true, false);
            group.add(inst);
            this.colliders.push({ minX: bx - 0.4, maxX: bx + 0.4, minZ: bz - 0.4, maxZ: bz + 0.4 });
          }
        }
      }
      this.group.add(group);
      this.towns.push({ x: tcx, z: tcz, group });
    }
  }

  private async buildVillagesAndTrees(rnd: () => number): Promise<void> {
    let tries = 0;
    let placed = 0;
    while (placed < 60 && tries < 700) {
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
      const group = new THREE.Group();
      group.position.set(vx, 0, vz);
      const houses = 3 + Math.floor(rnd() * 4);
      for (let h = 0; h < houses; h++) {
        const hx = vx + (rnd() - 0.5) * 34;
        const hz = vz + (rnd() - 0.5) * 34;
        const hh = heightAt(hx, hz);
        if (hh < 0.2) continue;
        const id = this.pick(rnd, SMALL_KAY);
        const spec = BY_ID.get(id);
        if (!spec) continue;
        const yawDeg = Math.floor(rnd() * 4) * 90;
        const targetH = spec.refHeight * (0.7 + rnd() * 0.5);
        const inst = await this.assets.instantiate(id);
        inst.scale.setScalar(targetH / spec.refHeight);
        inst.position.set(hx - vx, hh, hz - vz);
        inst.rotation.y = THREE.MathUtils.degToRad(yawDeg);
        AssetManager.setShadowFlags(inst, true, true);
        group.add(inst);
        this.addCollider(spec, hx, hz, yawDeg, targetH);
      }
      this.group.add(group);
      this.towns.push({ x: vx, z: vz, group });
    }

    // Countryside trees (consumed by PropScatter instanced contact shadows).
    let treeTries = 0;
    let trees = 0;
    while (trees < 220 && treeTries < 2000) {
      treeTries++;
      const tx = -1650 + rnd() * 3300;
      const tz = -2000 + rnd() * 4000;
      const th = heightAt(tx, tz);
      if (th < 0.2) continue;
      if (riverDistanceAt(tx, tz) < 14) continue;
      if (Math.hypot(tx, tz) < 300) continue;
      trees++;
      this.treeSpots.push({
        x: tx,
        y: th,
        z: tz,
        yaw: rnd() * Math.PI * 2,
        scale: 0.8 + rnd() * 0.7,
        kind: this.pick(rnd, TREE_KINDS),
      });
      this.colliders.push({ minX: tx - 0.4, maxX: tx + 0.4, minZ: tz - 0.4, maxZ: tz + 0.4 });
    }
  }

  /** Chunk activation: distant town/village groups leave the render path. */
  update(playerX: number, playerZ: number): void {
    for (const t of this.towns) {
      const dx = t.x - playerX;
      const dz = t.z - playerZ;
      t.group.visible = dx * dx + dz * dz < TOWN_VIS_RADIUS_SQ;
    }
  }
}
