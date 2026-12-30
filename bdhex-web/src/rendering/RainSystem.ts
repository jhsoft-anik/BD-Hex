import * as THREE from 'three';

/**
 * Lightweight cinematic rain: streak-textured points falling in a
 * 70×35×70 m box that follows the player. Toggled by the Monsoon mode
 * (disabled on Low quality). ~900 points, one draw call, no depth
 * writes — cheap enough for mid-range WebView GPUs.
 */
export class RainSystem {
  readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly count = 900;

  constructor(scene: THREE.Scene) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(200,225,255,0)');
    grad.addColorStop(0.5, 'rgba(200,225,255,0.85)');
    grad.addColorStop(1, 'rgba(200,225,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(7, 0, 2, 64);
    const tex = new THREE.CanvasTexture(c);

    this.positions = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3] = (Math.random() - 0.5) * 70;
      this.positions[i * 3 + 1] = Math.random() * 35;
      this.positions[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      map: tex,
      color: '#cfe8ff',
      size: 1.6,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.name = 'rain';
    scene.add(this.points);
  }

  setVisible(v: boolean): void {
    this.points.visible = v;
  }

  update(dt: number, cx: number, cy: number, cz: number): void {
    if (!this.points.visible) return;
    const fall = 24 * dt;
    const drift = -3 * dt;
    for (let i = 0; i < this.count; i++) {
      let y = this.positions[i * 3 + 1] - fall;
      let x = this.positions[i * 3] + drift;
      let z = this.positions[i * 3 + 2];
      if (y < cy - 4) y = cy + 30;
      if (x < cx - 35) x += 70;
      if (x > cx + 35) x -= 70;
      if (z < cz - 35) z += 70;
      if (z > cz + 35) z -= 70;
      this.positions[i * 3] = x;
      this.positions[i * 3 + 1] = y;
      this.positions[i * 3 + 2] = z;
    }
    (this.points.geometry.attributes['position'] as THREE.BufferAttribute).needsUpdate = true;
    this.points.position.set(0, 0, 0);
  }
}
