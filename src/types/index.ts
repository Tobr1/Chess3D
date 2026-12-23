export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
/** Casilla en notación algebraica: 'a1' … 'h8'. */
export type Square = string;

export interface PieceInfo {
  type: PieceType;
  color: Color;
}

export interface LegalMove {
  from: Square;
  to: Square;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PromotionPiece;
  enPassant: boolean;
  castle?: 'k' | 'q';
}

/** Registro completo de un movimiento ya validado y aplicado por el motor. */
export interface MoveRecord {
  ply: number;
  color: Color;
  from: Square;
  to: Square;
  piece: PieceType;
  captured?: PieceType;
  /** Casilla real de la pieza capturada (distinta de `to` en la captura al paso). */
  capturedSquare?: Square;
  promotion?: PromotionPiece;
  castle?: { side: 'k' | 'q'; rookFrom: Square; rookTo: Square };
  enPassant: boolean;
  san: string;
  lan: string;
  fenBefore: string;
  fenAfter: string;
  check: boolean;
  checkmate: boolean;
}

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient'
  | 'fivefold'
  | 'seventyfive'
  | 'threefold'
  | 'fifty'
  | 'agreement'
  | 'resign'
  | 'timeout'
  | 'timeout-insufficient';

export interface GameResult {
  /** null = tablas */
  winner: Color | null;
  reason: EndReason;
}

export type GameMode = 'ai' | 'local' | 'online';

export type Difficulty = 'principiante' | 'facil' | 'intermedio' | 'dificil' | 'experto' | 'maestro';

export interface TimeControl {
  initialMs: number;
  incrementMs: number;
}

export interface GameConfig {
  mode: GameMode;
  /** Color del jugador de este dispositivo (contra la IA y online). */
  humanColor: Color;
  difficulty: Difficulty;
  timeControl: TimeControl | null;
  names: { w: string; b: string };
  startFen?: string;
}

export interface ClockSnapshot {
  w: number;
  b: number;
  running: Color | null;
}

export interface SavedGame {
  id: string;
  version: 1;
  config: GameConfig;
  startFen: string;
  moves: string[]; // LAN: e2e4, e7e8q
  /** Tiempo restante tras cada jugada (ms), para reconstruir relojes. */
  clockHistory: { w: number; b: number }[];
  clock: { w: number; b: number } | null;
  result: GameResult | null;
  pgn: string;
  startedAt: number;
  updatedAt: number;
}

export type Quality = 'baja' | 'media' | 'alta' | 'ultra';
export type CameraView = 'superior' | '3d' | 'cine';
