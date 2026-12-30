import * as THREE from 'three';
import { AssetManager } from '../world/AssetManager';
import { BASE_Y, STREET_HALF_LEN } from '../world/RoadBuilder';

interface Agent {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  x: number;
  z: number;
  dirZ: number;
  speed: number;
  wheelAngle: number;
  wheelRadius: number;
}

interface Walker {
  group: THREE.Group;
  x: number;
  z: number;
  dirZ: number;
  speed: number;
  yaw: number;
  phase: number;
  limbs: THREE.Object3D[];
}

/**
 * Phase-2 street life for visual inspection side by side with the
 * hero taxi: a CNG and a rickshaw looping the demo street (wrap in
 * fog at the ends), a parked sedan + police car at the curb, and
 * three pedestrians strolling the west sidewalk. All materials go
 * through AssetManager PBR heuristics; every agent gets a soft
 * contact shadow. Full-map traffic/missions return in a later phase.
 */
export class StreetTraffic {
  readonly group = new THREE.Group();
  private readonly agents: Agent[] = [];
  private readonly walkers: Walker[] = [];

  constructor(
    scene: THREE.Scene,
    private readonly assets: AssetManager,
    private readonly contactTex: THREE.Texture,
  ) {
    scene.add(this.group);
  }

  async build(): Promise<void> {
    const cng = await this.spawnVehicle('traffic_cng', 2.3, -90, Math.PI, 5.2, 0.33);
    if (cng) this.agents.push(cng);
    const rickshaw = await this.spawnVehicle('traffic_rickshaw', -2.3, 60, 0, 3.6, 0.37);
    if (rickshaw) this.agents.push(rickshaw);

    const sedan = await this.spawnVehicle('traffic_sedan', -3.9, -58, 0, 0, 0.33);
    void sedan;
    const police = await this.spawnVehicle('traffic_police', 3.9, 84, Math.PI, 0, 0.33);
    void police;

    const pedKeys = ['pedestrian_1', 'pedestrian_2', 'pedestrian_3'];
    const starts = [-70, 10, 95];
    for (let i = 0; i < pedKeys.length; i++) {
      const model = await this.assets.instantiate(pedKeys[i]);
      AssetManager.setShadowFlags(model, true, false);
      this.assets.addContactShadow(model, 1.1, 1.1, this.contactTex);
      this.group.add(model);
      const limbs: THREE.Object3D[] = [];
      model.traverse((o) => {
        const n = o.name.toLowerCase();
        if (n.includes('leg_l') || n.includes('leg_r') || n.includes('arm_l') || n.includes('arm_r')) {
          limbs.push(o);
        }
      });
      const dirZ = i % 2 === 0 ? 1 : -1;
      this.walkers.push({
        group: model,
        x: -6.3 + (i - 1) * 0.5,
        z: starts[i],
        dirZ,
        speed: 1.25 + i * 0.15,
        yaw: dirZ > 0 ? 0 : Math.PI,
        phase: i * 2.1,
        limbs,
      });
    }
  }

  private async spawnVehicle(
    key: string,
    x: number,
    z: number,
    yaw: number,
    speed: number,
    wheelRadius: number,
  ): Promise<Agent | null> {
    try {
      const model = await this.assets.instantiate(key);
      this.assets.upgradeVehicleMaterials(model);
      AssetManager.setShadowFlags(model, true, true);
      const t = await this.assets.template(key);
      this.assets.addContactShadow(model, t.width + 0.9, t.length + 0.9, this.contactTex);
      model.position.set(x, BASE_Y + 0.05, z);
      model.rotation.y = yaw;
      this.group.add(model);
      const agent: Agent = {
        group: model,
        wheels: AssetManager.findWheels(model),
        x,
        z,
        dirZ: Math.cos(yaw) >= 0 ? 1 : -1,
        speed,
        wheelAngle: 0,
        wheelRadius,
      };
      if (speed > 0) this.agents.push(agent);
      return agent;
    } catch (err) {
      console.warn(`[StreetTraffic] failed to spawn ${key}`, err);
      return null;
    }
  }

  update(dt: number): void {
    for (const a of this.agents) {
      a.z += a.dirZ * a.speed * dt;
      if (a.z > STREET_HALF_LEN - 4) a.z = -STREET_HALF_LEN + 4;
      if (a.z < -STREET_HALF_LEN + 4) a.z = STREET_HALF_LEN - 4;
      a.group.position.set(a.x, BASE_Y + 0.05, a.z);
      a.wheelAngle += (a.speed * dt) / a.wheelRadius;
      for (const w of a.wheels) w.rotation.x = a.wheelAngle;
    }
    for (const w of this.walkers) {
      w.z += w.dirZ * w.speed * dt;
      if (w.z > 140) {
        w.z = 140;
        w.dirZ = -1;
      }
      if (w.z < -140) {
        w.z = -140;
        w.dirZ = 1;
      }
      const yawT = w.dirZ > 0 ? 0 : Math.PI;
      w.yaw = turnToward(w.yaw, yawT, dt * 2.6);
      w.phase += w.speed * dt * 4.4;
      const bob = w.limbs.length > 0 ? 0 : Math.abs(Math.sin(w.phase)) * 0.05;
      w.group.position.set(w.x, BASE_Y + 0.17 + bob, w.z);
      w.group.rotation.set(0, w.yaw, 0);
      const s = Math.sin(w.phase) * 0.5;
      for (const limb of w.limbs) {
        limb.rotation.x = limb.name.toLowerCase().includes('_r') ? -s : s;
      }
    }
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
