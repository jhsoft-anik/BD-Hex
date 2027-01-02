import * as THREE from 'three';
import { groundHeight } from './City';

export type GrassTier = 'low' | 'medium' | 'high';

const BUDGETS: Record<GrassTier, { clusters: number; radius: number }> = {
  low: { clusters: 0, radius: 0 },
  medium: { clusters: 150, radius: 20 },
  high: { clusters: 320, radius: 28 },
};

function bladeGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const root = new THREE.Color('#42562b');
  const tip = new THREE.Color('#7d9b4e');
  const mid = new THREE.Color('#5f7a3c');
  let seed = 99;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let b = 0; b < 5; b++) {
    const ang = (b / 5) * Math.PI * 2 + rnd() * 0.7;
    const lean = 0.08 + rnd() * 0.2;
    const hgt = 0.38 + rnd() * 0.28;
    const wdt = 0.035;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const px = -Math.sin(ang) * wdt;
    const pz = Math.cos(ang) * wdt;
    const tint = 0.85 + rnd() * 0.3;
    const verts = [
      { x: -px, y: 0, z: -pz, c: root },
      { x: px, y: 0, z: pz, c: root },
      { x: dx * lean - px * 0.3, y: hgt * 0.55, z: dz * lean - pz * 0.3, c: mid },
      { x: dx * lean + px * 0.3, y: hgt * 0.55, z: dz * lean + pz * 0.3, c: mid },
      { x: dx * lean * 1.7, y: hgt, z: dz * lean * 1.7, c: tip },
    ];
    for (const tri of [[0, 2, 1], [1, 2, 3], [2, 4, 3]]) {
      for (const vi of tri) {
        const v = verts[vi];
        positions.push(v.x, v.y, v.z);
        colors.push(v.c.r * tint, v.c.g * tint, v.c.b * tint);
        normals.push(0, 1, 0);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

const ROAD_CS = [-55, 0, 55];
const ROAD_HS = [-110, 0, 110];

/**
 * GPU grass instancing: 5-blade tapered clusters (15 tris each) in a
 * snapped ring around the player, wind sway in the vertex shader,
 * rejected on roads/river/water/slopes, edge-faded into the ground.
 * Low tier disables it entirely (0 draw cost).
 */
export class GrassSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly timeUniform = { value: 0 };
  private tier: GrassTier = 'medium';
  private centerX = Number.POSITIVE_INFINITY;
  private centerZ = Number.POSITIVE_INFINITY;
  private cooldown = 0;
  private seed = 2024;

  constructor(scene: THREE.Scene) {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    const u = this.timeUniform;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms['uGrassTime'] = u;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uGrassTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             vec2 gIPos = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
           #else
             vec2 gIPos = vec2(0.0);
           #endif
           float gBend = clamp(position.y / 0.6, 0.0, 1.0);
           float gPhase = uGrassTime * 1.7 + gIPos.x * 0.35 + gIPos.y * 0.27;
           transformed.x += sin(gPhase) * 0.09 * gBend * gBend;
           transformed.z += cos(gPhase * 0.83) * 0.055 * gBend * gBend;`,
        );
    };
    mat.customProgramCacheKey = () => 'pro-grass-wind-v1';
    this.mesh = new THREE.InstancedMesh(bladeGeometry(), mat, BUDGETS.high.clusters);
    this.mesh.name = 'grass';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  setQuality(tier: GrassTier): void {
    this.tier = tier;
    if (tier === 'low') {
      this.mesh.count = 0;
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this.centerX = Number.POSITIVE_INFINITY;
  }

  update(dt: number, px: number, pz: number): void {
    this.timeUniform.value += dt;
    if (this.tier === 'low') return;
    this.cooldown -= dt;
    const dist = Math.hypot(px - this.centerX, pz - this.centerZ);
    if ((dist > 9 || !Number.isFinite(this.centerX)) && this.cooldown <= 0) {
      this.cooldown = 0.4;
      this.scatter(px, pz);
    }
  }

  private scatter(cxRaw: number, czRaw: number): void {
    const cx = Math.round(cxRaw / 5) * 5;
    const cz = Math.round(czRaw / 5) * 5;
    this.centerX = cx;
    this.centerZ = cz;
    const budget = BUDGETS[this.tier];
    const radius = budget.radius;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let placed = 0;
    let attempts = 0;
    while (placed < budget.clusters && attempts < budget.clusters * 8) {
      attempts++;
      const ang = this.rnd() * Math.PI * 2;
      const rr = radius * Math.sqrt(this.rnd());
      const x = cx + Math.cos(ang) * rr;
      const z = cz + Math.sin(ang) * rr;
      if (x > 88) continue; // river/water
      const h = groundHeight(x, z);
      if (h < 0.25) continue;
      if (ROAD_CS.some((rx) => Math.abs(x - rx) < 8) || ROAD_HS.some((rz) => Math.abs(z - rz) < 8)) continue;
      const slope = Math.abs(groundHeight(x + 1.5, z) - h) + Math.abs(groundHeight(x, z + 1.5) - h);
      if (slope > 0.55) continue;
      const dCenter = Math.hypot(x - cx, z - cz);
      const edgeFade = Math.min(1, Math.max(0, (radius - dCenter) / (radius * 0.28)));
      const s = (0.8 + this.rnd() * 0.55) * (0.15 + 0.85 * edgeFade);
      e.set(0, this.rnd() * Math.PI * 2, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, h - 0.02, z), q, new THREE.Vector3(s, s * (0.85 + this.rnd() * 0.4), s));
      this.mesh.setMatrixAt(placed, m4);
      placed++;
    }
    this.mesh.count = placed;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
