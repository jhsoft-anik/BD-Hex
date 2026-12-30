import * as THREE from 'three';
import { AssetManager } from '../world/AssetManager';
import { heightAt } from '../world/geo';
import { AVENUES } from '../world/RoadBuilder';
import type { BoxCollider } from '../world/DistrictWorld';

/**
 * Drivable taxi (port of the Kotlin car): bicycle-ish yaw from steer,
 * speed-proportional pitch/suspension tilt, wheel spin by rolling
 * radius, contact-shadow plane under the body, headlights at night,
 * AABB push-out colliders. Yaw 0 faces +Z (Three.js convention here).
 */
export class PlayerVehicle {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3(2, 1, 24);
  yaw = 0;
  speed = 0; // m/s, signed
  readonly radius = 1.12;
  readonly halfLength = 1.15;
  private wheels: THREE.Object3D[] = [];
  private wheelAngle = 0;
  private rollVis = 0;
  private pitchVis = 0;
  private steerVis = 0;
  private readonly headlights: THREE.SpotLight[] = [];
  private contact: THREE.Mesh;

  constructor(scene: THREE.Scene, contactTex: THREE.Texture) {
    this.group.name = 'playerVehicle';
    const mat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
    });
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 5.4), mat);
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.y = 0.06;
    this.contact.renderOrder = 3;
    this.group.add(this.contact);
    scene.add(this.group);
    this.pos.y = heightAt(this.pos.x, this.pos.z);
  }

  private headlightMats: THREE.MeshStandardMaterial[] = [];
  private taillightMats: THREE.MeshStandardMaterial[] = [];

  async load(assets: AssetManager): Promise<void> {
    const inst = await assets.instantiate('hero_taxi');
    const lights = assets.upgradeVehicleMaterials(inst);
    this.headlightMats = lights.headlightMats;
    this.taillightMats = lights.taillightMats;
    AssetManager.setShadowFlags(inst, true, true);
    this.group.add(inst);
    this.wheels = AssetManager.findWheels(inst);
    // Night headlights: one low-cost spot pair on the hero vehicle only.
    for (const s of [-0.8, 0.8]) {
      const spot = new THREE.SpotLight('#ffe9b0', 0, 60, 0.5, 0.5, 1.2);
      spot.position.set(s, 0.9, 2.1);
      spot.target.position.set(s, 0, 30);
      this.group.add(spot, spot.target);
      this.headlights.push(spot);
    }
  }

  teleport(x: number, z: number): void {
    this.pos.x = THREE.MathUtils.clamp(x, -1680, 1680);
    this.pos.z = THREE.MathUtils.clamp(z, -1980, 1980);
    this.speed = 0;
    this.yaw = 0;
    this.pos.y = Math.max(heightAt(this.pos.x, this.pos.z), -0.6);
  }

  get speedKmh(): number {
    return Math.abs(Math.round(this.speed * 3.6));
  }

  update(
    dt: number,
    steer: number,
    throttle: number,
    colliders: BoxCollider[],
    roadHeightAt: (x: number, z: number) => number,
  ): void {
    const maxSpeed = 21;
    const target = throttle > 0.05 ? throttle * maxSpeed : throttle < -0.05 ? throttle * 8 : 0;
    const rate = throttle !== 0 ? 2.2 : 2.6;
    this.speed += (target - this.speed) * Math.min(1, dt * rate);
    if (Math.abs(this.speed) > 0.05) {
      const speedFactor = 1.8 / (1 + Math.abs(this.speed) * 0.055);
      const steerSign = this.speed < -0.05 ? -1 : 1; // reverse flips sense
      this.yaw -= steer * speedFactor * dt * steerSign;
    }
    const steps = 3;
    const subDt = dt / steps;
    for (let s = 0; s < steps; s++) {
      this.pos.x += Math.sin(this.yaw) * this.speed * subDt;
      this.pos.z += Math.cos(this.yaw) * this.speed * subDt;
      this.pos.x = THREE.MathUtils.clamp(this.pos.x, -1680, 1680);
      this.pos.z = THREE.MathUtils.clamp(this.pos.z, -1980, 1980);
      this.pushOut(colliders, this.radius);
    }
    this.wheelAngle += (this.speed * dt) / 0.34;
    for (const w of this.wheels) w.rotation.x = this.wheelAngle;

    const groundY = Math.max(roadHeightAt(this.pos.x, this.pos.z), -0.6);
    this.pos.y += (groundY - this.pos.y) * Math.min(1, dt * 10);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const hF = roadHeightAt(this.pos.x + fx * 2.4, this.pos.z + fz * 2.4);
    const hB = roadHeightAt(this.pos.x - fx * 2.4, this.pos.z - fz * 2.4);
    const pitchT = -Math.atan2(hF - hB, 4.8);
    this.pitchVis += (pitchT - this.pitchVis) * Math.min(1, dt * 6);

    // Suspension feel: accel squat + steer roll (smoothed, dt-based).
    const accel = THREE.MathUtils.clamp((target - this.speed) * 0.06, -1, 1);
    this.rollVis += (-steer * this.speed * 0.004 - this.rollVis) * Math.min(1, dt * 5);
    this.steerVis += (steer - this.steerVis) * Math.min(1, dt * 8);

    this.group.position.copy(this.pos);
    this.group.rotation.set(this.pitchVis + accel * 0.012, this.yaw, this.rollVis, 'YXZ');
    for (const w of this.wheels) w.rotation.y = this.steerVis * 0.4;
  }

  private pushOut(colliders: BoxCollider[], radius: number): void {
    let x = this.pos.x;
    let z = this.pos.z;
    for (const c of colliders) {
      if (x < c.minX - radius || x > c.maxX + radius || z < c.minZ - radius || z > c.maxZ + radius) continue;
      const cx = THREE.MathUtils.clamp(x, c.minX, c.maxX);
      const cz = THREE.MathUtils.clamp(z, c.minZ, c.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const pen = radius - d;
          x = cx + (dx / d) * radius;
          z = cz + (dz / d) * radius;
          this.speed *= Math.max(0, 1 - pen * 0.8);
        } else {
          const pushL = x - c.minX;
          const pushR = c.maxX - x;
          const pushN = z - c.minZ;
          const pushF = c.maxZ - z;
          const m = Math.min(pushL, pushR, pushN, pushF);
          if (m === pushL) x = c.minX - radius;
          else if (m === pushR) x = c.maxX + radius;
          else if (m === pushN) z = c.minZ - radius;
          else z = c.maxZ + radius;
          this.speed *= 0.5;
        }
      }
    }
    this.pos.x = x;
    this.pos.z = z;
  }

  setHeadlights(on: boolean): void {
    for (const s of this.headlights) s.intensity = on ? 260 : 0;
    for (const m of this.headlightMats) m.emissiveIntensity = on ? 2.2 : 0.25;
    for (const m of this.taillightMats) m.emissiveIntensity = on ? 1.6 : 0.7;
  }

  groundHeightAt(roadHeightAt: (x: number, z: number) => number): number {
    void AVENUES;
    return Math.max(roadHeightAt(this.pos.x, this.pos.z), -0.6);
  }
}
