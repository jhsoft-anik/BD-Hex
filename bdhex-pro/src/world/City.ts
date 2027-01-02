import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { asphaltTexture, concreteTexture, facadeTexture, grassTexture, leafTexture, softDiscTexture } from '../rendering/Textures';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const VERTICAL_ROADS = [-55, 0, 55];
export const HORIZONTAL_ROADS = [-110, 0, 110];
export const ROAD_WIDTH = 9;

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Analytic ground height — single source for mesh, car, jars, spawns. */
export function groundHeight(x: number, z: number): number {
  let y = 0;
  // River channel on the east.
  const inChannel = smoothstep(86, 118, x);
  y -= 2.6 * inChannel;
  y += 1.9 * smoothstep(162, 205, x) * inChannel;
  // Western rolling rise.
  const west = smoothstep(-200, -380, x);
  y += west * (3.2 + 1.6 * Math.sin(z * 0.021 + 1.3) + 1.1 * Math.cos(x * 0.03));
  // Southern park ridge.
  y += smoothstep(255, 380, z) * (1.2 + 0.8 * Math.sin(x * 0.03));
  // Northern gentle rise.
  y += smoothstep(-280, -380, z) * 1.4;
  return y;
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967295;
  };
}

const riverUniforms = {
  uTime: { value: 0 },
  uDeep: { value: new THREE.Color('#1d4e5e') },
  uShallow: { value: new THREE.Color('#6f9a8c') },
  uSky: { value: new THREE.Color('#c8dff5') },
};

/**
 * Compact Dhaka city slice (~760 m) built for draw-call economy:
 * merged road ribbons (1 draw), instanced buildings/roofs/tanks/
 * trees/lights/poles/sidewalks (1 draw each family), one shader
 * river, one terrain mesh. Total static draws stay under ~20.
 */
export class City {
  readonly group = new THREE.Group();
  readonly colliders: BoxCollider[] = [];
  private globeMat!: THREE.MeshStandardMaterial;
  private poolMat!: THREE.MeshBasicMaterial;
  private facadeMats: THREE.MeshStandardMaterial[] = [];

  constructor(scene: THREE.Scene) {
    const rand = mulberry(4242);
    this.buildTerrain();
    this.buildFarGround();
    this.buildRiver();
    this.buildRoads();
    this.buildSidewalks();
    this.buildBuildings(rand);
    this.buildTrees(rand);
    this.buildStreetlights();
    this.buildPowerPoles();
    this.buildSkyline(rand);
    scene.add(this.group);
  }

  setNight(on: boolean): void {
    this.globeMat.emissiveIntensity = on ? 2.6 : 0.25;
    this.poolMat.opacity = on ? 0.55 : 0;
    for (const m of this.facadeMats) m.emissiveIntensity = on ? 1.5 : 0;
    riverUniforms.uSky.value.set(on ? '#2c3e5e' : '#c8dff5');
  }

  update(dt: number): void {
    riverUniforms.uTime.value += dt;
  }

  private buildTerrain(): void {
    const geo = new THREE.PlaneGeometry(760, 760, 95, 95);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color('#b3a075');
    const mud = new THREE.Color('#77684c');
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = groundHeight(x, z);
      pos.setY(i, h);
      if (x > 82 && h < 0.3) tmp.copy(h < -0.6 ? mud : sand);
      else tmp.setRGB(1, 1, 1);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const gtex = grassTexture();
    gtex.repeat.set(70, 70);
    const mat = new THREE.MeshStandardMaterial({
      map: gtex,
      vertexColors: true,
      roughness: 1,
      metalness: 0,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    this.group.add(mesh);
  }

  private buildFarGround(): void {
    const geo = new THREE.CircleGeometry(5200, 40);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: '#5d6b38', roughness: 1 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = -0.22;
    mesh.name = 'far-ground';
    this.group.add(mesh);
  }

  private buildRiver(): void {
    const mat = new THREE.ShaderMaterial({
      uniforms: riverUniforms,
      transparent: true,
      fog: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.y += sin(p.x * 0.35 + uTime * 1.4) * 0.045 + sin(p.z * 0.05 - uTime * 0.9) * 0.05;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky;
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorld);
          float fres = pow(1.0 - max(viewDir.y, 0.0), 2.2);
          float flow = sin(vWorld.z * 0.55 - uTime * 1.6 + sin(vWorld.x * 0.8 + uTime) * 1.4) * 0.5 + 0.5;
          float sparkle = pow(max(0.0, sin(vWorld.z * 1.7 - uTime * 2.2 + sin(vWorld.x * 2.1) * 2.0)), 6.0) * 0.18;
          vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 0.45, vUv.x));
          col = mix(col, uSky, clamp(fres * 0.75, 0.0, 0.8));
          col += sparkle;
          float edge = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
          gl_FragColor = vec4(col, 0.92 * edge);
        }`,
    });
    const geo = new THREE.PlaneGeometry(86, 780, 24, 96);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(133, -0.72, 0);
    mesh.name = 'river';
    this.group.add(mesh);
  }

  private roadPlane(cx: number, cz: number, w: number, l: number, rotY: number, y: number): THREE.BufferGeometry {
    const g = new THREE.PlaneGeometry(w, l);
    g.rotateX(-Math.PI / 2);
    g.rotateY(rotY);
    g.translate(cx, y, cz);
    const uv = g.attributes['uv'] as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (l / 12));
    return g;
  }

  private buildRoads(): void {
    const parts: THREE.BufferGeometry[] = [];
    for (const x of VERTICAL_ROADS) parts.push(this.roadPlane(x, 0, ROAD_WIDTH, 268, 0, 0.06));
    for (const z of HORIZONTAL_ROADS) parts.push(this.roadPlane(0, z, ROAD_WIDTH, 176, Math.PI / 2, 0.075));
    // River bridge deck over the east horizontal road extension.
    parts.push(this.roadPlane(133, 0, 86, ROAD_WIDTH, Math.PI / 2, 0.25));
    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    const tex = asphaltTexture();
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = true;
    mesh.name = 'roads';
    this.group.add(mesh);
  }

  private buildSidewalks(): void {
    const tex = concreteTexture();
    tex.repeat.set(1, 6);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    const geo = new THREE.BoxGeometry(2.3, 0.16, 7.8);
    const mats: THREE.Matrix4[] = [];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const push = (x: number, z: number, yaw: number): void => {
      e.set(0, yaw, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, groundHeight(x, z) + 0.08, z), q, one);
      mats.push(m4.clone());
    };
    for (const x of VERTICAL_ROADS) {
      for (const s of [-5.65, 5.65]) {
        for (let z = -128; z <= 128; z += 8) {
          if (HORIZONTAL_ROADS.some((hz) => Math.abs(z - hz) < 7)) continue;
          push(x + s, z, 0);
        }
      }
    }
    for (const z of HORIZONTAL_ROADS) {
      for (const s of [-5.65, 5.65]) {
        for (let x = -84; x <= 84; x += 8) {
          if (VERTICAL_ROADS.some((vx) => Math.abs(x - vx) < 7)) continue;
          push(x, z + s, Math.PI / 2);
        }
      }
    }
    const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.receiveShadow = true;
    mesh.name = 'sidewalks';
    this.group.add(mesh);
  }

  private buildBuildings(rand: () => number): void {
    interface Spot { x: number; z: number; w: number; d: number; h: number; yaw: number; variant: number; tint: THREE.Color }
    const spots: Spot[] = [];
    const nearRoad = (x: number, z: number): boolean =>
      VERTICAL_ROADS.some((rx) => Math.abs(x - rx) < 12.5) ||
      HORIZONTAL_ROADS.some((rz) => Math.abs(z - rz) < 12.5);
    for (let gx = -185; gx <= 82; gx += 23) {
      for (let gz = -185; gz <= 185; gz += 23) {
        const x = gx + (rand() - 0.5) * 6;
        const z = gz + (rand() - 0.5) * 6;
        if (nearRoad(x, z)) continue;
        if (x > 88) continue;
        if (rand() < 0.22) continue;
        if (Math.hypot(x - 2, z - 24) < 18) continue;
        const floors = 3 + Math.floor(rand() * 7);
        spots.push({
          x,
          z,
          w: 11 + rand() * 8,
          d: 11 + rand() * 8,
          h: floors * 3.1,
          yaw: Math.floor(rand() * 4) * (Math.PI / 2),
          variant: Math.floor(rand() * 3),
          tint: new THREE.Color().setHSL(0.09 + rand() * 0.03, 0.18 + rand() * 0.2, 0.52 + rand() * 0.14),
        });
      }
    }

    const box = new THREE.BoxGeometry(1, 1, 1);
    const roofGeo = new THREE.BoxGeometry(1, 1, 1);
    const tankGeo = new THREE.CylinderGeometry(0.85, 0.85, 1.15, 10);
    const roofMat = new THREE.MeshStandardMaterial({ color: '#6f6a62', roughness: 1 });
    const tankMat = new THREE.MeshStandardMaterial({ color: '#1d1d20', roughness: 0.65 });

    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const variants: Array<'plaster' | 'brick' | 'rose'> = ['plaster', 'brick', 'rose'];
    const signFor = [0, 2, 4];

    for (let v = 0; v < 3; v++) {
      const list = spots.filter((s) => s.variant === v);
      if (list.length === 0) continue;
      const set = facadeTexture(variants[v], signFor[v]);
      const mat = new THREE.MeshStandardMaterial({
        map: set.map,
        emissiveMap: set.emissiveMap,
        emissive: new THREE.Color('#ffcf9a'),
        emissiveIntensity: 0,
        roughness: 0.92,
        metalness: 0.04,
        envMapIntensity: 0.7,
      });
      this.facadeMats.push(mat);
      const mesh = new THREE.InstancedMesh(box, mat, list.length);
      const roofs = new THREE.InstancedMesh(roofGeo, roofMat, list.length);
      list.forEach((s, i) => {
        const gy = groundHeight(s.x, s.z);
        e.set(0, s.yaw, 0);
        q.setFromEuler(e);
        m4.compose(new THREE.Vector3(s.x, gy + s.h / 2, s.z), q, new THREE.Vector3(s.w, s.h, s.d));
        mesh.setMatrixAt(i, m4);
        mesh.setColorAt(i, s.tint);
        m4.compose(new THREE.Vector3(s.x, gy + s.h + 0.28, s.z), q, new THREE.Vector3(s.w + 0.5, 0.55, s.d + 0.5));
        roofs.setMatrixAt(i, m4);
        const swap = s.yaw === Math.PI / 2 || s.yaw === (3 * Math.PI) / 2;
        const fw = swap ? s.d : s.w;
        const fd = swap ? s.w : s.d;
        this.colliders.push({ minX: s.x - fw / 2, maxX: s.x + fw / 2, minZ: s.z - fd / 2, maxZ: s.z + fd / 2 });
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      roofs.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      roofs.castShadow = true;
      mesh.name = `buildings-${variants[v]}`;
      this.group.add(mesh, roofs);

      const tanks = list.filter(() => rand() < 0.45);
      if (tanks.length > 0) {
        const tankMesh = new THREE.InstancedMesh(tankGeo, tankMat, tanks.length);
        tanks.forEach((s, i) => {
          const gy = groundHeight(s.x, s.z);
          m4.compose(
            new THREE.Vector3(s.x + (rand() - 0.5) * s.w * 0.4, gy + s.h + 1.05, s.z + (rand() - 0.5) * s.d * 0.4),
            q.identity(),
            new THREE.Vector3(1, 1, 1),
          );
          tankMesh.setMatrixAt(i, m4);
        });
        tankMesh.instanceMatrix.needsUpdate = true;
        tankMesh.castShadow = true;
        this.group.add(tankMesh);
      }
    }
  }

  private buildTrees(rand: () => number): void {
    const spots: Array<{ x: number; z: number; s: number; yaw: number }> = [];
    const add = (x: number, z: number): void => {
      if (rand() < 0.16) return;
      spots.push({ x, z, s: 0.85 + rand() * 0.5, yaw: rand() * Math.PI * 2 });
    };
    for (const x of VERTICAL_ROADS) {
      for (const s of [-8.2, 8.2]) {
        for (let z = -132; z <= 132; z += 17) {
          if (HORIZONTAL_ROADS.some((hz) => Math.abs(z - hz) < 9)) continue;
          add(x + s, z + (rand() - 0.5) * 3);
        }
      }
    }
    for (const z of HORIZONTAL_ROADS) {
      for (const s of [-8.2, 8.2]) {
        for (let x = -84; x <= 84; x += 17) {
          if (VERTICAL_ROADS.some((vx) => Math.abs(x - vx) < 9)) continue;
          add(x + (rand() - 0.5) * 3, z + s);
        }
      }
    }
    // Riverside park trees.
    for (let z = -150; z <= 150; z += 19) add(84 + rand() * 3, z);

    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.24, 2.7, 7);
    trunkGeo.translate(0, 1.35, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5d4630', roughness: 1 });
    const leafTex = leafTexture();
    const leafMat = new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 1,
    });
    const card = new THREE.PlaneGeometry(3.6, 3.3);
    card.translate(0, 4.5, 0);
    const card2 = card.clone();
    card2.rotateY(Math.PI / 3);
    const card3 = card.clone();
    card3.rotateY(-Math.PI / 3);
    const canopyGeo = mergeGeometries([card, card2, card3], false);

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const canopies = new THREE.InstancedMesh(canopyGeo, leafMat, spots.length);
    const shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: softDiscTexture(), transparent: true, depthWrite: false }),
      spots.length,
    );
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    spots.forEach((t, i) => {
      const gy = groundHeight(t.x, t.z);
      e.set(0, t.yaw, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(t.x, gy, t.z), q, new THREE.Vector3(t.s, t.s, t.s));
      trunks.setMatrixAt(i, m4);
      canopies.setMatrixAt(i, m4);
      m4.compose(new THREE.Vector3(t.x, gy + 0.05, t.z), q, new THREE.Vector3(3.6 * t.s, 1, 3.6 * t.s));
      shadows.setMatrixAt(i, m4);
      this.colliders.push({ minX: t.x - 0.35, maxX: t.x + 0.35, minZ: t.z - 0.35, maxZ: t.z + 0.35 });
    });
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    shadows.instanceMatrix.needsUpdate = true;
    shadows.renderOrder = 2;
    trunks.castShadow = true;
    canopies.castShadow = true;
    this.group.add(trunks, canopies, shadows);
  }

  private buildStreetlights(): void {
    const poleGeoBase = new THREE.CylinderGeometry(0.06, 0.1, 6, 8);
    poleGeoBase.translate(0, 3, 0);
    const armGeo = new THREE.BoxGeometry(1.6, 0.07, 0.07);
    armGeo.translate(0.75, 5.95, 0);
    const poleGeo = mergeGeometries([poleGeoBase, armGeo], false);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#3f4448', roughness: 0.55, metalness: 0.6 });
    const globeGeo = new THREE.SphereGeometry(0.17, 10, 8);
    globeGeo.translate(1.5, 5.88, 0);
    this.globeMat = new THREE.MeshStandardMaterial({
      color: '#fff6dd',
      emissive: '#ffd9a0',
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    const poolTex = softDiscTexture('rgba(255,200,120,0.85)');
    this.poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const spots: Array<{ x: number; z: number; yaw: number }> = [];
    for (const x of VERTICAL_ROADS) {
      for (let z = -126; z <= 126; z += 30) {
        spots.push({ x: x - 5.4, z, yaw: 0 });
        spots.push({ x: x + 5.4, z: z + 15, yaw: Math.PI });
      }
    }
    for (const z of HORIZONTAL_ROADS) {
      for (let x = -82; x <= 82; x += 30) {
        spots.push({ x, z: z - 5.4, yaw: -Math.PI / 2 });
        spots.push({ x: x + 15, z: z + 5.4, yaw: Math.PI / 2 });
      }
    }
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, spots.length);
    const globes = new THREE.InstancedMesh(globeGeo, this.globeMat, spots.length);
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), this.poolMat, spots.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    spots.forEach((s, i) => {
      const gy = groundHeight(s.x, s.z);
      e.set(0, s.yaw, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(s.x, gy + 0.16, s.z), q, one);
      poles.setMatrixAt(i, m4);
      globes.setMatrixAt(i, m4);
      const fx = s.x + Math.sin(s.yaw) * 1.5;
      const fz = s.z + Math.cos(s.yaw) * 1.5;
      m4.compose(new THREE.Vector3(fx, gy + 0.1, fz), q.identity(), one);
      pools.setMatrixAt(i, m4);
      this.colliders.push({ minX: s.x - 0.2, maxX: s.x + 0.2, minZ: s.z - 0.2, maxZ: s.z + 0.2 });
    });
    poles.instanceMatrix.needsUpdate = true;
    globes.instanceMatrix.needsUpdate = true;
    pools.instanceMatrix.needsUpdate = true;
    pools.renderOrder = 2;
    poles.castShadow = true;
    this.group.add(poles, globes, pools);
  }

  private buildPowerPoles(): void {
    const poleGeoBase = new THREE.CylinderGeometry(0.12, 0.18, 8.2, 8);
    poleGeoBase.translate(0, 4.1, 0);
    const crossGeo = new THREE.BoxGeometry(1.9, 0.12, 0.12);
    crossGeo.translate(0, 7.7, 0);
    const geo = mergeGeometries([poleGeoBase, crossGeo], false);
    const mat = new THREE.MeshStandardMaterial({ color: '#7a6248', roughness: 1 });
    const spots: number[] = [];
    for (let z = -150; z <= 150; z += 38) spots.push(z);
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    const m4 = new THREE.Matrix4();
    spots.forEach((z, i) => {
      const x = 68;
      m4.makeTranslation(x, groundHeight(x, z) + 0.16, z);
      mesh.setMatrixAt(i, m4);
      this.colliders.push({ minX: x - 0.25, maxX: x + 0.25, minZ: z - 0.25, maxZ: z + 0.25 });
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    this.group.add(mesh);
  }

  private buildSkyline(rand: () => number): void {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: '#8ca2b8', fog: true });
    const count = 52;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + rand() * 0.08;
      const r = 520 + rand() * 420;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const h = 24 + rand() * 46;
      e.set(0, rand() * Math.PI, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, h / 2 - 2, z), q, new THREE.Vector3(16 + rand() * 22, h, 16 + rand() * 22));
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.group.add(mesh);
  }
}
