import type { PieceObject } from '../../pieces/PieceFactory';
import type { PieceType } from '../../types';
import type { AnimContext, TL, V3 } from '../context';
import { moveBishop } from './bishop';
import { moveKing } from './king';
import { moveKnight } from './knight';
import { movePawn } from './pawn';
import { moveQueen } from './queen';
import { moveRook } from './rook';

export type MoveAnimation = (ctx: AnimContext, piece: PieceObject, from: V3, to: V3) => TL;

export const MOVEMENTS: Record<PieceType, MoveAnimation> = {
  p: movePawn,
  r: moveRook,
  n: moveKnight,
  b: moveBishop,
  q: moveQueen,
  k: moveKing,
};
