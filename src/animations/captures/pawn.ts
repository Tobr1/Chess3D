import gsap from 'gsap';
import { ENERGY } from '../../pieces/materials';
import type { PieceObject } from '../../pieces/PieceFactory';
import { BODY_COLOR, DUST_COLOR, focus, heading, hitStop, landDust, shake, shatterPiece, sideOrbit, tilt, unfocus, type AnimContext, type TL, type V3 } from '../context';

/**
 * Peón: el soldado de infantería pelea cuerpo a cuerpo. Se planta delante del enemigo y lo
 * golpea dos veces —a cada golpe la pieza se tambalea y suelta esquirlas— y al tercero salta
 * y le da un cabezazo que la revienta. Después ocupa la casilla.
 */
export function capturePawn(ctx: AnimContext, piece: PieceObject, victim: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const dir = heading(from, to);
  const energy = ENERGY[piece.userData.color];
  const vColor = victim.userData.color;
  const vh = victim.userData.height;
  // Se planta a media casilla del enemigo.
  const stand = { x: to.x - dir.x * 0.58, z: to.z - dir.z * 0.58 };
  const contact = { x: to.x - dir.x * 0.3, y: vh * 0.45, z: to.z - dir.z * 0.3 };

  tl.call(() => focus(ctx, { x: (stand.x + to.x) / 2, y: 0.45, z: (stand.z + to.z) / 2 }, { distance: 5.6, height: 1.12, duration: 0.45, orbit: sideOrbit(ctx, dir, 0.85) }), [], 0);

  // Salto corto en diagonal hasta quedar frente a frente.
  tl.call(() => ctx.audio.play('whoosh', { volume: 0.35, rate: 1.6 }), [], 0);
  tl.to(piece.position, { x: stand.x, z: stand.z, duration: 0.3, ease: 'power1.inOut' }, 0);
  tl.to(piece.position, { y: 0.28, duration: 0.15, ease: 'power2.out' }, 0);
  tl.to(piece.position, { y: 0, duration: 0.15, ease: 'power2.in' }, 0.15);
  tl.call(() => {
    ctx.audio.play('move', { volume: 0.6 });
    landDust(ctx, { x: stand.x, y: 0, z: stand.z }, 8, 0.2);
  }, [], 0.3);
  // El enemigo se pone en guardia.
  tilt(tl, victim, dir, 0, -0.08, 0.2, 'power2.out', 0.2);

  /** Un golpe: se echa atrás, embiste y vuelve. `power` de 0 a 1. */
  const strike = (at: number, power: number) => {
    const back = 0.1 + power * 0.06;
    tl.to(piece.position, { x: stand.x - dir.x * back, z: stand.z - dir.z * back, duration: 0.12, ease: 'power2.out' }, at);
    tilt(tl, piece, dir, 0, -0.22 - power * 0.1, 0.12, 'power2.out', at);
    tl.to(piece.position, { x: stand.x + dir.x * 0.12, z: stand.z + dir.z * 0.12, duration: 0.07, ease: 'power3.in' }, at + 0.12);
    tilt(tl, piece, dir, -0.22 - power * 0.1, 0.38, 0.07, 'power3.in', at + 0.12);
    tl.call(() => {
      ctx.audio.play('land', { volume: 0.55 + power * 0.3, rate: 1.35 - power * 0.2 });
      ctx.audio.play('rubble', { volume: 0.5, rate: 0.9 + power * 0.3 });
      ctx.shards.burst(contact, vh * 0.4, 0.12, BODY_COLOR[vColor], 6 + Math.round(power * 8), 1.6 + power, { x: dir.x * 2, y: 0.6, z: dir.z * 2 });
      ctx.particles.emit({ position: contact, count: 14, color: DUST_COLOR, speed: [0.3, 1.4], life: [0.4, 0.9], size: [0.12, 0.28], drag: 2.6, radius: 0.1 });
      ctx.particles.emit({ position: contact, count: 18, color: energy, color2: 0xffffff, direction: { x: dir.x, y: 0.5, z: dir.z }, spread: 0.6, speed: [1, 3.5], life: [0.15, 0.4], size: [0.04, 0.09] });
      ctx.fx.flash(contact, energy, 4 + power * 4, 0.25);
      shake(ctx, 0.04 + power * 0.05, 0.16);
    }, [], at + 0.19);
    hitStop(ctx, tl, at + 0.19, 0.05);
    // El enemigo acusa el golpe: se tambalea hacia atrás y se rehace a duras penas.
    tilt(tl, victim, dir, -0.08, 0.22 + power * 0.18, 0.08, 'power2.out', at + 0.19);
    tilt(tl, victim, dir, 0.22 + power * 0.18, -0.04, 0.32, 'elastic.out(1.2, 0.4)', at + 0.27);
    tl.to(piece.position, { x: stand.x, z: stand.z, duration: 0.16, ease: 'power2.out' }, at + 0.2);
    tilt(tl, piece, dir, 0.38, 0, 0.16, 'power2.out', at + 0.2);
  };
  strike(0.36, 0.3);
  strike(0.74, 0.65);

  // Tercer golpe: salto y cabezazo que revienta la pieza.
  const leap = 1.14;
  const smash = leap + 0.3;
  tl.call(() => ctx.audio.play('whoosh', { volume: 0.5, rate: 1.2 }), [], leap);
  tl.to(piece.scale, { y: 0.85, duration: 0.08, ease: 'power2.in' }, leap - 0.08);
  tl.to(piece.scale, { y: 1, duration: 0.1, ease: 'power2.out' }, leap);
  tl.to(piece.position, { x: stand.x - dir.x * 0.08, z: stand.z - dir.z * 0.08, y: 0.55, duration: 0.18, ease: 'power2.out' }, leap);
  tilt(tl, piece, dir, 0, -0.35, 0.18, 'power2.out', leap);
  tl.to(piece.position, { x: to.x - dir.x * 0.25, z: to.z - dir.z * 0.25, y: 0.12, duration: 0.12, ease: 'power3.in' }, leap + 0.18);
  tilt(tl, piece, dir, -0.35, 0.55, 0.12, 'power3.in', leap + 0.18);
  tl.call(() => {
    shatterPiece(ctx, victim, { power: 3, push: { x: dir.x * 5, y: 0.4, z: dir.z * 5 }, at: { x: contact.x, y: vh * 0.7, z: contact.z }, count: 26 });
    ctx.audio.play('impact', { volume: 0.85, rate: 1.15 });
    ctx.fx.crack(to, 1.8);
    ctx.fx.shockwave(to, energy, 1.3, 0.45);
    ctx.fx.flash(contact, energy, 10, 0.4);
    shake(ctx, 0.16, 0.3);
  }, [], smash);
  hitStop(ctx, tl, smash, 0.09);

  // Aterriza en la casilla conquistada.
  tl.to(piece.position, { x: to.x, z: to.z, y: 0, duration: 0.22, ease: 'power2.in' }, smash + 0.02);
  tilt(tl, piece, dir, 0.55, 0, 0.36, 'back.out(2.2)', smash + 0.04);
  tl.call(() => {
    ctx.audio.play('move');
    landDust(ctx, to, 12, 0.25);
  }, [], smash + 0.24);
  tl.to(piece.scale, { y: 0.9, duration: 0.06, yoyo: true, repeat: 1 }, smash + 0.24);
  tl.call(() => unfocus(ctx, 0.55), [], smash + 0.55);
  tl.to({}, { duration: 0.3 }, smash + 0.5);
  return tl;
}
