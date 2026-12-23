import { Chess, DEFAULT_POSITION, type Move, type Square as CSquare } from 'chess.js';
import type { Color, GameResult, LegalMove, MoveRecord, PieceInfo, PieceType, PromotionPiece, Square } from '../types';

export const START_FEN = DEFAULT_POSITION;

export interface MoveInput {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

/**
 * Motor reglamentario. Única fuente de verdad de la partida.
 *
 * chess.js valida la legalidad de cada jugada (clavadas, enroque, al paso, promoción, jaque,
 * mate y ahogado). Lo que chess.js NO representa como exige el reglamento de la FIDE se
 * resuelve aquí:
 *
 *  - `isDraw()` / `isGameOver()` de chess.js dan la partida por terminada con triple repetición
 *    y con 50 movimientos. Según la FIDE (art. 9.2 y 9.3) esas tablas hay que RECLAMARLAS;
 *    las automáticas son la quíntuple repetición y los 75 movimientos (art. 9.6).
 *    Por eso no se usan esos métodos: el motor lleva su propia cuenta de repeticiones.
 *  - Dos posiciones son iguales sólo si coinciden turno, piezas, derechos de enroque y la
 *    posibilidad REAL de capturar al paso (art. 9.2.3). Se normaliza la clave de posición.
 *  - Pérdida por tiempo (art. 6.9): si el rival no puede dar mate con ninguna secuencia de
 *    jugadas legales, es tablas. chess.js no lo contempla.
 *  - Posición muerta (art. 5.2.2): se detecta el material insuficiente. Las posiciones muertas
 *    por estructuras de peones bloqueadas no son decidibles en general y no se detectan.
 */
export class ChessEngine {
  private chess: Chess;
  private startFen: string;
  private records: MoveRecord[] = [];
  /** Clave de posición tras cada jugada; índice 0 = posición inicial. */
  private keys: string[] = [];

  constructor(fen: string = START_FEN) {
    this.chess = new Chess(fen);
    this.startFen = fen;
    this.keys = [this.positionKey()];
  }

  reset(fen: string = START_FEN): void {
    this.chess = new Chess(fen);
    this.startFen = fen;
    this.records = [];
    this.keys = [this.positionKey()];
  }

  // ---------- Consulta ----------

  fen(): string {
    return this.chess.fen();
  }
  initialFen(): string {
    return this.startFen;
  }
  turn(): Color {
    return this.chess.turn();
  }
  pieceAt(square: Square): PieceInfo | null {
    const p = this.chess.get(square as CSquare);
    return p ? { type: p.type, color: p.color } : null;
  }
  history(): readonly MoveRecord[] {
    return this.records;
  }
  ply(): number {
    return this.records.length;
  }
  inCheck(): boolean {
    return this.chess.inCheck();
  }
  isCheckmate(): boolean {
    return this.chess.isCheckmate();
  }
  isStalemate(): boolean {
    return this.chess.isStalemate();
  }
  kingSquare(color: Color): Square | null {
    return this.chess.findPiece({ type: 'k', color })[0] ?? null;
  }
  /** Casillas de las piezas de `by` que atacan `square`. */
  attackers(square: Square, by: Color): Square[] {
    return this.chess.attackers(square as CSquare, by);
  }
  halfmoveClock(): number {
    return Number(this.chess.fen().split(' ')[4]);
  }

  legalMoves(square?: Square): LegalMove[] {
    const list = square
      ? this.chess.moves({ square: square as CSquare, verbose: true })
      : this.chess.moves({ verbose: true });
    return list.map(toLegalMove);
  }

  // ---------- Jugadas ----------

  /** Valida y aplica. Devuelve null si la jugada es ilegal (el estado no cambia). */
  move(input: MoveInput): MoveRecord | null {
    const candidates = this.chess
      .moves({ square: input.from as CSquare, verbose: true })
      .filter((m) => m.to === input.to);
    if (candidates.length === 0) return null;
    let chosen: Move | undefined;
    if (candidates[0].isPromotion()) {
      // Una promoción sin pieza elegida no es una jugada completa.
      if (!input.promotion) return null;
      chosen = candidates.find((m) => m.promotion === input.promotion);
    } else {
      if (input.promotion) return null;
      chosen = candidates[0];
    }
    if (!chosen) return null;

    const fenBefore = this.chess.fen();
    const color = this.chess.turn();
    const m = this.chess.move({ from: chosen.from, to: chosen.to, promotion: chosen.promotion });
    const rank = color === 'w' ? '1' : '8';
    const record: MoveRecord = {
      ply: this.records.length + 1,
      color,
      from: m.from,
      to: m.to,
      piece: m.piece,
      captured: m.captured,
      capturedSquare: m.captured ? (m.isEnPassant() ? m.to[0] + m.from[1] : m.to) : undefined,
      promotion: m.promotion as PromotionPiece | undefined,
      castle: m.isKingsideCastle()
        ? { side: 'k', rookFrom: 'h' + rank, rookTo: 'f' + rank }
        : m.isQueensideCastle()
          ? { side: 'q', rookFrom: 'a' + rank, rookTo: 'd' + rank }
          : undefined,
      enPassant: m.isEnPassant(),
      san: m.san,
      lan: m.from + m.to + (m.promotion ?? ''),
      fenBefore,
      fenAfter: this.chess.fen(),
      check: this.chess.inCheck(),
      checkmate: this.chess.isCheckmate(),
    };
    this.records.push(record);
    this.keys.push(this.positionKey());
    return record;
  }

  // ---------- Repeticiones y reglas de movimientos ----------

  /**
   * Clave de posición según art. 9.2.3: piezas, turno, enroques y captura al paso
   * sólo si es realmente ejecutable.
   */
  private positionKey(): string {
    const [placement, turn, castling, ep] = this.chess.fen({ forceEnpassantSquare: true }).split(' ');
    let epKey = '-';
    if (ep !== '-' && this.chess.moves({ verbose: true }).some((m) => m.isEnPassant())) epKey = ep;
    return `${placement} ${turn} ${castling} ${epKey}`;
  }

  /** Veces que apareció la posición actual (contando la actual). */
  repetitionCount(): number {
    const current = this.keys[this.keys.length - 1];
    let n = 0;
    for (const k of this.keys) if (k === current) n++;
    return n;
  }

  canClaimThreefold(): boolean {
    return this.repetitionCount() >= 3;
  }
  canClaimFiftyMoves(): boolean {
    return this.halfmoveClock() >= 100;
  }
  /** Motivo por el que el jugador al turno puede reclamar tablas, si existe. */
  claimableDraw(): 'threefold' | 'fifty' | null {
    if (this.canClaimThreefold()) return 'threefold';
    if (this.canClaimFiftyMoves()) return 'fifty';
    return null;
  }

  // ---------- Material ----------

  private material(): { w: PieceCount; b: PieceCount; bishopsOnLight: number; bishopsOnDark: number } {
    const out = { w: emptyCount(), b: emptyCount(), bishopsOnLight: 0, bishopsOnDark: 0 };
    for (const row of this.chess.board()) {
      for (const p of row) {
        if (!p) continue;
        out[p.color][p.type]++;
        if (p.type === 'b') {
          if (this.chess.squareColor(p.square) === 'light') out.bishopsOnLight++;
          else out.bishopsOnDark++;
        }
      }
    }
    return out;
  }

  /**
   * ¿`color` carece de material para dar mate con CUALQUIER secuencia de jugadas legales
   * (incluida la colaboración del rival)? Criterio equivalente al de chessops/Lichess.
   */
  hasInsufficientMaterial(color: Color): boolean {
    const m = this.material();
    const own = m[color];
    const opp = m[color === 'w' ? 'b' : 'w'];
    if (own.p + own.r + own.q > 0) return false;
    if (own.n > 0) {
      // Un solo caballo sólo da mate si el rival tiene algo que estorbe a su rey
      // (cualquier pieza que no sea dama).
      const ownTotal = own.n + own.b;
      return ownTotal <= 1 && opp.p + opp.n + opp.b + opp.r === 0;
    }
    if (own.b > 0) {
      const sameColor = m.bishopsOnLight === 0 || m.bishopsOnDark === 0;
      return sameColor && m.w.p + m.b.p === 0 && m.w.n + m.b.n === 0;
    }
    return true; // rey solo
  }

  /** Posición muerta por material: ninguno de los dos puede dar mate. */
  isDeadPosition(): boolean {
    return this.hasInsufficientMaterial('w') && this.hasInsufficientMaterial('b');
  }

  // ---------- Finalización ----------

  /** Finales automáticos, en el orden de precedencia del reglamento. */
  automaticResult(): GameResult | null {
    if (this.chess.isCheckmate()) return { winner: this.turn() === 'w' ? 'b' : 'w', reason: 'checkmate' };
    if (this.chess.isStalemate()) return { winner: null, reason: 'stalemate' };
    if (this.isDeadPosition()) return { winner: null, reason: 'insufficient' };
    if (this.repetitionCount() >= 5) return { winner: null, reason: 'fivefold' };
    if (this.halfmoveClock() >= 150) return { winner: null, reason: 'seventyfive' };
    return null;
  }

  /** Resultado cuando a `flagged` se le acaba el tiempo (art. 6.9). */
  timeoutResult(flagged: Color): GameResult {
    const opponent: Color = flagged === 'w' ? 'b' : 'w';
    if (this.hasInsufficientMaterial(opponent)) return { winner: null, reason: 'timeout-insufficient' };
    return { winner: opponent, reason: 'timeout' };
  }

  // ---------- Serialización ----------

  serialize(): { startFen: string; moves: string[] } {
    return { startFen: this.startFen, moves: this.records.map((r) => r.lan) };
  }

  /** Reconstruye una partida completa (historial y repeticiones incluidos). */
  static restore(data: { startFen: string; moves: string[] }): ChessEngine {
    const engine = new ChessEngine(data.startFen);
    for (const lan of data.moves) {
      const rec = engine.move(parseLan(lan));
      if (!rec) throw new Error(`Partida guardada inválida: jugada ilegal ${lan}`);
    }
    return engine;
  }

  pgn(headers: Record<string, string> = {}): string {
    const tags = Object.entries(headers).map(([k, v]) => `[${k} "${v}"]`);
    if (this.startFen !== START_FEN) tags.push(`[SetUp "1"]`, `[FEN "${this.startFen}"]`);
    const firstColor = this.startFen.split(' ')[1] as Color;
    let num = Number(this.startFen.split(' ')[5]) || 1;
    const parts: string[] = [];
    this.records.forEach((r, i) => {
      if (r.color === 'w') parts.push(`${num}.`);
      else if (i === 0 && firstColor === 'b') parts.push(`${num}...`);
      parts.push(r.san);
      if (r.color === 'b') num++;
    });
    if (headers.Result) parts.push(headers.Result);
    return (tags.length ? tags.join('\n') + '\n\n' : '') + parts.join(' ');
  }
}

type PieceCount = Record<PieceType, number>;
const emptyCount = (): PieceCount => ({ p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 });

function toLegalMove(m: Move): LegalMove {
  return {
    from: m.from,
    to: m.to,
    piece: m.piece,
    captured: m.captured,
    promotion: m.promotion as PromotionPiece | undefined,
    enPassant: m.isEnPassant(),
    castle: m.isKingsideCastle() ? 'k' : m.isQueensideCastle() ? 'q' : undefined,
  };
}

export function parseLan(lan: string): MoveInput {
  return {
    from: lan.slice(0, 2),
    to: lan.slice(2, 4),
    promotion: (lan[4] as PromotionPiece | undefined) || undefined,
  };
}

/** Lee la colocación de piezas de un FEN: casilla -> pieza. */
export function parsePlacement(fen: string): Map<Square, PieceInfo> {
  const map = new Map<Square, PieceInfo>();
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
      } else {
        const sq = 'abcdefgh'[file] + (8 - r);
        const lower = ch.toLowerCase() as PieceType;
        map.set(sq, { type: lower, color: ch === lower ? 'b' : 'w' });
        file++;
      }
    }
  });
  return map;
}

/** Cuenta de nodos (perft) usando únicamente la API pública del motor. */
export function perft(engine: ChessEngine, depth: number): number {
  const chess = (engine as unknown as { chess: Chess }).chess;
  const walk = (d: number): number => {
    const moves = chess.moves({ verbose: true });
    if (d === 1) return moves.length;
    let nodes = 0;
    for (const m of moves) {
      chess.move({ from: m.from, to: m.to, promotion: m.promotion });
      nodes += walk(d - 1);
      chess.undo();
    }
    return nodes;
  };
  return depth <= 0 ? 1 : walk(depth);
}
