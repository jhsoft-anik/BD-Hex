import * as THREE from 'three';
import type { QualitySettings } from '../core/QualityManager';

/**
 * One motivated key light (sun/moon) + hemisphere fill. The shadow
 * camera is a tight ±55 m box snapped around the player each frame
 * (1 m texel snapping) on a 1024/2048 map per quality preset — crisp
 * contact shadows near the hero, no whole-map shadow cost.
 */
export class LightingRig {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  private readonly sunDir = new THREE.Vector3(0.45, 0.85, 0.3).normalize();

  constructor(scene: THREE.Scene, settings: QualitySettings) {
    this.hemi = new THREE.HemisphereLight('#bcd8ff', '#7a8a5f', 0.85);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff2d8', 3.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
    const cam = this.sun.shadow.camera;
    cam.left = -50;
    cam.right = 50;
    cam.top = 50;
    cam.bottom = -50;
    cam.near = 1;
    cam.far = 260;
    cam.updateProjectionMatrix();
    // Tuned for ~0.1 m texels (100 m / 1024): near-zero bias + modest
    // normal bias removes acne without peter-panning contact shadows.
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.08;
    scene.add(this.sun);
    scene.add(this.sun.target);
  }

  setSunDir(dir: THREE.Vector3): void {
    this.sunDir.copy(dir).normalize();
  }

  /** Move the shadow frustum with the player (snapped to 1 m). */
  follow(playerPos: THREE.Vector3): void {
    const sx = Math.round(playerPos.x);
    const sz = Math.round(playerPos.z);
    this.sun.target.position.set(sx, playerPos.y, sz);
    this.sun.position.set(
      sx + this.sunDir.x * 110,
      playerPos.y + this.sunDir.y * 110,
      sz + this.sunDir.z * 110,
    );
    this.sun.target.updateMatrixWorld();
  }

  applySettings(settings: QualitySettings): void {
    if (this.sun.shadow.mapSize.x !== settings.shadowMapSize) {
      this.sun.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
  }
}
