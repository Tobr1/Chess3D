import gsap from 'gsap';
import type { PieceObject } from '../../pieces/PieceFactory';
import type { AnimContext, TL, V3 } from '../context';

/** Rey: desplazamiento solemne con un destello en la corona. */
export function moveKing(ctx: AnimContext, piece: PieceObject, _from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const crown = piece.userData.color === 'w' ? 0xffe2a0 : 0xff5a4a;
  tl.to(piece.position, { y: 0.06, duration: 0.12, ease: 'power1.out' }, 0);
  tl.to(piece.position, { x: to.x, z: to.z, duration: 0.5, ease: 'sine.inOut' }, 0.02);
  tl.to(piece.position, { y: 0, duration: 0.12, ease: 'power1.in' }, 0.42);
  tl.call(() => {
    ctx.audio.play('move', { rate: 0.72 });
    ctx.particles.emit({ position: { x: to.x, y: piece.userData.height - 0.1, z: to.z }, count: 16, color: crown, color2: 0xffffff, speed: [0.2, 0.9], life: [0.4, 0.9], size: [0.04, 0.1], gravity: -0.4 });
    ctx.fx.flash({ x: to.x, y: piece.userData.height, z: to.z }, crown, 3, 0.5);
  });
  return tl;
}
