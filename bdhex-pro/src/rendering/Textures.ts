import * as THREE from 'three';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function tex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function speckle(ctx: CanvasRenderingContext2D, rand: () => number, n: number, colors: string[], rMin: number, rMax: number, alpha: number, size: number): void {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.globalAlpha = alpha * (0.4 + rand() * 0.6);
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, rMin + rand() * (rMax - rMin), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function grassTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S);
  const rand = rng(11);
  ctx.fillStyle = '#66713c';
  ctx.fillRect(0, 0, S, S);
  speckle(ctx, rand, 220, ['#71804a', '#5c6b35', '#8a8455', '#77683f'], 8, 40, 0.4, S);
  speckle(ctx, rand, 3600, ['#57663a', '#6e7d45', '#7d8a52', '#4c5a30'], 0.6, 2, 0.85, S);
  speckle(ctx, rand, 40, ['#6d5b3a', '#7a6a44'], 2, 7, 0.3, S);
  return tex(c);
}

export function asphaltTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S);
  const rand = rng(22);
  ctx.fillStyle = '#333338';
  ctx.fillRect(0, 0, S, S);
  speckle(ctx, rand, 3000, ['#2b2b2f', '#414147', '#4c4c52', '#26262a'], 0.5, 1.8, 0.85, S);
  // Tire wear bands.
  for (const [x0, x1] of [[0.24, 0.4], [0.6, 0.76]]) {
    const g = ctx.createLinearGradient(x0 * S, 0, x1 * S, 0);
    g.addColorStop(0, 'rgba(16,16,18,0)');
    g.addColorStop(0.5, 'rgba(16,16,18,0.24)');
    g.addColorStop(1, 'rgba(16,16,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x0 * S, 0, (x1 - x0) * S, S);
  }
  // Edge dirt.
  for (const [x0, x1] of [[0, 0.09], [0.91, 1]]) {
    const g = ctx.createLinearGradient(x0 * S, 0, x1 * S, 0);
    g.addColorStop(0, 'rgba(110,92,64,0.5)');
    g.addColorStop(1, 'rgba(110,92,64,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x0 * S, 0, (x1 - x0) * S, S);
  }
  // Edge lines + worn centre dash (v axis = road length).
  ctx.fillStyle = 'rgba(228,230,222,0.9)';
  ctx.fillRect(0.045 * S, 0, 0.014 * S, S);
  ctx.fillRect(0.941 * S, 0, 0.014 * S, S);
  ctx.fillStyle = 'rgba(240,240,238,0.92)';
  ctx.fillRect(0.487 * S, 0.08 * S, 0.026 * S, 0.36 * S);
  speckle(ctx, rand, 160, ['#333338'], 0.7, 2, 0.5, S);
  return tex(c);
}

export function concreteTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = canvas(S);
  const rand = rng(33);
  ctx.fillStyle = '#a49e92';
  ctx.fillRect(0, 0, S, S);
  speckle(ctx, rand, 2200, ['#98938a', '#b0aa9e', '#8f8a7f'], 0.5, 1.8, 0.6, S);
  ctx.strokeStyle = '#6f6a60';
  ctx.lineWidth = 3;
  for (let y = 0; y <= S; y += S / 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }
  return tex(c);
}

export interface FacadeSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

const SIGNS = ['চায়ের দোকান', 'মোবাইল রিপেয়ার', 'ওষুধের দোকান', 'হোটেল ও রেস্টুরেন্ট', 'বেকারি', 'বস্ত্রালয়'];

export function facadeTexture(variant: 'plaster' | 'brick' | 'rose', signIdx: number): FacadeSet {
  const S = 512;
  const [c, ctx] = canvas(S);
  const [ec, ectx] = canvas(S);
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, S, S);
  const rand = rng(100 + signIdx * 17 + variant.length);
  const base = variant === 'brick' ? '#9a5a44' : variant === 'rose' ? '#c4a189' : '#cfc0a4';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, S, S);
  if (variant === 'brick') {
    const bh = 24;
    const bw = 92;
    for (let y = 0, row = 0; y < S; y += bh, row++) {
      const off = row % 2 === 0 ? 0 : -bw / 2;
      for (let x = off; x < S; x += bw) {
        ctx.fillStyle = `rgba(0,0,0,${0.05 + rand() * 0.12})`;
        ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      }
    }
  } else {
    speckle(ctx, rand, 2600, ['rgba(0,0,0,0.14)', 'rgba(255,255,255,0.11)'], 0.5, 1.8, 0.5, S);
  }
  // Rain/grime streaks.
  for (let i = 0; i < 16; i++) {
    const x = rand() * S;
    const len = 50 + rand() * 170;
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(40,36,30,0.26)');
    g.addColorStop(1, 'rgba(40,36,30,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 3 + rand() * 8, len);
  }
  const groundTop = Math.round(S * 0.8);
  const floors = 5;
  const cols = 4;
  const rowH = groundTop / floors;
  const colW = S / cols;
  for (let f = 0; f < floors; f++) {
    const cy = f * rowH + rowH * 0.52;
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, (f + 1) * rowH - 2, S, 3);
    for (let col = 0; col < cols; col++) {
      if (f === 0 && col === 3) continue; // occasional missing window rhythm
      const cx = col * colW + colW * 0.5;
      const ww = colW * 0.52;
      const wh = rowH * 0.58;
      const x0 = cx - ww / 2;
      const y0 = cy - wh / 2;
      ctx.fillStyle = '#ddd8cc';
      ctx.fillRect(x0 - 3, y0 - 3, ww + 6, wh + 6);
      const lit = rand() < 0.16;
      const g = ctx.createLinearGradient(x0, y0, x0, y0 + wh);
      if (lit) {
        g.addColorStop(0, '#9a7a44');
        g.addColorStop(1, '#5c4626');
      } else {
        g.addColorStop(0, '#46647f');
        g.addColorStop(0.5, '#1d2f44');
        g.addColorStop(1, '#101b28');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, ww, wh);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.moveTo(x0 + ww * 0.14, y0 + wh);
      ctx.lineTo(x0 + ww * 0.44, y0);
      ctx.lineTo(x0 + ww * 0.62, y0);
      ctx.lineTo(x0 + ww * 0.32, y0 + wh);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(210,205,195,0.9)';
      ctx.fillRect(cx - 1.5, y0, 3, wh);
      if (lit) {
        ectx.fillStyle = '#ffb45e';
        ectx.fillRect(x0, y0, ww, wh);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x0 - 3, y0 + wh + 3, ww + 6, 4);
    }
  }
  // Shopfront band.
  const signColors = ['#0d7377', '#144d8f', '#1e7a46', '#8f2d23', '#7a4a12', '#932b6e'];
  ctx.fillStyle = signColors[signIdx % signColors.length];
  ctx.fillRect(0, groundTop, S, 34);
  ectx.fillStyle = '#7a5c30';
  ectx.fillRect(0, groundTop, S, 34);
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.font = 'bold 23px "Noto Sans Bengali", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(SIGNS[signIdx % SIGNS.length], S / 2, groundTop + 18);
  const shopY = groundTop + 34;
  const shopH = S - shopY;
  for (let i = 0; i < 3; i++) {
    const x0 = (S / 3) * i + 6;
    const w = S / 3 - 12;
    const g = ctx.createLinearGradient(0, shopY, 0, S);
    g.addColorStop(0, '#2c3e50');
    g.addColorStop(1, '#0e1620');
    ctx.fillStyle = g;
    ctx.fillRect(x0, shopY + 4, w, shopH - 8);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(x0 + w * 0.16, S - 4);
    ctx.lineTo(x0 + w * 0.4, shopY + 4);
    ctx.lineTo(x0 + w * 0.56, shopY + 4);
    ctx.lineTo(x0 + w * 0.32, S - 4);
    ctx.closePath();
    ctx.fill();
    ectx.fillStyle = 'rgba(255,190,110,0.5)';
    ectx.fillRect(x0, shopY + 4, w, shopH - 8);
  }
  const boot = ctx.createLinearGradient(0, S - 24, 0, S);
  boot.addColorStop(0, 'rgba(30,26,22,0)');
  boot.addColorStop(1, 'rgba(30,26,22,0.38)');
  ctx.fillStyle = boot;
  ctx.fillRect(0, S - 24, S, 24);
  return { map: tex(c), emissiveMap: tex(ec) };
}

export function leafTexture(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const rand = rng(44);
  ctx.clearRect(0, 0, S, S);
  const greens = ['#3d6028', '#4c7434', '#5d8740', '#2f4d20', '#6d9950', '#577d3a'];
  for (let i = 0; i < 620; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.55) * 120;
    ctx.save();
    ctx.translate(S / 2 + Math.cos(ang) * rad, S / 2 + Math.sin(ang) * rad);
    ctx.rotate(rand() * Math.PI * 2);
    ctx.fillStyle = greens[Math.floor(rand() * greens.length)];
    ctx.globalAlpha = 0.85 + rand() * 0.15;
    const len = 10 + rand() * 18;
    ctx.beginPath();
    ctx.ellipse(0, 0, len / 2, len * 0.21, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function softDiscTexture(inner = 'rgba(0,0,0,0.55)'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, inner);
  g.addColorStop(0.55, inner.replace('0.55', '0.32'));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
