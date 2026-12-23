import gsap from 'gsap';
import type { PieceObject } from '../../pieces/PieceFactory';
import { focus, heading, hitStop, shake, shatterPiece, unfocus, type AnimContext, type TL, type V3 } from '../context';

/** Rey: concentra energía en la corona e invoca una espada espectral que cae en vertical. */
export function captureKing(ctx: AnimContext, piece: PieceObject, victim: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  // Onda dorada para las blancas, carmesí para las negras.
  const color = piece.userData.color === 'w' ? 0xf2c66a : 0xdc2626;
  const dir = heading(from, to);
  const vp = victim.position.clone();
  const crown = { x: from.x, y: piece.userData.height - 0.1, z: from.z };
  const hit = 1.0;

  tl.call(() => {
    ctx.audio.play('charge', { volume: 0.7, rate: 0.8 });
    ctx.fx.showHalo(crown, color, 1.5, 0.95);
    focus(ctx, { x: vp.x, y: 0.7, z: vp.z }, { distance: 6.8, height: 1.05, duration: 0.6, orbit: 0.2 });
  }, [], 0);
  tl.to({}, { duration: 0.4, onUpdate: () => ctx.particles.emit({ position: crown, count: 2, color, color2: 0xffffff, speed: [0.2, 1], life: [0.3, 0.6], size: [0.04, 0.1], radius: 0.2, gravity: -1 }) }, 0);

  // Aparece la espada sobre el enemigo
  tl.call(() => {
    ctx.audio.play('magic', { volume: 0.5, rate: 1.3 });
    const sword = ctx.fx.showSword({ x: vp.x, y: 2.5, z: vp.z }, color, Math.atan2(dir.x, dir.z) + Math.PI / 2);
    sword.scale.setScalar(0.4);
    gsap.to(sword.scale, { x: 1.15, y: 1.15, z: 1.15, duration: 0.3, ease: 'back.out(2)' });
  }, [], 0.36);
  tl.to(ctx.fx.sword.position, { y: 2.85, duration: 0.3, ease: 'power2.out' }, 0.56);
  // Golpe vertical
  tl.to(ctx.fx.sword.position, { y: 0.02, duration: 0.14, ease: 'power4.in' }, hit - 0.14);
  tl.call(() => {
    ctx.audio.play('sword');
    ctx.fx.hideHalo(0.3);
    // La espada parte la pieza de arriba abajo: los trozos se abren hacia los lados.
    shatterPiece(ctx, victim, { power: 4.2, push: { x: 0, y: 0, z: 0 }, at: { x: vp.x, y: victim.userData.height * 1.1, z: vp.z }, count: 40 });
    ctx.fx.crack(vp, 2.4);
    ctx.fx.shockwave(vp, color, 2.9, 0.85);
    ctx.fx.shockwave(vp, 0xffffff, 1.4, 0.45);
    ctx.fx.flash(vp, color, 14, 0.5);
    ctx.particles.emit({ position: { x: vp.x, y: 0.06, z: vp.z }, count: 70, color, color2: 0xffffff, ring: 0.25, speed: [1.5, 5], spread: 0.25, life: [0.4, 1], size: [0.05, 0.14] });
    shake(ctx, 0.22, 0.38);
  }, [], hit);
  hitStop(ctx, tl, hit, 0.09);
  tl.call(() => ctx.fx.hideSword(0.4), [], hit + 0.2);

  // El rey toma la casilla
  tl.to(piece.position, { y: 0.06, duration: 0.12, ease: 'power1.out' }, hit + 0.22);
  tl.to(piece.position, { x: to.x, z: to.z, duration: 0.46, ease: 'sine.inOut' }, hit + 0.24);
  tl.to(piece.position, { y: 0, duration: 0.12, ease: 'power1.in' }, hit + 0.6);
  tl.call(() => {
    ctx.audio.play('move', { rate: 0.72 });
    unfocus(ctx, 0.7);
  }, [], hit + 0.72);
  tl.to({}, { duration: 0.3 }, hit + 0.72);
  return tl;
}
