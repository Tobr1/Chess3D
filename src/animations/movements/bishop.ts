import gsap from 'gsap';
import { ENERGY } from '../../pieces/materials';
import type { PieceObject } from '../../pieces/PieceFactory';
import type { AnimContext, TL, V3 } from '../context';

/** Estela de energía que sigue a la pieza mientras se desplaza. */
export function energyTrail(ctx: AnimContext, piece: PieceObject, count = 3, size: [number, number] = [0.05, 0.12]): () => void {
  const color = ENERGY[piece.userData.color];
  return () =>
    ctx.particles.emit({
      position: { x: piece.position.x, y: piece.position.y + piece.userData.height * 0.45, z: piece.position.z },
      count,
      color,
      color2: 0xffffff,
      speed: [0.05, 0.5],
      life: [0.3, 0.75],
      size,
      radius: 0.14,
      drag: 2.5,
    });
}

/** Alfil: deslizamiento elegante con estela luminosa. */
export function moveBishop(ctx: AnimContext, piece: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const duration = Math.min(0.5, 0.34 + from.distanceTo(to) * 0.025);
  tl.call(() => ctx.audio.play('slide', { volume: 0.6 }), [], 0);
  tl.to(piece.position, { y: 0.08, duration: 0.08, ease: 'power1.out' }, 0);
  tl.to(piece.position, { x: to.x, z: to.z, duration, ease: 'power3.inOut', onUpdate: energyTrail(ctx, piece) }, 0.03);
  tl.to(piece.position, { y: 0, duration: 0.1, ease: 'power1.in' }, duration - 0.04);
  return tl;
}
