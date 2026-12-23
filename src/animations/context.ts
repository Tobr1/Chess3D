import gsap from 'gsap';
import type { DebrisSystem } from '../effects/Debris';
import * as THREE from 'three';
import type { AudioManager } from '../audio/AudioManager';
import type { FxKit } from '../effects/FxKit';
import type { ParticleManager } from '../effects/ParticleManager';
import type { ShardPool } from '../effects/ShardPool';
import { ENERGY } from '../pieces/materials';
import { PieceFactory, type PieceObject } from '../pieces/PieceFactory';
import type { BoardModel } from '../scenes/BoardModel';
import type { BoardRenderer } from '../scenes/BoardRenderer';
import type { Color, Square } from '../types';
import { squareToXZ } from '../utils/squares';
import type { CameraController } from './CameraController';

export type V3 = THREE.Vector3;
export type TL = gsap.core.Timeline;

/** Estado ambiental compartido con la escena (luces, polvo). */
export const sceneFx = {
  /** 0 = normal, 1 = escenario oscurecido (jaque mate) */
  dim: 0,
  /** 0 = normal, 1 = iluminación neutra (tablas) */
  neutral: 0,
  dustSpeed: 1,
};

export interface AnimContext {
  board: BoardRenderer;
  model: BoardModel;
  particles: ParticleManager;
  shards: ShardPool;
  fx: FxKit;
  camera: CameraController;
  audio: AudioManager;
  debris: DebrisSystem;
  /** Escala de tiempo de partículas y fragmentos (cámara lenta). */
  time: { scale: number };
  /** Línea de tiempo raíz en reproducción (la que controla el ritmo global). */
  root: TL | null;
  /** Opciones resueltas para la animación en curso */
  cinematic: boolean;
  shake: boolean;
  cameraMotion: boolean;
  speed: number;
  fast: boolean;
}

export const BODY_COLOR: Record<Color, number> = { w: 0xe6dcc6, b: 0x1c1b24 };
export const TRIM_COLOR: Record<Color, number> = { w: 0xd4af67, b: 0x6d6068 };
export const DUST_COLOR = 0x9a9488;

export function at(square: Square, y = 0): V3 {
  const { x, z } = squareToXZ(square);
  return new THREE.Vector3(x, y, z);
}

/** Dirección horizontal normalizada de `a` hacia `b`. */
export function heading(a: V3, b: V3): V3 {
  const d = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
  return d.lengthSq() > 0 ? d.normalize() : d.set(0, 0, -1);
}

const _axis = new THREE.Vector3();
const _yaw = new THREE.Quaternion();
const _tilt = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

/** Inclina la pieza `angle` radianes hacia la dirección (dx, dz), conservando su orientación. */
export function setTilt(piece: PieceObject, dx: number, dz: number, angle: number): void {
  _yaw.setFromAxisAngle(UP, PieceFactory.baseYaw(piece));
  _axis.set(dz, 0, -dx);
  if (_axis.lengthSq() === 0) _axis.set(1, 0, 0);
  _tilt.setFromAxisAngle(_axis.normalize(), angle);
  piece.quaternion.copy(_tilt).multiply(_yaw);
}

/** Añade al timeline una inclinación animada. */
export function tilt(tl: TL, piece: PieceObject, dir: V3, from: number, to: number, duration: number, ease: string, position: number | string): void {
  const state = { a: from };
  tl.to(state, { a: to, duration, ease, onUpdate: () => setTilt(piece, dir.x, dir.z, state.a) }, position);
}

export function focus(ctx: AnimContext, point: { x: number; y: number; z: number }, opts?: Parameters<CameraController['focus']>[1]): void {
  if (ctx.cinematic && ctx.cameraMotion && !ctx.fast) ctx.camera.focus(point, opts);
}

/**
 * Giro de cámara (respecto de la vista del jugador) que encuadra de costado una acción en
 * dirección `dir`: atacante y víctima quedan uno al lado del otro y no uno detrás del otro.
 */
export function sideOrbit(ctx: AnimContext, dir: V3, amount = 1): number {
  const pose = ctx.camera.currentPose();
  if (!pose) return 0.8 * amount;
  const base = Math.atan2(pose.position.x - pose.target.x, pose.position.z - pose.target.z);
  const d = Math.atan2(dir.x, dir.z);
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const a = wrap(d + Math.PI / 2 - base);
  const b = wrap(d - Math.PI / 2 - base);
  return (Math.abs(a) < Math.abs(b) ? a : b) * amount;
}

export function unfocus(ctx: AnimContext, duration = 0.6): void {
  if (ctx.camera.isFocused()) ctx.camera.restore(ctx.fast ? 0.15 : duration);
}

export function shake(ctx: AnimContext, power: number, duration: number): void {
  if (ctx.shake) ctx.camera.shake(power, duration);
}

/** Cámara lenta: frena el timeline y las partículas durante `hold` segundos reales. */
export function slowmo(ctx: AnimContext, tl: TL, position: number | string, hold: number, factor = 0.25): void {
  tl.call(
    () => {
      // Siempre se frena la línea raíz: cambiar el ritmo de una línea anidada altera
      // la duración de su contenedora y puede dejarla sin emitir onComplete.
      const root = ctx.root;
      if (ctx.fast || !ctx.cinematic || !root) return;
      ctx.time.scale = factor;
      root.timeScale(ctx.speed * factor);
      gsap.delayedCall(hold, () => {
        ctx.time.scale = 1;
        if (!ctx.fast && ctx.root === root) root.timeScale(ctx.speed);
      });
    },
    [],
    position,
  );
}

export interface ShatterOptions {
  power?: number;
  push?: { x: number; y: number; z: number };
  /** Cantidad de grava fina además de los trozos grandes. */
  count?: number;
  sound?: boolean;
  /** Punto del golpe (por defecto, el lado opuesto al empuje). */
  at?: { x: number; y: number; z: number };
}

/**
 * Hace pedazos una pieza: se parte en trozos de su propia forma que salen despedidos y
 * rebotan como escombro, más grava, polvo de piedra y chispas de su energía.
 */
export function shatterPiece(ctx: AnimContext, victim: PieceObject, opts: ShatterOptions = {}): void {
  const c = victim.userData.color;
  const p = victim.position;
  const h = victim.userData.height;
  const power = opts.power ?? 2.4;
  ctx.debris.shatter(victim, { power: power * 1.15, push: opts.push, at: opts.at });
  victim.visible = false;
  const gravel = Math.round((opts.count ?? 28) * 0.8);
  ctx.shards.burst(p, h, victim.userData.radius, BODY_COLOR[c], gravel, power * 1.3, opts.push);
  ctx.shards.burst(p, h, victim.userData.radius, TRIM_COLOR[c], Math.round(gravel / 4), power * 1.2, opts.push);
  const mid = { x: p.x, y: p.y + h * 0.5, z: p.z };
  ctx.particles.emit({ position: mid, count: 60, color: ENERGY[c], color2: 0xffffff, speed: [0.8, 5], life: [0.3, 0.9], size: [0.05, 0.15], gravity: 2.5, radius: 0.15 });
  // Nube de polvo de piedra que se abre y queda flotando.
  ctx.particles.emit({ position: mid, count: 46, color: DUST_COLOR, speed: [0.4, 2.4], life: [0.9, 2.0], size: [0.25, 0.6], gravity: -0.15, drag: 2.6, radius: 0.3 });
  ctx.particles.emit({ position: { x: p.x, y: 0.08, z: p.z }, count: 30, color: DUST_COLOR, ring: 0.35, speed: [0.8, 2.6], spread: 0.15, life: [0.6, 1.4], size: [0.2, 0.45], drag: 2.8 });
  if (opts.sound !== false) {
    ctx.audio.play('crush', { volume: 0.95, rate: 0.9 + Math.random() * 0.2 });
    ctx.audio.play('shatter', { volume: 0.5 });
  }
}

/**
 * Golpe seco: la acción se congela un instante en el momento del impacto para que se
 * sienta el peso del golpe (respeta el modo rápido y las cinemáticas desactivadas).
 */
export function hitStop(ctx: AnimContext, tl: TL, position: number | string, hold = 0.09): void {
  tl.call(
    () => {
      const root = ctx.root;
      if (ctx.fast || !ctx.cinematic || !root) return;
      // El ritmo se calcula siempre desde la velocidad de base (con la cámara lenta vigente)
      // y nunca desde el actual: si dos golpes se solapan, el segundo tomaría como normal
      // un ritmo ya congelado y la secuencia no terminaría nunca.
      const pace = () => ctx.speed * ctx.time.scale;
      root.timeScale(pace() * 0.04);
      gsap.delayedCall(hold, () => {
        if (!ctx.fast && ctx.root === root) root.timeScale(pace());
      });
    },
    [],
    position,
  );
}

/** Desintegra una pieza en partículas luminosas (sin fragmentos). */
export function dissolvePiece(ctx: AnimContext, tl: TL, victim: PieceObject, position: number | string, duration = 0.6): void {
  const c = victim.userData.color;
  tl.call(() => ctx.audio.play('dissolve'), [], position);
  tl.to(
    victim.scale,
    {
      x: 0.02,
      y: 0.02,
      z: 0.02,
      duration,
      ease: 'power2.in',
      onUpdate: () => {
        const p = victim.position;
        ctx.particles.emit({
          position: { x: p.x, y: p.y + victim.userData.height * 0.5 * victim.scale.y, z: p.z },
          count: 5,
          color: ENERGY[c],
          color2: BODY_COLOR[c],
          speed: [0.2, 1.4],
          direction: { x: 0, y: 1, z: 0 },
          spread: 0.9,
          life: [0.4, 1.1],
          size: [0.05, 0.13],
          gravity: -1.2,
          radius: 0.2 * victim.scale.y + 0.05,
        });
      },
    },
    position,
  );
  tl.call(() => void (victim.visible = false));
}

/** Polvo al aterrizar. */
export function landDust(ctx: AnimContext, p: { x: number; y: number; z: number }, amount = 14, radius = 0.25): void {
  ctx.particles.emit({ position: { x: p.x, y: 0.05, z: p.z }, count: amount, color: DUST_COLOR, ring: radius, speed: [0.4, 1.4], spread: 0.25, life: [0.3, 0.8], size: [0.12, 0.3], drag: 3 });
}
