import * as THREE from 'three';
import { AssetManager } from '../world/AssetManager';
import { heightAt } from '../world/geo';
import { AVENUES } from '../world/RoadBuilder';
import { nsState } from '../gameplay/SignalClock';

interface CityAgent {
  model: THREE.Group;
  wheels: THREE.Object3D[];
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
  contact: THREE.Mesh;
}

export interface TrafficHit {
  nx: number;
  nz: number;
  penetration: number;
}

/**
 * Port of TrafficSystem city agents only (highway graph agents need
 * the RoadNetwork edge port — tracked in docs/QA-EVIDENCE.md): cars,
 * rickshaws and CNGs on the Dhaka avenues obeying the NS signal, with
 * queue spacing, player dodge/slow reactions and two-circle collision
 * footprints. Only agents within 350 m of the player are drawn.
 */
export class TrafficManager {
  readonly group = new THREE.Group();
  private readonly agents: CityAgent[] = [];
  private readonly contactTex: THREE.Texture;

  constructor(scene: THREE.Scene, assets: AssetManager, contactTex: THREE.Texture) {
    this.contactTex = contactTex;
    scene.add(this.group);
    void this.build(assets);
  }

  private async build(assets: AssetManager): Promise<void> {
    const kinds: Array<[string, number, [number, number], number]> = [
      ['car_sedan', 2, [7, 10], 0.33],
      ['car_taxi', 1, [7, 9], 0.33],
      ['rickshaw', 2, [4, 5.5], 0.37],
      ['cng', 1, [6, 8], 0.33],
      ['car_police', 1, [8, 10], 0.33],
    ];
    const lanes = AVENUES.slice(1, 6);
    let idx = 0;
    for (const [id, count, [lo, hi], wheelR] of kinds) {
      for (let n = 0; n < count; n++) {
        const model = await assets.instantiate(id);
        AssetManager.setShadowFlags(model, true, true);
        const contact = this.makeContact();
        model.add(contact);
        this.group.add(model);
        const dirZ = idx % 2 === 0 ? 1 : -1;
        const avenueX = lanes[idx % lanes.length];
        const a: CityAgent = {
          model,
          wheels: AssetManager.findWheels(model),
          avenueX,
          z: -170 + (idx * 53) % 340,
          dirZ,
          x: avenueX + (dirZ > 0 ? 2.3 : -2.3),
          y: 0,
          yaw: dirZ > 0 ? 0 : Math.PI,
          speed: lo + ((idx * 37) % 100) / 100 * (hi - lo),
          wheelRadius: wheelR,
          wheelAngle: 0,
          dodgeX: 0,
          slowTimer: 0,
          speedScale: 1,
          contact,
        };
        a.y = Math.max(heightAt(a.x, a.z), -0.6);
        this.agents.push(a);
        idx++;
      }
    }
  }

  private makeContact(): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(5.4, 5.4),
      new THREE.MeshBasicMaterial({ map: this.contactTex, transparent: true, depthWrite: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.06;
    m.renderOrder = 3;
    return m;
  }

  update(dt: number): void {
    for (const a of this.agents) {
      if (a.slowTimer > 0) a.slowTimer -= dt;
      const speedTarget = a.slowTimer > 0 ? 0.15 : 1;
      a.speedScale += (speedTarget - a.speedScale) * Math.min(1, dt * 3);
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
      if (signalStopZ !== null) {
        moveScale *= THREE.MathUtils.clamp(Math.abs(signalStopZ - a.z) / 9, 0, 1);
      }
      a.z += a.dirZ * a.speed * moveScale * dt;
      if (signalStopZ !== null) {
        a.z = a.dirZ > 0 ? Math.min(a.z, signalStopZ) : Math.max(a.z, signalStopZ);
      }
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
    }
    // Queue spacing on the same avenue + direction.
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      for (let j = i + 1; j < this.agents.length; j++) {
        const b = this.agents[j];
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
  }

  drawCull(playerX: number, playerZ: number): void {
    const cullD2 = 350 * 350;
    for (const a of this.agents) {
      const dx = a.x - playerX;
      const dz = a.z - playerZ;
      a.model.visible = dx * dx + dz * dz < cullD2;
      if (!a.model.visible) continue;
      a.model.position.set(a.x, a.y, a.z);
      a.model.rotation.set(0, a.yaw, 0);
      for (const w of a.wheels) w.rotation.x = a.wheelAngle;
    }
  }

  /** Two-circle footprint collision (port of TrafficSystem.collidePlayer). */
  collidePlayer(px: number, pz: number, pYaw: number, pr: number, pHalfLen: number): TrafficHit | null {
    const pfx = Math.sin(pYaw);
    const pfz = Math.cos(pYaw);
    const p1x = px + pfx * pHalfLen;
    const p1z = pz + pfz * pHalfLen;
    const p2x = px - pfx * pHalfLen;
    const p2z = pz - pfz * pHalfLen;
    let best: TrafficHit | null = null;
    let bestPen = 0;
    for (const a of this.agents) {
      if (Math.abs(a.x - px) > 9 || Math.abs(a.z - pz) > 9) continue;
      const radius = 1.55;
      const hl = radius * 1.4;
      const hw = radius * 0.62;
      const r = pr + hw + 0.17;
      const afx = Math.sin(a.yaw);
      const afz = Math.cos(a.yaw);
      for (const s of [1, -1]) {
        const acx = a.x + afx * hl * 0.52 * s;
        const acz = a.z + afz * hl * 0.52 * s;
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
            if (pen > bestPen) {
              bestPen = pen;
              best = { nx: dx / d, nz: dz / d, penetration: pen };
            }
          }
        }
      }
      if (best) {
        a.slowTimer = 0.9;
        const dx = px - a.x;
        a.dodgeX = dx >= 0 ? -1.1 : 1.1;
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
