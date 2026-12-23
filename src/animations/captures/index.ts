import type { PieceObject } from '../../pieces/PieceFactory';
import type { PieceType } from '../../types';
import type { AnimContext, TL, V3 } from '../context';
import { captureBishop } from './bishop';
import { captureKing } from './king';
import { captureKnight } from './knight';
import { capturePawn } from './pawn';
import { captureQueen } from './queen';
import { captureRook } from './rook';

export type CaptureAnimation = (ctx: AnimContext, piece: PieceObject, victim: PieceObject, from: V3, to: V3) => TL;

export const CAPTURES: Record<PieceType, CaptureAnimation> = {
  p: capturePawn,
  r: captureRook,
  n: captureKnight,
  b: captureBishop,
  q: captureQueen,
  k: captureKing,
};
