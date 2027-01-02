import * as THREE from 'three';
import { groundHeight } from '../world/City';
import type { VehicleFactory, VehicleKey } from '../world/Vehicles';

const CONE_GEO = new THREE.ConeGeometry(1.6, 7, 14, 1, true);
CONE_GEO.translate(0, -3.5, 0);
const CONE_MAT = new THREE.MeshBasicMaterial({
  color: '#ffe2a8',
  transparent: true,
  opacity: 0.08,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  side: THREE.DoubleSide,
  fog: false,
});

interface LoopPoint {
  x: number;
  z: number;
}

// Left-hand traffic loop around the city block (lane centres offset
// 2.3 m left of travel direction on the ±55 / ±110 streets).
const LOOP: LoopPoint[] = [
  { x: -55, z: -112.3 },
  { x: 55, z: -112.3 },
  { x: 57.3, z: -110 },
  { x: 57.3, z: 110 },
  { x: 55, z: 112.3 },
  { x: -55, z: 112.3 },
  { x: -57.3, z: 110 },
  { x: -57.3, z: -110 },
];

interface Agent {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  cone: THREE.Mesh | null;
  s: number;
  speed: number;
  wheelR: number;
  wheelAngle: number;
  yaw: number;
}

interface Walker {
  group: THREE.Group;
  limbs: Record<string, THREE.Object3D>;
  axis: 'x' | 'z';
  fixed: number;
  pos: number;
  dir: number;
  speed: number;
  yaw: number;
  phase: number;
}

function sampleLoop(sIn: number): { x: number; z: number; yaw: number; total: number } {
  let total = 0;
  const lens: number[] = [];
  for (let i = 0; i < LOOP.length; i++) {
    const a = LOOP[i];
    const b = LOOP[(i + 1) % LOOP.length];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    lens.push(l);
    total += l;
  }
  let s = ((sIn % total) + total) % total;
  for (let i = 0; i < LOOP.length; i++) {
    if (s <= lens[i]) {
      const a = LOOP[i];
      const b = LOOP[(i + 1) % LOOP.length];
      const t = lens[i] > 0 ? s / lens[i] : 0;
      return {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        yaw: Math.atan2(b.x - a.x, b.z - a.z),
        total,
      };
    }
    s -= lens[i];
  }
  return { x: LOOP[0].x, z: LOOP[0].z, yaw: 0, total };
}

function turnToward(cur: number, target: number, maxStep: number): number {
  const twoPi = Math.PI * 2;
  let d = (target - cur) % twoPi;
  if (d > Math.PI) d -= twoPi;
  if (d < -Math.PI) d += twoPi;
  return Math.abs(d) < 1e-6 ? cur : cur + THREE.MathUtils.clamp(d, -maxStep, maxStep);
}

/**
 * Light street life for the pro slice: up to 7 AI vehicles on the
 * block loop (CNG/rickshaw prioritized), 6 pedestrians on sidewalks
 * with limb swing. Agents beyond the tier budget stay hidden and
 * un-updated; all share factory templates (no per-agent GLB loads).
 */
export class StreetLife {
  readonly group = new THREE.Group();
  private readonly agents: Agent[] = [];
  private readonly walkers: Walker[] = [];
  private maxAgents = 5;
  private night = false;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  async build(factory: VehicleFactory): Promise<void> {
    const roster: Array<{ key: VehicleKey; speed: number; wheelR: number; offset: number }> = [
      { key: 'cng', speed: 7.5, wheelR: 0.33, offset: 0 },
      { key: 'rickshaw', speed: 4.6, wheelR: 0.37, offset: 70 },
      { key: 'sedan', speed: 10, wheelR: 0.33, offset: 150 },
      { key: 'taxi', speed: 9, wheelR: 0.33, offset: 230 },
      { key: 'police', speed: 11, wheelR: 0.33, offset: 310 },
      { key: 'cng', speed: 8, wheelR: 0.33, offset: 380 },
      { key: 'rickshaw', speed: 5, wheelR: 0.37, offset: 450 },
    ];
    for (const r of roster) {
      try {
        const v = await factory.loadVehicle(r.key);
        const cone = new THREE.Mesh(CONE_GEO, CONE_MAT);
        cone.name = 'headlightCone';
        cone.position.set(0, 0.85, 2.0);
        cone.rotation.x = -Math.PI / 2 - 0.28;
        cone.visible = this.night;
        cone.renderOrder = 4;
        v.group.add(cone);
        this.group.add(v.group);
        this.agents.push({
          group: v.group,
          wheels: v.wheels,
          cone,
          s: r.offset,
          speed: r.speed,
          wheelR: r.wheelR,
          wheelAngle: 0,
          yaw: 0,
        });
      } catch (err) {
        console.warn(`[StreetLife] vehicle ${r.key} failed`, err);
      }
    }

    const personPaths = [
      './assets/models/characters/person.glb',
      './assets/models/characters/person2.glb',
      './assets/models/characters/person3.glb',
    ];
    const routes: Array<{ axis: 'x' | 'z'; fixed: number; from: number; to: number }> = [
      { axis: 'z', fixed: -7.9, from: -120, to: 120 },
      { axis: 'z', fixed: 7.9, from: 120, to: -120 },
      { axis: 'z', fixed: -62.9, from: -110, to: 110 },
      { axis: 'z', fixed: 62.9, from: 110, to: -110 },
      { axis: 'x', fixed: -117.9, from: 80, to: -80 },
      { axis: 'x', fixed: 117.9, from: -80, to: 80 },
    ];
    for (let i = 0; i < routes.length; i++) {
      try {
        const person = await factory.loadPerson(personPaths[i % personPaths.length]);
        this.group.add(person.group);
        const route = routes[i];
        const dir = route.to > route.from ? 1 : -1;
        this.walkers.push({
          group: person.group,
          limbs: person.limbs,
          axis: route.axis,
          fixed: route.fixed,
          pos: route.from + (route.to - route.from) * ((i * 0.37) % 1),
          dir,
          speed: 1.25 + (i % 3) * 0.18,
          yaw: 0,
          phase: i * 1.7,
        });
      } catch (err) {
        console.warn('[StreetLife] pedestrian failed', err);
      }
    }
    this.applyAgentBudget();
  }

  setMaxAgents(n: number): void {
    this.maxAgents = n;
    this.applyAgentBudget();
  }

  private applyAgentBudget(): void {
    this.agents.forEach((a, i) => {
      a.group.visible = i < this.maxAgents;
    });
  }

  setNight(on: boolean): void {
    this.night = on;
    for (const a of this.agents) if (a.cone) a.cone.visible = on;
  }

  update(dt: number, playerX: number, playerZ: number, playerYaw: number): void {
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (i >= this.maxAgents) continue;
      const here = sampleLoop(a.s);
      // Brake if the player is just ahead of this agent.
      let scale = 1;
      const pdx = playerX - here.x;
      const pdz = playerZ - here.z;
      const dist2 = pdx * pdx + pdz * pdz;
      if (dist2 < 144) {
        const fx = Math.sin(here.yaw);
        const fz = Math.cos(here.yaw);
        const ahead = pdx * fx + pdz * fz;
        if (ahead > 0 && ahead < 11) scale = 0.15;
      }
      void playerYaw;
      a.s += a.speed * scale * dt;
      a.wheelAngle += (a.speed * scale * dt) / a.wheelR;
      const sample = sampleLoop(a.s);
      a.yaw = turnToward(a.yaw, sample.yaw, dt * 2.2);
      const d2 = (sample.x - playerX) ** 2 + (sample.z - playerZ) ** 2;
      a.group.visible = d2 < 350 * 350;
      if (!a.group.visible) continue;
      a.group.position.set(sample.x, groundHeight(sample.x, sample.z) + 0.05, sample.z);
      a.group.rotation.set(0, a.yaw, 0);
      for (const w of a.wheels) w.rotation.x = a.wheelAngle;
    }

    for (const w of this.walkers) {
      w.pos += w.dir * w.speed * dt;
      const lim = w.axis === 'z' ? 124 : 84;
      if (w.pos > lim) {
        w.pos = lim;
        w.dir = -1;
      }
      if (w.pos < -lim) {
        w.pos = -lim;
        w.dir = 1;
      }
      const x = w.axis === 'z' ? w.fixed : w.pos;
      const z = w.axis === 'z' ? w.pos : w.fixed;
      const yawT = w.axis === 'z' ? (w.dir > 0 ? 0 : Math.PI) : w.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      w.yaw = turnToward(w.yaw, yawT, dt * 3);
      w.phase += w.speed * dt * 4.4;
      const d2 = (x - playerX) ** 2 + (z - playerZ) ** 2;
      w.group.visible = d2 < 200 * 200;
      if (!w.group.visible) continue;
      const bob = Math.abs(Math.sin(w.phase)) * 0.04;
      w.group.position.set(x, groundHeight(x, z) + 0.16 + bob, z);
      w.group.rotation.set(0, w.yaw, 0);
      const swing = Math.sin(w.phase) * 0.5;
      const setLimb = (name: string, v: number): void => {
        const limb = w.limbs[name];
        if (limb) limb.rotation.x = v;
      };
      setLimb('leg_l', swing);
      setLimb('leg_r', -swing);
      setLimb('arm_l', -swing * 0.7);
      setLimb('arm_r', swing * 0.7);
    }
  }
}
