import { memoryStorage } from './helpers/dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameController, type AiPlayer, type Presenter } from '../engine/GameController';
import { persistence } from '../engine/persistence';
import { game } from '../stores/gameStore';
import type { GameConfig, MoveRecord } from '../types';

/** Capa visual falsa: registra lo que se le pide y deja controlar cuándo termina cada animación. */
class FakePresenter implements Presenter {
  played: MoveRecord[] = [];
  synced: string[] = [];
  endings: string[] = [];
  manual = false;
  private waiting: (() => void)[] = [];
  private chain: Promise<void> = Promise.resolve();
  private count = 0;

  get busy() {
    return this.count > 0;
  }
  private enqueue(): Promise<void> {
    this.count++;
    const task = this.chain.then(
      () =>
        new Promise<void>((resolve) => {
          const done = () => {
            this.count--;
            resolve();
          };
          if (this.manual) this.waiting.push(done);
          else done();
        }),
    );
    this.chain = task;
    return task;
  }
  /** Termina la animación en curso (modo manual). */
  async finishOne(): Promise<void> {
    await flush();
    this.waiting.shift()?.();
    await flush();
  }
  idle = () => this.chain;
  syncTo = (fen: string) => void this.synced.push(fen);
  playIntro = () => Promise.resolve();
  playMove = (record: MoveRecord) => {
    this.played.push(record);
    return this.enqueue();
  };
  playCheckmate = () => {
    this.endings.push('mate');
    return Promise.resolve();
  };
  playSurrender = () => {
    this.endings.push('rendición');
    return Promise.resolve();
  };
  playDraw = () => {
    this.endings.push('tablas');
    return Promise.resolve();
  };
  fastForward = vi.fn();
  cancelAll = () => {
    for (const done of this.waiting.splice(0)) done();
  };
  sound = vi.fn();
}

/** IA falsa: responde lo que se le indique, cuando se le indique. */
class FakeAi implements AiPlayer {
  requests: { fen: string; resolve: (move: string | null) => void }[] = [];
  stops = 0;
  bestMove(fen: string) {
    return new Promise<{ move: string; score: number | null } | null>((res) => {
      this.requests.push({ fen, resolve: (move) => res(move ? { move, score: 0 } : null) });
    });
  }
  stop = () => void this.stops++;
  newGame = () => undefined;
  lastScore = () => 0;
}

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

const local = (startFen?: string): GameConfig => ({ mode: 'local', humanColor: 'w', difficulty: 'facil', timeControl: null, names: { w: 'A', b: 'B' }, startFen });
const vsAi = (humanColor: 'w' | 'b' = 'w'): GameConfig => ({ mode: 'ai', humanColor, difficulty: 'facil', timeControl: null, names: { w: 'Humano', b: 'Stockfish' } });

let presenter: FakePresenter;
let ai: FakeAi;
let controller: GameController;

beforeEach(async () => {
  vi.useRealTimers();
  memoryStorage.clear();
  presenter = new FakePresenter();
  ai = new FakeAi();
  controller = new GameController(presenter, ai);
});

describe('GameController: flujo de una jugada', () => {
  it('valida en el motor antes de animar y no anima jugadas ilegales', async () => {
    await controller.newGame(local());
    expect(controller.attempt('e2', 'e5')).toBe(false);
    expect(presenter.played).toHaveLength(0);
    expect(controller.attempt('e2', 'e4')).toBe(true);
    await flush();
    expect(presenter.played).toHaveLength(1);
    expect(presenter.played[0].san).toBe('e4');
    expect(game().lastMove).toEqual({ from: 'e2', to: 'e4' });
  });

  it('no acepta una segunda jugada mientras la primera se está animando', async () => {
    presenter.manual = true;
    await controller.newGame(local());
    expect(controller.attempt('e2', 'e4')).toBe(true);
    expect(controller.attempt('e7', 'e5')).toBe(false);
    expect(controller.attempt('d2', 'd4')).toBe(false);
    expect(controller.engine.ply()).toBe(1);
    await presenter.finishOne();
    expect(controller.attempt('e7', 'e5')).toBe(true);
    expect(controller.engine.ply()).toBe(2);
    expect(presenter.played).toHaveLength(2);
  });

  it('un toque durante la animación la acelera en lugar de mover', async () => {
    presenter.manual = true;
    await controller.newGame(local());
    controller.attempt('e2', 'e4');
    controller.clickSquare('e7');
    expect(presenter.fastForward).toHaveBeenCalledTimes(1);
    expect(game().selected).toBeNull();
  });

  it('selección: muestra sólo jugadas legales y se puede cancelar', async () => {
    await controller.newGame(local());
    controller.clickSquare('g1');
    expect(game().selected).toBe('g1');
    expect(game().targets.map((t) => t.to).sort()).toEqual(['f3', 'h3']);
    controller.clickSquare('g1');
    expect(game().selected).toBeNull();
    controller.clickSquare('e7'); // pieza rival: no se puede tomar
    expect(game().selected).toBeNull();
  });

  it('la promoción detiene la partida hasta elegir pieza', async () => {
    await controller.newGame(local('4k3/P7/8/8/8/8/8/4K3 w - - 0 1'));
    expect(controller.attempt('a7', 'a8')).toBe(true);
    expect(game().promotion).toMatchObject({ from: 'a7', to: 'a8', color: 'w' });
    expect(controller.engine.ply()).toBe(0);
    expect(controller.attempt('e1', 'e2')).toBe(false);
    controller.choosePromotion('n');
    await flush();
    expect(presenter.played[0].promotion).toBe('n');
    expect(controller.engine.fen().startsWith('N3k3')).toBe(true);
  });
});

describe('GameController: finales', () => {
  it('detecta el jaque mate y reproduce su secuencia una sola vez', async () => {
    await controller.newGame(local());
    for (const [a, b] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']] as const) {
      expect(controller.attempt(a, b)).toBe(true);
      await flush();
    }
    await flush();
    expect(game().result).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(presenter.endings).toEqual(['mate']);
    expect(controller.attempt('e1', 'f2')).toBe(false);
    expect(persistence.loadCurrent()).toBeNull();
    expect(persistence.history()).toHaveLength(1);
  });

  it('ahogado: tablas automáticas', async () => {
    await controller.newGame(local('7k/5Q2/8/8/8/8/8/4K3 w - - 0 1'));
    controller.attempt('f7', 'g6');
    await flush();
    await flush();
    expect(game().result).toEqual({ winner: null, reason: 'stalemate' });
    expect(presenter.endings).toEqual(['tablas']);
  });

  it('abandono y tablas de mutuo acuerdo', async () => {
    await controller.newGame(local());
    controller.offerDraw();
    expect(game().drawOffer).toBe('w');
    controller.answerDraw(false);
    expect(game().result).toBeNull();
    controller.resign();
    await flush();
    expect(game().result).toEqual({ winner: 'b', reason: 'resign' });

    await controller.newGame(local());
    controller.offerDraw();
    controller.answerDraw(true);
    await flush();
    expect(game().result).toEqual({ winner: null, reason: 'agreement' });
  });

  it('la triple repetición se puede reclamar pero no termina sola', async () => {
    await controller.newGame(local());
    const cycle = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']] as const;
    for (let i = 0; i < 2; i++) {
      for (const [a, b] of cycle) {
        controller.attempt(a, b);
        await flush();
      }
    }
    expect(game().result).toBeNull();
    expect(controller.engine.claimableDraw()).toBe('threefold');
    controller.claimDraw();
    await flush();
    expect(game().result).toEqual({ winner: null, reason: 'threefold' });
  });

  it('caída de bandera: pierde quien agota su tiempo', async () => {
    vi.useFakeTimers();
    await controller.newGame({ ...local(), timeControl: { initialMs: 1000, incrementMs: 0 } });
    await vi.advanceTimersByTimeAsync(1500);
    expect(game().result).toEqual({ winner: 'b', reason: 'timeout' });
    vi.useRealTimers();
  });
});

describe('GameController: inteligencia artificial', () => {
  it('pide jugada tras la del humano y la aplica una sola vez', async () => {
    vi.useFakeTimers();
    await controller.newGame(vsAi());
    controller.attempt('e2', 'e4');
    await vi.advanceTimersByTimeAsync(10);
    expect(ai.requests).toHaveLength(1);
    expect(game().thinking).toBe(true);
    expect(controller.attempt('d2', 'd4')).toBe(false); // no es el turno del humano
    ai.requests[0].resolve('e7e5');
    await vi.advanceTimersByTimeAsync(600);
    expect(controller.engine.ply()).toBe(2);
    expect(presenter.played.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(game().thinking).toBe(false);
    vi.useRealTimers();
  });

  it('descarta la respuesta de una partida anterior', async () => {
    vi.useFakeTimers();
    await controller.newGame(vsAi());
    controller.attempt('e2', 'e4');
    await vi.advanceTimersByTimeAsync(10);
    const stale = ai.requests[0];
    await controller.newGame(vsAi());
    stale.resolve('e7e5');
    await vi.advanceTimersByTimeAsync(600);
    expect(controller.engine.ply()).toBe(0);
    expect(controller.engine.fen()).toContain('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w');
    vi.useRealTimers();
  });

  it('con negras, la IA abre la partida', async () => {
    vi.useFakeTimers();
    await controller.newGame(vsAi('b'));
    await vi.advanceTimersByTimeAsync(5000);
    expect(ai.requests).toHaveLength(1);
    ai.requests[0].resolve('d2d4');
    await vi.advanceTimersByTimeAsync(600);
    expect(controller.engine.ply()).toBe(1);
    expect(game().orientation).toBe('b');
    vi.useRealTimers();
  });

  it('una jugada ilegal del motor no altera la partida y se informa', async () => {
    vi.useFakeTimers();
    await controller.newGame(vsAi());
    controller.attempt('e2', 'e4');
    await vi.advanceTimersByTimeAsync(10);
    ai.requests[0].resolve('e7e4');
    await vi.advanceTimersByTimeAsync(600);
    expect(controller.engine.ply()).toBe(1);
    expect(game().engineError).toContain('ilegal');
    vi.useRealTimers();
  });
});

describe('GameController: guardado y restauración', () => {
  it('restaura la partida en curso con jugadas, turno y relojes', async () => {
    await controller.newGame({ ...local(), timeControl: { initialMs: 300_000, incrementMs: 2000 } });
    for (const [a, b] of [['e2', 'e4'], ['c7', 'c5'], ['g1', 'f3']] as const) {
      controller.attempt(a, b);
      await flush();
    }
    const fen = controller.engine.fen();
    const pgn = controller.engine.pgn();
    controller.leave();

    const p2 = new FakePresenter();
    const restored = new GameController(p2, new FakeAi());
    expect(restored.resume()).toBe(true);
    expect(restored.engine.fen()).toBe(fen);
    expect(restored.engine.pgn()).toBe(pgn);
    expect(restored.engine.ply()).toBe(3);
    expect(p2.synced.at(-1)).toBe(fen);
    expect(restored.clock).not.toBeNull();
    expect(restored.clock!.time('w')).toBeGreaterThan(300_000); // incrementos conservados
    expect(game().lastMove).toEqual({ from: 'g1', to: 'f3' });
    // La partida restaurada sigue siendo jugable y conserva los derechos de la posición.
    expect(restored.attempt('d7', 'd6')).toBe(true);
    restored.leave();
  });

  it('conserva el historial de repeticiones al restaurar', async () => {
    await controller.newGame(local());
    for (const [a, b] of [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8'], ['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1']] as const) {
      controller.attempt(a, b);
      await flush();
    }
    controller.leave();
    const restored = new GameController(new FakePresenter(), new FakeAi());
    expect(restored.resume()).toBe(true);
    restored.attempt('f6', 'g8');
    await flush();
    expect(restored.engine.claimableDraw()).toBe('threefold');
  });

  it('un guardado corrupto se descarta sin romper nada', () => {
    memoryStorage.setItem('chess-legends:partida', JSON.stringify({ version: 1, startFen: 'no es un fen', moves: ['zz'], config: local() }));
    expect(controller.resume()).toBe(false);
    expect(persistence.loadCurrent()).toBeNull();
  });

  it('retroceder en el historial reconstruye la escena y no permite mover', async () => {
    await controller.newGame(local());
    controller.attempt('e2', 'e4');
    await flush();
    controller.attempt('e7', 'e5');
    await flush();
    controller.view(1);
    await flush();
    expect(presenter.synced.at(-1)).toContain('4P3');
    expect(presenter.synced.at(-1)).toContain('pppppppp');
    expect(controller.attempt('g1', 'f3')).toBe(false);
    controller.view(null);
    await flush();
    expect(presenter.synced.at(-1)).toBe(controller.engine.fen());
    expect(controller.attempt('g1', 'f3')).toBe(true);
  });
});
