import * as THREE from 'three';
import { mulberry32 } from '../world/geo';

export interface PbrSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * Procedural PBR texture sets generated on Canvas until real photo
 * textures land in public/assets/textures/. Each set has plausible
 * albedo (sRGB), roughness variation (linear) and a bump map with
 * grit/cracks/seams — never a solid flat colour (pack rule §1).
 */
export class ProceduralPbrFactory {
  private readonly size = 512;

  private canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas');
    c.width = c.height = this.size;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    return [c, ctx];
  }

  private texture(c: HTMLCanvasElement, srgb: boolean, repeat: number): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.repeat.set(repeat, repeat);
    return t;
  }

  private speckle(
    ctx: CanvasRenderingContext2D,
    rng: () => number,
    count: number,
    colors: string[],
    minR: number,
    maxR: number,
    alpha: number,
  ): void {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
      ctx.globalAlpha = alpha * (0.4 + rng() * 0.6);
      const r = minR + rng() * (maxR - minR);
      ctx.beginPath();
      ctx.arc(rng() * this.size, rng() * this.size, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private cracks(ctx: CanvasRenderingContext2D, rng: () => number, count: number, color: string): void {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < count; i++) {
      ctx.globalAlpha = 0.25 + rng() * 0.4;
      let x = rng() * this.size;
      let y = rng() * this.size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const segs = 3 + Math.floor(rng() * 5);
      for (let s = 0; s < segs; s++) {
        x += (rng() - 0.5) * 90;
        y += (rng() - 0.5) * 90;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private finish(
    colorCanvas: HTMLCanvasElement,
    roughCanvas: HTMLCanvasElement,
    bumpCanvas: HTMLCanvasElement,
    repeat: number,
  ): PbrSet {
    return {
      map: this.texture(colorCanvas, true, repeat),
      roughnessMap: this.texture(roughCanvas, false, repeat),
      bumpMap: this.texture(bumpCanvas, false, repeat),
    };
  }

  private greyCanvas(rng: () => number, base: number, spread: number): HTMLCanvasElement {
    const [c, ctx] = this.canvas();
    const v = Math.round(base);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, 0, this.size, this.size);
    for (let i = 0; i < 2600; i++) {
      const g = Math.round(base + (rng() - 0.5) * spread);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(rng() * this.size, rng() * this.size, 2 + rng() * 5, 2 + rng() * 5);
    }
    ctx.globalAlpha = 1;
    return c;
  }

  makeAsphalt(repeat = 1): PbrSet {
    const rng = mulberry32(101);
    const [c, ctx] = this.canvas();
    ctx.fillStyle = '#38383c';
    ctx.fillRect(0, 0, this.size, this.size);
    this.speckle(ctx, rng, 5200, ['#2e2e33', '#45454b', '#55555c', '#242428'], 0.6, 2.2, 0.8);
    this.speckle(ctx, rng, 26, ['#2b2b2f', '#434348'], 14, 46, 0.16); // worn patches
    this.cracks(ctx, rng, 7, '#1d1d20');
    const rough = this.greyCanvas(rng, 215, 60);
    const bump = this.greyCanvas(rng, 128, 90);
    return this.finish(c, rough, bump, repeat);
  }

  makeConcrete(repeat = 1): PbrSet {
    const rng = mulberry32(202);
    const [c, ctx] = this.canvas();
    ctx.fillStyle = '#9c978c';
    ctx.fillRect(0, 0, this.size, this.size);
    this.speckle(ctx, rng, 3600, ['#8f8a7f', '#98938a', '#a8a399', '#7e7a71'], 0.6, 2.4, 0.7);
    this.speckle(ctx, rng, 22, ['#8a857a', '#7d786d'], 18, 60, 0.15); // stains
    // Expansion seams (grid) + darker joints
    ctx.strokeStyle = '#6f6a60';
    ctx.lineWidth = 3;
    for (const p of [0, this.size / 2]) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, this.size);
      ctx.moveTo(0, p);
      ctx.lineTo(this.size, p);
      ctx.stroke();
    }
    this.cracks(ctx, rng, 5, '#6a655b');
    const rough = this.greyCanvas(rng, 225, 45);
    const bumpC = this.greyCanvas(rng, 130, 70);
    const bctx = bumpC.getContext('2d');
    if (bctx) {
      bctx.strokeStyle = '#3a3a3a';
      bctx.lineWidth = 4;
      for (const p of [0, this.size / 2]) {
        bctx.beginPath();
        bctx.moveTo(p, 0);
        bctx.lineTo(p, this.size);
        bctx.moveTo(0, p);
        bctx.lineTo(this.size, p);
        bctx.stroke();
      }
    }
    return this.finish(c, rough, bumpC, repeat);
  }

  makeGrass(repeat = 1): PbrSet {
    const rng = mulberry32(303);
    const [c, ctx] = this.canvas();
    ctx.fillStyle = '#4c7231';
    ctx.fillRect(0, 0, this.size, this.size);
    // Large tonal patches (paddy/dry variation), then blade speckle.
    this.speckle(ctx, rng, 240, ['#557d2e', '#40662a', '#678a38', '#7d8f45', '#8f9550'], 12, 54, 0.35);
    this.speckle(ctx, rng, 6500, ['#38591f', '#5d8435', '#77993f', '#2f4d1c'], 0.7, 2.4, 0.85);
    this.speckle(ctx, rng, 40, ['#6d5b3a', '#7a6a44'], 3, 10, 0.3); // soil flecks
    const rough = this.greyCanvas(rng, 240, 30);
    const bump = this.greyCanvas(rng, 128, 110);
    return this.finish(c, rough, bump, repeat);
  }

  makeBrick(repeat = 1): PbrSet {
    const rng = mulberry32(404);
    const [c, ctx] = this.canvas();
    ctx.fillStyle = '#8d8478'; // mortar
    ctx.fillRect(0, 0, this.size, this.size);
    const bh = 28;
    const bw = 104;
    for (let y = 0, row = 0; y < this.size; y += bh, row++) {
      const offset = row % 2 === 0 ? 0 : -bw / 2;
      for (let x = offset; x < this.size; x += bw) {
        const tones = ['#9e4b36', '#8a4030', '#a8553c', '#93452f'];
        ctx.fillStyle = tones[Math.floor(rng() * tones.length)];
        ctx.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = '#000000';
        ctx.fillRect(x + 3, y + bh - 8, bw - 6, 3);
        ctx.globalAlpha = 1;
      }
    }
    this.speckle(ctx, rng, 1800, ['#00000022', '#ffffff22'], 0.5, 1.6, 0.25);
    const rough = this.greyCanvas(rng, 220, 50);
    const bump = this.greyCanvas(rng, 140, 60);
    return this.finish(c, rough, bump, repeat);
  }

  /** Yellow dashed centre-line marking (transparent between dashes). */
  makeDashTexture(repeatY = 1): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    ctx.clearRect(0, 0, 64, 256);
    ctx.fillStyle = '#c9a227';
    ctx.globalAlpha = 0.92;
    ctx.fillRect(22, 8, 20, 110);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#7a6a30';
    ctx.fillRect(22, 100, 20, 18);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.repeat.set(1, repeatY);
    return t;
  }

  /** Soft radial black gradient for contact-shadow ground planes. */
  makeContactShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
}
