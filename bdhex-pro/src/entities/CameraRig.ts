import * as THREE from 'three';
import { groundHeight } from '../world/City';

/** Smooth chase camera: exponential damping, drag offsets, speed FOV, ground clamp. */
export class CameraRig {
  private readonly pos = new THREE.Vector3(0, 9, -18);
  private yawOff = 0;
  private yawTarget = 0;
  private hOff = 0;
  private hTarget = 0;
  private init = false;
  private readonly look = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  addDrag(dx: number, dy: number): void {
    this.yawTarget -= dx * 0.0045;
    this.hTarget = THREE.MathUtils.clamp(this.hTarget - dy * 0.035, -2, 9);
  }

  reset(): void {
    this.yawTarget = 0;
    this.hTarget = 0;
  }

  snapBehind(x: number, y: number, z: number, yaw: number, onFoot: boolean): void {
    const back = onFoot ? 5.2 : 11;
    const up = onFoot ? 2.6 : 5.2;
    this.pos.set(x - Math.sin(yaw) * back, y + up, z - Math.cos(yaw) * back);
    this.init = true;
  }

  update(dt: number, x: number, y: number, z: number, yaw: number, speedNorm: number, onFoot: boolean): void {
    const back = onFoot ? 5.2 : 11;
    const up = onFoot ? 2.6 : 5.2;
    let diff = (this.yawTarget - this.yawOff) % (Math.PI * 2);
    if (diff > Math.PI) diff -= Math.PI * 2;
    if (diff < -Math.PI) diff += Math.PI * 2;
    this.yawOff += diff * Math.min(1, dt * 10);
    this.hOff += (this.hTarget - this.hOff) * Math.min(1, dt * 8);
    const cur = yaw + this.yawOff;
    const fx = Math.sin(cur);
    const fz = Math.cos(cur);
    const dx = x - fx * back;
    const dz = z - fz * back;
    const dy = y + up + this.hOff * (onFoot ? 0.5 : 1);
    if (!this.init) {
      this.pos.set(dx, dy, dz);
      this.init = true;
    } else {
      const k = 1 - Math.exp(-dt * 4.5);
      this.pos.x += (dx - this.pos.x) * k;
      this.pos.y += (dy - this.pos.y) * k;
      this.pos.z += (dz - this.pos.z) * k;
    }
    const minY = groundHeight(this.pos.x, this.pos.z) + 1.3;
    if (this.pos.y < minY) this.pos.y = minY;
    this.camera.position.copy(this.pos);
    this.look.set(x + fx * (onFoot ? 0 : 7), y + (onFoot ? 1.2 : 1.4), z + fz * (onFoot ? 0 : 7));
    this.camera.lookAt(this.look);
    const targetFov = 62 + speedNorm * 10;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-dt * 3));
      this.camera.updateProjectionMatrix();
    }
  }
}
