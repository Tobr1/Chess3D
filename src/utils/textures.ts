import * as THREE from 'three';

/** Texturas procedurales generadas en canvas. En entornos sin DOM (pruebas) devuelven null. */
const hasDom = typeof document !== 'undefined';

function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, seed = 1, octaves = 4): number {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

type RGB = [number, number, number];

export interface MarbleOptions {
  size?: number;
  base: RGB;
  vein: RGB;
  /** Segundo tono para manchas amplias. */
  tint?: RGB;
  scale?: number;
  veinAmount?: number;
  veinSharpness?: number;
  grain?: number;
  seed?: number;
}

function finish(canvas: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function marbleTexture(o: MarbleOptions): THREE.CanvasTexture | null {
  if (!hasDom) return null;
  const size = o.size ?? 256;
  const scale = o.scale ?? 3;
  const seed = o.seed ?? 1;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const tint = o.tint ?? o.base;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * scale;
      const v = (y / size) * scale;
      // Vetas: bandas diagonales deformadas por ruido, más una red fina de fisuras.
      const n = fbm(u * 0.8, v * 0.8, seed, 5);
      const warp = fbm(u * 2.4 + 9.3, v * 2.4 + 2.1, seed + 40, 3);
      const band = Math.abs(Math.sin((u * 0.55 + v * 0.95 + n * 2.3 + warp * 0.35) * Math.PI));
      const main = Math.pow(1 - band, o.veinSharpness ?? 9);
      const ridge = 1 - Math.abs(2 * fbm(u * 1.7 + 31, v * 1.7 + 17, seed + 120, 4) - 1);
      const fine = Math.pow(ridge, 26) * 0.45;
      const vein = Math.min(1, main * (0.55 + warp * 0.9) + fine) * (o.veinAmount ?? 0.6);
      const blotch = fbm(u * 0.6 + 4, v * 0.6 + 7, seed + 80, 3);
      const g = (hash(x, y, seed + 3) - 0.5) * (o.grain ?? 0.03) * 255;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const b = o.base[c] + (tint[c] - o.base[c]) * blotch;
        img.data[i + c] = Math.max(0, Math.min(255, b + (o.vein[c] - b) * vein + g));
      }
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(canvas);
}

/** Textura de roca rugosa en escala de grises (para bump). */
export function rockBumpTexture(size = 256, seed = 5): THREE.CanvasTexture | null {
  if (!hasDom) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm((x / size) * 8, (y / size) * 8, seed, 5);
      const r = 1 - Math.abs(fbm((x / size) * 4, (y / size) * 4, seed + 9, 4) - 0.5) * 2;
      const v = Math.max(0, Math.min(255, (n * 0.6 + r * 0.4) * 255));
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(canvas, false);
}

/** Dibuja en un canvas y lo devuelve como textura (transparente). */
export function drawTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture | null {
  if (!hasDom) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Disco suave para partículas y halos. */
export function glowTexture(size = 64): THREE.CanvasTexture | null {
  return drawTexture(size, size, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });
}

/** Círculo mágico con runas, para la captura de la reina y la promoción. */
export function magicCircleTexture(size = 512): THREE.CanvasTexture | null {
  return drawTexture(size, size, (ctx, w) => {
    const c = w / 2;
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    ctx.lineCap = 'round';
    const ring = (r: number, lw: number) => {
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    };
    ring(c * 0.95, 5);
    ring(c * 0.88, 2);
    ring(c * 0.66, 3);
    ring(c * 0.3, 2);
    // Estrella de ocho puntas
    for (let k = 0; k < 2; k++) {
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const a = (i / 4) * Math.PI * 2 + (k * Math.PI) / 4;
        const x = c + Math.cos(a) * c * 0.66;
        const y = c + Math.sin(a) * c * 0.66;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Runas entre los anillos
    const runes = 24;
    for (let i = 0; i < runes; i++) {
      const a = (i / runes) * Math.PI * 2;
      ctx.save();
      ctx.translate(c + Math.cos(a) * c * 0.77, c + Math.sin(a) * c * 0.77);
      ctx.rotate(a + Math.PI / 2);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const s = c * 0.05;
      const kind = (i * 7) % 5;
      ctx.moveTo(0, -s);
      ctx.lineTo(0, s);
      if (kind === 0) { ctx.moveTo(-s * 0.6, -s * 0.2); ctx.lineTo(s * 0.6, -s * 0.8); }
      if (kind === 1) { ctx.moveTo(0, -s); ctx.lineTo(s * 0.7, -s * 0.3); ctx.lineTo(0, s * 0.2); }
      if (kind === 2) { ctx.moveTo(-s * 0.6, s); ctx.lineTo(0, 0); ctx.lineTo(s * 0.6, s); }
      if (kind === 3) { ctx.moveTo(-s * 0.6, -s * 0.5); ctx.lineTo(s * 0.6, s * 0.5); ctx.moveTo(s * 0.6, -s * 0.5); ctx.lineTo(-s * 0.6, s * 0.5); }
      if (kind === 4) { ctx.moveTo(0, -s); ctx.lineTo(s * 0.6, 0); ctx.moveTo(0, 0); ctx.lineTo(s * 0.6, s); }
      ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * c * 0.48, c + Math.sin(a) * c * 0.48, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Grietas radiales para el impacto de la torre. */
export function cracksTexture(size = 256): THREE.CanvasTexture | null {
  return drawTexture(size, size, (ctx, w) => {
    const c = w / 2;
    ctx.strokeStyle = '#fff';
    ctx.lineCap = 'round';
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 9; i++) {
      let a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
      let x = c;
      let y = c;
      let lw = 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        a += (rnd() - 0.5) * 0.9;
        const len = c * (0.1 + rnd() * 0.12);
        x += Math.cos(a) * len;
        y += Math.sin(a) * len;
        ctx.lineWidth = lw;
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y);
        lw *= 0.72;
        if (rnd() > 0.6) {
          const b = a + (rnd() > 0.5 ? 0.8 : -0.8);
          ctx.lineWidth = lw * 0.7;
          ctx.lineTo(x + Math.cos(b) * len * 0.8, y + Math.sin(b) * len * 0.8);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x, y);
        }
      }
    }
  });
}
