import gsap from 'gsap';
import { ENERGY } from '../../pieces/materials';
import type { PieceObject } from '../../pieces/PieceFactory';
import { focus, heading, hitStop, landDust, shake, shatterPiece, slowmo, tilt, unfocus, type AnimContext, type TL, type V3 } from '../context';

/** Caballo: se encabrita, salta con la cámara siguiéndolo y cae sobre la pieza enemiga. */
export function captureKnight(ctx: AnimContext, piece: PieceObject, victim: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const dir = heading(from, to);
  const color = ENERGY[piece.userData.color];
  const mid = { x: (from.x + to.x) / 2, y: 0.9, z: (from.z + to.z) / 2 };
  const air = 0.62;
  const t0 = 0.36;

  // Se levanta antes de saltar
  tl.call(() => focus(ctx, mid, { distance: 7.2, height: 1.08, duration: 0.55, orbit: 0.25 }), [], 0);
  tilt(tl, piece, dir, 0, -0.42, 0.26, 'power2.out', 0);
  tl.to(piece.position, { y: 0.12, duration: 0.26, ease: 'power2.out' }, 0);
  tl.to(piece.scale, { y: 0.9, duration: 0.08, ease: 'power2.in' }, 0.27);
  tl.to(piece.scale, { y: 1, duration: 0.1 }, 0.35);
  tl.call(() => ctx.audio.play('whoosh', { rate: 0.8 }), [], t0 - 0.04);

  // Salto
  tl.to(piece.position, { x: to.x, z: to.z, duration: air, ease: 'power1.inOut' }, t0);
  tl.to(piece.position, { y: 2.3, duration: air * 0.52, ease: 'power2.out' }, t0);
  tl.to(piece.position, { y: 0, duration: air * 0.48, ease: 'power3.in' }, t0 + air * 0.52);
  tilt(tl, piece, dir, -0.42, 0, air * 0.52, 'sine.inOut', t0);
  tilt(tl, piece, dir, 0, 0.5, air * 0.48, 'power2.in', t0 + air * 0.52);
  tl.call(() => focus(ctx, { x: to.x, y: 0.5, z: to.z }, { distance: 6.2, height: 1.12, duration: 0.5, orbit: 0.25 }), [], t0 + 0.1);
  // Cámara lenta justo antes del impacto
  slowmo(ctx, tl, t0 + air * 0.86, 0.5, 0.22);

  tl.call(() => {
    shatterPiece(ctx, victim, { power: 3.6, push: { x: dir.x * 2.4, y: 0.4, z: dir.z * 2.4 }, at: { x: to.x, y: victim.userData.height, z: to.z }, count: 36 });
    ctx.audio.play('impact');
    ctx.fx.crack(to, 2.2);
    ctx.fx.shockwave(to, color, 2.6, 0.8);
    ctx.fx.shockwave(to, 0xffffff, 1.5, 0.5);
    ctx.fx.flash(to, color, 12, 0.5);
    ctx.particles.emit({ position: { x: to.x, y: 0.06, z: to.z }, count: 60, color, color2: 0xffffff, ring: 0.3, speed: [1.5, 4.5], spread: 0.18, life: [0.4, 0.9], size: [0.05, 0.13], drag: 2.2 });
    landDust(ctx, to, 22, 0.3);
    shake(ctx, 0.2, 0.36);
  }, [], t0 + air);
  hitStop(ctx, tl, t0 + air, 0.08);
  tilt(tl, piece, dir, 0.5, 0, 0.26, 'back.out(2)', t0 + air);
  tl.to(piece.scale, { y: 0.9, duration: 0.07, yoyo: true, repeat: 1 }, t0 + air);
  tl.call(() => unfocus(ctx, 0.7), [], t0 + air + 0.35);
  tl.to({}, { duration: 0.45 }, t0 + air + 0.3);
  return tl;
}
