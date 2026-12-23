import type { Square } from '../types';

export const FILES = 'abcdefgh';

/** Tamaño de casilla en unidades de mundo. Las blancas quedan en +Z. */
export const SQUARE_SIZE = 1;

export function squareToXZ(square: Square): { x: number; z: number } {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]) - 1;
  return { x: file - 3.5, z: 3.5 - rank };
}

export function xzToSquare(x: number, z: number): Square | null {
  const file = Math.floor(x + 4);
  const rank = Math.floor(4 - z);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return FILES[file] + (rank + 1);
}

export function isLightSquare(square: Square): boolean {
  return (FILES.indexOf(square[0]) + Number(square[1])) % 2 === 0;
}

export function allSquares(): Square[] {
  const out: Square[] = [];
  for (let r = 1; r <= 8; r++) for (const f of FILES) out.push(f + r);
  return out;
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
