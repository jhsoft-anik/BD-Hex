import * as THREE from 'three';
import { mulberry32 } from '../world/geo';

export interface PbrSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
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
    // Patchy dry/monsoon ground: olive-khaki with soil patches, never
    // saturated neon green (pack §1/§4).
    const rng = mulberry32(303);
    const [c, ctx] = this.canvas();
    ctx.fillStyle = '#66713c';
    ctx.fillRect(0, 0, this.size, this.size);
    this.speckle(ctx, rng, 260, ['#71804a', '#5c6b35', '#8a8455', '#77683f', '#6d7a42'], 12, 56, 0.4);
    this.speckle(ctx, rng, 90, ['#7a6242', '#6b5638'], 8, 26, 0.35); // bare soil
    this.speckle(ctx, rng, 6500, ['#57663a', '#6e7d45', '#7d8a52', '#4c5a30'], 0.7, 2.4, 0.85);
    this.speckle(ctx, rng, 60, ['#6d5b3a', '#7a6a44'], 3, 10, 0.3);
    const rough = this.greyCanvas(rng, 240, 30);
    const bump = this.greyCanvas(rng, 128, 110);
    return this.finish(c, rough, bump, repeat);
  }

  /**
   * One 10 m x 12 m road segment: weathered asphalt, twin tire-wear
   * bands, dirt bleeding in at both edges, solid white edge lines and
   * a worn dashed centre line (drawn into the albedo, eroded with
   * asphalt speckle). Repeat along the street length by caller.
   */
  makeAsphaltRoad(): PbrSet {
    const rng = mulberry32(707);
    const S = this.size;
    const [c, ctx] = this.canvas();
    ctx.fillStyle = '#343438';
    ctx.fillRect(0, 0, S, S);
    this.speckle(ctx, rng, 5200, ['#2b2b2f', '#414147', '#4c4c52', '#26262a'], 0.6, 2.2, 0.85);
    this.speckle(ctx, rng, 24, ['#2e2e33', '#3f3f45'], 16, 52, 0.16); // patches
    // Tire wear: slightly darker polished bands in each lane.
    for (const [x0, x1] of [
      [S * 0.24, S * 0.4],
      [S * 0.6, S * 0.76],
    ]) {
      const grad = ctx.createLinearGradient(x0, 0, x1, 0);
      grad.addColorStop(0, 'rgba(18,18,20,0)');
      grad.addColorStop(0.5, 'rgba(18,18,20,0.22)');
      grad.addColorStop(1, 'rgba(18,18,20,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x0, 0, x1 - x0, S);
    }
    // Edge dirt ingrowth.
    for (const [x0, x1] of [
      [0, S * 0.09],
      [S * 0.91, S],
    ]) {
      const grad = ctx.createLinearGradient(x0, 0, x1, 0);
      grad.addColorStop(0, 'rgba(110,92,64,0.55)');
      grad.addColorStop(1, 'rgba(110,92,64,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x0, 0, x1 - x0, S);
    }
    this.cracks(ctx, rng, 8, '#1b1b1e');
    // Edge lines (solid) + worn centre dash.
    ctx.fillStyle = 'rgba(226,228,220,0.88)';
    ctx.fillRect(S * 0.042, 0, S * 0.014, S);
    ctx.fillRect(S * 0.944, 0, S * 0.014, S);
    ctx.fillRect(S * 0.486, S * 0.1, S * 0.028, S * 0.34);
    this.speckle(ctx, rng, 260, ['#343438', '#3a3a3f'], 0.8, 2.6, 0.5); // wear the paint
    const roughC = this.greyCanvas(rng, 222, 45);
    const rctx = roughC.getContext('2d');
    if (rctx) {
      rctx.fillStyle = 'rgb(185,185,185)';
      rctx.fillRect(S * 0.042, 0, S * 0.014, S);
      rctx.fillRect(S * 0.944, 0, S * 0.014, S);
      rctx.fillRect(S * 0.486, S * 0.1, S * 0.028, S * 0.34);
    }
    const bump = this.greyCanvas(rng, 128, 85);
    const set = this.finish(c, roughC, bump, 1);
    for (const t of [set.map, set.roughnessMap, set.bumpMap]) t.repeat.set(1, 25);
    return set;
  }

  /** Sidewalk slab: light concrete, transverse expansion joints, centre groove. */
  makeSidewalk(): PbrSet {
    const rng = mulberry32(808);
    const S = this.size;
    const [c, ctx] = this.canvas();
    ctx.fillStyle = '#a49e92';
    ctx.fillRect(0, 0, S, S);
    this.speckle(ctx, rng, 2600, ['#98938a', '#b0aa9e', '#8f8a7f'], 0.6, 2.2, 0.6);
    this.speckle(ctx, rng, 16, ['#8a857a'], 14, 40, 0.18);
    ctx.strokeStyle = '#6f6a60';
    ctx.lineWidth = 4;
    for (let y = 0; y <= S; y += S / 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(S, y);
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, S / 2);
    ctx.lineTo(S, S / 2);
    ctx.stroke();
    const rough = this.greyCanvas(rng, 230, 35);
    const bumpC = this.greyCanvas(rng, 135, 60);
    const bctx = bumpC.getContext('2d');
    if (bctx) {
      bctx.strokeStyle = '#2e2e2e';
      bctx.lineWidth = 5;
      for (let y = 0; y <= S; y += S / 4) {
        bctx.beginPath();
        bctx.moveTo(0, y);
        bctx.lineTo(S, y);
        bctx.stroke();
      }
    }
    const set = this.finish(c, rough, bumpC, 1);
    for (const t of [set.map, set.roughnessMap, set.bumpMap]) t.repeat.set(1, 60);
    return set;
  }

  /**
   * Leaf-cluster alpha texture for layered tree canopies (crossed
   * cards): hundreds of rotated leaf ellipses, denser in the middle,
   * transparent gaps at the edges. Use with alphaTest.
   */
  makeLeafTexture(): THREE.CanvasTexture {
    const rng = mulberry32(909);
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    ctx.clearRect(0, 0, 256, 256);
    const greens = ['#3d6028', '#4c7434', '#5d8740', '#2f4d20', '#6d9950', '#577d3a'];
    for (let i = 0; i < 520; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.6) * 118;
      const x = 128 + Math.cos(ang) * rad;
      const y = 128 + Math.sin(ang) * rad;
      const len = 9 + rng() * 17;
      const wid = len * 0.42;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rng() * Math.PI * 2);
      ctx.fillStyle = greens[Math.floor(rng() * greens.length)];
      ctx.globalAlpha = 0.82 + rng() * 0.18;
      ctx.beginPath();
      ctx.ellipse(0, 0, len / 2, wid / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  /**
   * Building facade PBR set: plaster (or brick) base, recessed glossy
   * windows with frames/sills/grime streaks, plus a Bengali shopfront
   * sign band and dark glass ground floor. One canvas
   * maps a whole facade face; caller generates 1 texture set per
   * floors/cols/sign combination and reuses it across similar blocks.
   */
  private readonly facadeCache = new Map<string, PbrSet>();

  /**
   * Cached facade sets: generation is expensive (canvas painting) and
   * each set is ~4 GPU textures, so the whole app shares at most 8
   * facade sets. Beyond the cap, the first cached set is reused —
   * building variety comes from geometry/tint, not unique textures.
   */
  cachedFacade(opts: {
    seed: number;
    base: string;
    floors: number;
    cols: number;
    signText: string;
    signColor: string;
    brick?: boolean;
  }): PbrSet {
    const key = `${opts.floors}|${opts.cols}|${opts.signText}|${opts.base}|${opts.brick ? 'b' : 'p'}`;
    const hit = this.facadeCache.get(key);
    if (hit) return hit;
    if (this.facadeCache.size >= 8) {
      return this.facadeCache.values().next().value as PbrSet;
    }
    const set = this.makeFacade(opts);
    this.facadeCache.set(key, set);
    return set;
  }

  makeFacade(opts: {
    seed: number;
    base: string;
    floors: number;
    cols: number;
    signText: string;
    signColor: string;
    brick?: boolean;
  }): PbrSet {
    const rng = mulberry32(opts.seed);
    const S = this.size;
    const [c, ctx] = this.canvas();
    const [rc, rctx] = this.canvas();
    const [bc, bctx] = this.canvas();
    const [ec, ectx] = this.canvas();
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, S, S);
    ctx.fillStyle = opts.base;
    ctx.fillRect(0, 0, S, S);
    rctx.fillStyle = 'rgb(205,205,205)';
    rctx.fillRect(0, 0, S, S);
    bctx.fillStyle = 'rgb(150,150,150)';
    bctx.fillRect(0, 0, S, S);

    if (opts.brick) {
      const bh = 26;
      const bw = 96;
      for (let y = 0, row = 0; y < S; y += bh, row++) {
        const off = row % 2 === 0 ? 0 : -bw / 2;
        for (let x = off; x < S; x += bw) {
          ctx.fillStyle = `rgba(0,0,0,${0.04 + rng() * 0.1})`;
          ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
          bctx.fillStyle = 'rgb(120,120,120)';
          bctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        }
      }
    } else {
      this.speckle(ctx, rng, 3200, ['rgba(0,0,0,0.16)', 'rgba(255,255,255,0.13)'], 0.6, 2.2, 0.5);
    }
    // Weather stains running down from the eaves.
    for (let i = 0; i < 22; i++) {
      const x = rng() * S;
      const len = 40 + rng() * 150;
      const grad = ctx.createLinearGradient(0, 0, 0, len);
      grad.addColorStop(0, 'rgba(40,36,30,0.28)');
      grad.addColorStop(1, 'rgba(40,36,30,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 3 + rng() * 9, len);
    }

    const groundTop = Math.round(S * 0.78);
    const upperH = groundTop;
    const rowH = upperH / Math.max(1, opts.floors);
    const colW = S / Math.max(1, opts.cols);
    for (let f = 0; f < opts.floors; f++) {
      const cy = f * rowH + rowH * 0.5;
      // Floor separator shadow line.
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, (f + 1) * rowH - 2, S, 3);
      for (let col = 0; col < opts.cols; col++) {
        const cx = col * colW + colW * 0.5;
        const ww = colW * 0.52;
        const wh = rowH * 0.56;
        const x0 = cx - ww / 2;
        const y0 = cy - wh / 2;
        // Frame + recess.
        ctx.fillStyle = '#ddd8cc';
        ctx.fillRect(x0 - 3, y0 - 3, ww + 6, wh + 6);
        bctx.fillStyle = 'rgb(185,185,185)';
        bctx.fillRect(x0 - 3, y0 - 3, ww + 6, wh + 6);
        const lit = rng() < 0.14;
        const glass = ctx.createLinearGradient(x0, y0, x0, y0 + wh);
        if (lit) {
          glass.addColorStop(0, '#8a6c3c');
          glass.addColorStop(1, '#5c4626');
        } else {
          glass.addColorStop(0, '#3d5a76');
          glass.addColorStop(0.45, '#1d2f44');
          glass.addColorStop(1, '#101b28');
        }
        ctx.fillStyle = glass;
        ctx.fillRect(x0, y0, ww, wh);
        if (lit) {
          ectx.fillStyle = '#ffb45e';
          ectx.fillRect(x0, y0, ww, wh);
        }
        // Sky reflection streak.
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.moveTo(x0 + ww * 0.12, y0 + wh);
        ctx.lineTo(x0 + ww * 0.42, y0);
        ctx.lineTo(x0 + ww * 0.6, y0);
        ctx.lineTo(x0 + ww * 0.3, y0 + wh);
        ctx.closePath();
        ctx.fill();
        // Centre mullion.
        ctx.fillStyle = 'rgba(210,205,195,0.9)';
        ctx.fillRect(cx - 1.5, y0, 3, wh);
        // Roughness: glossy glass; bump: recessed.
        rctx.fillStyle = 'rgb(58,58,58)';
        rctx.fillRect(x0, y0, ww, wh);
        bctx.fillStyle = 'rgb(72,72,72)';
        bctx.fillRect(x0, y0, ww, wh);
        // Sill shadow + grime drip below window.
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(x0 - 3, y0 + wh + 3, ww + 6, 4);
        const drip = ctx.createLinearGradient(0, y0 + wh + 6, 0, y0 + wh + 6 + rowH * 0.3);
        drip.addColorStop(0, 'rgba(35,32,28,0.32)');
        drip.addColorStop(1, 'rgba(35,32,28,0)');
        ctx.fillStyle = drip;
        ctx.fillRect(x0 + ww * 0.3, y0 + wh + 6, ww * 0.4, rowH * 0.3);
      }
    }

    // Ground floor: sign band + shopfront glass.
    ctx.fillStyle = opts.signColor;
    ctx.fillRect(0, groundTop, S, 36);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = 'bold 24px "Noto Sans Bengali", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.signText, S / 2, groundTop + 19);
    rctx.fillStyle = 'rgb(140,140,140)';
    rctx.fillRect(0, groundTop, S, 36);
    ectx.fillStyle = '#8a6a3a';
    ectx.fillRect(0, groundTop, S, 36);
    const shopY = groundTop + 36;
    const shopH = S - shopY;
    const segs = 3;
    for (let i = 0; i < segs; i++) {
      const x0 = (S / segs) * i + 6;
      const w = S / segs - 12;
      const g = ctx.createLinearGradient(0, shopY, 0, S);
      g.addColorStop(0, '#2c3e50');
      g.addColorStop(1, '#0e1620');
      ctx.fillStyle = g;
      ctx.fillRect(x0, shopY + 4, w, shopH - 8);
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      ctx.beginPath();
      ctx.moveTo(x0 + w * 0.15, S - 4);
      ctx.lineTo(x0 + w * 0.4, shopY + 4);
      ctx.lineTo(x0 + w * 0.55, shopY + 4);
      ctx.lineTo(x0 + w * 0.3, S - 4);
      ctx.closePath();
      ctx.fill();
      rctx.fillStyle = 'rgb(70,70,70)';
      rctx.fillRect(x0, shopY + 4, w, shopH - 8);
      ectx.fillStyle = 'rgba(255,190,110,0.55)';
      ectx.fillRect(x0, shopY + 4, w, shopH - 8);
      bctx.fillStyle = 'rgb(80,80,80)';
      bctx.fillRect(x0, shopY + 4, w, shopH - 8);
    }
    // Bottom splash grime.
    const boot = ctx.createLinearGradient(0, S - 26, 0, S);
    boot.addColorStop(0, 'rgba(30,26,22,0)');
    boot.addColorStop(1, 'rgba(30,26,22,0.4)');
    ctx.fillStyle = boot;
    ctx.fillRect(0, S - 26, S, 26);

    const set = this.finish(c, rc, bc, 1);
    set.emissiveMap = this.texture(ec, true, 1);
    return set;
  }

  /**
   * Tangent-space water normal map generated from layered value noise
   * (Sobel). Tileable by wrapping the noise lattice. Used twice with
   * opposite scroll directions for dual-flow river surface detail.
   */
  makeWaterNormalTexture(size = 256): THREE.CanvasTexture {
    const rng = mulberry32(1212);
    const grid = (n: number): Float32Array => {
      const g = new Float32Array(n * n);
      for (let i = 0; i < n * n; i++) g[i] = rng();
      return g;
    };
    const sample = (g: Float32Array, n: number, fx: number, fy: number): number => {
      const x0 = Math.floor(fx) % n;
      const y0 = Math.floor(fy) % n;
      const x1 = (x0 + 1) % n;
      const y1 = (y0 + 1) % n;
      const tx = fx - Math.floor(fx);
      const ty = fy - Math.floor(fy);
      const a = g[y0 * n + x0];
      const b = g[y0 * n + x1];
      const c2 = g[y1 * n + x0];
      const d = g[y1 * n + x1];
      return a + (b - a) * tx + (c2 - a) * ty + (a - b - c2 + d) * tx * ty;
    };
    const heights = new Float32Array(size * size);
    const waves: Array<[number, number]> = [
      [4, 1.0],
      [8, 0.55],
      [16, 0.3],
      [32, 0.16],
    ];
    const grids = waves.map(([n]) => grid(n));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let h = 0;
        waves.forEach(([n, amp], wi) => {
          h += sample(grids[wi], n, (x / size) * n, (y / size) * n) * amp;
        });
        heights[y * size + x] = h;
      }
    }
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    const img = ctx.createImageData(size, size);
    const strength = 2.2;
    const at = (x: number, y: number): number =>
      heights[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
        const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
        const inv = 1 / Math.hypot(dx, dy, 1);
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.round(((-dx * inv * 0.5 + 0.5) * 255));
        img.data[idx + 1] = Math.round(((-dy * inv * 0.5 + 0.5) * 255));
        img.data[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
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

  /** Wet mud / riverbank soil colour map for terrain splatting. */
  makeMudMap(): THREE.CanvasTexture {
    const rng = mulberry32(60606);
    const [c, ctx] = this.canvas();
    ctx.fillStyle = '#6d5b40';
    ctx.fillRect(0, 0, this.size, this.size);
    this.speckle(ctx, rng, 240, ['#7d6a4c', '#5e4e36', '#877556'], 10, 44, 0.4);
    this.speckle(ctx, rng, 4200, ['#54452f', '#7a6545', '#66553a'], 0.7, 2.6, 0.8);
    this.cracks(ctx, rng, 6, '#4a3d2a');
    const t = this.texture(c, true, 1);
    return t;
  }

  /** Exposed hillside rock colour map (stratified grey-brown) for splatting. */
  makeRockMap(): THREE.CanvasTexture {
    const rng = mulberry32(70707);
    const [c, ctx] = this.canvas();
    ctx.fillStyle = '#7e7a72';
    ctx.fillRect(0, 0, this.size, this.size);
    // Horizontal strata bands.
    for (let y = 0; y < this.size; y += 18 + Math.floor(rng() * 26)) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(60,56,50,0.18)' : 'rgba(150,144,134,0.16)';
      ctx.fillRect(0, y, this.size, 5 + rng() * 10);
    }
    this.speckle(ctx, rng, 3600, ['#6b675f', '#8d8880', '#5d5952', '#97928a'], 0.7, 2.8, 0.75);
    this.cracks(ctx, rng, 12, '#3d3a35');
    const t = this.texture(c, true, 1);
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
