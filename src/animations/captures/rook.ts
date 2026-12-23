import gsap from 'gsap';
import * as THREE from 'three';
import { ENERGY } from '../../pieces/materials';
import type { PieceObject } from '../../pieces/PieceFactory';
import { BODY_COLOR, DUST_COLOR, focus, heading, hitStop, landDust, shake, shatterPiece, sideOrbit, tilt, unfocus, type AnimContext, type TL, type V3 } from '../context';

/**
 * Torre: es una fortaleza, así que ataca como una. Se afirma, carga energía en las almenas
 * y dispara una bola de piedra en parábola que revienta a la pieza enemiga. Después avanza
 * con todo su peso sobre los escombros y ocupa la casilla.
 */
export function captureRook(ctx: AnimContext, piece: PieceObject, victim: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const dir = heading(from, to);
  const dist = from.distanceTo(to);
  const color = piece.userData.color;
  const energy = ENERGY[color];
  const h = piece.userData.height;
  const muzzle = new THREE.Vector3(from.x + dir.x * 0.12, h + 0.08, from.z + dir.z * 0.12);
  const target = new THREE.Vector3(victim.position.x - dir.x * 0.08, victim.userData.height * 0.55, victim.position.z - dir.z * 0.08);
  // Punto de control de la parábola: más alta cuanto más lejos está el blanco.
  const peak = new THREE.Vector3().addVectors(muzzle, target).multiplyScalar(0.5);
  peak.y = Math.max(muzzle.y, target.y) + 0.7 + dist * 0.2;
  const fire = 0.42;
  const flight = 0.3 + dist * 0.035;
  const hit = fire + flight;
  const mid = { x: (from.x + to.x) / 2, y: 0.8, z: (from.z + to.z) / 2 };

  // Encuadre lateral para que se lea el disparo de punta a punta.
  tl.call(() => focus(ctx, mid, { distance: Math.max(6.6, dist * 1.25 + 4.2), height: 1.08, duration: 0.5, orbit: sideOrbit(ctx, dir, 0.75) }), [], 0);

  // Se afirma: se agacha un poco y se inclina hacia atrás para apuntar.
  tl.call(() => {
    ctx.audio.play('moveHeavy', { volume: 0.7, rate: 0.85 });
    ctx.audio.play('charge', { volume: 0.55, rate: 1.4 });
    ctx.fx.showHalo({ x: muzzle.x, y: muzzle.y, z: muzzle.z }, energy, 1.1, 0.9);
  }, [], 0);
  tl.to(piece.scale, { y: 0.9, x: 1.05, z: 1.05, duration: fire - 0.04, ease: 'power2.in' }, 0);
  tilt(tl, piece, dir, 0, -0.1, fire - 0.04, 'power2.out', 0);
  tl.to(
    {},
    {
      duration: fire - 0.06,
      onUpdate: () => ctx.particles.emit({ position: muzzle, count: 2, color: energy, color2: 0xffffff, speed: [0.3, 1.1], life: [0.2, 0.45], size: [0.04, 0.09], radius: 0.28, gravity: -1.5 }),
    },
    0,
  );

  // Disparo: retroceso, fogonazo y humo en las almenas.
  tl.call(() => {
    ctx.fx.hideHalo(0.12);
    ctx.audio.play('impact', { volume: 0.85, rate: 1.35 });
    ctx.audio.play('whoosh', { volume: 0.6, rate: 0.7 });
    ctx.fx.flash(muzzle, energy, 11, 0.35);
    ctx.fx.showBoulder(muzzle, BODY_COLOR[color], energy, 0.21);
    ctx.particles.emit({ position: muzzle, count: 40, color: energy, color2: 0xffffff, direction: { x: dir.x, y: 0.6, z: dir.z }, spread: 0.45, speed: [1.5, 5], life: [0.2, 0.5], size: [0.05, 0.12], drag: 3 });
    ctx.particles.emit({ position: muzzle, count: 26, color: DUST_COLOR, direction: { x: dir.x, y: 0.4, z: dir.z }, spread: 0.8, speed: [0.4, 1.8], life: [0.7, 1.4], size: [0.22, 0.5], drag: 2.6, gravity: -0.3 });
    shake(ctx, 0.08, 0.2);
  }, [], fire);
  tl.to(piece.scale, { y: 1.08, x: 0.97, z: 0.97, duration: 0.07, ease: 'power2.out' }, fire);
  tl.to(piece.scale, { y: 1, x: 1, z: 1, duration: 0.3, ease: 'elastic.out(1, 0.45)' }, fire + 0.07);
  tl.to(piece.position, { x: from.x - dir.x * 0.16, z: from.z - dir.z * 0.16, duration: 0.09, ease: 'power3.out' }, fire);
  tilt(tl, piece, dir, -0.1, -0.2, 0.09, 'power3.out', fire);
  tl.to(piece.position, { x: from.x, z: from.z, duration: 0.32, ease: 'power2.inOut' }, fire + 0.12);
  tilt(tl, piece, dir, -0.2, 0, 0.32, 'power2.inOut', fire + 0.12);

  // Vuelo en parábola (curva de Bézier cuadrática) con estela de polvo y energía.
  const state = { t: 0 };
  const p = new THREE.Vector3();
  let n = 0;
  tl.to(
    state,
    {
      t: 1,
      duration: flight,
      ease: 'none',
      onUpdate: () => {
        const t = state.t;
        const a = (1 - t) * (1 - t);
        const b = 2 * (1 - t) * t;
        const c = t * t;
        p.set(a * muzzle.x + b * peak.x + c * target.x, a * muzzle.y + b * peak.y + c * target.y, a * muzzle.z + b * peak.z + c * target.z);
        const rock = ctx.fx.boulder;
        rock.position.copy(p);
        rock.rotation.x += 0.35;
        rock.rotation.z += 0.22;
        if (++n % 2) return;
        ctx.particles.emit({ position: p, count: 3, color: energy, color2: 0xffffff, speed: [0.05, 0.4], life: [0.25, 0.5], size: [0.05, 0.11], radius: 0.06 });
        ctx.particles.emit({ position: p, count: 2, color: DUST_COLOR, speed: [0.05, 0.3], life: [0.5, 0.9], size: [0.12, 0.26], radius: 0.08, gravity: -0.2, drag: 2 });
      },
    },
    fire,
  );

  // Impacto: la bola revienta a la pieza y se hace grava ella también.
  tl.call(() => {
    ctx.fx.hideBoulder();
    shatterPiece(ctx, victim, { power: 4.4, push: { x: dir.x * 6, y: 0.9, z: dir.z * 6 }, at: { x: target.x, y: target.y, z: target.z }, count: 40 });
    ctx.shards.burst({ x: target.x, y: target.y - 0.15, z: target.z }, 0.3, 0.15, BODY_COLOR[color], 18, 3, { x: dir.x * 3, y: 0.5, z: dir.z * 3 });
    ctx.audio.play('impact');
    ctx.fx.crack(to, 2.6);
    ctx.fx.shockwave(to, 0xd8d2c4, 1.9, 0.6);
    ctx.fx.flash(target, energy, 12, 0.45);
    ctx.particles.emit({ position: target, count: 50, color: energy, color2: 0xffffff, speed: [1, 5], life: [0.3, 0.8], size: [0.05, 0.13], gravity: 2, radius: 0.1 });
    landDust(ctx, to, 30, 0.35);
    shake(ctx, 0.28, 0.42);
  }, [], hit);
  hitStop(ctx, tl, hit, 0.1);
  tl.call(() => focus(ctx, { x: to.x, y: 0.5, z: to.z }, { distance: 6.6, height: 1.05, duration: 0.55, orbit: sideOrbit(ctx, dir, 0.5) }), [], hit + 0.12);

  // Avance pesado sobre los escombros.
  const go = hit + 0.38;
  const walk = Math.min(0.75, 0.38 + dist * 0.05);
  tl.call(() => ctx.audio.play('moveHeavy', { volume: 0.8 }), [], go);
  tilt(tl, piece, dir, 0, 0.08, 0.2, 'power2.out', go);
  let m = 0;
  tl.to(
    piece.position,
    {
      x: to.x,
      z: to.z,
      duration: walk,
      ease: 'power2.inOut',
      onUpdate: () => {
        if (++m % 3) return;
        ctx.particles.emit({ position: { x: piece.position.x, y: 0.05, z: piece.position.z }, count: 4, color: DUST_COLOR, speed: [0.3, 1.2], life: [0.3, 0.8], size: [0.12, 0.3], drag: 2.6, radius: 0.24, gravity: -0.3 });
      },
    },
    go,
  );
  tilt(tl, piece, dir, 0.08, 0, 0.22, 'back.out(2)', go + walk - 0.08);
  tl.call(() => {
    ctx.audio.play('land', { volume: 0.8, rate: 0.85 });
    landDust(ctx, to, 16, 0.3);
    shake(ctx, 0.06, 0.15);
  }, [], go + walk);
  tl.call(() => unfocus(ctx, 0.65), [], go + walk + 0.1);
  tl.to({}, { duration: 0.35 }, go + walk + 0.05);
  return tl;
}
