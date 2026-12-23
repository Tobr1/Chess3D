import gsap from 'gsap';
import { ENERGY } from '../../pieces/materials';
import type { PieceObject } from '../../pieces/PieceFactory';
import { focus, shake, shatterPiece, slowmo, unfocus, type AnimContext, type TL, type V3 } from '../context';
import { energyTrail } from '../movements/bishop';

/**
 * Reina: se eleva, traza un círculo mágico bajo su presa, acumula energía e invoca
 * un rayo vertical. Es la animación más espectacular del juego.
 */
export function captureQueen(ctx: AnimContext, piece: PieceObject, victim: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const color = ENERGY[piece.userData.color];
  const vp = victim.position.clone();
  const strikeAt = 1.12;

  // Elevación
  tl.call(() => {
    ctx.audio.play('magic', { volume: 0.8 });
    focus(ctx, { x: (from.x + vp.x) / 2, y: 0.9, z: (from.z + vp.z) / 2 }, { distance: Math.max(7, from.distanceTo(vp) * 1.15 + 4.5), height: 1.05, duration: 0.6, orbit: -0.3 });
  }, [], 0);
  tl.to(piece.position, { y: 1.5, duration: 0.42, ease: 'power2.out', onUpdate: energyTrail(ctx, piece, 3) }, 0);
  // Círculo mágico bajo el enemigo
  tl.call(() => ctx.fx.showCircle(vp, color, 2.3), [], 0.26);
  // Acumulación de energía
  tl.call(() => {
    ctx.audio.play('charge', { volume: 0.8 });
    ctx.fx.showHalo({ x: from.x, y: 1.5 + piece.userData.height * 0.75, z: from.z }, color, 2.6, 0.95);
  }, [], 0.44);
  tl.to(
    {},
    {
      duration: 0.62,
      onUpdate: () => {
        // Motas que ascienden desde el círculo
        ctx.particles.emit({ position: { x: vp.x, y: 0.05, z: vp.z }, count: 3, color, color2: 0xffffff, ring: 0.95, speed: [0.3, 0.9], direction: { x: 0, y: 1, z: 0 }, spread: 0.05, life: [0.5, 0.9], size: [0.04, 0.09], gravity: -2.5 });
        // Chispas convergiendo en la corona
        ctx.particles.emit({ position: { x: from.x, y: 1.5 + piece.userData.height * 0.75, z: from.z }, count: 2, color: 0xffffff, color2: color, speed: [0.2, 0.9], life: [0.2, 0.5], size: [0.04, 0.1], radius: 0.3 });
      },
    },
    0.46,
  );
  tl.call(() => focus(ctx, { x: vp.x, y: 0.6, z: vp.z }, { distance: 6.4, height: 1.1, duration: 0.5, orbit: -0.3 }), [], 0.7);

  // Rayo
  slowmo(ctx, tl, strikeAt - 0.02, 0.55, 0.2);
  tl.call(() => {
    ctx.audio.play('thunder');
    ctx.fx.strike(vp, color, 0.5);
    ctx.fx.flash({ x: vp.x, y: 0.6, z: vp.z }, 0xffffff, 26, 0.55);
    ctx.fx.hideHalo(0.25);
    shatterPiece(ctx, victim, { power: 5, push: { x: 0, y: 2.2, z: 0 }, at: { x: vp.x, y: 0.05, z: vp.z }, count: 50, sound: true });
    ctx.fx.crack(vp, 2.6);
    ctx.particles.emit({ position: { x: vp.x, y: 0.4, z: vp.z }, count: 150, color, color2: 0xffffff, speed: [1.5, 8], life: [0.5, 1.4], size: [0.05, 0.18], gravity: 1.5, drag: 1.8 });
    ctx.particles.emit({ position: { x: vp.x, y: 0.2, z: vp.z }, count: 60, color: 0xffffff, direction: { x: 0, y: 1, z: 0 }, spread: 0.12, speed: [4, 12], life: [0.3, 0.8], size: [0.05, 0.12] });
    ctx.fx.shockwave(vp, color, 3.2, 0.9);
    ctx.fx.shockwave(vp, 0xffffff, 1.8, 0.55);
    shake(ctx, 0.24, 0.45);
  }, [], strikeAt);
  tl.call(() => ctx.fx.hideCircle(0.45), [], strikeAt + 0.18);

  // Descenso sobre la casilla conquistada
  const glide = strikeAt + 0.22;
  tl.to(piece.position, { x: to.x, z: to.z, duration: 0.5, ease: 'power2.inOut', onUpdate: energyTrail(ctx, piece, 4, [0.06, 0.15]) }, glide);
  tl.to(piece.position, { y: 0, duration: 0.42, ease: 'power2.in' }, glide + 0.2);
  tl.call(() => {
    ctx.audio.play('land', { volume: 0.6 });
    ctx.particles.emit({ position: { x: to.x, y: 0.05, z: to.z }, count: 30, color, ring: 0.32, speed: [0.8, 2.2], spread: 0.2, life: [0.3, 0.8], size: [0.05, 0.12] });
    unfocus(ctx, 0.75);
  }, [], glide + 0.62);
  tl.to({}, { duration: 0.35 }, glide + 0.62);
  return tl;
}
