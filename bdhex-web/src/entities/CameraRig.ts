import * as THREE from 'three';
import { heightAt } from '../world/geo';

/**
 * Smooth chase camera (port of updateEntityCamera): exponential
 * damping (frame-rate independent), finger-drag yaw/height offsets,
 * speed FOV widening, and a terrain clamp so the camera never sinks
 * below ground. Pitch is smoothed via lookAt targets.
 */
export class CameraRig {
  private readonly pos = new THREE.Vector3(0, 9, -18);
  private yawOff = 0;
  private yawOffTarget = 0;
  private heightOff = 0;
  private heightOffTarget = 0;
  private init = false;
  private readonly look = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  addDrag(dxPx: number, dyPx: number): void {
    this.yawOffTarget -= dxPx * 0.0045;
    this.heightOffTarget = THREE.MathUtils.clamp(this.heightOffTarget - dyPx * 0.035, -2, 9);
  }

  reset(): void {
    this.yawOffTarget = 0;
    this.heightOffTarget = 0;
  }

  snapBehind(entX: number, entY: number, entZ: number, entYaw: number, onFoot: boolean): void {
    const back = onFoot ? 5.2 : 11;
    const up = onFoot ? 2.6 : 5.2;
    this.pos.set(
      entX - Math.sin(entYaw) * back,
      entY + up,
      entZ - Math.cos(entYaw) * back,
    );
    this.init = true;
  }

  update(
    dt: number,
    entX: number,
    entY: number,
    entZ: number,
    entYaw: number,
    speedNorm: number,
    onFoot: boolean,
  ): void {
    const back = onFoot ? 5.2 : 11;
    const up = onFoot ? 2.6 : 5.2;
    let yawDiff = (this.yawOffTarget - this.yawOff) % (Math.PI * 2);
    if (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.yawOff += yawDiff * Math.min(1, dt * 10);
    this.heightOff += (this.heightOffTarget - this.heightOff) * Math.min(1, dt * 8);

    const curYaw = entYaw + this.yawOff;
    const fx = Math.sin(curYaw);
    const fz = Math.cos(curYaw);
    const dx = entX - fx * back;
    const dz = entZ - fz * back;
    const dy = entY + up + this.heightOff * (onFoot ? 0.5 : 1);
    if (!this.init) {
      this.pos.set(dx, dy, dz);
      this.init = true;
    } else {
      const k = 1 - Math.exp(-dt * 4.5);
      this.pos.x += (dx - this.pos.x) * k;
      this.pos.y += (dy - this.pos.y) * k;
      this.pos.z += (dz - this.pos.z) * k;
    }
    const minY = heightAt(this.pos.x, this.pos.z) + 1.3;
    if (this.pos.y < minY) this.pos.y = minY;

    this.camera.position.copy(this.pos);
    this.look.set(entX + fx * (onFoot ? 0 : 7), entY + (onFoot ? 1.2 : 1.4), entZ + fz * (onFoot ? 0 : 7));
    this.camera.lookAt(this.look);

    const targetFov = 62 + speedNorm * 10;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      const k = 1 - Math.exp(-dt * 3);
      this.camera.fov += (targetFov - this.camera.fov) * k;
      this.camera.updateProjectionMatrix();
    }
  }
}
