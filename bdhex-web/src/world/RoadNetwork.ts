import * as THREE from 'three';
import type { ProceduralPbrFactory } from '../rendering/ProceduralPbrFactory';
import { AssetManager, type LoadedPbrSet } from './AssetManager';
import { DISTRICTS } from './districtData';
import { heightAt, latToWorldZ, lonToWorldX, mulberry32, riverDistanceAt } from './geo';

const SAMPLE_STEP = 10;
const CITY_SKIP = 280;
const TOWN_SKIP = 60;
const ACROSS = [-4.5, -1.9, 0, 1.9, 4.5];

interface Pt {
  x: number;
  z: number;
}

class EdgeRoad {
  constructor(
    readonly a: Pt,
    readonly b: Pt,
    readonly px: number,
    readonly pz: number,
    readonly xs: Float32Array,
    readonly zs: Float32Array,
    readonly ys: Float32Array,
    readonly bridge: boolean[],
    readonly ui: number,
    readonly vi: number,
    readonly len: number,
  ) {}
}

interface Seg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ay: number;
  by: number;
}

export interface EdgeSample {
  x: number;
  y: number;
  z: number;
  px: number;
  pz: number;
  yawAB: number;
}

/**
 * Port of legacy RoadNetwork.kt: MST + nearest-neighbour highway graph
 * over the 64 district centres, terrain-hugging ribbons sampled every
 * 10 m with lifted bridge decks over rivers, pillars, and the same
 * visibility skips (city 280 m / towns 60 m). One sampled profile
 * drives both mesh and surfaceHeightAt() (vehicle ground height).
 */
export class RoadNetworkWorld {
  readonly group = new THREE.Group();
  private readonly edges: EdgeRoad[] = [];
  private readonly segs: Seg[] = [];
  private readonly nodeEdges = new Map<number, number[]>();

  constructor(scene: THREE.Scene, factory: ProceduralPbrFactory, asphaltOverride?: LoadedPbrSet | null) {
    const pairs = this.connectDistricts();
    for (const [u, v] of pairs) this.edges.push(this.buildEdge(u, v));
    for (const e of this.edges) {
      for (let i = 0; i < e.xs.length - 1; i++) {
        if (!this.segmentVisible(e, i)) continue;
        this.segs.push({
          ax: e.xs[i],
          az: e.zs[i],
          bx: e.xs[i + 1],
          bz: e.zs[i + 1],
          ay: e.ys[i],
          by: e.ys[i + 1],
        });
      }
    }
    this.edges.forEach((e, idx) => {
      for (const n of [e.ui, e.vi]) {
        const arr = this.nodeEdges.get(n) ?? [];
        arr.push(idx);
        this.nodeEdges.set(n, arr);
      }
    });
    this.buildMesh(factory, asphaltOverride);
    scene.add(this.group);
  }

  edgeCount(): number {
    return this.edges.length;
  }

  edgeLength(index: number): number {
    return this.edges[index].len;
  }

  surfaceHeightAt(x: number, z: number): number {
    let bestD2 = 36;
    let bestY = Number.NaN;
    for (const s of this.segs) {
      const vx = s.bx - s.ax;
      const vz = s.bz - s.az;
      const wx = x - s.ax;
      const wz = z - s.az;
      const len2 = vx * vx + vz * vz;
      const t = len2 > 1e-9 ? Math.min(1, Math.max(0, (wx * vx + wz * vz) / len2)) : 0;
      const dx = wx - vx * t;
      const dz = wz - vz * t;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestY = s.ay + (s.by - s.ay) * t;
      }
    }
    return Number.isNaN(bestY) ? heightAt(x, z) : bestY;
  }

  edgeSampleAt(index: number, sMeters: number): EdgeSample {
    const e = this.edges[index];
    const spacing = e.len / Math.max(1, e.xs.length - 1);
    const s = Math.min(e.len, Math.max(0, sMeters));
    const fi = Math.min(e.xs.length - 2, Math.max(0, s / spacing));
    const i = Math.floor(fi);
    const t = fi - i;
    const lerp = (arr: Float32Array): number => arr[i] + (arr[i + 1] - arr[i]) * t;
    const yawAB = Math.atan2(e.b.x - e.a.x, e.b.z - e.a.z);
    return { x: lerp(e.xs), y: lerp(e.ys), z: lerp(e.zs), px: e.px, pz: e.pz, yawAB };
  }

  nextEdge(current: number, atB: boolean, rnd: () => number): { edgeIdx: number; dirSign: number } | null {
    const e = this.edges[current];
    const node = atB ? e.vi : e.ui;
    const cands = (this.nodeEdges.get(node) ?? []).filter((c) => c !== current);
    if (cands.length === 0) return null;
    const pick = cands[Math.floor(rnd() * cands.length)];
    const ne = this.edges[pick];
    return { edgeIdx: pick, dirSign: ne.ui === node ? 1 : -1 };
  }

  private districtPt(i: number): Pt {
    const d = DISTRICTS[i];
    return { x: lonToWorldX(d.lon), z: latToWorldZ(d.lat) };
  }

  private connectDistricts(): Array<[number, number]> {
    const n = DISTRICTS.length;
    const pts = DISTRICTS.map((_, i) => this.districtPt(i));
    const dist = (u: number, v: number): number => Math.hypot(pts[u].x - pts[v].x, pts[u].z - pts[v].z);
    const pairs: Array<[number, number]> = [];
    const seen = new Set<string>();
    const addPair = (u: number, v: number): void => {
      const key = `${Math.min(u, v)}_${Math.max(u, v)}`;
      if (!seen.has(key)) {
        seen.add(key);
        pairs.push([Math.min(u, v), Math.max(u, v)]);
      }
    };
    const inTree = new Array<boolean>(n).fill(false);
    const best = new Array<number>(n).fill(Number.MAX_VALUE);
    const parent = new Array<number>(n).fill(-1);
    best[0] = 0;
    for (let iter = 0; iter < n; iter++) {
      let u = -1;
      let bd = Number.MAX_VALUE;
      for (let i = 0; i < n; i++) {
        if (!inTree[i] && best[i] < bd) {
          bd = best[i];
          u = i;
        }
      }
      if (u < 0) break;
      inTree[u] = true;
      if (parent[u] >= 0) addPair(parent[u], u);
      for (let v = 0; v < n; v++) {
        if (inTree[v]) continue;
        const d = dist(u, v);
        if (d < best[v]) {
          best[v] = d;
          parent[v] = u;
        }
      }
    }
    for (let u = 0; u < n; u++) {
      let bv = -1;
      let bd = Number.MAX_VALUE;
      for (let v = 0; v < n; v++) {
        if (v === u) continue;
        const d = dist(u, v);
        if (d < bd) {
          bd = d;
          bv = v;
        }
      }
      if (bv >= 0) addPair(u, bv);
    }
    return pairs;
  }

  private buildEdge(ui: number, vi: number): EdgeRoad {
    const a = this.districtPt(ui);
    const b = this.districtPt(vi);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.max(1, Math.hypot(dx, dz));
    const px = -dz / len;
    const pz = dx / len;
    const steps = Math.max(1, Math.floor(len / SAMPLE_STEP));
    const count = steps + 1;
    const xs = new Float32Array(count);
    const zs = new Float32Array(count);
    const ys = new Float32Array(count);
    const rds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = i / steps;
      const cx = a.x + dx * t;
      const cz = a.z + dz * t;
      xs[i] = cx;
      zs[i] = cz;
      let y = -1e9;
      for (const off of ACROSS) y = Math.max(y, heightAt(cx + px * off, cz + pz * off));
      ys[i] = y + 0.3;
      rds[i] = riverDistanceAt(cx, cz);
    }
    const bridge = new Array<boolean>(count).fill(false);
    let i = 0;
    while (i < count) {
      if (rds[i] < 26) {
        let e = i;
        while (e + 1 < count && rds[e + 1] < 26) e++;
        let deck = -1e9;
        for (let k = Math.max(0, i - 2); k <= Math.min(count - 1, e + 2); k++) deck = Math.max(deck, ys[k]);
        deck += 1.0;
        for (let k = i; k <= e; k++) {
          ys[k] = deck;
          bridge[k] = true;
        }
        if (i - 1 >= 0) ys[i - 1] += (deck - ys[i - 1]) * 0.65;
        if (i - 2 >= 0) ys[i - 2] += (deck - ys[i - 2]) * 0.3;
        if (e + 1 < count) ys[e + 1] += (deck - ys[e + 1]) * 0.65;
        if (e + 2 < count) ys[e + 2] += (deck - ys[e + 2]) * 0.3;
        i = e + 1;
      } else {
        i++;
      }
    }
    const sm = Float32Array.from(ys);
    for (let k = 1; k < count - 1; k++) sm[k] = (ys[k - 1] + 2 * ys[k] + ys[k + 1]) / 4;
    sm.forEach((v, idx) => {
      ys[idx] = v;
    });
    return new EdgeRoad(a, b, px, pz, xs, zs, ys, bridge, ui, vi, len);
  }

  private segmentVisible(e: EdgeRoad, i: number): boolean {
    const mx = (e.xs[i] + e.xs[i + 1]) * 0.5;
    const mz = (e.zs[i] + e.zs[i + 1]) * 0.5;
    if (Math.hypot(mx, mz) < CITY_SKIP) return false;
    if (Math.hypot(mx - e.a.x, mz - e.a.z) < TOWN_SKIP) return false;
    if (Math.hypot(mx - e.b.x, mz - e.b.z) < TOWN_SKIP) return false;
    return true;
  }

  private buildMesh(factory: ProceduralPbrFactory, asphaltOverride?: LoadedPbrSet | null): void {
    const asphaltMat = asphaltOverride
      ? AssetManager.materialFromFiles(asphaltOverride, 1, 1, { envMapIntensity: 0.35 })
      : (() => {
          const s = factory.makeAsphaltRoad();
          return new THREE.MeshStandardMaterial({
            map: s.map,
            roughnessMap: s.roughnessMap,
            bumpMap: s.bumpMap,
            bumpScale: 0.5,
            roughness: 1,
            metalness: 0,
            envMapIntensity: 0.35,
          });
        })();
    const concrete = factory.makeConcrete(1);
    const bridgeMat = new THREE.MeshStandardMaterial({
      map: concrete.map,
      roughnessMap: concrete.roughnessMap,
      bumpMap: concrete.bumpMap,
      bumpScale: 0.4,
      color: '#b5b0a6',
      roughness: 1,
      metalness: 0,
    });

    const normalPos: number[] = [];
    const normalUv: number[] = [];
    const bridgePos: number[] = [];
    const bridgeUv: number[] = [];
    const pillarMats: THREE.Matrix4[] = [];

    const pushQuad = (
      pos: number[],
      uv: number[],
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      dx: number, dy: number, dz: number,
      u0: number, u1: number, v0: number, v1: number,
    ): void => {
      pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      pos.push(ax, ay, az, cx, cy, cz, dx, dy, dz);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    };

    for (const e of this.edges) {
      let distAcc = 0;
      for (let i = 0; i < e.xs.length - 1; i++) {
        const segLen = Math.hypot(e.xs[i + 1] - e.xs[i], e.zs[i + 1] - e.zs[i]);
        const v0 = distAcc / 12;
        distAcc += segLen;
        const v1 = distAcc / 12;
        if (!this.segmentVisible(e, i)) continue;
        const isBridge = e.bridge[i] || e.bridge[i + 1];
        const pos = isBridge ? bridgePos : normalPos;
        const uvArr = isBridge ? bridgeUv : normalUv;
        for (let k = 0; k < 4; k++) {
          const o0 = ACROSS[k];
          const o1 = ACROSS[k + 1];
          pushQuad(
            pos, uvArr,
            e.xs[i] + e.px * o0, e.ys[i], e.zs[i] + e.pz * o0,
            e.xs[i] + e.px * o1, e.ys[i], e.zs[i] + e.pz * o1,
            e.xs[i + 1] + e.px * o1, e.ys[i + 1], e.zs[i + 1] + e.pz * o1,
            e.xs[i + 1] + e.px * o0, e.ys[i + 1], e.zs[i + 1] + e.pz * o0,
            k / 4, (k + 1) / 4, v0, v1,
          );
        }
        if (isBridge) {
          // Side fascia skirts so the deck edge reads solid.
          for (const s of [-4.5, 4.5]) {
            pushQuad(
              pos, uvArr,
              e.xs[i] + e.px * s, e.ys[i], e.zs[i] + e.pz * s,
              e.xs[i + 1] + e.px * s, e.ys[i + 1], e.zs[i + 1] + e.pz * s,
              e.xs[i + 1] + e.px * s, e.ys[i + 1] - 0.9, e.zs[i + 1] + e.pz * s,
              e.xs[i] + e.px * s, e.ys[i] - 0.9, e.zs[i] + e.pz * s,
              0, 1, v0, v1,
            );
          }
        }
      }
      // Bridge pillars every ~30 m.
      const ux = e.b.x - e.a.x;
      const uz = e.b.z - e.a.z;
      const ul = Math.max(1, Math.hypot(ux, uz));
      const yaw = Math.atan2(ux / ul, uz / ul);
      for (let i = 0; i < e.xs.length; i++) {
        if (!e.bridge[i] || i % 3 !== 0) continue;
        const cx = e.xs[i];
        const cz = e.zs[i];
        if (Math.hypot(cx, cz) < CITY_SKIP) continue;
        if (Math.hypot(cx - e.a.x, cz - e.a.z) < TOWN_SKIP) continue;
        if (Math.hypot(cx - e.b.x, cz - e.b.z) < TOWN_SKIP) continue;
        const topY = e.ys[i] - 0.2;
        const botY = Math.min(heightAt(cx, cz) - 0.4, topY - 1.5);
        const hgt = Math.max(0.5, topY - botY);
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
        m.compose(new THREE.Vector3(cx, botY + hgt / 2, cz), q, new THREE.Vector3(5.6, hgt, 2.6));
        pillarMats.push(m);
      }
    }

    const makeMesh = (pos: number[], uv: number[], mat: THREE.Material, name: string): THREE.Mesh | null => {
      if (pos.length === 0) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name;
      mesh.receiveShadow = true;
      return mesh;
    };
    const nm = makeMesh(normalPos, normalUv, asphaltMat, 'highway-normal');
    if (nm) this.group.add(nm);
    const bm = makeMesh(bridgePos, bridgeUv, bridgeMat, 'highway-bridges');
    if (bm) this.group.add(bm);

    if (pillarMats.length > 0) {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const pillars = new THREE.InstancedMesh(geo, bridgeMat, pillarMats.length);
      pillarMats.forEach((m, idx) => pillars.setMatrixAt(idx, m));
      pillars.instanceMatrix.needsUpdate = true;
      pillars.castShadow = true;
      pillars.receiveShadow = true;
      pillars.name = 'bridge-pillars';
      this.group.add(pillars);
    }
    void mulberry32(1);
  }
}
