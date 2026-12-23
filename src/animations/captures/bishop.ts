import gsap from 'gsap';
import * as THREE from 'three';
import { ENERGY } from '../../pieces/materials';
import type { PieceObject } from '../../pieces/PieceFactory';
import { BODY_COLOR, heading, hitStop, shake, shatterPiece, type AnimContext, type TL, type V3 } from '../context';
import { energyTrail } from '../movements/bishop';

/**
 * Parte visualmente una pieza en dos mitades mediante planos de recorte; la mitad de
 * arriba resbala por el corte y, al caer, toda la pieza revienta en pedazos.
 */
export function splitAndShatter(ctx: AnimContext, tl: TL, victim: PieceObject, dir: V3, position: number | string): void {
  const c = victim.userData.color;
  const h = victim.userData.height;
  const side = new THREE.Vector3(dir.z, 0, -dir.x);
  // Plano de corte inclinado que pasa por el centro de la pieza.
  const normal = new THREE.Vector3().copy(side).multiplyScalar(0.62).add(new THREE.Vector3(0, 0.78, 0)).normalize();
  const center = new THREE.Vector3(victim.position.x, victim.position.y + h * 0.52, victim.position.z);
  const upper = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, center);
  const lower = new THREE.Plane().setFromNormalAndCoplanarPoint(normal.clone().negate(), center);
  // La mitad superior resbala a lo largo del propio plano de corte, así el plano no cambia.
  const slide = new THREE.Vector3().copy(side).multiplyScalar(0.78).add(new THREE.Vector3(0, -0.62, 0)).normalize();
  const halves: THREE.Group[] = [];
  const mats: THREE.Material[] = [];
  const state = { glow: 0.2, k: 0 };

  tl.call(
    () => {
      for (const plane of [upper, lower]) {
        const half = new THREE.Group();
        half.position.copy(victim.position);
        half.quaternion.copy(victim.quaternion);
        for (const part of [victim.userData.body, victim.userData.trim, victim.userData.glow]) {
          const mat = (part.material as THREE.MeshStandardMaterial).clone();
          mat.clippingPlanes = [plane];
          mat.emissive = new THREE.Color(ENERGY[c]);
          mat.emissiveIntensity = 0.2;
          mat.side = THREE.DoubleSide;
          mats.push(mat);
          half.add(new THREE.Mesh(part.geometry, mat));
        }
        halves.push(half);
        ctx.board.group.add(half);
      }
      victim.visible = false;
    },
    [],
    position,
  );
  tl.to(
    state,
    {
      k: 1,
      glow: 3.2,
      duration: 0.36,
      ease: 'power2.in',
      onUpdate: () => {
        if (halves.length < 2) return;
        halves[0].position.copy(victim.position).addScaledVector(slide, state.k * 0.42);
        halves[1].position.copy(victim.position).addScaledVector(side, -state.k * 0.1);
        for (const m of mats) (m as THREE.MeshStandardMaterial).emissiveIntensity = state.glow;
        ctx.particles.emit({ position: { x: center.x, y: victim.position.y + Math.random() * h, z: center.z }, count: 4, color: ENERGY[c], color2: BODY_COLOR[c], speed: [0.2, 1.3], life: [0.4, 1.0], size: [0.05, 0.12], gravity: -1, radius: 0.2 });
      },
    },
    position,
  );
  tl.call(() => {
    for (const half of halves) ctx.board.group.remove(half);
    mats.forEach((m) => m.dispose());
    shatterPiece(ctx, victim, { power: 3, push: { x: side.x * 2.2 + dir.x * 1.5, y: 0.3, z: side.z * 2.2 + dir.z * 1.5 }, at: { x: center.x - side.x * 0.2, y: center.y, z: center.z - side.z * 0.2 }, count: 30 });
    ctx.particles.emit({ position: center, count: 50, color: ENERGY[c], color2: 0xffffff, speed: [0.5, 3], life: [0.4, 1], size: [0.05, 0.14], gravity: 1, radius: 0.2 });
    shake(ctx, 0.14, 0.28);
  });
  hitStop(ctx, tl, '<', 0.07);
}

/** Alfil: carga de energía, diagonal fulminante y corte que divide a la pieza enemiga. */
export function captureBishop(ctx: AnimContext, piece: PieceObject, victim: PieceObject, from: V3, to: V3): TL {
  const tl = gsap.timeline();
  const dir = heading(from, to);
  const color = ENERGY[piece.userData.color];
  const stop = { x: to.x - dir.x * 0.78, z: to.z - dir.z * 0.78 };
  // Carga
  tl.call(() => {
    ctx.audio.play('charge', { volume: 0.7, rate: 1.5 });
    ctx.fx.showHalo({ x: from.x, y: 0.75, z: from.z }, color, 1.9, 0.85);
  }, [], 0);
  tl.to(piece.position, { y: 0.16, duration: 0.34, ease: 'power2.out', onUpdate: energyTrail(ctx, piece, 2) }, 0);
  tl.to(piece.position, { x: from.x - dir.x * 0.12, z: from.z - dir.z * 0.12, duration: 0.34, ease: 'power2.out' }, 0);
  // Diagonal
  tl.call(() => {
    ctx.fx.hideHalo(0.15);
    ctx.audio.play('slash');
  }, [], 0.36);
  tl.to(piece.position, { x: stop.x, z: stop.z, duration: 0.13, ease: 'power4.in', onUpdate: energyTrail(ctx, piece, 9, [0.06, 0.16]) }, 0.36);
  tl.call(() => {
    ctx.fx.cut({ x: victim.position.x, y: victim.userData.height * 0.52, z: victim.position.z }, dir, color, 2.6);
    ctx.fx.flash(victim.position, color, 10, 0.4);
    shake(ctx, 0.06, 0.16);
  }, [], 0.49);
  splitAndShatter(ctx, tl, victim, dir, 0.52);
  // Ocupa la casilla
  tl.to(piece.position, { x: to.x, z: to.z, duration: 0.3, ease: 'power2.inOut', onUpdate: energyTrail(ctx, piece, 2) }, 0.9);
  tl.to(piece.position, { y: 0, duration: 0.16, ease: 'power2.in' }, 1.06);
  tl.to({}, { duration: 0.08 });
  return tl;
}
