import { create } from 'zustand';
import { START_FEN } from '../engine/ChessEngine';
import type { InvitacionOnline } from '../online/protocolo';
import type { CameraView, Color, GameConfig, GameResult, LegalMove, MoveRecord, SavedGame, Square, TimeControl } from '../types';

export type Screen = 'menu' | 'setup' | 'game' | 'history' | 'online';

export interface OnlineState {
  room: string;
  color: Color;
  /** Todavía no entró el amigo. */
  waiting: boolean;
  connected: boolean;
  rivalOnline: boolean;
  rematchMine: boolean;
  rematchRival: boolean;
  timeControl: TimeControl | null;
}

export interface GameState {
  screen: Screen;
  setupMode: GameConfig['mode'];
  config: GameConfig | null;
  /** Posición del motor (fuente de verdad) */
  fen: string;
  turn: Color;
  history: MoveRecord[];
  result: GameResult | null;
  /** El cartel de resultado aparece cuando termina la secuencia final. */
  resultVisible: boolean;

  selected: Square | null;
  targets: LegalMove[];
  lastMove: { from: Square; to: Square } | null;
  /** Casilla del rey en jaque */
  check: Square | null;
  /** Piezas que dan jaque */
  threats: Square[];
  promotion: { from: Square; to: Square; color: Color } | null;
  claimable: 'threefold' | 'fifty' | null;
  thinking: boolean;
  /** Oferta de tablas pendiente (modo local): quién la hizo. */
  drawOffer: Color | null;
  notice: string | null;
  /** Jugada que se está revisando (null = en vivo). */
  viewPly: number | null;
  /** Partida del historial en modo repetición. */
  replay: SavedGame | null;
  animating: boolean;
  orientation: Color;
  cameraView: CameraView;
  engineReady: boolean;
  engineError: string | null;
  settingsOpen: boolean;
  hasSavedGame: boolean;
  /** Sala online en la que está este navegador. */
  online: OnlineState | null;
  /** Invitación abierta desde un link, antes de unirse. */
  invite: InvitacionOnline | null;
  onlineBusy: boolean;
  onlineError: string | null;
  /** Sala sin terminar a la que se puede volver. */
  onlinePending: string | null;
}

export const initialGameState: GameState = {
  screen: 'menu',
  setupMode: 'ai',
  config: null,
  fen: START_FEN,
  turn: 'w',
  history: [],
  result: null,
  resultVisible: false,
  selected: null,
  targets: [],
  lastMove: null,
  check: null,
  threats: [],
  promotion: null,
  claimable: null,
  thinking: false,
  drawOffer: null,
  notice: null,
  viewPly: null,
  replay: null,
  animating: false,
  orientation: 'w',
  cameraView: '3d',
  engineReady: false,
  engineError: null,
  settingsOpen: false,
  hasSavedGame: false,
  online: null,
  invite: null,
  onlineBusy: false,
  onlineError: null,
  onlinePending: null,
};

export const useGame = create<GameState>()(() => ({ ...initialGameState }));
export const game = () => useGame.getState();
export const setGame = (patch: Partial<GameState>) => useGame.setState(patch);
