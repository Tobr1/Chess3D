import gsap from 'gsap';
import { ENERGY } from '../../pieces/materials';
import type { PieceObject } from '../../pieces/PieceFactory';
import type { AnimContext, TL, V3 } from '../context';
import { energyTrail } from './bishop';

/** Reina: levitación ligera, aura energética y desplazamiento elegante. */
export function moveQueen(ctx: AnimContext, piece: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const color = ENERGY[piece.userData.color];
  const duration = Math.min(0.46, 0.32 + from.distanceTo(to) * 0.02);
  const trail = energyTrail(ctx, piece, 4, [0.06, 0.15]);
  tl.call(() => {
    ctx.audio.play('slide', { volume: 0.7, rate: 0.85 });
    ctx.fx.showHalo({ x: from.x, y: 0.7, z: from.z }, color, 1.7, 0.55);
  }, [], 0);
  tl.to(piece.position, { y: 0.3, duration: 0.13, ease: 'power2.out' }, 0);
  tl.to(
    piece.position,
    {
      x: to.x,
      z: to.z,
      duration,
      ease: 'power2.inOut',
      onUpdate: () => {
        trail();
        ctx.fx.halo.position.set(piece.position.x, piece.position.y + 0.6, piece.position.z);
      },
    },
    0.08,
  );
  tl.to(piece.position, { y: 0, duration: 0.14, ease: 'power2.in' }, 0.08 + duration - 0.06);
  tl.call(() => {
    ctx.fx.hideHalo(0.3);
    ctx.particles.emit({ position: { x: to.x, y: 0.05, z: to.z }, count: 18, color, ring: 0.3, speed: [0.5, 1.6], spread: 0.2, life: [0.3, 0.7], size: [0.05, 0.11] });
  });
  return tl;
}
