import gsap from 'gsap';
import * as THREE from 'three';
import { ENERGY, GLOW_INTENSITY, pieceMaterials } from '../../pieces/materials';
import type { Color, Square } from '../../types';
import { at, focus, sceneFx, setTilt, unfocus, type AnimContext, type TL } from '../context';

/** Jaque: aviso sonoro y un pulso rojo bajo el rey amenazado. */
export function checkAlert(ctx: AnimContext, kingSquare: Square): TL {
  const tl = gsap.timeline();
  const p = at(kingSquare);
  tl.call(() => {
    ctx.audio.play('check');
    ctx.fx.shockwave(p, 0xff2b2b, 1.5, 0.8);
    ctx.fx.flash({ x: p.x, y: 0.4, z: p.z }, 0xff2020, 9, 0.9);
    ctx.particles.emit({ position: { x: p.x, y: 0.08, z: p.z }, count: 34, color: 0xff3030, color2: 0xff9a7a, ring: 0.42, direction: { x: 0, y: 1, z: 0 }, spread: 0.1, speed: [0.5, 1.8], life: [0.4, 1], size: [0.04, 0.1], gravity: -1.5 });
  }, [], 0);
  tl.to({}, { duration: 0.25 });
  return tl;
}

/** Derriba simbólicamente a un rey apagando antes su energía. */
function toppleKing(ctx: AnimContext, tl: TL, square: Square, start: number, slow: boolean): void {
  const king = ctx.board.get(square);
  if (!king) return;
  const color = king.userData.color;
  const fall = new THREE.Vector3(0.75, 0, color === 'w' ? 0.5 : -0.5).normalize();
  const glow = pieceMaterials(color).glow.clone();
  const state = { a: 0 };
  const fade = slow ? 1.3 : 0.5;
  tl.call(() => void (king.userData.glow.material = glow), [], start);
  // Parpadeo y apagado de la energía
  tl.to(glow, { emissiveIntensity: GLOW_INTENSITY[color] * 1.8, duration: 0.12, yoyo: true, repeat: 3 }, start);
  tl.to(glow, { emissiveIntensity: 0, duration: fade, ease: 'power2.in' }, start + 0.48);
  tl.to(
    {},
    {
      duration: fade,
      onUpdate: () => ctx.particles.emit({ position: { x: king.position.x, y: 0.2 + Math.random() * 1.2, z: king.position.z }, count: 1, color: ENERGY[color], speed: [0.1, 0.5], direction: { x: 0, y: 1, z: 0 }, spread: 0.5, life: [0.6, 1.3], size: [0.04, 0.1], gravity: -0.6, radius: 0.2 }),
    },
    start + 0.4,
  );
  // Caída
  const t = start + 0.48 + fade * 0.7;
  tl.to(state, { a: 0.14, duration: 0.5, ease: 'power1.inOut', onUpdate: () => setTilt(king, fall.x, fall.z, state.a) }, t);
  tl.to(state, { a: Math.PI / 2 - 0.2, duration: 0.6, ease: 'bounce.out', onUpdate: () => setTilt(king, fall.x, fall.z, state.a) }, t + 0.5);
  tl.to(king.position, { y: 0.2, duration: 0.6, ease: 'bounce.out' }, t + 0.5);
  tl.call(() => {
    ctx.audio.play('impact', { volume: 0.8 });
    ctx.camera.shake(ctx.shake ? 0.08 : 0, 0.25);
    ctx.particles.emit({ position: { x: king.position.x + fall.x * 0.7, y: 0.05, z: king.position.z + fall.z * 0.7 }, count: 22, color: 0x9a9488, speed: [0.3, 1.4], life: [0.4, 1], size: [0.14, 0.34], drag: 3, radius: 0.3 });
  }, [], t + 0.72);
}

/**
 * Jaque mate: secuencia cinematográfica que ocurre DESPUÉS de confirmar el mate en el motor.
 * No modifica la posición reglamentaria: sólo la representación.
 */
export function checkmate(ctx: AnimContext, loser: Color, kingSquare: Square, fanfare: 'victory' | 'defeat' = 'victory'): TL {
  const tl = gsap.timeline();
  const p = at(kingSquare);
  const winner: Color = loser === 'w' ? 'b' : 'w';
  const winGlow = pieceMaterials(winner).glow;
  // 1–2. Oscurecer el escenario y frenar las partículas ambientales
  tl.call(() => ctx.audio.duck(0.25, 800), [], 0);
  tl.to(sceneFx, { dim: 1, dustSpeed: 0.12, duration: 1.1, ease: 'power2.out' }, 0);
  // 3. Acercar la cámara al rey derrotado
  tl.call(() => focus(ctx, { x: p.x, y: 0.7, z: p.z }, { distance: 5.4, height: 1.12, duration: 1.5, orbit: 0.45 }), [], 0.1);
  // 4–5. Apagar su energía y derribarlo
  toppleKing(ctx, tl, kingSquare, 0.9, true);
  // 6. Iluminar las piezas del ganador
  const lit = 3.6;
  tl.call(() => {
    ctx.audio.play(fanfare);
    ctx.fx.flash({ x: 0, y: 2.5, z: 0 }, ENERGY[winner], 30, 1.6);
    for (const piece of ctx.board.byColor(winner)) {
      ctx.particles.emit({ position: { x: piece.position.x, y: 0.1, z: piece.position.z }, count: 12, color: ENERGY[winner], color2: 0xffffff, direction: { x: 0, y: 1, z: 0 }, spread: 0.15, speed: [0.6, 2.4], life: [0.6, 1.4], size: [0.04, 0.11], gravity: -1, radius: 0.2 });
    }
  }, [], lit);
  tl.to(winGlow, { emissiveIntensity: GLOW_INTENSITY[winner] * 2.6, duration: 0.5, ease: 'power2.out' }, lit);
  tl.to(winGlow, { emissiveIntensity: GLOW_INTENSITY[winner] * 1.5, duration: 0.9, ease: 'sine.inOut' }, lit + 0.5);
  tl.to(sceneFx, { dim: 0.45, dustSpeed: 0.5, duration: 1.2 }, lit);
  tl.call(() => {
    unfocus(ctx, 1.3);
    ctx.audio.duck(1, 2000);
  }, [], lit + 0.7);
  tl.to({}, { duration: 0.8 }, lit + 0.7);
  return tl;
}

/** Abandono o caída de bandera: el rey del perdedor cae, sin la secuencia completa. */
export function surrender(ctx: AnimContext, loser: Color, kingSquare: Square): TL {
  const tl = gsap.timeline();
  tl.to(sceneFx, { dim: 0.5, duration: 0.6 }, 0);
  toppleKing(ctx, tl, kingSquare, 0.1, false);
  tl.call(() => ctx.audio.play('defeat', { volume: 0.7 }), [], 0.6);
  tl.to({}, { duration: 0.4 });
  return tl;
}

/** Tablas: las energías de ambos bandos se apagan y el tablero queda con luz neutra. */
export function drawFade(ctx: AnimContext): TL {
  const tl = gsap.timeline();
  tl.call(() => ctx.audio.play('draw'), [], 0);
  for (const c of ['w', 'b'] as Color[]) {
    tl.to(pieceMaterials(c).glow, { emissiveIntensity: 0.12, duration: 1.5, ease: 'power2.inOut' }, 0);
  }
  tl.to(sceneFx, { neutral: 1, dustSpeed: 0.4, duration: 1.5, ease: 'power2.inOut' }, 0);
  tl.to({}, { duration: 0.3 });
  return tl;
}
