import * as THREE from 'three';
import type { ProceduralPbrFactory } from '../rendering/ProceduralPbrFactory';
import { heightAt } from './geo';

/** City avenue lines (port of CityScene.avenueLines, 16 m block pitch). */
export const AVENUES = [-192, -128, -64, 0, 64, 128, 192];
export const CITY_HALF = 192;

/**
 * Dhaka avenue network: asphalt PBR ribbons with dashed centre lines,
 * white edge lines, raised concrete sidewalks and instanced curbs —
 * never a bare grey plane (pack §1/§3). Roads sit on the flattened
 * city plateau (y≈1) so per-road height sampling stays cheap.
 */
export class RoadBuilder {
  readonly group = new THREE.Group();

  constructor(scene: THREE.Scene, factory: ProceduralPbrFactory) {
    const asphalt = factory.makeAsphalt(1);
    const asphaltMat = new THREE.MeshStandardMaterial({
      map: asphalt.map,
      roughnessMap: asphalt.roughnessMap,
      bumpMap: asphalt.bumpMap,
      bumpScale: 0.5,
      roughness: 0.96,
      metalness: 0,
    });
    const concrete = factory.makeConcrete(1);
    const concreteMat = new THREE.MeshStandardMaterial({
      map: concrete.map,
      roughnessMap: concrete.roughnessMap,
      bumpMap: concrete.bumpMap,
      bumpScale: 0.4,
      roughness: 0.95,
      metalness: 0,
    });
    const dashMat = new THREE.MeshStandardMaterial({
      map: factory.makeDashTexture(50),
      transparent: true,
      roughness: 0.85,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: '#d9dbd4',
      roughness: 0.9,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    const LENGTH = 400;
    const roadGeo = new THREE.PlaneGeometry(8, LENGTH);
    roadGeo.rotateX(-Math.PI / 2);
    scaleUV(roadGeo, 1, 50);
    const dashGeo = new THREE.PlaneGeometry(0.3, LENGTH);
    dashGeo.rotateX(-Math.PI / 2);
    const edgeGeo = new THREE.PlaneGeometry(0.18, LENGTH);
    edgeGeo.rotateX(-Math.PI / 2);
    const walkGeo = new THREE.PlaneGeometry(2.4, LENGTH);
    walkGeo.rotateX(-Math.PI / 2);
    scaleUV(walkGeo, 1, 60);

    const curbTransforms: THREE.Matrix4[] = [];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();

    const addStrip = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      cx: number,
      cz: number,
      yOff: number,
      rotY: number,
    ): void => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.y = rotY;
      mesh.position.set(cx, heightAt(cx, cz) + yOff, cz);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };

    for (const a of AVENUES) {
      // Vertical avenue (along Z) + horizontal avenue (along X).
      for (const rotY of [0, Math.PI / 2]) {
        const cx = rotY === 0 ? a : 0;
        const cz = rotY === 0 ? 0 : a;
        const px = rotY === 0 ? 1 : 0; // across-road axis
        const pz = rotY === 0 ? 0 : 1;
        const yRoad = rotY === 0 ? 0.05 : 0.07; // avoid z-fight at crossings
        addStrip(roadGeo, asphaltMat, cx, cz, yRoad, rotY);
        addStrip(dashGeo, dashMat, cx, cz, yRoad + 0.03, rotY);
        for (const s of [-3.5, 3.5]) {
          addStrip(edgeGeo, edgeMat, cx + px * s, cz + pz * s, yRoad + 0.02, rotY);
        }
        for (const s of [-5.2, 5.2]) {
          addStrip(walkGeo, concreteMat, cx + px * s, cz + pz * s, yRoad + 0.09, rotY);
        }
        // Curb instances every 8 m on both edges.
        for (let d = -200; d < 200; d += 8) {
          for (const s of [-4.15, 4.15]) {
            const wx = cx + px * s + (rotY === 0 ? 0 : d);
            const wz = cz + pz * s + (rotY === 0 ? d : 0);
            e.set(0, rotY, 0);
            q.setFromEuler(e);
            m4.compose(
              new THREE.Vector3(wx, heightAt(wx, wz) + yRoad + 0.06, wz),
              q,
              new THREE.Vector3(1, 1, 1),
            );
            curbTransforms.push(m4.clone());
          }
        }
      }
    }

    const curbGeo = new THREE.BoxGeometry(0.3, 0.22, 7.8);
    const curbs = new THREE.InstancedMesh(curbGeo, concreteMat, curbTransforms.length);
    curbTransforms.forEach((m, i) => curbs.setMatrixAt(i, m));
    curbs.instanceMatrix.needsUpdate = true;
    curbs.receiveShadow = true;
    curbs.name = 'curbs';
    this.group.add(curbs);

    scene.add(this.group);
  }
}

function scaleUV(geo: THREE.BufferGeometry, su: number, sv: number): void {
  const uv = geo.attributes['uv'] as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
}
