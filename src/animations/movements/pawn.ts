import gsap from 'gsap';
import type { PieceObject } from '../../pieces/PieceFactory';
import { landDust, type AnimContext, type TL, type V3 } from '../context';

/** Peón: pequeña elevación, desplazamiento firme e impacto sutil al aterrizar. */
export function movePawn(ctx: AnimContext, piece: PieceObject, _from: V3, to: V3): TL {
  const tl = gsap.timeline();
  tl.to(piece.position, { y: 0.14, duration: 0.1, ease: 'power2.out' }, 0);
  tl.to(piece.position, { x: to.x, z: to.z, duration: 0.3, ease: 'power2.inOut' }, 0.04);
  tl.to(piece.position, { y: 0, duration: 0.09, ease: 'power2.in' }, 0.29);
  tl.call(() => {
    ctx.audio.play('move');
    landDust(ctx, to, 6, 0.2);
  });
  tl.to(piece.scale, { y: 0.94, duration: 0.05, yoyo: true, repeat: 1, ease: 'power1.out' });
  return tl;
}
