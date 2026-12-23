import * as THREE from 'three';
import type { Color } from '../types';
import { marbleTexture } from '../utils/textures';

export const PALETTE = {
  obsidian: 0x090b10,
  night: 0x101827,
  gold: 0xd4af67,
  ivory: 0xf0e6d2,
  energy: 0x38bdf8,
  crimson: 0xdc2626,
};

export const ENERGY: Record<Color, number> = { w: PALETTE.energy, b: PALETTE.crimson };

export interface PieceMaterials {
  body: THREE.MeshPhysicalMaterial;
  trim: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
}

export const GLOW_INTENSITY: Record<Color, number> = { w: 2.0, b: 2.8 };

let cache: Record<Color, PieceMaterials> | null = null;

/** Materiales compartidos por todas las piezas de un bando. */
export function pieceMaterials(color: Color): PieceMaterials {
  if (!cache) {
    const whiteMap = marbleTexture({
      base: [244, 236, 220],
      tint: [232, 222, 202],
      vein: [150, 138, 120],
      scale: 2.2,
      veinAmount: 0.55,
      veinSharpness: 14,
      seed: 3,
    });
    const blackMap = marbleTexture({
      base: [20, 20, 28],
      tint: [34, 28, 40],
      vein: [92, 70, 96],
      scale: 2.6,
      veinAmount: 0.5,
      veinSharpness: 18,
      seed: 11,
    });
    cache = {
      w: {
        body: new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: whiteMap,
          roughness: 0.3,
          metalness: 0,
          clearcoat: 0.65,
          clearcoatRoughness: 0.22,
          envMapIntensity: 0.9,
          emissive: 0x2a2114,
          emissiveIntensity: 0.25,
        }),
        trim: new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 1, roughness: 0.26, envMapIntensity: 2.2, emissive: 0x4a3410, emissiveIntensity: 0.55 }),
        glow: new THREE.MeshStandardMaterial({
          color: 0x000000,
          emissive: ENERGY.w,
          emissiveIntensity: GLOW_INTENSITY.w,
          toneMapped: false,
        }),
      },
      b: {
        body: new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: blackMap,
          roughness: 0.14,
          metalness: 0.45,
          clearcoat: 1,
          clearcoatRoughness: 0.08,
          envMapIntensity: 2.4,
        }),
        trim: new THREE.MeshStandardMaterial({ color: 0x8c7a80, metalness: 1, roughness: 0.3, envMapIntensity: 2.4, emissive: 0x2a0a0c, emissiveIntensity: 0.6 }),
        glow: new THREE.MeshStandardMaterial({
          color: 0x000000,
          emissive: ENERGY.b,
          emissiveIntensity: GLOW_INTENSITY.b,
          toneMapped: false,
        }),
      },
    };
    if (!whiteMap) cache.w.body.color.set(PALETTE.ivory);
    if (!blackMap) cache.b.body.color.set(0x15151c);
  }
  return cache[color];
}

/** Restablece la energía de ambos bandos (tras tablas o jaque mate). */
export function resetGlow(): void {
  for (const c of ['w', 'b'] as Color[]) {
    const m = pieceMaterials(c).glow;
    m.emissive.set(ENERGY[c]);
    m.emissiveIntensity = GLOW_INTENSITY[c];
  }
}
