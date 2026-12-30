import * as THREE from 'three';
import type { ProceduralPbrFactory } from '../rendering/ProceduralPbrFactory';
import { AssetManager, type LoadedPbrSet } from './AssetManager';
import { heightAt } from './geo';

/**
 * Bangladesh heightfield (ported rules in geo.heightAt) with procedural
 * grass PBR, plus a reflective water plane at y=0 whose bump map scrolls
 * like a slow current; reflections come from the PMREM environment.
 * The same heightAt() drives mesh, placements and vehicles.
 */
export class TerrainSystem {
  readonly group = new THREE.Group();
  private readonly waterBump: THREE.Texture;

  constructor(scene: THREE.Scene, factory: ProceduralPbrFactory, groundOverride?: LoadedPbrSet | null) {
    const W = 3550;
    const D = 4150;
    const geo = new THREE.PlaneGeometry(W, D, 118, 138);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, heightAt(x, z));
    }
    geo.computeVertexNormals();
    const groundMat = groundOverride
      ? AssetManager.materialFromFiles(groundOverride, 320, 380, {})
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
          });
        })();
    const ground = new THREE.Mesh(geo, groundMat);
    ground.receiveShadow = true;
    ground.name = 'terrain';
    this.group.add(ground);

    const waterTex = factory.makeGrass(1); // reuse speckle canvas as bump source
    this.waterBump = waterTex.bumpMap;
    this.waterBump.repeat.set(220, 260);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#2e6ea8',
      roughness: 0.14,
      metalness: 0,
      transparent: true,
      opacity: 0.94,
      bumpMap: this.waterBump,
      bumpScale: 0.35,
      envMapIntensity: 1.3,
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
    this.waterBump.offset.x = (this.waterBump.offset.x + dt * 0.006) % 1;
    this.waterBump.offset.y = (this.waterBump.offset.y + dt * 0.0025) % 1;
  }
}
