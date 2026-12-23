import * as THREE from 'three';
import type { Color, PieceType } from '../types';
import { pieceGeometry } from './geometry';
import { pieceMaterials } from './materials';

const KNIGHT_YAW = THREE.MathUtils.degToRad(50);

export interface PieceObject extends THREE.Group {
  userData: {
    kind: 'piece';
    type: PieceType;
    color: Color;
    square?: string;
    height: number;
    radius: number;
    body: THREE.Mesh;
    trim: THREE.Mesh;
    glow: THREE.Mesh;
  };
}

/**
 * Crea piezas a partir de geometrías y materiales compartidos: 32 piezas usan
 * 6 geometrías × 3 partes y 6 materiales en total.
 */
export const PieceFactory = {
  create(type: PieceType, color: Color): PieceObject {
    const geo = pieceGeometry(type);
    const mat = pieceMaterials(color);
    const group = new THREE.Group() as PieceObject;
    const body = new THREE.Mesh(geo.body, mat.body);
    const trim = new THREE.Mesh(geo.trim, mat.trim);
    const glow = new THREE.Mesh(geo.glow, mat.glow);
    body.castShadow = true;
    body.receiveShadow = true;
    trim.castShadow = true;
    group.add(body, trim, glow);
    group.userData = { kind: 'piece', type, color, height: geo.height, radius: geo.radius, body, trim, glow };
    PieceFactory.resetPose(group);
    return group;
  },

  /**
   * Orientación de reposo: las negras miran hacia las blancas. Los caballos se giran
   * de perfil para que su silueta se reconozca desde el lado del jugador y desde arriba.
   */
  baseYaw(piece: PieceObject): number {
    return (piece.userData.color === 'b' ? Math.PI : 0) + (piece.userData.type === 'n' ? KNIGHT_YAW : 0);
  },

  resetPose(piece: PieceObject): void {
    piece.rotation.set(0, PieceFactory.baseYaw(piece), 0);
    piece.scale.setScalar(1);
    piece.visible = true;
    const mat = pieceMaterials(piece.userData.color);
    piece.userData.body.material = mat.body;
    piece.userData.trim.material = mat.trim;
    piece.userData.glow.material = mat.glow;
    piece.userData.body.position.set(0, 0, 0);
    piece.userData.body.rotation.set(0, 0, 0);
  },
};
