import gsap from 'gsap';
import type { PieceObject } from '../../pieces/PieceFactory';
import { DUST_COLOR, type AnimContext, type TL, type V3 } from '../context';

/** Torre: desplazamiento pesado que levanta polvo y esquirlas de piedra. */
export function moveRook(ctx: AnimContext, piece: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const dist = from.distanceTo(to);
  const duration = Math.min(0.56, 0.36 + dist * 0.035);
  let acc = 0;
  tl.call(() => ctx.audio.play('moveHeavy'), [], 0);
  tl.to(
    piece.position,
    {
      x: to.x,
      z: to.z,
      duration,
      ease: 'power2.inOut',
      onUpdate: () => {
        if (++acc % 2) return;
        ctx.particles.emit({ position: { x: piece.position.x, y: 0.04, z: piece.position.z }, count: 3, color: DUST_COLOR, speed: [0.2, 0.9], life: [0.3, 0.8], size: [0.1, 0.26], drag: 3, radius: 0.22, gravity: -0.3 });
      },
    },
    0,
  );
  // Frenada: la torre se asienta con un leve cabeceo.
  tl.to(piece.scale, { y: 0.96, duration: 0.06, yoyo: true, repeat: 1 }, duration - 0.02);
  return tl;
}
