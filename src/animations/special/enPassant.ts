import gsap from 'gsap';
import { ENERGY } from '../../pieces/materials';
import type { PieceObject } from '../../pieces/PieceFactory';
import { heading, hitStop, landDust, shake, shatterPiece, tilt, type AnimContext, type TL, type V3 } from '../context';

/**
 * Captura al paso: el peón avanza en diagonal a la casilla vacía y el peón capturado
 * se desintegra en su casilla real.
 */
export function enPassant(ctx: AnimContext, piece: PieceObject, victim: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const dir = heading(from, to);
  const color = ENERGY[piece.userData.color];
  tilt(tl, piece, dir, 0, 0.3, 0.18, 'power2.out', 0);
  tl.to(piece.position, { y: 0.1, duration: 0.14, ease: 'power2.out' }, 0);
  tl.call(() => ctx.audio.play('whoosh', { volume: 0.45, rate: 1.3 }), [], 0.14);
  tl.to(piece.position, { x: to.x, z: to.z, duration: 0.26, ease: 'power2.inOut' }, 0.16);
  // Al pasar junto al peón enemigo, un tajo de energía lo alcanza.
  tl.call(() => {
    ctx.fx.cut({ x: victim.position.x, y: 0.4, z: victim.position.z }, dir, color, 1.6);
    ctx.fx.flash(victim.position, color, 6, 0.4);
  }, [], 0.26);
  // De pasada, el tajo revienta al peón y lo despide de lado.
  tl.call(() => {
    const side = { x: victim.position.x - from.x, z: victim.position.z - from.z };
    const len = Math.hypot(side.x, side.z) || 1;
    shatterPiece(ctx, victim, { power: 2.4, push: { x: (side.x / len) * 3 + dir.x, y: 0.5, z: (side.z / len) * 3 + dir.z }, count: 20 });
    shake(ctx, 0.08, 0.2);
  }, [], 0.3);
  hitStop(ctx, tl, 0.3, 0.06);
  tl.to({}, { duration: 0.35 }, 0.5);
  tl.to(piece.position, { y: 0, duration: 0.1, ease: 'power2.in' }, 0.4);
  tilt(tl, piece, dir, 0.3, 0, 0.22, 'back.out(2)', 0.42);
  tl.call(() => {
    ctx.audio.play('move');
    landDust(ctx, to, 8, 0.2);
  }, [], 0.5);
  return tl;
}
