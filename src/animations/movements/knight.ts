import gsap from 'gsap';
import type { PieceObject } from '../../pieces/PieceFactory';
import { heading, landDust, tilt, type AnimContext, type TL, type V3 } from '../context';

/** Caballo: salto parabólico por encima de las piezas y aterrizaje con partículas. */
export function moveKnight(ctx: AnimContext, piece: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const dir = heading(from, to);
  const air = 0.42;
  tl.to(piece.scale, { y: 0.88, duration: 0.07, ease: 'power2.out' }, 0);
  tl.to(piece.scale, { y: 1, duration: 0.08 }, 0.07);
  tl.call(() => ctx.audio.play('whoosh', { volume: 0.5 }), [], 0.06);
  tl.to(piece.position, { x: to.x, z: to.z, duration: air, ease: 'power1.inOut' }, 0.08);
  tl.to(piece.position, { y: 1.25, duration: air / 2, ease: 'power2.out' }, 0.08);
  tl.to(piece.position, { y: 0, duration: air / 2, ease: 'power2.in' }, 0.08 + air / 2);
  tilt(tl, piece, dir, 0, -0.22, air / 2, 'power1.out', 0.08);
  tilt(tl, piece, dir, -0.22, 0.2, air / 2, 'power1.in', 0.08 + air / 2);
  tl.call(() => {
    ctx.audio.play('land');
    landDust(ctx, to, 16, 0.24);
  });
  tilt(tl, piece, dir, 0.2, 0, 0.1, 'power2.out', '>');
  return tl;
}
