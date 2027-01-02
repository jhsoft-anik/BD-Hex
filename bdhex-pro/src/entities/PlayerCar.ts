import * as THREE from 'three';
import { softDiscTexture } from '../rendering/Textures';
import type { BoxCollider } from '../world/City';
import { groundHeight } from '../world/City';
import type { LoadedVehicle, VehicleFactory } from '../world/Vehicles';

/** Recycled dust/splash particle pool (single Points draw). */
export class DustTrail {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private cursor = 0;
  private readonly count = 220;

  constructor(scene: THREE.Scene) {
    this.pos = new Float32Array(this.count * 3);
    this.vel = new Float32Array(this.count * 3);
    this.life = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) this.pos[i * 3 + 1] = -50;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const mat = new THREE.PointsMaterial({
      map: softDiscTexture('rgba(210,190,150,0.85)'),
      color: '#c9b48a',
      size: 1.5,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.name = 'dust';
    scene.add(this.points);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.life[i] = 0.7 + Math.random() * 0.5;
  }

  update(dt: number): void {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.vel[i * 3 + 1] -= dt * 0.6;
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -50;
    }
    (this.points.geometry.attributes['position'] as THREE.BufferAttribute).needsUpdate = true;
  }
}

/**
 * Drivable hero taxi: arcade bicycle model (legacy formulas), wheel
 * spin/steer on true pivots, pitch+roll suspension feel, headlight
 * SpotLights + glow sprites at night, AABB push-out, wading drag in
 * the river channel.
 */
export class PlayerCar {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3(2, 0, 24);
  yaw = 0;
  speed = 0;
  braking = false;
  inWater = false;
  private wheels: THREE.Object3D[] = [];
  private frontWheels: THREE.Object3D[] = [];
  private wheelAngle = 0;
  private pitchVis = 0;
  private rollVis = 0;
  private steerVis = 0;
  private headlightMats: THREE.MeshStandardMaterial[] = [];
  private taillightMats: THREE.MeshStandardMaterial[] = [];
  private spots: THREE.SpotLight[] = [];
  private glows: THREE.Sprite[] = [];
  private night = false;

  constructor(scene: THREE.Scene) {
    this.pos.y = groundHeight(this.pos.x, this.pos.z);
    this.group.name = 'playerCar';
    scene.add(this.group);
  }

  async load(factory: VehicleFactory): Promise<void> {
    const v: LoadedVehicle = await factory.loadVehicle('taxi');
    this.group.add(v.group);
    this.wheels = v.wheels;
    this.frontWheels = v.wheels.filter((w) => w.name.toLowerCase().includes('front'));
    this.headlightMats = v.headlightMats;
    this.taillightMats = v.taillightMats;

    const glowTex = softDiscTexture('rgba(255,220,150,0.9)');
    for (const s of [-0.75, 0.75]) {
      const spot = new THREE.SpotLight('#ffe9b0', 0, 55, 0.52, 0.55, 1.1);
      spot.position.set(s, 0.85, 2.1);
      spot.target.position.set(s, 0, 28);
      this.group.add(spot, spot.target);
      this.spots.push(spot);
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));
      spr.position.set(s, 0.75, 2.2);
      spr.scale.setScalar(0.55);
      spr.visible = false;
      this.group.add(spr);
      this.glows.push(spr);
    }
  }

  teleport(x: number, z: number): void {
    this.pos.x = THREE.MathUtils.clamp(x, -360, 360);
    this.pos.z = THREE.MathUtils.clamp(z, -360, 360);
    this.speed = 0;
    this.yaw = 0;
    this.pos.y = groundHeight(this.pos.x, this.pos.z);
  }

  get speedKmh(): number {
    return Math.abs(Math.round(this.speed * 3.6));
  }

  setNight(on: boolean): void {
    this.night = on;
    for (const s of this.spots) s.intensity = on ? 240 : 0;
    for (const g of this.glows) g.visible = on;
    for (const m of this.headlightMats) m.emissiveIntensity = on ? 2.4 : 0.3;
    for (const m of this.taillightMats) m.emissiveIntensity = on ? 1.6 : 0.8;
  }

  update(
    dt: number,
    steer: number,
    throttle: number,
    colliders: BoxCollider[],
    dust: DustTrail | null,
  ): void {
    const groundY = groundHeight(this.pos.x, this.pos.z);
    this.inWater = groundY < -0.5;
    const maxFwd = this.inWater ? 9 : 21;
    const maxRev = this.inWater ? 3.5 : 8;
    const target = throttle > 0.05 ? throttle * maxFwd : throttle < -0.05 ? throttle * maxRev : 0;
    const rate = throttle !== 0 ? 2.2 : 2.6;
    this.braking = throttle < -0.05 && this.speed > 1;
    this.speed += (target - this.speed) * Math.min(1, dt * rate);
    if (Math.abs(this.speed) > 0.05) {
      const speedFactor = 1.8 / (1 + Math.abs(this.speed) * 0.055);
      const sign = this.speed < -0.05 ? -1 : 1;
      this.yaw -= steer * speedFactor * dt * sign;
    }
    const steps = 3;
    const sub = dt / steps;
    for (let s = 0; s < steps; s++) {
      this.pos.x += Math.sin(this.yaw) * this.speed * sub;
      this.pos.z += Math.cos(this.yaw) * this.speed * sub;
      this.pos.x = THREE.MathUtils.clamp(this.pos.x, -360, 360);
      this.pos.z = THREE.MathUtils.clamp(this.pos.z, -360, 360);
      this.pushOut(colliders);
    }
    this.wheelAngle += (this.speed * dt) / 0.34;
    this.steerVis += (steer - this.steerVis) * Math.min(1, dt * 8);
    for (const w of this.wheels) w.rotation.x = this.wheelAngle;
    for (const w of this.frontWheels) w.rotation.y = -this.steerVis * 0.38;

    const gy = groundHeight(this.pos.x, this.pos.z);
    this.pos.y += (Math.max(gy, -1.6) - this.pos.y) * Math.min(1, dt * 10);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const hF = groundHeight(this.pos.x + fx * 2.4, this.pos.z + fz * 2.4);
    const hB = groundHeight(this.pos.x - fx * 2.4, this.pos.z - fz * 2.4);
    const pitchT = -Math.atan2(hF - hB, 4.8);
    this.pitchVis += (pitchT - this.pitchVis) * Math.min(1, dt * 6);
    this.rollVis += (-steer * this.speed * 0.004 - this.rollVis) * Math.min(1, dt * 5);

    if (dust && Math.abs(this.speed) > 6 && throttle > 0.3) {
      const bx = this.pos.x - fx * 2.0;
      const bz = this.pos.z - fz * 2.0;
      dust.emit(
        bx + (Math.random() - 0.5) * 1.6,
        this.pos.y + 0.25,
        bz + (Math.random() - 0.5) * 1.6,
        -fx * this.speed * 0.15 + (Math.random() - 0.5),
        0.8 + Math.random(),
        -fz * this.speed * 0.15 + (Math.random() - 0.5),
      );
    }
    if (this.night) {
      for (const m of this.taillightMats) m.emissiveIntensity = this.braking ? 3.2 : 1.6;
    }

    this.group.position.copy(this.pos);
    this.group.rotation.set(this.pitchVis, this.yaw, this.rollVis, 'YXZ');
  }

  private pushOut(colliders: BoxCollider[]): void {
    const r = 1.15;
    let x = this.pos.x;
    let z = this.pos.z;
    for (const c of colliders) {
      if (x < c.minX - r || x > c.maxX + r || z < c.minZ - r || z > c.maxZ + r) continue;
      const cx = THREE.MathUtils.clamp(x, c.minX, c.maxX);
      const cz = THREE.MathUtils.clamp(z, c.minZ, c.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          x = cx + (dx / d) * r;
          z = cz + (dz / d) * r;
          this.speed *= 0.55;
        } else {
          const pl = x - c.minX;
          const pr = c.maxX - x;
          const pn = z - c.minZ;
          const pf = c.maxZ - z;
          const m = Math.min(pl, pr, pn, pf);
          if (m === pl) x = c.minX - r;
          else if (m === pr) x = c.maxX + r;
          else if (m === pn) z = c.minZ - r;
          else z = c.maxZ + r;
          this.speed *= 0.5;
        }
      }
    }
    this.pos.x = x;
    this.pos.z = z;
  }
}
