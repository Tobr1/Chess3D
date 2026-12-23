import { AnimationManager } from './animations/AnimationManager';
import { CameraController } from './animations/CameraController';
import { AudioManager } from './audio/AudioManager';
import { DebrisSystem } from './effects/Debris';
import { FxKit } from './effects/FxKit';
import { ParticleManager } from './effects/ParticleManager';
import { ShardPool } from './effects/ShardPool';
import { GameController, type AiPlayer, type Presenter } from './engine/GameController';
import { persistence } from './engine/persistence';
import { OnlineClient } from './online/OnlineClient';
import { BoardModel } from './scenes/BoardModel';
import { BoardRenderer } from './scenes/BoardRenderer';
import { setGame, useGame } from './stores/gameStore';
import { QUALITY, useSettings } from './stores/settingsStore';
import { LEVELS, StockfishWorker } from './workers/StockfishWorker';

/**
 * Composición de los sistemas del juego. Es el único lugar donde se conectan motor,
 * escena, animaciones, sonido e IA; cada sistema ignora la existencia de los demás.
 */
export const board = new BoardRenderer();
export const model = new BoardModel();
export const particles = new ParticleManager(6000);
export const shards = new ShardPool(240);
export const debris = new DebrisSystem();
export const fx = new FxKit();
export const camera = new CameraController();
export const audio = new AudioManager();
export const animations = new AnimationManager({ board, model, particles, shards, debris, fx, camera, audio });
debris.obstacles = () => board.all();
debris.onSound = (name, volume, rate) => audio.play(name, { volume, rate });
debris.onCrumble = (p, size) =>
  particles.emit({ position: { x: p.x, y: p.y, z: p.z }, count: Math.round(4 + size * 30), color: 0x9a9488, speed: [0.1, 0.6], life: [0.5, 1.1], size: [0.08, 0.2 + size * 0.4], gravity: -0.3, drag: 2, radius: size * 0.6 });
export const stockfish = new StockfishWorker();

const presenter: Presenter = {
  get busy() {
    return animations.busy;
  },
  idle: () => animations.idle(),
  syncTo: (fen) => board.syncTo(fen),
  playIntro: () => animations.playIntro(),
  playMove: (record) => animations.playMove(record),
  playCheckmate: (loser, king, humanLost) => animations.playCheckmate(loser, king, humanLost),
  playSurrender: (loser, king) => animations.playSurrender(loser, king),
  playDraw: () => animations.playDraw(),
  fastForward: () => animations.fastForward(),
  cancelAll: () => animations.cancelAll(),
  sound: (name) => audio.play(name, { volume: 0.5 }),
};

const ai: AiPlayer = {
  async bestMove(fen, difficulty, legal) {
    const level = LEVELS[difficulty];
    // Los niveles iniciales se equivocan a propósito con cierta frecuencia.
    if (level.blunder > 0 && legal.length > 0 && Math.random() < level.blunder) {
      return { move: legal[Math.floor(Math.random() * legal.length)], score: null };
    }
    return stockfish.bestMove(fen, level);
  },
  stop: () => void stockfish.stop(),
  newGame: () => stockfish.newGame(),
  lastScore: () => stockfish.lastScore,
};

export const controller = new GameController(presenter, ai);
export const online = new OnlineClient(controller);

// En desarrollo, recargar en caliente este módulo (o cualquier sistema que importe) crearía
// un segundo tablero, controlador y cola de animaciones mientras la escena sigue mostrando
// los viejos: las piezas dejarían de responder. Se fuerza una recarga completa; la partida
// en curso queda guardada y se ofrece "Continuar partida".
if (import.meta.hot) {
  import.meta.hot.dispose(() => controller.saveNow());
  import.meta.hot.accept(() => window.location.reload());
}

let started = false;

export function initRuntime(): void {
  if (started) return;
  started = true;
  board.syncTo(useGame.getState().fen);
  setGame({ hasSavedGame: persistence.loadCurrent() !== null });

  animations.onBusyChange = (busy) => setGame({ animating: busy });

  const applySettings = () => {
    const s = useSettings.getState();
    const q = QUALITY[s.quality];
    audio.setVolumes(s.sfxVolume, s.musicVolume);
    particles.density = q.particleScale;
    shards.density = Math.min(1, q.particleScale + 0.2);
  };
  applySettings();
  useSettings.subscribe(applySettings);

  // La escena reacciona al estado; nunca al revés.
  let prev = useGame.getState();
  camera.side = prev.orientation;
  useGame.subscribe((s) => {
    if (s.selected !== prev.selected) animations.select(s.selected);
    if (s.orientation !== prev.orientation && s.screen === 'game') camera.setSide(s.orientation);
    if (s.cameraView !== prev.cameraView) camera.setView(s.cameraView);
    if (s.screen !== prev.screen) {
      camera.setMenuOrbit(s.screen !== 'game');
      if (s.screen === 'game') camera.side = s.orientation;
    }
    prev = s;
  });
  camera.setMenuOrbit(prev.screen !== 'game');
  online.abrirDesdeUrl();

  // El motor se carga en segundo plano; si falla, la interfaz lo dice en vez de simular.
  stockfish
    .init()
    .then(() => setGame({ engineReady: true, engineError: null }))
    .catch((err: unknown) => setGame({ engineReady: false, engineError: err instanceof Error ? err.message : 'No se pudo cargar Stockfish' }));

  const unlock = () => {
    audio.unlock();
    audio.startMusic();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  // La fractura de las piezas se precalcula en un momento libre para que la primera captura no tironee.
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1200));
  idle(() => debris.warm());

  // El reloj sigue corriendo entre jugadas: se guarda al ocultar o cerrar la pestaña.
  window.addEventListener('pagehide', () => controller.saveNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') controller.saveNow();
    else online.poke();
  });
}
