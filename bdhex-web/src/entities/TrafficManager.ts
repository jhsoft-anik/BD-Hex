import * as THREE from 'three';
import { AssetManager } from '../world/AssetManager';
import { DISTRICTS_RIVER_POINTS } from '../world/riverData';
import { heightAt, mulberry32 } from '../world/geo';
import type { RoadNetworkWorld } from '../world/RoadNetwork';
import { AVENUES } from '../world/RoadBuilder';
import { nsState } from '../gameplay/SignalClock';

interface HighwayAgent {
  model: THREE.Group;
  wheels: THREE.Object3D[];
  tailMats: THREE.MeshStandardMaterial[];
  cone: THREE.Mesh | null;
  edgeIdx: number;
  s: number;
  dirSign: number;
  yaw: number;
  pitchDeg: number;
  wheelAngle: number;
  x: number;
  y: number;
  z: number;
  speed: number;
  lateral: number;
  wheelRadius: number;
  radius: number;
  dodge: number;
  slowTimer: number;
  speedScale: number;
}

interface CityAgent {
  model: THREE.Group;
  wheels: THREE.Object3D[];
  tailMats: THREE.MeshStandardMaterial[];
  cone: THREE.Mesh | null;
  avenueX: number;
  z: number;
  dirZ: number;
  x: number;
  y: number;
  yaw: number;
  speed: number;
  wheelRadius: number;
  wheelAngle: number;
  dodgeX: number;
  slowTimer: number;
  speedScale: number;
}

interface ShipAgent {
  model: THREE.Group;
  xs: Float32Array;
  zs: Float32Array;
  cum: Float32Array;
  total: number;
  speed: number;
  s: number;
  dir: number;
  yaw: number;
  x: number;
  y: number;
  z: number;
}

export interface TrafficHit {
  nx: number;
  nz: number;
  penetration: number;
}

const CONE_GEO = new THREE.ConeGeometry(1.7, 7, 18, 1, true);
CONE_GEO.translate(0, -3.5, 0);
const CONE_MAT = new THREE.MeshBasicMaterial({
  color: '#ffe2a8',
  transparent: true,
  opacity: 0.09,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
  fog: false,
});

function makeLightCone(): THREE.Mesh {
  const cone = new THREE.Mesh(CONE_GEO, CONE_MAT);
  cone.name = 'headlightCone';
  cone.position.set(0, 0.85, 2.0);
  cone.rotation.x = -Math.PI / 2 - 0.28;
  cone.visible = false;
  cone.renderOrder = 4;
  return cone;
}

/**
 * Port of legacy TrafficSystem.kt: 27 highway agents flowing over the
 * RoadNetwork graph (left-hand traffic, lane 2.3 m, queue spacing,
 * edge switching at nodes), city avenue agents obeying SignalClock,
 * and launch ships on the Meghna/Karnaphuli. Agents beyond 350 m are
 * hidden (fog-masked). At night AI vehicles get fake additive light
 * cones + brake-bright taillights (hero car keeps real SpotLights).
 */
export class TrafficManager {
  readonly group = new THREE.Group();
  private readonly rnd = mulberry32(7);
  private readonly highwayAgents: HighwayAgent[] = [];
  private readonly cityAgents: CityAgent[] = [];
  private readonly ships: ShipAgent[] = [];
  private night = false;

  constructor(
    scene: THREE.Scene,
    private readonly assets: AssetManager,
    private readonly contactTex: THREE.Texture,
    private readonly roads: RoadNetworkWorld,
  ) {
    scene.add(this.group);
    void this.build();
  }

  private async build(): Promise<void> {
    const kinds: Array<[string, number, [number, number], number, number]> = [
      ['traffic_sedan', 8, [8, 14], 0.33, 1.55],
      ['traffic_police', 2, [11, 15], 0.33, 1.55],
      ['hero_taxi', 3, [9, 13], 0.33, 1.55],
      ['traffic_rickshaw', 8, [4, 6], 0.37, 0.95],
      ['traffic_cng', 6, [7, 10], 0.33, 1.25],
    ];
    for (const [key, count, [lo, hi], wheelR, radius] of kinds) {
      const template = await this.assets.template(key).catch(() => null);
      if (!template) continue;
      for (let n = 0; n < count; n++) {
        const model = await this.assets.instantiate(key);
        const lights = this.assets.upgradeVehicleMaterials(model);
        AssetManager.setShadowFlags(model, true, true);
        this.assets.addContactShadow(model, template.width + 0.9, template.length + 0.9, this.contactTex);
        const cone = makeLightCone();
        cone.visible = this.night;
        model.add(cone);
        this.group.add(model);
        const edgeIdx = Math.floor(this.rnd() * this.roads.edgeCount());
        const len = this.roads.edgeLength(edgeIdx);
        const s0 = this.rnd() * len;
        const dirSign = this.rnd() < 0.5 ? 1 : -1;
        const sample = this.roads.edgeSampleAt(edgeIdx, s0);
        const agent: HighwayAgent = {
          model,
          wheels: AssetManager.findWheels(model),
          tailMats: lights.taillightMats,
          cone,
          edgeIdx,
          s: s0,
          dirSign,
          yaw: sample.yawAB + (dirSign > 0 ? 0 : Math.PI),
          pitchDeg: 0,
          wheelAngle: 0,
          x: sample.x - sample.px * dirSign * 2.3,
          y: sample.y,
          z: sample.z - sample.pz * dirSign * 2.3,
          speed: lo + this.rnd() * (hi - lo),
          lateral: 2.3,
          wheelRadius: wheelR,
          radius,
          dodge: 0,
          slowTimer: 0,
          speedScale: 1,
        };
        this.highwayAgents.push(agent);
      }
    }

    const cityKinds: Array<[string, number, [number, number], number]> = [
      ['traffic_sedan', 2, [7, 10], 0.33],
      ['hero_taxi', 1, [7, 9], 0.33],
      ['traffic_rickshaw', 2, [4, 5.5], 0.37],
      ['traffic_cng', 1, [6, 8], 0.33],
    ];
    const lanes = AVENUES.slice(1, 6);
    let idx = 0;
    for (const [key, count, [lo, hi], wheelR] of cityKinds) {
      const template = await this.assets.template(key).catch(() => null);
      if (!template) continue;
      for (let n = 0; n < count; n++) {
        const model = await this.assets.instantiate(key);
        const lights = this.assets.upgradeVehicleMaterials(model);
        AssetManager.setShadowFlags(model, true, true);
        this.assets.addContactShadow(model, template.width + 0.9, template.length + 0.9, this.contactTex);
        const cone = makeLightCone();
        cone.visible = this.night;
        model.add(cone);
        this.group.add(model);
        const dirZ = idx % 2 === 0 ? 1 : -1;
        const avenueX = lanes[idx % lanes.length];
        const a: CityAgent = {
          model,
          wheels: AssetManager.findWheels(model),
          tailMats: lights.taillightMats,
          cone,
          avenueX,
          z: -170 + (idx * 53) % 340,
          dirZ,
          x: avenueX + (dirZ > 0 ? 2.3 : -2.3),
          y: 0,
          yaw: dirZ > 0 ? 0 : Math.PI,
          speed: lo + this.rnd() * (hi - lo),
          wheelRadius: wheelR,
          wheelAngle: 0,
          dodgeX: 0,
          slowTimer: 0,
          speedScale: 1,
        };
        a.y = Math.max(heightAt(a.x, a.z), -0.6);
        this.cityAgents.push(a);
        idx++;
      }
    }

    await this.buildShip('Meghna', 3, 0.25);
    await this.buildShip('Karnaphuli', 2.2, 0.6);
  }

  private async buildShip(riverName: string, speed: number, phase: number): Promise<void> {
    const pts = DISTRICTS_RIVER_POINTS[riverName];
    if (!pts || pts.length < 2) return;
    const model = await this.assets.instantiate('boat_ship').catch(() => null);
    if (!model) return;
    this.assets.upgradeVehicleMaterials(model);
    AssetManager.setShadowFlags(model, true, true);
    this.group.add(model);
    const n = pts.length;
    const xs = new Float32Array(n);
    const zs = new Float32Array(n);
    pts.forEach((p, i) => {
      xs[i] = p.x;
      zs[i] = p.z;
    });
    const cum = new Float32Array(n);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    const total = cum[n - 1];
    if (total < 1) return;
    const ship: ShipAgent = { model, xs, zs, cum, total, speed, s: total * phase, dir: 1, yaw: 0, x: xs[0], y: 0, z: zs[0] };
    this.placeShip(ship, 0);
    this.ships.push(ship);
  }

  setNightMode(on: boolean): void {
    this.night = on;
    for (const a of this.highwayAgents) if (a.cone) a.cone.visible = on;
    for (const a of this.cityAgents) if (a.cone) a.cone.visible = on;
  }

  update(dt: number, playerX: number, playerZ: number): void {
    const cullD2 = 350 * 350;
    for (const a of this.highwayAgents) {
      if (a.slowTimer > 0) a.slowTimer -= dt;
      const target = a.slowTimer > 0 ? 0.15 : 1;
      a.speedScale += (target - a.speedScale) * Math.min(1, dt * 3);
      a.dodge += (0 - a.dodge) * Math.min(1, dt * 1.1);
      a.s += a.dirSign * a.speed * a.speedScale * dt;
      let len = this.roads.edgeLength(a.edgeIdx);
      if (a.s >= len || a.s <= 0) {
        const atB = a.s >= len;
        const next = this.roads.nextEdge(a.edgeIdx, atB, this.rnd);
        if (!next) {
          a.dirSign = -a.dirSign;
          a.s = Math.min(len, Math.max(0, a.s));
        } else {
          a.edgeIdx = next.edgeIdx;
          a.dirSign = next.dirSign;
          len = this.roads.edgeLength(a.edgeIdx);
          a.s = a.dirSign > 0 ? 0 : len;
        }
      }
      const curLen = this.roads.edgeLength(a.edgeIdx);
      const sample = this.roads.edgeSampleAt(a.edgeIdx, a.s);
      a.x = sample.x - sample.px * a.dirSign * (a.lateral + a.dodge);
      a.z = sample.z - sample.pz * a.dirSign * (a.lateral + a.dodge);
      a.y = sample.y;
      const yawT = sample.yawAB + (a.dirSign > 0 ? 0 : Math.PI);
      a.yaw = turnToward(a.yaw, yawT, dt * 2.4);
      const sF = Math.min(curLen, Math.max(0, a.s + a.dirSign * 2.4));
      const sB = Math.min(curLen, Math.max(0, a.s - a.dirSign * 2.4));
      const yF = this.roads.edgeSampleAt(a.edgeIdx, sF).y;
      const yB = this.roads.edgeSampleAt(a.edgeIdx, sB).y;
      a.pitchDeg = -THREE.MathUtils.radToDeg(Math.atan2(yF - yB, 4.8));
      a.wheelAngle += (a.speed * a.speedScale * dt) / a.wheelRadius;

      const dxp = a.x - playerX;
      const dzp = a.z - playerZ;
      a.model.visible = dxp * dxp + dzp * dzp < cullD2;
      if (a.model.visible) {
        a.model.position.set(a.x, a.y, a.z);
        a.model.rotation.set(THREE.MathUtils.degToRad(a.pitchDeg), a.yaw, 0, 'YXZ');
        for (const w of a.wheels) w.rotation.x = a.wheelAngle;
        const braking = a.slowTimer > 0 || a.speedScale < 0.6;
        for (const m of a.tailMats) m.emissiveIntensity = braking ? 2.6 : 0.7;
      }
    }
    // Same-edge queue spacing.
    for (let i = 0; i < this.highwayAgents.length; i++) {
      for (let j = i + 1; j < this.highwayAgents.length; j++) {
        const a = this.highwayAgents[i];
        const b = this.highwayAgents[j];
        if (a.edgeIdx !== b.edgeIdx || a.dirSign !== b.dirSign) continue;
        const lenA = this.roads.edgeLength(a.edgeIdx);
        const pa = a.dirSign > 0 ? a.s : lenA - a.s;
        const pb = b.dirSign > 0 ? b.s : lenA - b.s;
        if (Math.abs(pa - pb) >= 7.5) continue;
        if (pa < pb) {
          if (a.slowTimer < 0.25) a.slowTimer = 0.25;
          const np = Math.max(0, pb - 6.5);
          if (pa > np) a.s = a.dirSign > 0 ? np : lenA - np;
        } else {
          if (b.slowTimer < 0.25) b.slowTimer = 0.25;
          const np = Math.max(0, pa - 6.5);
          if (pb > np) b.s = b.dirSign > 0 ? np : lenA - np;
        }
      }
    }

    for (const a of this.cityAgents) {
      if (a.slowTimer > 0) a.slowTimer -= dt;
      const targetC = a.slowTimer > 0 ? 0.15 : 1;
      a.speedScale += (targetC - a.speedScale) * Math.min(1, dt * 3);
      a.dodgeX += (0 - a.dodgeX) * Math.min(1, dt * 1.1);
      let signalStopZ: number | null = null;
      if (nsState() !== 2) {
        for (const azv of AVENUES) {
          const stopZ = azv - a.dirZ * 6.5;
          const before = a.dirZ > 0 ? a.z < stopZ : a.z > stopZ;
          if (before && Math.abs(stopZ - a.z) < 16) {
            signalStopZ = stopZ;
            break;
          }
        }
      }
      let moveScale = a.speedScale;
      if (signalStopZ !== null) moveScale *= Math.min(1, Math.max(0, Math.abs(signalStopZ - a.z) / 9));
      a.z += a.dirZ * a.speed * moveScale * dt;
      if (signalStopZ !== null) a.z = a.dirZ > 0 ? Math.min(a.z, signalStopZ) : Math.max(a.z, signalStopZ);
      if (a.z > 186) {
        a.z = 186;
        a.dirZ = -1;
      }
      if (a.z < -186) {
        a.z = -186;
        a.dirZ = 1;
      }
      a.x = a.avenueX + (a.dirZ > 0 ? 2.3 : -2.3) + a.dodgeX;
      const yawT = a.dirZ > 0 ? 0 : Math.PI;
      a.yaw = turnToward(a.yaw, yawT, dt * 3.2);
      a.y = Math.max(heightAt(a.x, a.z), -0.6);
      a.wheelAngle += (a.speed * a.speedScale * dt) / a.wheelRadius;

      const dxp = a.x - playerX;
      const dzp = a.z - playerZ;
      a.model.visible = dxp * dxp + dzp * dzp < cullD2;
      if (a.model.visible) {
        a.model.position.set(a.x, a.y, a.z);
        a.model.rotation.set(0, a.yaw, 0);
        for (const w of a.wheels) w.rotation.x = a.wheelAngle;
        const braking = a.slowTimer > 0 || a.speedScale < 0.6;
        for (const m of a.tailMats) m.emissiveIntensity = braking ? 2.6 : 0.7;
      }
    }
    for (let i = 0; i < this.cityAgents.length; i++) {
      for (let j = i + 1; j < this.cityAgents.length; j++) {
        const a = this.cityAgents[i];
        const b = this.cityAgents[j];
        if (a.avenueX !== b.avenueX || a.dirZ !== b.dirZ) continue;
        if (Math.abs(a.z - b.z) >= 7.5) continue;
        const aBehind = a.dirZ > 0 ? a.z < b.z : a.z > b.z;
        if (aBehind) {
          if (a.slowTimer < 0.25) a.slowTimer = 0.25;
          a.z = b.z - a.dirZ * 7.5;
        } else {
          if (b.slowTimer < 0.25) b.slowTimer = 0.25;
          b.z = a.z - b.dirZ * 7.5;
        }
      }
    }

    for (const ship of this.ships) {
      ship.s += ship.dir * ship.speed * dt;
      if (ship.s > ship.total) {
        ship.s = ship.total;
        ship.dir = -1;
      }
      if (ship.s < 0) {
        ship.s = 0;
        ship.dir = 1;
      }
      this.placeShip(ship, dt);
      const dxp = ship.x - playerX;
      const dzp = ship.z - playerZ;
      ship.model.visible = dxp * dxp + dzp * dzp < 700 * 700;
      if (ship.model.visible) {
        ship.model.position.set(ship.x, ship.y, ship.z);
        ship.model.rotation.set(0, ship.yaw, 0);
      }
    }
  }

  private placeShip(ship: ShipAgent, dt: number): void {
    const s = Math.min(ship.total, Math.max(0, ship.s));
    let seg = 0;
    while (seg < ship.cum.length - 2 && ship.cum[seg + 1] < s) seg++;
    const segLen = Math.max(1, ship.cum[seg + 1] - ship.cum[seg]);
    const t = (s - ship.cum[seg]) / segLen;
    ship.x = ship.xs[seg] + (ship.xs[seg + 1] - ship.xs[seg]) * t;
    ship.z = ship.zs[seg] + (ship.zs[seg + 1] - ship.zs[seg]) * t;
    const dx = (ship.xs[seg + 1] - ship.xs[seg]) * ship.dir;
    const dz = (ship.zs[seg + 1] - ship.zs[seg]) * ship.dir;
    const yawT = Math.atan2(dx, dz);
    ship.yaw = dt > 0 ? turnToward(ship.yaw, yawT, dt * 0.7) : yawT;
    ship.y = -0.45; // web water plane y=0 (Kotlin: terrainHeight-0.35)
  }

  collidePlayer(px: number, pz: number, pYaw: number, pr: number, pHalfLen: number): TrafficHit | null {
    const pfx = Math.sin(pYaw);
    const pfz = Math.cos(pYaw);
    const p1x = px + pfx * pHalfLen;
    const p1z = pz + pfz * pHalfLen;
    const p2x = px - pfx * pHalfLen;
    const p2z = pz - pfz * pHalfLen;
    let best: TrafficHit | null = null;
    let bestPen = 0;
    const test = (ax: number, az: number, ayaw: number, radius: number): TrafficHit | null => {
      const hl = radius * 1.4;
      const hw = radius * 0.62;
      const r = pr + hw + 0.17;
      const afx = Math.sin(ayaw);
      const afz = Math.cos(ayaw);
      let local: TrafficHit | null = null;
      let localPen = 0;
      for (const s of [1, -1]) {
        const acx = ax + afx * hl * 0.52 * s;
        const acz = az + afz * hl * 0.52 * s;
        for (const [pcx, pcz] of [
          [p1x, p1z],
          [p2x, p2z],
        ]) {
          const dx = pcx - acx;
          const dz = pcz - acz;
          const d2 = dx * dx + dz * dz;
          if (d2 < r * r && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const pen = r - d;
            if (pen > localPen) {
              localPen = pen;
              local = { nx: dx / d, nz: dz / d, penetration: pen };
            }
          }
        }
      }
      return local;
    };
    for (const a of this.highwayAgents) {
      if (Math.abs(a.x - px) > 9 || Math.abs(a.z - pz) > 9) continue;
      const hit = test(a.x, a.z, a.yaw, a.radius);
      if (!hit) continue;
      a.slowTimer = 0.9;
      const lx = Math.cos(a.yaw);
      const lz = -Math.sin(a.yaw);
      const dot = (px - a.x) * lx + (pz - a.z) * lz;
      a.dodge = (dot >= 0 ? -1 : 1) * 1.25;
      if (hit.penetration > bestPen) {
        bestPen = hit.penetration;
        best = hit;
      }
    }
    for (const a of this.cityAgents) {
      if (Math.abs(a.x - px) > 9 || Math.abs(a.z - pz) > 9) continue;
      const hit = test(a.x, a.z, a.yaw, 1.55);
      if (!hit) continue;
      a.slowTimer = 0.9;
      a.dodgeX = px - a.x >= 0 ? -1.1 : 1.1;
      if (hit.penetration > bestPen) {
        bestPen = hit.penetration;
        best = hit;
      }
    }
    return best;
  }
}

function turnToward(current: number, target: number, maxStep: number): number {
  const twoPi = Math.PI * 2;
  let diff = (target - current) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  if (diff < -Math.PI) diff += twoPi;
  if (Math.abs(diff) < 1e-6) return current;
  return current + THREE.MathUtils.clamp(diff, -maxStep, maxStep);
}
