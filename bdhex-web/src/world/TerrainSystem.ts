import * as THREE from 'three';
import type { ProceduralPbrFactory } from '../rendering/ProceduralPbrFactory';
import { AssetManager, type LoadedPbrSet } from './AssetManager';
import { heightAt, riverDistanceAt } from './geo';

/**
 * Bangladesh heightfield (ported rules in geo.heightAt) with procedural
 * patchy grass PBR multiplied by per-vertex shore colours (sand banks
 * near rivers, wet bed below waterline), plus a reflective river
 * water plane at y=0: MeshPhysicalMaterial with dual counter-scrolling
 * normal+bump procedural maps, PMREM sky reflection and clearcoat
 * Fresnel. The same heightAt() drives mesh, placements and vehicles.
 */
export class TerrainSystem {
  readonly group = new THREE.Group();
  private readonly normalTex: THREE.Texture;
  private readonly bumpTex: THREE.Texture;

  constructor(scene: THREE.Scene, factory: ProceduralPbrFactory, groundOverride?: LoadedPbrSet | null) {
    const W = 3550;
    const D = 4150;
    const geo = new THREE.PlaneGeometry(W, D, 118, 138);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color('#b8a678');
    const bed = new THREE.Color('#5f6e4e');
    const shore = new THREE.Color('#8a9a6a');
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      const rd = riverDistanceAt(x, z);
      if (h < -0.4 || rd < 7) {
        tmp.copy(bed);
      } else if (rd < 18) {
        const t = (18 - rd) / 11;
        tmp.copy(shore).lerp(sand, Math.min(1, t * 1.4));
      } else if (h < 0.35) {
        tmp.copy(sand).lerp(shore, 0.35);
      } else {
        tmp.setRGB(1, 1, 1);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const groundMat = groundOverride
      ? AssetManager.materialFromFiles(groundOverride, 320, 380, { vertexColors: true })
      : (() => {
          const grass = factory.makeGrass(1);
          for (const t of [grass.map, grass.roughnessMap, grass.bumpMap]) t.repeat.set(320, 380);
          return new THREE.MeshStandardMaterial({
            map: grass.map,
            roughnessMap: grass.roughnessMap,
            bumpMap: grass.bumpMap,
            bumpScale: 0.7,
            roughness: 1,
            metalness: 0,
            vertexColors: true,
          });
        })();
    const ground = new THREE.Mesh(geo, groundMat);
    ground.receiveShadow = true;
    ground.name = 'terrain';
    this.group.add(ground);

    // Dual counter-scrolling detail: normal map drifts downstream,
    // bump micro-detail counter-drifts — reads as flowing current.
    this.normalTex = factory.makeWaterNormalTexture();
    this.normalTex.repeat.set(180, 210);
    this.bumpTex = factory.makeWaterNormalTexture();
    this.bumpTex.repeat.set(340, 400);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#2b5d6b',
      roughness: 0.12,
      metalness: 0,
      transparent: true,
      opacity: 0.93,
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      bumpMap: this.bumpTex,
      bumpScale: 0.6,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25,
      envMapIntensity: 1.35,
    });
    const waterGeo = new THREE.PlaneGeometry(W, D);
    waterGeo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.y = 0;
    water.name = 'water';
    this.group.add(water);

    scene.add(this.group);
  }

  update(dt: number): void {
    this.normalTex.offset.x = (this.normalTex.offset.x + dt * 0.008) % 1;
    this.normalTex.offset.y = (this.normalTex.offset.y + dt * 0.003) % 1;
    this.bumpTex.offset.x = (this.bumpTex.offset.x - dt * 0.005) % 1;
    this.bumpTex.offset.y = (this.bumpTex.offset.y - dt * 0.011) % 1;
  }
}
