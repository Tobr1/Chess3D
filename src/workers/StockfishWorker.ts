import type { Difficulty } from '../types';

export interface Level {
  label: string;
  description: string;
  /** UCI "Skill Level" 0–20 */
  skill: number;
  depth: number;
  movetime: number;
  /** Probabilidad de jugar una jugada legal al azar (sólo niveles iniciales). */
  blunder: number;
  elo: string;
}

export const LEVELS: Record<Difficulty, Level> = {
  principiante: { label: 'Principiante', description: 'Comete errores a menudo', skill: 0, depth: 1, movetime: 80, blunder: 0.35, elo: '~600' },
  facil: { label: 'Fácil', description: 'Juega simple y deja piezas', skill: 1, depth: 2, movetime: 150, blunder: 0.14, elo: '~1000' },
  intermedio: { label: 'Intermedio', description: 'Castiga los descuidos', skill: 6, depth: 6, movetime: 350, blunder: 0, elo: '~1500' },
  dificil: { label: 'Difícil', description: 'Juego sólido y táctico', skill: 11, depth: 10, movetime: 700, blunder: 0, elo: '~1900' },
  experto: { label: 'Experto', description: 'Nivel de club fuerte', skill: 16, depth: 14, movetime: 1200, blunder: 0, elo: '~2300' },
  maestro: { label: 'Maestro', description: 'Stockfish a plena fuerza', skill: 20, depth: 22, movetime: 2200, blunder: 0, elo: '2800+' },
};

export interface EngineMove {
  /** LAN: e2e4, e7e8q */
  move: string;
  /** Evaluación en centipeones desde el punto de vista del bando que mueve (mate = ±100000). */
  score: number | null;
}

/**
 * Cliente UCI de Stockfish (WebAssembly). El motor corre en un Web Worker, así que la
 * búsqueda nunca bloquea la interfaz ni las animaciones.
 */
export class StockfishWorker {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private onLine: ((line: string) => void) | null = null;
  private searching = false;
  lastScore: number | null = null;

  init(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = new Promise<void>((resolve, reject) => {
      try {
        const url = `${import.meta.env.BASE_URL}stockfish/stockfish-lite-single.js`;
        const worker = new Worker(url);
        this.worker = worker;
        const timeout = setTimeout(() => reject(new Error('Stockfish no respondió a tiempo')), 30000);
        worker.onerror = (e) => {
          clearTimeout(timeout);
          reject(new Error(e.message || 'No se pudo cargar Stockfish'));
        };
        worker.onmessage = (ev: MessageEvent) => {
          const line = typeof ev.data === 'string' ? ev.data : String(ev.data);
          if (line === 'uciok') worker.postMessage('isready');
          else if (line === 'readyok' && timeout) {
            clearTimeout(timeout);
            resolve();
          }
          this.onLine?.(line);
        };
        worker.postMessage('uci');
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
    this.ready.catch(() => {
      this.ready = null;
      this.worker?.terminate();
      this.worker = null;
    });
    return this.ready;
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  /** Busca la mejor jugada para la posición. Se resuelve con null si se canceló. */
  async bestMove(fen: string, level: Level): Promise<EngineMove | null> {
    await this.init();
    if (this.searching) await this.stop();
    this.searching = true;
    return new Promise<EngineMove | null>((resolve) => {
      let score: number | null = null;
      this.onLine = (line) => {
        if (line.startsWith('info') && line.includes(' score ')) {
          const cp = / score cp (-?\d+)/.exec(line);
          const mate = / score mate (-?\d+)/.exec(line);
          if (cp) score = Number(cp[1]);
          else if (mate) score = Number(mate[1]) > 0 ? 100000 : -100000;
        } else if (line.startsWith('bestmove')) {
          this.onLine = null;
          this.searching = false;
          this.lastScore = score;
          const move = line.split(' ')[1];
          resolve(move && move !== '(none)' ? { move, score } : null);
        }
      };
      this.send(`setoption name Skill Level value ${level.skill}`);
      this.send(`position fen ${fen}`);
      this.send(`go depth ${level.depth} movetime ${level.movetime}`);
    });
  }

  /** Detiene la búsqueda en curso; el `bestmove` pendiente se descarta. */
  stop(): Promise<void> {
    if (!this.searching || !this.worker) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const prev = this.onLine;
      this.onLine = (line) => {
        if (line.startsWith('bestmove')) {
          this.onLine = null;
          this.searching = false;
          resolve();
        }
      };
      void prev;
      this.send('stop');
    });
  }

  newGame(): void {
    if (this.worker && !this.searching) this.send('ucinewgame');
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }
}
