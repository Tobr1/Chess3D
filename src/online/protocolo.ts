import type { Color, GameResult, TimeControl } from '../types';

/** Contrato entre el navegador y el servidor de partidas online. */
export type AccionOnline =
  | { accion: 'jugar'; partida: number; ply: number; jugada: string }
  | { accion: 'abandonar' }
  | { accion: 'ofrecer-tablas' }
  | { accion: 'responder-tablas'; acepta: boolean }
  | { accion: 'reclamar-tablas' }
  | { accion: 'revancha' };

export interface VistaOnline {
  sala: string;
  rev: number;
  partida: number;
  /** Bando del jugador que consulta. */
  color: Color;
  estado: 'esperando' | 'jugando' | 'terminada';
  nombres: Record<Color, string>;
  ritmo: TimeControl | null;
  jugadas: string[];
  /** `gracia`: milisegundos del turno que todavía no descuentan tiempo. */
  reloj: { w: number; b: number; corre: Color | null; gracia: number } | null;
  oferta: Color | null;
  resultado: GameResult | null;
  revancha: Record<Color, boolean>;
  rivalPresente: boolean;
}

export interface InvitacionOnline {
  sala: string;
  /** Bando disponible; null si la partida ya tiene dos jugadores. */
  libre: Color | null;
  anfitrion: string;
  ritmo: TimeControl | null;
}
