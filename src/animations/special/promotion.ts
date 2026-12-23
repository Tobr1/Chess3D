import gsap from 'gsap';
import { ENERGY } from '../../pieces/materials';
import type { PromotionPiece, Square } from '../../types';
import { at, type AnimContext, type TL } from '../context';

/** Promoción: el peón se transforma dentro de una columna de energía. */
export function promotion(ctx: AnimContext, square: Square, to: PromotionPiece): TL {
  const tl = gsap.timeline();
  const p = at(square);
  const pawn = ctx.board.get(square);
  if (!pawn) return tl;
  const color = ENERGY[pawn.userData.color];
  tl.call(() => {
    ctx.audio.play('promote');
    ctx.fx.showCircle(p, color, 1.7);
    ctx.fx.showHalo({ x: p.x, y: 0.6, z: p.z }, color, 2.2, 0.9);
  }, [], 0);
  tl.to(pawn.position, { y: 0.55, duration: 0.4, ease: 'power2.out' }, 0);
  tl.to(pawn.rotation, { y: pawn.rotation.y + Math.PI * 3, duration: 0.5, ease: 'power2.in' }, 0);
  tl.to(pawn.scale, { x: 0.2, y: 1.5, z: 0.2, duration: 0.18, ease: 'power2.in' }, 0.34);
  tl.to({}, { duration: 0.5, onUpdate: () => ctx.particles.emit({ position: { x: p.x, y: 0.05, z: p.z }, count: 4, color, color2: 0xffffff, ring: 0.6, direction: { x: 0, y: 1, z: 0 }, spread: 0.05, speed: [1, 3], life: [0.4, 0.8], size: [0.04, 0.1], gravity: -2 }) }, 0);
  tl.call(() => {
    const piece = ctx.board.replace(square, to);
    ctx.fx.flash({ x: p.x, y: 0.6, z: p.z }, 0xffffff, 16, 0.5);
    ctx.fx.shockwave(p, color, 1.9, 0.7);
    ctx.fx.hideHalo(0.4);
    ctx.fx.hideCircle(0.5);
    ctx.particles.emit({ position: { x: p.x, y: 0.7, z: p.z }, count: 90, color, color2: 0xffffff, speed: [0.8, 4], life: [0.4, 1.1], size: [0.05, 0.14], gravity: 1 });
    if (piece) {
      piece.position.y = 0.5;
      piece.scale.set(0.25, 0.25, 0.25);
      gsap.to(piece.scale, { x: 1, y: 1, z: 1, duration: 0.38 / ctx.speed, ease: 'back.out(2.2)' });
      gsap.to(piece.position, { y: 0, duration: 0.42 / ctx.speed, ease: 'power2.in' });
    }
  }, [], 0.52);
  tl.to({}, { duration: 0.5 }, 0.52);
  return tl;
}
