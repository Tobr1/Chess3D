import type { DebrisSystem } from '../effects/Debris';
import gsap from 'gsap';
import * as THREE from 'three';
import type { AudioManager } from '../audio/AudioManager';
import type { FxKit } from '../effects/FxKit';
import type { ParticleManager } from '../effects/ParticleManager';
import type { ShardPool } from '../effects/ShardPool';
import { ENERGY, resetGlow } from '../pieces/materials';
import type { PieceObject } from '../pieces/PieceFactory';
import type { BoardModel } from '../scenes/BoardModel';
import type { BoardRenderer } from '../scenes/BoardRenderer';
import { minimalMotion, settings } from '../stores/settingsStore';
import type { Color, MoveRecord, Square } from '../types';
import type { CameraController } from './CameraController';
import { CAPTURES } from './captures';
import { at, landDust, sceneFx, shatterPiece, type AnimContext, type TL } from './context';
import { MOVEMENTS } from './movements';
import { castle } from './special/castle';
import { checkAlert, checkmate, drawFade, surrender } from './special/endings';
import { enPassant } from './special/enPassant';
import { assembleNow, intro } from './special/intro';
import { promotion } from './special/promotion';

export interface AnimationDeps {
  board: BoardRenderer;
  model: BoardModel;
  particles: ParticleManager;
  shards: ShardPool;
  debris: DebrisSystem;
  fx: FxKit;
  camera: CameraController;
  audio: AudioManager;
}

/**
 * Cola de animaciones. Garantiza que:
 *  - sólo se reproduce una secuencia a la vez y en orden (sin carreras ni duplicados);
 *  - al terminar cada jugada la escena se sincroniza con el FEN del motor;
 *  - cualquier secuencia se puede acelerar o cancelar sin dejar la escena a medias.
 */
export class AnimationManager {
  readonly ctx: AnimContext;
  private queue: Promise<void> = Promise.resolve();
  private current: TL | null = null;
  private finishCurrent: (() => void) | null = null;
  private pending = 0;
  private generation = 0;
  private outline: THREE.Mesh[] = [];
  private lifted: PieceObject | null = null;
  /** Casilla de origen de una pieza soltada a mano: su jugada sólo necesita asentarse. */
  dropHint: Square | null = null;
  /** En pruebas: completa cada timeline de inmediato. */
  immediate = false;
  onBusyChange: ((busy: boolean) => void) | null = null;

  constructor(deps: AnimationDeps) {
    this.ctx = { ...deps, time: { scale: 1 }, root: null, cinematic: true, shake: true, cameraMotion: true, speed: 1, fast: false };
  }

  get busy(): boolean {
    return this.pending > 0;
  }

  /** Resuelve cuando no queda nada por reproducir. */
  idle(): Promise<void> {
    return this.queue;
  }

  private refreshOptions(): void {
    const s = settings();
    const minimal = minimalMotion();
    this.ctx.cinematic = s.cinematics && !minimal;
    this.ctx.cameraMotion = s.cameraMotion && !minimal;
    this.ctx.shake = s.cameraShake && !minimal;
    this.ctx.speed = this.immediate ? 1 : s.animationSpeed;
    this.ctx.fast = false;
    this.ctx.particles.enabled = s.particles && !minimal;
  }

  private run(build: () => TL | null, after?: () => void): Promise<void> {
    const gen = this.generation;
    this.pending++;
    if (this.pending === 1) this.onBusyChange?.(true);
    const task = this.queue.then(
      () =>
        new Promise<void>((resolve) => {
          let finished = false;
          const done = () => {
            if (finished) return;
            finished = true;
            this.current = null;
            this.ctx.root = null;
            this.finishCurrent = null;
            this.ctx.time.scale = 1;
            if (gen === this.generation) after?.();
            this.pending--;
            if (this.pending === 0) this.onBusyChange?.(false);
            resolve();
          };
          if (gen !== this.generation) return done();
          this.refreshOptions();
          const tl = build();
          if (!tl) return done();
          this.current = tl;
          this.ctx.root = tl;
          this.finishCurrent = done;
          tl.eventCallback('onComplete', done);
          if (this.immediate) tl.progress(1);
          else tl.timeScale(this.ctx.speed);
        }),
    );
    this.queue = task.catch(() => undefined);
    return task;
  }

  /** Acelera la secuencia en curso (toque del jugador durante una animación). */
  fastForward(): void {
    if (!this.current) return;
    this.ctx.fast = true;
    this.ctx.time.scale = 1;
    this.current.timeScale(7);
    if (this.ctx.camera.isFocused()) this.ctx.camera.restore(0.2);
  }

  /** Cancela todo y deja la escena limpia (nueva partida, salto en el historial). */
  cancelAll(): void {
    this.generation++;
    const finish = this.finishCurrent;
    this.current?.kill();
    this.current = null;
    finish?.();
    this.clearSelection();
    this.ctx.fx.reset();
    this.ctx.particles.clear();
    this.ctx.shards.clear();
    this.ctx.debris.clear();
    this.ctx.camera.restore(0);
    this.ctx.time.scale = 1;
    gsap.killTweensOf(sceneFx);
    sceneFx.dim = 0;
    sceneFx.neutral = 0;
    sceneFx.dustSpeed = 1;
    resetGlow();
    assembleNow(this.ctx);
  }

  // ------------------------------------------------------------ Selección

  /** Eleva la pieza seleccionada e ilumina su contorno. */
  select(square: Square | null): void {
    const piece = square ? this.ctx.board.get(square) : undefined;
    if (piece === this.lifted) return;
    this.clearSelection();
    if (!piece) return;
    this.lifted = piece;
    gsap.to(piece.position, { y: 0.16, duration: 0.16, ease: 'power2.out', overwrite: true });
    // Contorno: casco invertido aditivo sobre cada parte de la pieza.
    const mat = new THREE.MeshBasicMaterial({ color: ENERGY[piece.userData.color], side: THREE.BackSide, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (const part of [piece.userData.body, piece.userData.trim]) {
      const hull = new THREE.Mesh(part.geometry, mat);
      hull.scale.set(1.07, 1.025, 1.07);
      hull.userData.outline = true;
      piece.add(hull);
      this.outline.push(hull);
    }
  }

  clearSelection(settle = true): void {
    for (const hull of this.outline) {
      hull.parent?.remove(hull);
      (hull.material as THREE.Material).dispose();
    }
    this.outline = [];
    const piece = this.lifted;
    this.lifted = null;
    if (piece && settle && piece.parent) gsap.to(piece.position, { y: 0, duration: 0.14, ease: 'power2.in', overwrite: 'auto' });
  }

  // ------------------------------------------------------------ Jugadas

  /**
   * Reproduce una jugada ya validada por el motor y sincroniza la escena al terminar.
   * La escena puede estar como mucho una jugada por detrás del motor.
   */
  playMove(record: MoveRecord): Promise<void> {
    return this.run(
      () => this.buildMove(record),
      () => this.ctx.board.syncTo(record.fenAfter),
    );
  }

  private buildMove(r: MoveRecord): TL | null {
    const { board } = this.ctx;
    this.clearSelection(false);
    // Si por cualquier motivo la escena no está en la posición previa, se reconstruye.
    const mover = board.get(r.from);
    if (!mover || mover.userData.type !== r.piece || mover.userData.color !== r.color) board.syncTo(r.fenBefore);
    const piece = board.get(r.from);
    if (!piece) return null;
    gsap.killTweensOf(piece.position);

    const from = at(r.from);
    const to = at(r.to);
    const victim = r.capturedSquare ? board.detach(r.capturedSquare) : undefined;
    board.relocate(r.from, r.to);
    const rook = r.castle ? board.relocate(r.castle.rookFrom, r.castle.rookTo) : undefined;

    const master = gsap.timeline();
    const dropped = this.dropHint === r.from;
    this.dropHint = null;
    if (dropped && !victim && !rook && !r.promotion && !minimalMotion()) {
      // El jugador ya llevó la pieza con la mano: basta con asentarla.
      master.to(piece.position, { x: to.x, y: 0, z: to.z, duration: 0.12, ease: 'power2.in' }, 0);
      master.call(() => {
        this.ctx.audio.play(r.piece === 'r' ? 'land' : 'move');
        landDust(this.ctx, to, 8, 0.22);
      });
      if (r.check && !r.checkmate) {
        const ks = board.all().find((p) => p.userData.type === 'k' && p.userData.color !== r.color)?.userData.square;
        if (ks) master.add(checkAlert(this.ctx, ks));
      }
      return master;
    }
    if (dropped) {
      // Las capturas y jugadas especiales se reproducen completas desde la casilla de origen.
      piece.position.set(from.x, 0, from.z);
    }
    if (minimalMotion()) {
      // Modo competitivo / movimiento reducido: desplazamiento directo y breve.
      master.to(piece.position, { x: to.x, y: 0, z: to.z, duration: 0.14, ease: 'power1.inOut' }, 0);
      if (rook && r.castle) {
        const rt = at(r.castle.rookTo);
        master.to(rook.position, { x: rt.x, z: rt.z, duration: 0.14, ease: 'power1.inOut' }, 0);
      }
      master.call(() => {
        // La pieza capturada se rompe igual: los trozos caen por su cuenta y no demoran la partida.
        // Con "reducir movimiento" sólo se desmorona en su sitio.
        if (victim) {
          const soft = settings().reducedMotion;
          const dx = to.x - from.x;
          const dz = to.z - from.z;
          const len = Math.hypot(dx, dz) || 1;
          const k = soft ? 0.3 : 3;
          shatterPiece(this.ctx, victim, { power: soft ? 0.5 : 2.6, push: { x: (dx / len) * k, y: soft ? 0 : 0.6, z: (dz / len) * k }, count: soft ? 0 : 14 });
        }
        if (r.promotion) board.replace(r.to, r.promotion);
        this.ctx.audio.play(victim ? 'land' : 'move');
        if (r.check && !r.checkmate) this.ctx.audio.play('check', { volume: 0.6 });
      });
      return master;
    }

    if (rook && r.castle) master.add(castle(this.ctx, piece, rook, to, at(r.castle.rookTo)));
    else if (victim && r.enPassant) master.add(enPassant(this.ctx, piece, victim, from, to));
    else if (victim) master.add(CAPTURES[r.piece](this.ctx, piece, victim, from, to));
    else master.add(MOVEMENTS[r.piece](this.ctx, piece, from, to));

    if (r.promotion) master.add(promotion(this.ctx, r.to, r.promotion));
    if (r.check && !r.checkmate) {
      const kingSquare = board.all().find((p) => p.userData.type === 'k' && p.userData.color !== r.color)?.userData.square;
      if (kingSquare) master.add(checkAlert(this.ctx, kingSquare), '>-0.1');
    }
    return master;
  }

  playIntro(): Promise<void> {
    return this.run(() => {
      if (minimalMotion()) {
        assembleNow(this.ctx);
        return null;
      }
      return intro(this.ctx);
    });
  }

  playCheckmate(loser: Color, kingSquare: Square, humanLost = false): Promise<void> {
    const fanfare = humanLost ? 'defeat' : 'victory';
    return this.run(() => {
      if (minimalMotion()) {
        this.ctx.audio.play(fanfare);
        return null;
      }
      return this.ctx.cinematic ? checkmate(this.ctx, loser, kingSquare, fanfare) : surrender(this.ctx, loser, kingSquare);
    });
  }

  playSurrender(loser: Color, kingSquare: Square): Promise<void> {
    return this.run(() => {
      if (minimalMotion()) {
        this.ctx.audio.play('defeat');
        return null;
      }
      return surrender(this.ctx, loser, kingSquare);
    });
  }

  playDraw(): Promise<void> {
    return this.run(() => {
      if (minimalMotion()) {
        this.ctx.audio.play('draw');
        return null;
      }
      return drawFade(this.ctx);
    });
  }

  /** Avanza partículas, fragmentos y efectos. */
  update(dt: number): void {
    const scaled = dt * this.ctx.time.scale;
    this.ctx.particles.update(scaled);
    this.ctx.shards.update(scaled);
    this.ctx.debris.update(Math.min(scaled, 1 / 30));
    this.ctx.fx.update(dt);
  }
}
