import { describe, expect, it } from 'vitest';
import { ChessEngine, perft, START_FEN } from '../engine/ChessEngine';

const play = (e: ChessEngine, moves: string) => {
  for (const lan of moves.trim().split(/\s+/)) {
    const rec = e.move({ from: lan.slice(0, 2), to: lan.slice(2, 4), promotion: (lan[4] as never) || undefined });
    if (!rec) throw new Error('ilegal: ' + lan);
  }
};

describe('perft desde la posición inicial', () => {
  it.each([
    [1, 20],
    [2, 400],
    [3, 8902],
    [4, 197281],
  ])('profundidad %i = %i', (depth, nodes) => {
    expect(perft(new ChessEngine(), depth)).toBe(nodes);
  });

  it('posición "Kiwipete" profundidad 3 = 97862', () => {
    const e = new ChessEngine('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    expect(perft(e, 3)).toBe(97862);
  });
});

describe('movimientos legales e ilegales', () => {
  it('posición inicial correcta y blancas comienzan', () => {
    const e = new ChessEngine();
    expect(e.fen()).toBe(START_FEN);
    expect(e.turn()).toBe('w');
    expect(e.legalMoves()).toHaveLength(20);
  });

  it('alterna turnos y no deja mover piezas del rival', () => {
    const e = new ChessEngine();
    expect(e.move({ from: 'e7', to: 'e5' })).toBeNull();
    expect(e.move({ from: 'e2', to: 'e4' })).not.toBeNull();
    expect(e.turn()).toBe('b');
    expect(e.move({ from: 'd2', to: 'd4' })).toBeNull();
  });

  it('rechaza jugadas ilegales sin alterar el estado', () => {
    const e = new ChessEngine();
    const fen = e.fen();
    expect(e.move({ from: 'e2', to: 'e5' })).toBeNull(); // peón tres casillas
    expect(e.move({ from: 'f1', to: 'c4' })).toBeNull(); // alfil a través de un peón
    expect(e.move({ from: 'a1', to: 'a4' })).toBeNull(); // torre a través de un peón
    expect(e.move({ from: 'e3', to: 'e4' })).toBeNull(); // casilla vacía
    expect(e.fen()).toBe(fen);
    expect(e.history()).toHaveLength(0);
  });

  it('una pieza clavada no puede abandonar la línea de clavada', () => {
    // El caballo de e2 está clavado por la torre de e8.
    const e = new ChessEngine('4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1');
    expect(e.legalMoves('e2')).toHaveLength(0);
    expect(e.move({ from: 'e2', to: 'c3' })).toBeNull();
    // Un alfil clavado en diagonal sí puede moverse sobre la diagonal.
    const d = new ChessEngine('6k1/8/8/7b/8/5B2/8/3K4 w - - 0 1');
    const targets = d.legalMoves('f3').map((m) => m.to).sort();
    expect(targets).toEqual(['e2', 'g4', 'h5']);
  });

  it('no permite exponer al propio rey ni capturar al rey', () => {
    const e = new ChessEngine('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1');
    // El rey no puede ir a d2/f2 (atacadas por la torre) pero sí capturarla.
    const targets = e.legalMoves('e1').map((m) => m.to).sort();
    expect(targets).toEqual(['d1', 'e2', 'f1']);
    // Ninguna jugada legal de ninguna posición captura un rey.
    const k = new ChessEngine('4k3/4Q3/8/8/8/8/8/4K3 b - - 0 1');
    expect(k.legalMoves().every((m) => m.captured !== 'k')).toBe(true);
  });

  it('en jaque sólo valen las jugadas que lo resuelven', () => {
    const e = new ChessEngine('4k3/8/8/8/8/8/3PQ3/r3K3 w - - 0 1');
    expect(e.inCheck()).toBe(true);
    const moves = e.legalMoves().map((m) => m.from + m.to).sort();
    expect(moves).toEqual(['e1f2', 'e2d1']);
  });
});

describe('enroque', () => {
  const base = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';

  it('corto y largo mueven rey y torre', () => {
    const e = new ChessEngine(base);
    const rec = e.move({ from: 'e1', to: 'g1' })!;
    expect(rec.san).toBe('O-O');
    expect(rec.castle).toEqual({ side: 'k', rookFrom: 'h1', rookTo: 'f1' });
    expect(e.pieceAt('f1')).toEqual({ type: 'r', color: 'w' });
    const rec2 = e.move({ from: 'e8', to: 'c8' })!;
    expect(rec2.san).toBe('O-O-O');
    expect(rec2.castle).toEqual({ side: 'q', rookFrom: 'a8', rookTo: 'd8' });
    expect(e.pieceAt('d8')).toEqual({ type: 'r', color: 'b' });
  });

  it('no se puede enrocar estando en jaque', () => {
    const e = new ChessEngine('r3k2r/8/8/8/8/8/4r3/R3K2R w KQ - 0 1');
    expect(e.inCheck()).toBe(true);
    expect(e.move({ from: 'e1', to: 'g1' })).toBeNull();
    expect(e.move({ from: 'e1', to: 'c1' })).toBeNull();
  });

  it('no se puede enrocar atravesando ni llegando a una casilla atacada', () => {
    const through = new ChessEngine('4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1'); // f1 atacada
    expect(through.move({ from: 'e1', to: 'g1' })).toBeNull();
    const into = new ChessEngine('4k3/8/8/8/8/8/6r1/R3K2R w KQ - 0 1'); // g1 atacada
    expect(into.move({ from: 'e1', to: 'g1' })).toBeNull();
    expect(into.move({ from: 'e1', to: 'c1' })).not.toBeNull();
  });

  it('la torre sí puede pasar por una casilla atacada (b1 en el largo)', () => {
    const e = new ChessEngine('1r2k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    expect(e.move({ from: 'e1', to: 'c1' })).not.toBeNull();
  });

  it('se pierde el derecho al mover rey o torre, y con piezas en medio', () => {
    const e = new ChessEngine(base);
    play(e, 'e1e2 e8e7 e2e1 e7e8');
    expect(e.move({ from: 'e1', to: 'g1' })).toBeNull();
    const r = new ChessEngine(base);
    play(r, 'h1h2 a8a7 h2h1 a7a8');
    expect(r.move({ from: 'e1', to: 'g1' })).toBeNull();
    expect(r.move({ from: 'e1', to: 'c1' })).not.toBeNull();
    const blocked = new ChessEngine();
    expect(blocked.move({ from: 'e1', to: 'g1' })).toBeNull();
  });
});

describe('captura al paso', () => {
  it('captura el peón en su casilla real', () => {
    const e = new ChessEngine();
    play(e, 'e2e4 a7a6 e4e5 d7d5');
    const rec = e.move({ from: 'e5', to: 'd6' })!;
    expect(rec.enPassant).toBe(true);
    expect(rec.captured).toBe('p');
    expect(rec.capturedSquare).toBe('d5');
    expect(e.pieceAt('d5')).toBeNull();
    expect(e.pieceAt('d6')).toEqual({ type: 'p', color: 'w' });
  });

  it('sólo está disponible inmediatamente', () => {
    const e = new ChessEngine();
    play(e, 'e2e4 a7a6 e4e5 d7d5 h2h3 h7h6');
    expect(e.move({ from: 'e5', to: 'd6' })).toBeNull();
  });

  it('es ilegal si deja al propio rey en jaque', () => {
    // Rey blanco en a5, torre negra en h5: capturar al paso abriría la quinta fila.
    const e = new ChessEngine('8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 1');
    expect(e.move({ from: 'e5', to: 'd6' })).toBeNull();
  });
});

describe('promoción', () => {
  const fen = '8/P7/8/8/8/8/7k/K7 w - - 0 1';

  it('exige elegir pieza y admite las cuatro opciones', () => {
    expect(new ChessEngine(fen).move({ from: 'a7', to: 'a8' })).toBeNull();
    for (const p of ['q', 'r', 'b', 'n'] as const) {
      const e = new ChessEngine(fen);
      const rec = e.move({ from: 'a7', to: 'a8', promotion: p })!;
      expect(rec.promotion).toBe(p);
      expect(e.pieceAt('a8')).toEqual({ type: p, color: 'w' });
    }
  });

  it('no admite promocionar a rey o peón ni promocionar fuera de la última fila', () => {
    expect(new ChessEngine(fen).move({ from: 'a7', to: 'a8', promotion: 'k' as never })).toBeNull();
    expect(new ChessEngine(fen).move({ from: 'a7', to: 'a8', promotion: 'p' as never })).toBeNull();
    expect(new ChessEngine().move({ from: 'e2', to: 'e4', promotion: 'q' })).toBeNull();
  });

  it('promoción con captura', () => {
    const e = new ChessEngine('1n6/P7/8/8/8/8/7k/K7 w - - 0 1');
    const rec = e.move({ from: 'a7', to: 'b8', promotion: 'n' })!;
    expect(rec.captured).toBe('n');
    expect(rec.san).toBe('axb8=N');
  });
});

describe('finales de partida', () => {
  it('jaque mate (mate del loco)', () => {
    const e = new ChessEngine();
    play(e, 'f2f3 e7e5 g2g4');
    const rec = e.move({ from: 'd8', to: 'h4' })!;
    expect(rec.checkmate).toBe(true);
    expect(e.automaticResult()).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(e.legalMoves()).toHaveLength(0);
  });

  it('ahogado', () => {
    const e = new ChessEngine('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(e.inCheck()).toBe(false);
    expect(e.automaticResult()).toEqual({ winner: null, reason: 'stalemate' });
  });

  it('posición muerta por material insuficiente', () => {
    const dead = [
      '8/8/4k3/8/8/4K3/8/8 w - - 0 1', // K vs K
      '8/8/4k3/8/8/4KN2/8/8 w - - 0 1', // K+N vs K
      '8/8/4k3/8/8/4KB2/8/8 w - - 0 1', // K+B vs K
      '8/8/2b1k3/8/8/4KB2/8/8 w - - 0 1', // alfiles del mismo color (f3 y c6, claras)
    ];
    for (const fen of dead) expect(new ChessEngine(fen).automaticResult()?.reason, fen).toBe('insufficient');
    const alive = [
      '8/8/4kb2/8/8/3BK3/8/8 w - - 0 1', // alfiles de distinto color: hay mate ayudado
      '8/8/4kn2/8/8/4KN2/8/8 w - - 0 1', // K+N vs K+N
      '8/8/4k3/8/8/4KP2/8/8 w - - 0 1',
      '8/8/4k3/8/8/4KNN1/8/8 w - - 0 1', // dos caballos: mate posible (no forzado)
    ];
    for (const fen of alive) expect(new ChessEngine(fen).automaticResult(), fen).toBeNull();
  });
});

describe('repeticiones', () => {
  const shuffle = 'g1f3 g8f6 f3g1 f6g8';

  it('la triple repetición es reclamable, no automática', () => {
    const e = new ChessEngine();
    play(e, shuffle);
    expect(e.repetitionCount()).toBe(2);
    expect(e.canClaimThreefold()).toBe(false);
    play(e, shuffle);
    expect(e.repetitionCount()).toBe(3);
    expect(e.claimableDraw()).toBe('threefold');
    expect(e.automaticResult()).toBeNull();
  });

  it('la quíntuple repetición termina la partida', () => {
    const e = new ChessEngine();
    play(e, [shuffle, shuffle, shuffle].join(' '));
    expect(e.automaticResult()).toBeNull();
    play(e, shuffle);
    expect(e.repetitionCount()).toBe(5);
    expect(e.automaticResult()).toEqual({ winner: null, reason: 'fivefold' });
  });

  it('distintos derechos de enroque no cuentan como la misma posición', () => {
    const e = new ChessEngine('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    play(e, 'h1h2 h8h7 h2h1 h7h8'); // mismas piezas, sin enroque corto
    expect(e.repetitionCount()).toBe(1);
    play(e, 'h1h2 h8h7 h2h1 h7h8');
    expect(e.repetitionCount()).toBe(2);
  });

  it('la casilla al paso sólo distingue posiciones si la captura es posible', () => {
    // Tras 1.e4 nadie puede capturar al paso: la posición se repite aunque el FEN marque e3.
    const e = new ChessEngine();
    play(e, 'e2e4 g8f6 g1f3 f6g8 f3g1');
    // Posición tras 1.e4 con negras al turno: aparece por segunda vez.
    expect(e.repetitionCount()).toBe(2);
  });
});

describe('reglas de 50 y 75 movimientos', () => {
  it('50 movimientos es reclamable; 75 es automática', () => {
    const e49 = new ChessEngine('8/8/4k3/8/8/4K3/7R/8 w - - 99 80');
    expect(e49.canClaimFiftyMoves()).toBe(false);
    play(e49, 'h2h3');
    expect(e49.claimableDraw()).toBe('fifty');
    expect(e49.automaticResult()).toBeNull();

    const e74 = new ChessEngine('8/8/4k3/8/8/4K3/7R/8 w - - 149 120');
    expect(e74.automaticResult()).toBeNull();
    play(e74, 'h2h3');
    expect(e74.automaticResult()).toEqual({ winner: null, reason: 'seventyfive' });
  });

  it('una captura o un avance de peón reinician la cuenta', () => {
    const e = new ChessEngine('8/8/4k3/8/8/4K3/P6R/8 w - - 99 80');
    play(e, 'a2a3');
    expect(e.halfmoveClock()).toBe(0);
    expect(e.claimableDraw()).toBeNull();
  });

  it('el mate tiene prioridad sobre la regla de los 75', () => {
    const e = new ChessEngine('7k/8/6K1/8/8/8/8/R7 w - - 149 120');
    play(e, 'a1a8');
    expect(e.automaticResult()).toEqual({ winner: 'w', reason: 'checkmate' });
  });
});

describe('pérdida por tiempo', () => {
  it('pierde quien agota su tiempo si el rival puede dar mate', () => {
    const e = new ChessEngine();
    expect(e.timeoutResult('w')).toEqual({ winner: 'b', reason: 'timeout' });
  });

  it('es tablas si el rival no puede dar mate de ninguna forma', () => {
    // Blancas se quedan sin tiempo; negras sólo tienen el rey.
    const lone = new ChessEngine('8/8/4k3/8/8/4K3/PPP5/8 w - - 0 1');
    expect(lone.timeoutResult('w')).toEqual({ winner: null, reason: 'timeout-insufficient' });
    // Rey y caballo contra rey y dama: tampoco hay mate posible.
    const knight = new ChessEngine('8/8/4kn2/8/8/4K3/Q7/8 w - - 0 1');
    expect(knight.timeoutResult('w').winner).toBeNull();
    // Rey y caballo contra rey y peón: existe mate ayudado, así que pierde por tiempo.
    const helpmate = new ChessEngine('8/8/4kn2/8/8/4K3/P7/8 w - - 0 1');
    expect(helpmate.timeoutResult('w')).toEqual({ winner: 'b', reason: 'timeout' });
  });
});

describe('restauración', () => {
  it('reconstruye historial, posición y repeticiones', () => {
    const e = new ChessEngine();
    play(e, 'e2e4 e7e5 g1f3 b8c6 f3g1 c6b8 g1f3 b8c6 f3g1 c6b8');
    const copy = ChessEngine.restore(JSON.parse(JSON.stringify(e.serialize())));
    expect(copy.fen()).toBe(e.fen());
    expect(copy.history().map((r) => r.san)).toEqual(e.history().map((r) => r.san));
    expect(copy.repetitionCount()).toBe(3);
    expect(copy.canClaimThreefold()).toBe(true);
  });

  it('rechaza una partida guardada con jugadas ilegales', () => {
    expect(() => ChessEngine.restore({ startFen: START_FEN, moves: ['e2e5'] })).toThrow();
  });

  it('genera PGN', () => {
    const e = new ChessEngine();
    play(e, 'e2e4 e7e5 g1f3');
    expect(e.pgn()).toBe('1. e4 e5 2. Nf3');
  });
});
