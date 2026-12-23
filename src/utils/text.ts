import type { Color, EndReason, GameResult, PieceType } from '../types';

const SAN_ES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };

/** Notación algebraica con iniciales en español: R, D, T, A, C. */
export function sanEs(san: string): string {
  return san.replace(/[KQRBN]/g, (m) => SAN_ES[m]);
}

export const COLOR_NAME: Record<Color, string> = { w: 'Blancas', b: 'Negras' };
export const COLOR_ARTICLE: Record<Color, string> = { w: 'las blancas', b: 'las negras' };

export const PIECE_NAME: Record<PieceType, string> = { p: 'Peón', n: 'Caballo', b: 'Alfil', r: 'Torre', q: 'Reina', k: 'Rey' };
export const PIECE_GLYPH: Record<PieceType, string> = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
export const PIECE_VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const REASON: Record<EndReason, string> = {
  checkmate: 'Jaque mate',
  stalemate: 'Rey ahogado: no hay jugadas legales y no está en jaque',
  insufficient: 'Posición muerta: ningún bando tiene material para dar mate',
  fivefold: 'Quíntuple repetición de la posición',
  seventyfive: 'Regla de los 75 movimientos sin capturas ni avances de peón',
  threefold: 'Triple repetición reclamada',
  fifty: 'Regla de los 50 movimientos reclamada',
  agreement: 'Tablas de mutuo acuerdo',
  resign: 'Abandono',
  timeout: 'Tiempo agotado',
  'timeout-insufficient': 'Se agotó el tiempo, pero el rival no tiene material para dar mate',
};

export function resultTitle(result: GameResult, human: Color | null): string {
  if (!result.winner) return 'Tablas';
  if (human) return result.winner === human ? 'Victoria' : 'Derrota';
  return `Ganan ${COLOR_ARTICLE[result.winner]}`;
}

export function resultScore(result: GameResult): string {
  return result.winner === 'w' ? '1 – 0' : result.winner === 'b' ? '0 – 1' : '½ – ½';
}

/** Piezas capturadas por cada bando y diferencia de material, a partir del FEN. */
export function materialFromFen(fen: string): { captured: Record<Color, PieceType[]>; diff: number } {
  const start: Record<PieceType, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
  const count: Record<Color, Record<PieceType, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };
  for (const ch of fen.split(' ')[0]) {
    const t = ch.toLowerCase() as PieceType;
    if (!(t in start)) continue;
    count[ch === t ? 'b' : 'w'][t]++;
  }
  const order: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
  // captured[c] = piezas del rival que `c` ha capturado
  const captured: Record<Color, PieceType[]> = { w: [], b: [] };
  let diff = 0;
  for (const c of ['w', 'b'] as Color[]) {
    const opp: Color = c === 'w' ? 'b' : 'w';
    for (const t of order) {
      const missing = Math.max(0, start[t] - count[opp][t]);
      for (let i = 0; i < missing; i++) captured[c].push(t);
      diff += (c === 'w' ? 1 : -1) * count[c][t] * PIECE_VALUE[t];
    }
  }
  return { captured, diff };
}
