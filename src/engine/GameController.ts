import { game, setGame } from '../stores/gameStore';
import { settings } from '../stores/settingsStore';
import type { AccionOnline, VistaOnline } from '../online/protocolo';
import type { Color, Difficulty, GameConfig, GameResult, MoveRecord, PromotionPiece, SavedGame, Square } from '../types';
import { ChessEngine, parseLan, START_FEN, type MoveInput } from './ChessEngine';
import { GameClock } from './GameClock';
import { persistence } from './persistence';

/** Lo que el controlador necesita de la capa visual. No conoce Three.js. */
export interface Presenter {
  readonly busy: boolean;
  idle(): Promise<void>;
  syncTo(fen: string): void;
  playIntro(): Promise<void>;
  playMove(record: MoveRecord): Promise<void>;
  playCheckmate(loser: Color, kingSquare: Square, humanLost: boolean): Promise<void>;
  playSurrender(loser: Color, kingSquare: Square): Promise<void>;
  playDraw(): Promise<void>;
  fastForward(): void;
  cancelAll(): void;
  sound(name: 'select' | 'illegal' | 'tick'): void;
}

/** Lo que el controlador necesita del oponente artificial. */
export interface AiPlayer {
  bestMove(fen: string, difficulty: Difficulty, legal: string[]): Promise<{ move: string; score: number | null } | null>;
  stop(): void;
  newGame(): void;
  lastScore(): number | null;
}

/** Partida online: el servidor es la autoridad y el controlador le envía lo que hace el jugador. */
export interface RemoteGame {
  send(action: AccionOnline): void;
  /** Pide el estado cuanto antes. */
  poke(): void;
  close(): void;
}

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/**
 * Orquesta la partida. Cada jugada sigue siempre el mismo camino:
 *  1. se valida en el motor; 2. queda registrado el estado anterior; 3. se actualiza el estado
 *  lógico; 4. se emite el evento visual; 5. se anima; 6. la escena se sincroniza con el motor;
 *  7. se verifica el resultado.
 *
 * Un contador de generación invalida cualquier respuesta asíncrona (animación, IA) que
 * pertenezca a una partida anterior, y `commit` es síncrono: no hay jugadas duplicadas.
 */
export class GameController {
  engine = new ChessEngine();
  clock: GameClock | null = null;
  private config: GameConfig | null = null;
  private generation = 0;
  private result: GameResult | null = null;
  private id = '';
  private startedAt = 0;
  private clockHistory: { w: number; b: number }[] = [];
  private flagTimer: ReturnType<typeof setInterval> | null = null;
  private replaying = false;
  private remote: RemoteGame | null = null;
  /** Sala y número de partida online en curso. */
  private onlineKey = '';
  private onlineRound = 0;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private myDrawOffer = false;

  constructor(
    private presenter: Presenter,
    private ai: AiPlayer,
  ) {}

  // ------------------------------------------------------------ Ciclo de vida

  async newGame(config: GameConfig): Promise<void> {
    this.dropOnline();
    const gen = ++this.generation;
    this.ai.stop();
    this.ai.newGame();
    this.presenter.cancelAll();
    this.config = config;
    this.result = null;
    this.replaying = false;
    this.id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.startedAt = Date.now();
    this.clockHistory = [];
    this.engine.reset(config.startFen ?? START_FEN);
    this.clock = config.timeControl ? new GameClock(config.timeControl) : null;
    this.presenter.syncTo(this.engine.fen());
    this.publish({
      screen: 'game',
      config,
      result: null,
      resultVisible: false,
      lastMove: null,
      check: null,
      threats: [],
      viewPly: null,
      replay: null,
      notice: null,
      drawOffer: null,
      thinking: false,
      orientation: config.mode === 'ai' ? config.humanColor : 'w',
    });
    this.save();
    this.startFlagTimer();
    await this.presenter.playIntro();
    if (gen !== this.generation) return;
    this.clock?.start(this.engine.turn());
    this.requestAiMove();
  }

  /** Reanuda la partida guardada, si existe. */
  resume(): boolean {
    const saved = persistence.loadCurrent();
    if (!saved) return false;
    this.dropOnline();
    try {
      const engine = ChessEngine.restore({ startFen: saved.startFen, moves: saved.moves });
      this.generation++;
      this.ai.stop();
      this.presenter.cancelAll();
      this.engine = engine;
      this.config = saved.config;
      this.result = null;
      this.replaying = false;
      this.id = saved.id;
      this.startedAt = saved.startedAt;
      this.clockHistory = saved.clockHistory;
      this.clock = null;
      if (saved.config.timeControl) {
        this.clock = new GameClock(saved.config.timeControl);
        if (saved.clock) this.clock.restore(saved.clock);
      }
      this.presenter.syncTo(engine.fen());
      const last = engine.history().at(-1);
      this.publish({
        screen: 'game',
        config: saved.config,
        result: null,
        resultVisible: false,
        lastMove: last ? { from: last.from, to: last.to } : null,
        viewPly: null,
        replay: null,
        notice: null,
        drawOffer: null,
        thinking: false,
        orientation: saved.config.mode === 'ai' ? saved.config.humanColor : engine.turn(),
        ...this.checkState(),
      });
      this.startFlagTimer();
      const auto = engine.automaticResult();
      if (auto) void this.finish(auto);
      else {
        this.clock?.start(engine.turn());
        this.requestAiMove();
      }
      return true;
    } catch {
      persistence.clearCurrent();
      setGame({ hasSavedGame: false });
      return false;
    }
  }

  /** Abre una partida del historial para repasarla. */
  openReplay(saved: SavedGame): void {
    this.dropOnline();
    this.generation++;
    this.ai.stop();
    this.presenter.cancelAll();
    this.stopFlagTimer();
    this.engine = ChessEngine.restore({ startFen: saved.startFen, moves: saved.moves });
    this.config = saved.config;
    this.result = saved.result;
    this.replaying = true;
    this.clock = null;
    this.clockHistory = saved.clockHistory;
    this.presenter.syncTo(saved.startFen);
    this.publish({
      screen: 'game',
      config: saved.config,
      result: saved.result,
      resultVisible: false,
      lastMove: null,
      check: null,
      threats: [],
      viewPly: 0,
      replay: saved,
      notice: null,
      drawOffer: null,
      thinking: false,
      orientation: saved.config.mode === 'local' ? 'w' : saved.config.humanColor,
    });
  }

  /** Sale al menú. La partida en curso queda guardada. */
  leave(): void {
    this.generation++;
    this.ai.stop();
    this.stopFlagTimer();
    this.clock?.stop();
    if (!this.result && !this.replaying) this.save();
    this.dropOnline();
    this.presenter.cancelAll();
    this.presenter.syncTo(START_FEN);
    setGame({
      screen: 'menu',
      selected: null,
      targets: [],
      promotion: null,
      lastMove: null,
      check: null,
      threats: [],
      viewPly: null,
      replay: null,
      resultVisible: false,
      thinking: false,
      drawOffer: null,
      notice: null,
      hasSavedGame: persistence.loadCurrent() !== null,
    });
  }

  rematch(): void {
    if (!this.config) return;
    if (this.remote) return this.remote.send({ accion: 'revancha' });
    const cfg = { ...this.config };
    if (cfg.mode === 'ai') {
      cfg.humanColor = other(cfg.humanColor);
      cfg.names = { w: this.config.names.b, b: this.config.names.w };
    }
    void this.newGame(cfg);
  }

  // ------------------------------------------------------------ Online

  private dropOnline(): void {
    const r = this.remote;
    this.remote = null;
    this.onlineKey = '';
    this.myDrawOffer = false;
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = null;
    r?.close();
  }

  /**
   * Lleva la partida al estado que informa el servidor. Las jugadas nuevas del rival se animan
   * como cualquier otra; si lo local no coincide, se reconstruye desde el servidor.
   */
  applyOnline(v: VistaOnline, remote: RemoteGame): void {
    const key = `${v.sala}:${v.partida}`;
    if (this.onlineKey !== key) this.loadOnline(v, remote, key);
    else {
      const local = this.engine.history();
      const missing = v.jugadas.length - local.length;
      const matches = missing >= 0 && local.every((r, i) => r.lan === v.jugadas[i]);
      if (!matches || missing > 2) this.loadOnline(v, remote, key);
      else for (const lan of v.jugadas.slice(local.length)) this.commit(parseLan(lan), false);
    }

    this.syncOnlineClock(v);
    if (v.resultado) {
      void this.finish(v.resultado);
      return;
    }
    if (this.myDrawOffer && v.oferta !== v.color) {
      this.myDrawOffer = false;
      setGame({ notice: 'Tu amigo rechazó las tablas' });
    } else if (v.oferta === v.color) this.myDrawOffer = true;
    const offer = v.oferta && v.oferta !== v.color ? v.oferta : null;
    if (game().drawOffer !== offer) setGame({ drawOffer: offer });
  }

  private loadOnline(v: VistaOnline, remote: RemoteGame, key: string): void {
    const gen = ++this.generation;
    this.ai.stop();
    this.stopFlagTimer();
    this.presenter.cancelAll();
    this.remote = remote;
    this.onlineKey = key;
    this.onlineRound = v.partida;
    this.myDrawOffer = v.oferta === v.color;
    this.engine = ChessEngine.restore({ startFen: START_FEN, moves: v.jugadas });
    this.config = { mode: 'online', humanColor: v.color, difficulty: 'intermedio', timeControl: v.ritmo, names: v.nombres };
    this.result = null;
    this.replaying = false;
    this.id = `online-${v.sala}-${v.partida}`;
    this.startedAt = Date.now();
    this.clockHistory = [];
    this.clock = v.ritmo ? new GameClock(v.ritmo) : null;
    this.presenter.syncTo(this.engine.fen());
    const last = this.engine.history().at(-1);
    this.publish({
      screen: 'game',
      config: this.config,
      result: null,
      resultVisible: false,
      selected: null,
      targets: [],
      promotion: null,
      lastMove: last ? { from: last.from, to: last.to } : null,
      viewPly: null,
      replay: null,
      notice: null,
      drawOffer: null,
      thinking: false,
      orientation: v.color,
      ...this.checkState(),
    });
    this.startFlagTimer();
    if (v.jugadas.length === 0 && !v.resultado) {
      void this.presenter.playIntro().then(() => {
        if (gen === this.generation) this.remote?.poke();
      });
    }
  }

  /** El reloj oficial es el del servidor: aquí sólo se muestra. */
  private syncOnlineClock(v: VistaOnline): void {
    if (!this.clock || !v.reloj || this.result) return;
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = null;
    const clock = this.clock;
    clock.release();
    clock.restore(v.reloj);
    if (!v.reloj.corre) return;
    clock.start(v.reloj.corre);
    if (v.reloj.gracia > 0) {
      clock.hold();
      this.graceTimer = setTimeout(() => clock.release(), v.reloj.gracia);
    }
  }

  // ------------------------------------------------------------ Entrada del jugador

  private humanTurn(): boolean {
    if (!this.config || this.result || this.replaying) return false;
    const g = game();
    if (g.viewPly !== null || g.promotion) return false;
    return this.config.mode === 'local' || this.engine.turn() === this.config.humanColor;
  }

  /** ¿Puede el jugador tomar esta pieza ahora? */
  canPick(square: Square): boolean {
    if (!this.humanTurn() || this.presenter.busy) return false;
    const p = this.engine.pieceAt(square);
    return !!p && p.color === this.engine.turn();
  }

  /** Click o toque sobre una casilla. */
  clickSquare(square: Square): void {
    // Un toque durante una animación la acelera: nunca se pierde tiempo de reloj por verla.
    if (this.presenter.busy) {
      this.presenter.fastForward();
      return;
    }
    if (!this.humanTurn()) return;
    const g = game();
    if (g.selected) {
      if (g.selected === square) return this.deselect();
      if (g.targets.some((t) => t.to === square)) {
        this.attempt(g.selected, square);
        return;
      }
    }
    if (this.canPick(square)) this.select(square);
    else this.deselect();
  }

  select(square: Square): boolean {
    if (!this.canPick(square)) return false;
    if (game().selected !== square) this.presenter.sound('select');
    setGame({ selected: square, targets: this.engine.legalMoves(square) });
    return true;
  }

  deselect(): void {
    if (game().selected) setGame({ selected: null, targets: [] });
  }

  /** Intenta jugar de `from` a `to`. Si es promoción, pide la pieza antes de comprometer la jugada. */
  attempt(from: Square, to: Square): boolean {
    if (!this.humanTurn() || this.presenter.busy) return false;
    const options = this.engine.legalMoves(from).filter((m) => m.to === to);
    if (options.length === 0) {
      this.presenter.sound('illegal');
      return false;
    }
    if (options[0].promotion) {
      // Se detiene la interacción hasta que el jugador elija.
      setGame({ promotion: { from, to, color: this.engine.turn() }, selected: null, targets: [] });
      return true;
    }
    return this.commit({ from, to });
  }

  choosePromotion(piece: PromotionPiece): void {
    const p = game().promotion;
    if (!p) return;
    setGame({ promotion: null });
    this.commit({ from: p.from, to: p.to, promotion: piece });
  }

  cancelPromotion(): void {
    if (game().promotion) setGame({ promotion: null });
  }

  // ------------------------------------------------------------ Jugada

  /** `mine`: la jugó alguien en este dispositivo (false = llegó del servidor). */
  private commit(input: MoveInput, mine = true): boolean {
    if (this.result || this.replaying) return false;
    // 1–3. El motor valida, registra el estado anterior y actualiza el estado lógico.
    const record = this.engine.move(input);
    if (!record) {
      this.presenter.sound('illegal');
      return false;
    }
    const gen = this.generation;
    const online = this.remote !== null;
    if (mine) this.remote?.send({ accion: 'jugar', partida: this.onlineRound, ply: record.ply - 1, jugada: record.lan });
    // El tiempo reglamentario se detiene durante la reproducción visual.
    this.clock?.press(record.color);
    this.clock?.hold();
    if (this.clock) {
      const s = this.clock.snapshot();
      this.clockHistory.push({ w: s.w, b: s.b });
    }
    const auto = this.engine.automaticResult();
    this.publish({ selected: null, targets: [], promotion: null, drawOffer: null, notice: null, viewPly: null, thinking: false });
    this.save();

    // La IA empieza a pensar mientras se reproduce la animación.
    const reply = !auto && this.isAiTurn() ? this.askAi() : null;

    // 4–6. Evento visual, animación y sincronización de la escena con el motor.
    void this.presenter.playMove(record).then(() => {
      if (gen !== this.generation) return;
      setGame({ lastMove: { from: record.from, to: record.to }, ...this.checkState() });
      // 7. Resultado.
      if (auto) return void this.finish(auto);
      if (this.result) return;
      // Online, el reloj lo reanuda la próxima respuesta del servidor.
      if (!online) this.clock?.release();
      if (this.config?.mode === 'local' && settings().autoRotate) setGame({ orientation: this.engine.turn() });
      if (reply) void reply.then((move) => this.applyAiMove(gen, record.ply, move));
    });
    return true;
  }

  private checkState(): { check: Square | null; threats: Square[] } {
    if (!this.engine.inCheck()) return { check: null, threats: [] };
    const turn = this.engine.turn();
    const king = this.engine.kingSquare(turn);
    return { check: king, threats: king ? this.engine.attackers(king, other(turn)) : [] };
  }

  // ------------------------------------------------------------ IA

  private isAiTurn(): boolean {
    return !!this.config && this.config.mode === 'ai' && this.engine.turn() !== this.config.humanColor && !this.result;
  }

  private askAi(): Promise<string | null> {
    setGame({ thinking: true });
    const legal = this.engine.legalMoves().map((m) => m.from + m.to + (m.promotion ?? ''));
    const started = Date.now();
    return this.ai
      .bestMove(this.engine.fen(), this.config!.difficulty, legal)
      .then(async (r) => {
        // Evita respuestas instantáneas, que resultan bruscas.
        const wait = 450 - (Date.now() - started);
        if (wait > 0) await new Promise((res) => setTimeout(res, wait));
        return r?.move ?? null;
      })
      .catch((err: unknown) => {
        setGame({ engineError: err instanceof Error ? err.message : 'El motor de ajedrez no está disponible' });
        return null;
      });
  }

  private requestAiMove(): void {
    if (!this.isAiTurn()) return;
    const gen = this.generation;
    const ply = this.engine.ply();
    void this.askAi().then((move) => this.applyAiMove(gen, ply, move));
  }

  private applyAiMove(gen: number, ply: number, move: string | null): void {
    // Descarta respuestas de otra partida o de otra posición.
    if (gen !== this.generation || ply !== this.engine.ply() || this.result) return;
    setGame({ thinking: false });
    if (!move) return;
    void this.presenter.idle().then(() => {
      if (gen !== this.generation || ply !== this.engine.ply() || this.result) return;
      if (!this.commit(parseLan(move))) {
        setGame({ engineError: `El motor propuso una jugada ilegal (${move})` });
      }
    });
  }

  // ------------------------------------------------------------ Tablas, abandono, tiempo

  /** Reclama tablas por triple repetición o regla de los 50 movimientos. */
  claimDraw(): void {
    if (this.result || this.replaying) return;
    const reason = this.engine.claimableDraw();
    if (reason && this.remote) return this.humanTurn() ? this.remote.send({ accion: 'reclamar-tablas' }) : undefined;
    if (reason) void this.finish({ winner: null, reason });
  }

  offerDraw(): void {
    if (this.result || this.replaying || !this.config) return;
    if (this.config.mode === 'local') {
      setGame({ drawOffer: this.engine.turn() });
      return;
    }
    if (this.remote) {
      this.remote.send({ accion: 'ofrecer-tablas' });
      setGame({ notice: 'Ofreciste tablas: esperando respuesta' });
      return;
    }
    // Contra la IA: acepta si no ve ventaja propia y la partida ya está avanzada.
    const score = this.ai.lastScore();
    const accepts = this.engine.ply() >= 30 && score !== null && score <= 15;
    if (accepts) void this.finish({ winner: null, reason: 'agreement' });
    else setGame({ notice: 'El rival rechaza las tablas' });
  }

  answerDraw(accept: boolean): void {
    if (!game().drawOffer) return;
    setGame({ drawOffer: null });
    if (this.remote) return this.remote.send({ accion: 'responder-tablas', acepta: accept });
    if (accept) void this.finish({ winner: null, reason: 'agreement' });
    else setGame({ notice: 'Tablas rechazadas' });
  }

  resign(): void {
    if (this.result || this.replaying || !this.config) return;
    if (this.remote) return this.remote.send({ accion: 'abandonar' });
    const loser = this.config.mode === 'ai' ? this.config.humanColor : this.engine.turn();
    void this.finish({ winner: other(loser), reason: 'resign' });
  }

  private startFlagTimer(): void {
    this.stopFlagTimer();
    if (!this.clock) return;
    this.flagTimer = setInterval(() => this.checkFlag(), 100);
  }

  private stopFlagTimer(): void {
    if (this.flagTimer) clearInterval(this.flagTimer);
    this.flagTimer = null;
  }

  /** Caída de bandera (art. 6.9). */
  checkFlag(): void {
    if (!this.clock || this.result) return;
    const flagged = this.clock.flagged();
    if (!flagged) return;
    // Online decide el servidor, que mide el tiempo sin depender de este navegador.
    if (this.remote) this.remote.poke();
    else void this.finish(this.engine.timeoutResult(flagged));
  }

  private async finish(result: GameResult): Promise<void> {
    if (this.result) return;
    const gen = this.generation;
    this.result = result;
    this.clock?.stop();
    this.stopFlagTimer();
    this.ai.stop();
    setGame({ result, selected: null, targets: [], promotion: null, thinking: false, drawOffer: null, claimable: null, viewPly: null });
    persistence.archive(this.snapshot());
    // Una partida online no toca la partida local que haya quedado guardada.
    if (!this.remote) {
      persistence.clearCurrent();
      setGame({ hasSavedGame: false });
    }

    await this.presenter.idle();
    if (gen !== this.generation) return;
    const human = this.config && this.config.mode !== 'local' ? this.config.humanColor : null;
    if (result.winner) {
      const loser = other(result.winner);
      const king = this.engine.kingSquare(loser);
      if (king) {
        if (result.reason === 'checkmate') await this.presenter.playCheckmate(loser, king, human === loser);
        else await this.presenter.playSurrender(loser, king);
      }
    } else {
      await this.presenter.playDraw();
    }
    if (gen !== this.generation) return;
    setGame({ resultVisible: true });
  }

  // ------------------------------------------------------------ Historial

  /** Muestra la posición tras la jugada `ply` (0 = inicial, null = en vivo). */
  view(ply: number | null): void {
    const total = this.engine.ply();
    const gen = this.generation;
    if (this.replaying && ply === null) ply = total;
    const live = ply === null || (ply >= total && !this.replaying);
    if (this.presenter.busy && !this.replaying) this.presenter.fastForward();
    this.deselect();
    if (live) {
      void this.presenter.idle().then(() => {
        if (gen !== this.generation) return;
        this.presenter.syncTo(this.engine.fen());
        const last = this.engine.history().at(-1);
        setGame({ viewPly: null, lastMove: last ? { from: last.from, to: last.to } : null, ...this.checkState() });
      });
      return;
    }
    const n = Math.max(0, Math.min(total, ply ?? total));
    const rec = n > 0 ? this.engine.history()[n - 1] : null;
    void this.presenter.idle().then(() => {
      if (gen !== this.generation) return;
      this.presenter.syncTo(rec ? rec.fenAfter : this.engine.initialFen());
      setGame({ viewPly: n, lastMove: rec ? { from: rec.from, to: rec.to } : null, check: null, threats: [] });
    });
  }

  /** Avanza una jugada en modo repetición reproduciendo su animación. */
  stepForward(): void {
    const g = game();
    if (g.viewPly === null) return;
    const total = this.engine.ply();
    if (g.viewPly >= total) return;
    const rec = this.engine.history()[g.viewPly];
    const next = g.viewPly + 1;
    if (this.presenter.busy) return this.view(next);
    setGame({ viewPly: next >= total && !this.replaying ? null : next });
    void this.presenter.playMove(rec).then(() =>
      setGame({ lastMove: { from: rec.from, to: rec.to }, ...(game().viewPly === null ? this.checkState() : {}) }),
    );
  }

  // ------------------------------------------------------------ Estado y guardado

  private publish(extra: Partial<ReturnType<typeof game>> = {}): void {
    setGame({
      fen: this.engine.fen(),
      turn: this.engine.turn(),
      history: [...this.engine.history()],
      claimable: this.result ? null : this.engine.claimableDraw(),
      ...extra,
    });
  }

  private resultTag(): string {
    if (!this.result) return '*';
    return this.result.winner === 'w' ? '1-0' : this.result.winner === 'b' ? '0-1' : '1/2-1/2';
  }

  snapshot(): SavedGame {
    const cfg = this.config!;
    const clock = this.clock?.snapshot();
    const date = new Date(this.startedAt);
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      id: this.id,
      version: 1,
      config: cfg,
      ...this.engine.serialize(),
      clockHistory: this.clockHistory,
      clock: clock ? { w: clock.w, b: clock.b } : null,
      result: this.result,
      pgn: this.engine.pgn({
        Event: 'Chess Legends',
        Date: `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`,
        White: cfg.names.w,
        Black: cfg.names.b,
        Result: this.resultTag(),
      }),
      startedAt: this.startedAt,
      updatedAt: Date.now(),
    };
  }

  /** Guarda la partida en curso (se usa al ocultar o cerrar la pestaña, para no perder tiempo de reloj). */
  saveNow(): void {
    this.save();
  }

  private save(): void {
    if (!this.config || this.config.mode === 'online' || this.result || this.replaying) return;
    persistence.saveCurrent(this.snapshot());
    setGame({ hasSavedGame: true });
  }

  getConfig(): GameConfig | null {
    return this.config;
  }
}
