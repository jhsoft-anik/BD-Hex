import * as THREE from 'three';
import type { AssetManager } from './AssetManager';
import type { ProceduralPbrFactory } from '../rendering/ProceduralPbrFactory';
import { heightAt } from './geo';
import { AVENUES } from './RoadBuilder';
import type { TreeSpot } from './DistrictWorld';

/**
 * Instanced street furniture (legacy city had only bespoke cones/spheres
 * as distant placeholders): poles, streetlights with a composited glow
 * head, intersection signal boxes, benches and trees — all instanced
 * (one draw call per prop family) with soft contact-shadow planes.
 * City trees come from DistrictWorld.treeSpots; village/town trees are
 * already inside their chunk groups.
 */
export class PropScatter {
  readonly group = new THREE.Group();

  constructor(
    scene: THREE.Scene,
    assets: AssetManager,
    factory: ProceduralPbrFactory,
    treeSpots: TreeSpot[],
    contactTex: THREE.Texture,
  ) {
    void assets; // GLB props (manifest props/) join via instancing later
    const cityTrees = treeSpots.filter((t) => Math.hypot(t.x, t.z) < 420);
    this.buildTrees(cityTrees, contactTex);
    this.buildStreetFurniture(factory, contactTex);
    scene.add(this.group);
  }

  private buildTrees(spots: TreeSpot[], contactTex: THREE.Texture): void {
    // Trunk + tapered, jittered canopy cones are distant-prop geometry
    // (not hero art); hero trees are the manifest GLBs.
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 2.6, 7);
    trunkGeo.translate(0, 1.3, 0);
    const canopyGeo = new THREE.ConeGeometry(1.9, 4.2, 9);
    canopyGeo.translate(0, 4.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4a2f', roughness: 1 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: '#3f6b2a', roughness: 1 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, spots.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    spots.forEach((t, i) => {
      e.set(0, t.yaw, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.scale, t.scale, t.scale));
      trunks.setMatrixAt(i, m4);
      canopies.setMatrixAt(i, m4);
    });
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    canopies.castShadow = true;
    canopies.receiveShadow = true;
    this.group.add(trunks, canopies);
    this.addContactShadows(
      spots.map((t) => ({ x: t.x, y: t.y + 0.05, z: t.z, w: 3.4 * t.scale, d: 3.4 * t.scale, yaw: t.yaw })),
      contactTex,
    );
  }

  private buildStreetFurniture(factory: ProceduralPbrFactory, contactTex: THREE.Texture): void {
    const concrete = factory.makeConcrete(1);
    const poleMat = new THREE.MeshStandardMaterial({
      map: concrete.map,
      roughnessMap: concrete.roughnessMap,
      bumpMap: concrete.bumpMap,
      color: '#8a8f94',
      roughness: 0.9,
    });
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, 5.2, 8);
    poleGeo.translate(0, 2.6, 0);

    const headGeo = new THREE.BoxGeometry(0.5, 0.12, 0.24);
    headGeo.translate(0.55, 5.15, 0);
    const headMat = new THREE.MeshStandardMaterial({
      color: '#fff3c4',
      emissive: '#ffedb8',
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });

    const lamps: Array<{ x: number; y: number; z: number; yaw: number }> = [];
    for (const a of AVENUES) {
      for (let d = -188; d <= 188; d += 32) {
        if (AVENUES.some((o) => Math.abs(d - o) < 10)) continue;
        lamps.push({ x: a - 5.0, y: heightAt(a - 5.0, d), z: d, yaw: Math.PI / 2 });
        lamps.push({ x: a + 5.0, y: heightAt(a + 5.0, d), z: d, yaw: -Math.PI / 2 });
        lamps.push({ x: d, y: heightAt(d, a - 5.0), z: a - 5.0, yaw: Math.PI });
        lamps.push({ x: d, y: heightAt(d, a + 5.0), z: a + 5.0, yaw: 0 });
      }
    }

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lamps.length);
    const heads = new THREE.InstancedMesh(headGeo, headMat, lamps.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    lamps.forEach((l, i) => {
      e.set(0, l.yaw, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(l.x, l.y, l.z), q, one);
      poles.setMatrixAt(i, m4);
      heads.setMatrixAt(i, m4);
    });
    poles.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    poles.castShadow = true;
    this.group.add(poles, heads);
    this.addContactShadows(
      lamps.map((l) => ({ x: l.x, y: l.y + 0.06, z: l.z, w: 1.1, d: 1.1, yaw: l.yaw })),
      contactTex,
    );

    // Benches along sidewalks + signal boxes at intersections.
    const benchGeo = new THREE.BoxGeometry(1.8, 0.5, 0.55);
    benchGeo.translate(0, 0.45, 0);
    const benchMat = new THREE.MeshStandardMaterial({ color: '#7a5b38', roughness: 0.95 });
    const benches: Array<{ x: number; z: number; yaw: number }> = [];
    for (const a of AVENUES) {
      for (const d of [-96, -32, 32, 96, 160]) {
        benches.push({ x: a + 5.6, z: d, yaw: Math.PI / 2 });
        benches.push({ x: d, z: a - 5.6, yaw: 0 });
      }
    }
    const benchMesh = new THREE.InstancedMesh(benchGeo, benchMat, benches.length);
    benches.forEach((b, i) => {
      e.set(0, b.yaw, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(b.x, heightAt(b.x, b.z) + 0.18, b.z), q, one);
      benchMesh.setMatrixAt(i, m4);
    });
    benchMesh.instanceMatrix.needsUpdate = true;
    benchMesh.castShadow = true;
    benchMesh.receiveShadow = true;
    this.group.add(benchMesh);

    const boxGeo = new THREE.BoxGeometry(0.45, 1.1, 0.3);
    boxGeo.translate(0, 0.55, 0);
    const boxMat = new THREE.MeshStandardMaterial({ color: '#2e7d46', roughness: 0.8 });
    const boxes: Array<{ x: number; z: number }> = [];
    for (const ax of AVENUES) {
      for (const az of AVENUES) {
        boxes.push({ x: ax + 4.8, z: az + 4.8 });
        boxes.push({ x: ax - 4.8, z: az - 4.8 });
      }
    }
    const boxMesh = new THREE.InstancedMesh(boxGeo, boxMat, boxes.length);
    boxes.forEach((b, i) => {
      m4.compose(new THREE.Vector3(b.x, heightAt(b.x, b.z), b.z), new THREE.Quaternion(), one);
      boxMesh.setMatrixAt(i, m4);
    });
    boxMesh.instanceMatrix.needsUpdate = true;
    boxMesh.castShadow = true;
    this.group.add(boxMesh);
  }

  private addContactShadows(
    list: Array<{ x: number; y: number; z: number; w: number; d: number; yaw: number }>,
    tex: THREE.Texture,
  ): void {
    if (list.length === 0) return;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    list.forEach((s, i) => {
      e.set(0, s.yaw, 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3(s.w, 1, s.d));
      mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.renderOrder = 2;
    mesh.name = 'prop-contact-shadows';
    this.group.add(mesh);
  }
}
