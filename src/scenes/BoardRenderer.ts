import * as THREE from 'three';
import { parsePlacement } from '../engine/ChessEngine';
import { PieceFactory, type PieceObject } from '../pieces/PieceFactory';
import type { Color, PieceType, Square } from '../types';
import { FILES, squareToXZ } from '../utils/squares';

/**
 * Representación 3D de las piezas. No conoce las reglas: sólo coloca objetos.
 * `syncTo(fen)` reconstruye la escena completa desde cualquier posición, y es lo que
 * garantiza que tras cada animación la escena coincide con el motor.
 */
export class BoardRenderer {
  readonly group = new THREE.Group();
  private pieces = new Map<Square, PieceObject>();

  constructor() {
    this.group.name = 'piezas';
  }

  get(square: Square): PieceObject | undefined {
    return this.pieces.get(square);
  }

  all(): PieceObject[] {
    return [...this.pieces.values()];
  }

  byColor(color: Color): PieceObject[] {
    return this.all().filter((p) => p.userData.color === color);
  }

  /** Coloca un objeto en el centro de su casilla, en reposo. */
  placeAt(piece: PieceObject, square: Square): void {
    const { x, z } = squareToXZ(square);
    piece.position.set(x, 0, z);
    piece.userData.square = square;
    PieceFactory.resetPose(piece);
  }

  /** Reconcilia la escena con la posición dada, reutilizando las piezas que ya coinciden. */
  syncTo(fen: string): void {
    const target = parsePlacement(fen);
    const keep = new Set<THREE.Object3D>();
    for (const [square, piece] of [...this.pieces]) {
      const want = target.get(square);
      if (want && want.type === piece.userData.type && want.color === piece.userData.color) {
        this.placeAt(piece, square);
        keep.add(piece);
      } else {
        this.pieces.delete(square);
      }
    }
    // Elimina cualquier objeto huérfano (capturados, clones de efectos).
    for (const child of [...this.group.children]) {
      if (!keep.has(child)) this.group.remove(child);
    }
    for (const [square, info] of target) {
      if (!this.pieces.has(square)) this.spawn(info.type, info.color, square);
    }
  }

  spawn(type: PieceType, color: Color, square: Square): PieceObject {
    const piece = PieceFactory.create(type, color);
    this.placeAt(piece, square);
    this.pieces.set(square, piece);
    this.group.add(piece);
    return piece;
  }

  /** Mueve la pieza en el mapa lógico de la escena (la animación se ocupa de la posición). */
  relocate(from: Square, to: Square): PieceObject | undefined {
    const piece = this.pieces.get(from);
    if (!piece) return undefined;
    this.pieces.delete(from);
    this.pieces.set(to, piece);
    piece.userData.square = to;
    return piece;
  }

  /** Saca la pieza del mapa; el objeto sigue en escena hasta que el efecto lo retire. */
  detach(square: Square): PieceObject | undefined {
    const piece = this.pieces.get(square);
    if (piece) this.pieces.delete(square);
    return piece;
  }

  discard(piece: THREE.Object3D): void {
    this.group.remove(piece);
  }

  /** Sustituye la pieza de una casilla (promoción). */
  replace(square: Square, type: PieceType): PieceObject | undefined {
    const old = this.pieces.get(square);
    if (!old) return undefined;
    this.group.remove(old);
    this.pieces.delete(square);
    return this.spawn(type, old.userData.color, square);
  }

  clear(): void {
    this.pieces.clear();
    this.group.clear();
  }

  /** Colocación de piezas en formato FEN, tal como está la escena. */
  snapshot(): string {
    const rows: string[] = [];
    for (let rank = 8; rank >= 1; rank--) {
      let row = '';
      let empty = 0;
      for (const file of FILES) {
        const p = this.pieces.get(file + rank);
        if (!p) {
          empty++;
          continue;
        }
        if (empty) row += empty;
        empty = 0;
        row += p.userData.color === 'w' ? p.userData.type.toUpperCase() : p.userData.type;
      }
      if (empty) row += empty;
      rows.push(row);
    }
    return rows.join('/');
  }

  /** Comprueba además que cada objeto está físicamente en su casilla. */
  isAligned(): boolean {
    for (const [square, piece] of this.pieces) {
      const { x, z } = squareToXZ(square);
      if (Math.abs(piece.position.x - x) > 1e-6 || Math.abs(piece.position.z - z) > 1e-6 || Math.abs(piece.position.y) > 1e-6) {
        return false;
      }
      if (!piece.visible || piece.parent !== this.group) return false;
    }
    return this.group.children.length === this.pieces.size;
  }
}
