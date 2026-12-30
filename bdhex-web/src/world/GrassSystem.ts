import * as THREE from 'three';
import { heightAt, mulberry32, riverDistanceAt } from './geo';

export type GrassQuality = 'low' | 'medium' | 'high';

/** Cluster budgets (5 blades per cluster). */
export const GRASS_BUDGETS: Record<GrassQuality, { clusters: number; radius: number }> = {
  low: { clusters: 0, radius: 0 },
  medium: { clusters: 300, radius: 20 }, // ~1,500 blades
  high: { clusters: 800, radius: 28 }, // ~4,000 blades
};

const BLADES_PER_CLUSTER = 5;

/**
 * Tapered blade-cluster geometry: 5 blades, each a 2-triangle bent
 * quad with a root-to-tip colour gradient. Normals point up so the
 * blades shade like ground cover, not like walls.
 */
function buildBladeGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];
  const rng = mulberry32(99);
  const root = new THREE.Color('#44582c');
  const tip = new THREE.Color('#7d9b4e');
  const tmp = new THREE.Color();
  for (let b = 0; b < BLADES_PER_CLUSTER; b++) {
    const ang = (b / BLADES_PER_CLUSTER) * Math.PI * 2 + rng() * 0.7;
    const lean = 0.08 + rng() * 0.22;
    const hgt = 0.38 + rng() * 0.3;
    const wdt = 0.035;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const px = -Math.sin(ang) * wdt;
    const pz = Math.cos(ang) * wdt;
    const tint = 0.85 + rng() * 0.3;
    const v = [
      { x: -px, y: 0, z: -pz, c: root },
      { x: px, y: 0, z: pz, c: root },
      { x: dx * lean - px * 0.3, y: hgt * 0.55, z: dz * lean - pz * 0.3, c: tmp.copy(root).lerp(tip, 0.55) },
      { x: dx * lean + px * 0.3, y: hgt * 0.55, z: dz * lean + pz * 0.3, c: tmp.copy(root).lerp(tip, 0.55).clone() },
      { x: dx * lean * 1.7, y: hgt, z: dz * lean * 1.7, c: tip.clone() },
    ];
    const tris = [
      [0, 2, 1],
      [1, 2, 3],
      [2, 4, 3],
    ];
    for (const t of tris) {
      for (const vi of t) {
        const vert = v[vi];
        positions.push(vert.x, vert.y, vert.z);
        const c = vert.c;
        colors.push(c.r * tint, c.g * tint, c.b * tint);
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

/**
 * Radius-limited GPU grass: instanced blade clusters scattered only
 * on grassy ground inside a 20-28 m ring around the player (never on
 * roads, sidewalks, water or slopes), with vertex-shader wind sway
 * and per-instance edge fade into the splatted ground texture. The
 * ring is re-scattered on a 5 m snap grid when the player leaves the
 * current cell, so blades never swim. Low quality disables entirely.
 */
export class GrassSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly timeUniform = { value: 0 };
  private centerX = Number.POSITIVE_INFINITY;
  private centerZ = Number.POSITIVE_INFINITY;
  private tier: GrassQuality = 'high';
  private regenCooldown = 0;
  private readonly rng = mulberry32(2024);

  constructor(scene: THREE.Scene) {
    this.mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    const timeUniform = this.timeUniform;
    this.mat.onBeforeCompile = (shader) => {
      shader.uniforms['uGrassTime'] = timeUniform;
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
    this.mat.customProgramCacheKey = () => 'grass-wind-v1';

    const maxClusters = GRASS_BUDGETS.high.clusters;
    this.mesh = new THREE.InstancedMesh(buildBladeGeometry(), this.mat, maxClusters);
    this.mesh.name = 'grass-instanced';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  setQuality(tier: GrassQuality): void {
    this.tier = tier;
    if (tier === 'low') {
      this.mesh.count = 0;
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    // Force re-scatter at the new budget on next update.
    this.centerX = Number.POSITIVE_INFINITY;
  }

  update(dt: number, playerX: number, playerZ: number): void {
    this.timeUniform.value += dt;
    if (this.tier === 'low') return;
    this.regenCooldown -= dt;
    const cellX = Math.round(playerX / 5) * 5;
    const cellZ = Math.round(playerZ / 5) * 5;
    const distC = Math.hypot(playerX - this.centerX, playerZ - this.centerZ);
    if (distC > 9 && this.regenCooldown <= 0) {
      this.regenCooldown = 0.4;
      this.scatter(cellX, cellZ);
    } else if (this.centerX === Number.POSITIVE_INFINITY) {
      this.scatter(cellX, cellZ);
    }
  }

  private scatter(cx: number, cz: number): void {
    this.centerX = cx;
    this.centerZ = cz;
    const budget = GRASS_BUDGETS[this.tier];
    const radius = budget.radius;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let placed = 0;
    let attempts = 0;
    while (placed < budget.clusters && attempts < budget.clusters * 7) {
      attempts++;
      const ang = this.rng() * Math.PI * 2;
      const rr = radius * Math.sqrt(this.rng());
      const x = cx + Math.cos(ang) * rr;
      const z = cz + Math.sin(ang) * rr;
      const h = heightAt(x, z);
      if (h < 0.25 || h > 14) continue; // not water / not alpine rock
      if (riverDistanceAt(x, z) < 11) continue; // not riverbanks/water
      // Demo street corridor: keep off road + sidewalks/aprons.
      if (Math.abs(x) < 9.8 && Math.abs(z) < 155) continue;
      // Slope guard (cheap 1.5 m probe).
      const hx = heightAt(x + 1.5, z);
      const hz = heightAt(x, z + 1.5);
      if (Math.abs(hx - h) + Math.abs(hz - h) > 0.55) continue;
      // Edge fade into the ground texture.
      const dCenter = Math.hypot(x - cx, z - cz);
      const edgeFade = Math.min(1, Math.max(0, (radius - dCenter) / (radius * 0.28)));
      const s = (0.8 + this.rng() * 0.55) * (0.15 + 0.85 * edgeFade);
      e.set(0, this.rng() * Math.PI * 2, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, h - 0.02, z), q, new THREE.Vector3(s, s * (0.85 + this.rng() * 0.4), s));
      this.mesh.setMatrixAt(placed, m4);
      placed++;
    }
    this.mesh.count = placed;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
