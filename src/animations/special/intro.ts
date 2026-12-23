import gsap from 'gsap';
import { ENERGY } from '../../pieces/materials';
import type { AnimContext, TL } from '../context';

/** Intro: el tablero se ensambla losa a losa y las piezas se materializan desde partículas. */
export function intro(ctx: AnimContext): TL {
  const tl = gsap.timeline();
  const { model, board } = ctx;
  tl.call(() => ctx.audio.play('assemble'), [], 0);

  // Marco
  model.frame.scale.setScalar(0.82);
  model.frame.position.y = -2.2;
  tl.to(model.frame.position, { y: 0, duration: 0.9, ease: 'power3.out' }, 0);
  tl.to(model.frame.scale, { x: 1, y: 1, z: 1, duration: 0.9, ease: 'power3.out' }, 0);

  // Losas: suben en espiral desde el centro
  for (const mesh of model.squares.values()) {
    const d = Math.hypot(mesh.position.x, mesh.position.z);
    const a = Math.atan2(mesh.position.z, mesh.position.x);
    const delay = 0.15 + d * 0.11 + ((a + Math.PI) / (Math.PI * 2)) * 0.25;
    const baseRot = mesh.userData.baseRot as number;
    mesh.position.y = -5 - Math.random() * 3;
    mesh.rotation.y = baseRot + Math.PI * (Math.random() > 0.5 ? 1 : -1);
    mesh.scale.setScalar(0.01);
    tl.to(mesh.position, { y: 0, duration: 0.7, ease: 'back.out(1.3)' }, delay);
    tl.to(mesh.rotation, { y: baseRot, duration: 0.7, ease: 'power2.out' }, delay);
    tl.to(mesh.scale, { x: 1, y: 1, z: 1, duration: 0.5, ease: 'power2.out' }, delay);
  }

  // Piezas: nacen de un remolino de energía
  const start = 1.25;
  for (const piece of board.all()) {
    const color = ENERGY[piece.userData.color];
    const fileDelay = Math.abs(piece.position.x) * 0.055;
    const rankDelay = (3.5 - Math.abs(piece.position.z)) * 0.12;
    const t = start + fileDelay + rankDelay;
    piece.scale.setScalar(0.001);
    piece.visible = false;
    tl.call(() => {
      piece.visible = true;
      ctx.particles.emit({ position: { x: piece.position.x, y: 0.1, z: piece.position.z }, count: 26, color, color2: 0xffffff, ring: 0.45, direction: { x: 0, y: 1, z: 0 }, spread: 0.08, speed: [0.8, 2.6], life: [0.4, 0.9], size: [0.04, 0.11], gravity: -1.5 });
    }, [], t);
    tl.to(piece.scale, { x: 1, y: 1, z: 1, duration: 0.42, ease: 'back.out(1.9)' }, t);
    tl.fromTo(piece.position, { y: 0.7 }, { y: 0, duration: 0.42, ease: 'power2.in', immediateRender: false }, t);
  }
  tl.call(() => ctx.audio.play('magic', { volume: 0.5 }), [], start);
  tl.call(() => ctx.audio.play('land', { volume: 0.5 }), [], start + 0.7);
  return tl;
}

/** Deja el tablero ensamblado sin animación. */
export function assembleNow(ctx: AnimContext): void {
  ctx.model.frame.scale.setScalar(1);
  ctx.model.frame.position.y = 0;
  for (const mesh of ctx.model.squares.values()) {
    mesh.position.y = 0;
    mesh.rotation.y = mesh.userData.baseRot as number;
    mesh.scale.setScalar(1);
  }
}
