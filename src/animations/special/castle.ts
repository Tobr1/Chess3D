import gsap from 'gsap';
import { ENERGY } from '../../pieces/materials';
import type { PieceObject } from '../../pieces/PieceFactory';
import { landDust, type AnimContext, type TL, type V3 } from '../context';

/** Enroque: rey y torre se mueven a la vez y se forma un escudo de energía. */
export function castle(ctx: AnimContext, king: PieceObject, rook: PieceObject, kingTo: V3, rookTo: V3): TL {
  const tl = gsap.timeline();
  const color = ENERGY[king.userData.color];
  const d = 0.55;
  tl.call(() => ctx.audio.play('castle'), [], 0);
  // Rey: deslizamiento solemne
  tl.to(king.position, { y: 0.05, duration: 0.1 }, 0);
  tl.to(king.position, { x: kingTo.x, z: kingTo.z, duration: d, ease: 'sine.inOut' }, 0);
  tl.to(king.position, { y: 0, duration: 0.1 }, d - 0.1);
  // Torre: salta por encima del rey, sincronizada con él
  tl.to(rook.position, { x: rookTo.x, z: rookTo.z, duration: d, ease: 'sine.inOut' }, 0);
  tl.to(rook.position, { y: 1.05, duration: d / 2, ease: 'power2.out' }, 0);
  tl.to(rook.position, { y: 0, duration: d / 2, ease: 'power2.in' }, d / 2);
  tl.call(() => {
    ctx.audio.play('land', { volume: 0.7 });
    landDust(ctx, rookTo, 14, 0.25);
    ctx.fx.showShield({ x: (kingTo.x + rookTo.x) / 2, y: 0, z: kingTo.z }, color, 1.55, 0.6);
    ctx.fx.shockwave(kingTo, color, 1.8, 0.7);
    ctx.particles.emit({ position: { x: kingTo.x, y: 0.1, z: kingTo.z }, count: 40, color, color2: 0xffffff, ring: 1.3, speed: [0.3, 1.2], direction: { x: 0, y: 1, z: 0 }, spread: 0.1, life: [0.5, 1.1], size: [0.04, 0.1], gravity: -1.5 });
  }, [], d);
  tl.to({}, { duration: 0.25 }, d);
  return tl;
}
