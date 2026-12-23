import './helpers/dom';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AnimationManager } from '../animations/AnimationManager';
import { ChessEngine, parseLan, START_FEN } from '../engine/ChessEngine';
import type { BoardRenderer } from '../scenes/BoardRenderer';

/**
 * Sincronización escena ↔ motor: se reproduce cada jugada con el gestor de animaciones
 * real (en modo inmediato) y se comprueba que el grafo de escena describe exactamente
 * la posición del motor, sin piezas duplicadas, huérfanas ni desplazadas.
 */
let board: BoardRenderer;
let animations: AnimationManager;

beforeAll(async () => {
  const [{ AnimationManager }, { CameraController }, { AudioManager }, { FxKit }, { ParticleManager }, { ShardPool }, { BoardModel }, { BoardRenderer }, { DebrisSystem }] =
    await Promise.all([
      import('../animations/AnimationManager'),
      import('../animations/CameraController'),
      import('../audio/AudioManager'),
      import('../effects/FxKit'),
      import('../effects/ParticleManager'),
      import('../effects/ShardPool'),
      import('../scenes/BoardModel'),
      import('../scenes/BoardRenderer'),
      import('../effects/Debris'),
    ]);
  board = new BoardRenderer();
  animations = new AnimationManager({
    board,
    model: new BoardModel(),
    particles: new ParticleManager(500),
    shards: new ShardPool(60),
    debris: new DebrisSystem(),
    fx: new FxKit(),
    camera: new CameraController(),
    audio: new AudioManager(),
  });
  animations.immediate = true;
});

const placement = (fen: string) => fen.split(' ')[0];

async function playAll(startFen: string, moves: string[]): Promise<ChessEngine> {
  const engine = new ChessEngine(startFen);
  board.syncTo(engine.fen());
  for (const lan of moves) {
    const record = engine.move(parseLan(lan));
    expect(record, `jugada ilegal en la prueba: ${lan}`).not.toBeNull();
    await animations.playMove(record!);
    expect(board.snapshot(), `tras ${lan}`).toBe(placement(engine.fen()));
    expect(board.isAligned(), `piezas desalineadas tras ${lan}`).toBe(true);
  }
  return engine;
}

describe('sincronización entre la escena y el motor', () => {
  it('reconstruye cualquier posición desde un FEN', () => {
    const fens = [START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', '8/8/8/4k3/8/8/8/4K3 w - - 0 1'];
    for (const fen of fens) {
      board.syncTo(fen);
      expect(board.snapshot()).toBe(placement(fen));
      expect(board.isAligned()).toBe(true);
    }
  });

  it('sigue una apertura con capturas', async () => {
    await playAll(START_FEN, ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5e5', 'f1e2', 'c8g4', 'g1f3', 'g4f3', 'g2f3']);
  });

  it('enroque corto y largo de ambos bandos', async () => {
    await playAll('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', ['e1g1', 'e8c8']);
    await playAll('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', ['e1c1', 'e8g8']);
  });

  it('captura al paso: desaparece el peón correcto', async () => {
    await playAll('4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1', ['d7d5', 'e5d6']);
    await playAll('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1', ['e2e4', 'd4e3']);
  });

  it('promoción a cada pieza, con y sin captura', async () => {
    for (const piece of ['q', 'r', 'b', 'n']) {
      await playAll('1n6/P4k2/8/8/8/8/4K2p/6N1 w - - 0 1', [`a7b8${piece}`, `h2g1${piece}`]);
      await playAll('8/P4k2/8/8/8/8/4K2p/8 w - - 0 1', [`a7a8${piece}`, `h2h1${piece}`]);
    }
  });

  it('capturas de todas las piezas', async () => {
    await playAll('4k3/8/2p1p3/3p4/4P3/2N5/8/3RK1BQ w - - 0 1', ['e4d5', 'c6d5', 'c3d5', 'e6d5', 'd1d5', 'e8e7', 'h1h7', 'e7e6', 'g1c5', 'e6d5']);
  });

  it('una jugada con la escena desfasada se reconstruye antes de animar', async () => {
    const engine = new ChessEngine();
    board.syncTo('8/8/8/4k3/8/8/8/4K3 w - - 0 1');
    const record = engine.move(parseLan('g1f3'))!;
    await animations.playMove(record);
    expect(board.snapshot()).toBe(placement(engine.fen()));
  });

  it('cancelar en mitad de una cola no deja piezas a medias', async () => {
    const engine = new ChessEngine();
    board.syncTo(engine.fen());
    animations.immediate = false;
    const a = animations.playMove(engine.move(parseLan('e2e4'))!);
    const b = animations.playMove(engine.move(parseLan('e7e5'))!);
    animations.cancelAll();
    board.syncTo(engine.fen());
    await Promise.all([a, b]);
    animations.immediate = true;
    expect(animations.busy).toBe(false);
    expect(board.snapshot()).toBe(placement(engine.fen()));
    expect(board.isAligned()).toBe(true);
  });
});
