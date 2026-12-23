import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Quality } from '../types';

export interface Settings {
  quality: Quality;
  shadows: boolean;
  particles: boolean;
  bloom: boolean;
  cameraMotion: boolean;
  cameraShake: boolean;
  cinematics: boolean;
  /** 0.5 – 2 */
  animationSpeed: number;
  reducedMotion: boolean;
  /** Animaciones mínimas: prioriza la partida. */
  competitive: boolean;
  musicVolume: number;
  sfxVolume: number;
  /** Girar el tablero tras cada jugada en multijugador local. */
  autoRotate: boolean;
  showThreats: boolean;
}

export interface QualityPreset {
  dpr: number;
  shadowMap: number;
  particleScale: number;
  dof: boolean;
  msaa: number;
  envResolution: number;
  dust: number;
}

export const QUALITY: Record<Quality, QualityPreset> = {
  baja: { dpr: 1, shadowMap: 512, particleScale: 0.35, dof: false, msaa: 0, envResolution: 64, dust: 120 },
  media: { dpr: 1.5, shadowMap: 1024, particleScale: 0.7, dof: false, msaa: 0, envResolution: 128, dust: 260 },
  alta: { dpr: 2, shadowMap: 2048, particleScale: 1, dof: true, msaa: 4, envResolution: 256, dust: 420 },
  ultra: { dpr: 2.5, shadowMap: 4096, particleScale: 1.5, dof: true, msaa: 8, envResolution: 256, dust: 700 },
};

const prefersReduced =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
const coarse =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(pointer: coarse)').matches
    : false;

export const DEFAULT_SETTINGS: Settings = {
  quality: coarse ? 'media' : 'alta',
  shadows: true,
  particles: true,
  bloom: true,
  cameraMotion: true,
  cameraShake: true,
  cinematics: true,
  animationSpeed: 1,
  reducedMotion: prefersReduced,
  competitive: false,
  musicVolume: 0.35,
  sfxVolume: 0.7,
  autoRotate: false,
  showThreats: false,
};

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
  reset: () => void;
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    { name: 'chess-legends:ajustes', version: 1 },
  ),
);

/** Lectura sin suscripción, para la capa de animación. */
export const settings = () => useSettings.getState();

/** ¿Hay que reducir todo a movimientos simples? */
export const minimalMotion = () => {
  const s = settings();
  return s.competitive || s.reducedMotion;
};
