import { ChessEngine, parseLan, START_FEN } from '../src/engine/ChessEngine.js';
import type { AccionOnline, InvitacionOnline, VistaOnline } from '../src/online/protocolo.js';
import type { Color, GameResult, TimeControl } from '../src/types/index.js';

/**
 * Lógica de una partida online. Pura: recibe la hora por parámetro y no conoce HTTP ni la base.
 * El servidor es la autoridad: valida cada jugada con el mismo motor reglamentario que usa el
 * juego, lleva los relojes y decide los resultados. El navegador sólo propone.
 */
export interface Sala {
  id: string;
  /** Aumenta con cada cambio; sirve para guardar sin pisar cambios simultáneos. */
  rev: number;
  /** Número de partida dentro de la sala (la revancha la incrementa). */
  partida: number;
  estado: 'esperando' | 'jugando' | 'terminada';
  ritmo: TimeControl | null;
  nombres: Record<Color, string>;
  /** Credencial secreta de cada jugador. Nunca sale en una vista. */
  fichas: Record<Color, string | null>;
  jugadas: string[];
  /** Tiempo restante al comienzo del turno actual. */
  reloj: Record<Color, number> | null;
  turnoDesde: number;
  oferta: Color | null;
  resultado: GameResult | null;
  revancha: Record<Color, boolean>;
}

/**
 * Cada turno tiene estos milisegundos sin costo: cubren el viaje por la red y la animación de la
 * jugada rival, que en una partida local detienen el reloj.
 */
export const GRACIA_MS = 4000;
/** El reloj empieza a correr cuando ambos hicieron su primera jugada. */
const JUGADAS_SIN_RELOJ = 2;

export class ErrorSala extends Error {
  constructor(
    readonly codigo: string,
    mensaje: string,
    readonly http = 409,
  ) {
    super(mensaje);
  }
}

const otro = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const motor = (s: Sala) => ChessEngine.restore({ startFen: START_FEN, moves: s.jugadas });
const turno = (s: Sala): Color => (s.jugadas.length % 2 === 0 ? 'w' : 'b');

export function limpiarNombre(v: unknown, porDefecto: string): string {
  // eslint-disable-next-line no-control-regex
  const n = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 18) : '';
  return n || porDefecto;
}

export function limpiarRitmo(v: unknown): TimeControl | null {
  if (v === null || v === undefined) return null;
  const { initialMs, incrementMs } = v as Partial<TimeControl>;
  const ok = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
  if (!ok(initialMs, 10_000, 3 * 3_600_000) || !ok(incrementMs, 0, 60_000)) throw new ErrorSala('ritmo-invalido', 'El ritmo de juego no es válido', 400);
  return { initialMs, incrementMs };
}

export function crearSala(d: { id: string; ficha: string; nombre: string; color: Color; ritmo: TimeControl | null }): Sala {
  return {
    id: d.id,
    rev: 1,
    partida: 1,
    estado: 'esperando',
    ritmo: d.ritmo,
    nombres: { w: d.color === 'w' ? d.nombre : '', b: d.color === 'b' ? d.nombre : '' },
    fichas: { w: d.color === 'w' ? d.ficha : null, b: d.color === 'b' ? d.ficha : null },
    jugadas: [],
    reloj: d.ritmo ? { w: d.ritmo.initialMs, b: d.ritmo.initialMs } : null,
    turnoDesde: 0,
    oferta: null,
    resultado: null,
    revancha: { w: false, b: false },
  };
}

export function unirse(s: Sala, ficha: string, nombre: string, ahora: number): Color {
  const libre: Color | null = s.fichas.w === null ? 'w' : s.fichas.b === null ? 'b' : null;
  if (!libre) throw new ErrorSala('sala-llena', 'La partida ya tiene dos jugadores');
  s.fichas[libre] = ficha;
  s.nombres[libre] = nombre;
  s.estado = 'jugando';
  s.turnoDesde = ahora;
  return libre;
}

export function colorDe(s: Sala, ficha: string | null): Color | null {
  if (!ficha) return null;
  return s.fichas.w === ficha ? 'w' : s.fichas.b === ficha ? 'b' : null;
}

/** Relojes en este instante, con la gracia del turno ya descontada. */
function relojAhora(s: Sala, ahora: number): VistaOnline['reloj'] {
  if (!s.reloj) return null;
  const corre = s.estado === 'jugando' && s.jugadas.length >= JUGADAS_SIN_RELOJ ? turno(s) : null;
  const r = { w: s.reloj.w, b: s.reloj.b, corre, gracia: 0 };
  if (corre) {
    const pasado = Math.max(0, ahora - s.turnoDesde);
    r[corre] = Math.max(0, r[corre] - Math.max(0, pasado - GRACIA_MS));
    r.gracia = Math.max(0, GRACIA_MS - pasado);
  }
  return r;
}

function terminar(s: Sala, resultado: GameResult, ahora: number): void {
  const r = relojAhora(s, ahora);
  if (r) s.reloj = { w: r.w, b: r.b };
  s.estado = 'terminada';
  s.resultado = resultado;
  s.oferta = null;
}

/** Caída de bandera. Devuelve true si la sala cambió. */
export function revisarBandera(s: Sala, ahora: number): boolean {
  const r = relojAhora(s, ahora);
  if (!r?.corre || r[r.corre] > 0) return false;
  terminar(s, motor(s).timeoutResult(r.corre), ahora);
  return true;
}

/** Aplica la acción de un jugador. Devuelve false si no hay nada que guardar. */
export function aplicar(s: Sala, color: Color, a: AccionOnline, ahora: number): boolean {
  if (a.accion === 'revancha') {
    if (s.estado !== 'terminada') throw new ErrorSala('en-juego', 'La partida todavía no terminó');
    if (s.revancha[color]) return false;
    s.revancha[color] = true;
    if (s.revancha[otro(color)]) {
      // Los dos aceptaron: partida nueva con los colores cambiados.
      s.partida++;
      s.nombres = { w: s.nombres.b, b: s.nombres.w };
      s.fichas = { w: s.fichas.b, b: s.fichas.w };
      s.jugadas = [];
      s.reloj = s.ritmo ? { w: s.ritmo.initialMs, b: s.ritmo.initialMs } : null;
      s.turnoDesde = ahora;
      s.oferta = null;
      s.resultado = null;
      s.revancha = { w: false, b: false };
      s.estado = 'jugando';
    }
    return true;
  }

  // Reintento de una jugada que ya había llegado: no es un error.
  if (a.accion === 'jugar' && a.partida === s.partida && s.jugadas[a.ply] === a.jugada && a.ply % 2 === (color === 'w' ? 0 : 1)) return false;
  if (s.estado === 'esperando') throw new ErrorSala('sin-rival', 'Todavía no entró tu amigo');
  if (s.estado === 'terminada') throw new ErrorSala('terminada', 'La partida ya terminó');

  switch (a.accion) {
    case 'jugar': {
      if (a.partida !== s.partida || a.ply !== s.jugadas.length || turno(s) !== color) throw new ErrorSala('desfasada', 'No es tu turno');
      if (typeof a.jugada !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(a.jugada)) throw new ErrorSala('ilegal', 'Jugada inválida', 400);
      const m = motor(s);
      if (!m.move(parseLan(a.jugada))) throw new ErrorSala('ilegal', 'Jugada ilegal', 400);
      const r = relojAhora(s, ahora);
      if (r && s.ritmo) {
        s.reloj = { w: r.w, b: r.b };
        if (r.corre) s.reloj[color] += s.ritmo.incrementMs;
      }
      s.jugadas.push(a.jugada);
      s.turnoDesde = ahora;
      // Jugar rechaza la oferta del rival; la propia sigue en pie hasta que conteste.
      if (s.oferta === otro(color)) s.oferta = null;
      const fin = m.automaticResult();
      if (fin) terminar(s, fin, ahora);
      return true;
    }
    case 'abandonar':
      terminar(s, { winner: otro(color), reason: 'resign' }, ahora);
      return true;
    case 'ofrecer-tablas':
      if (s.oferta === color) return false;
      // Si el rival ya las había ofrecido, ofrecerlas equivale a aceptar.
      if (s.oferta) terminar(s, { winner: null, reason: 'agreement' }, ahora);
      else s.oferta = color;
      return true;
    case 'responder-tablas':
      if (s.oferta !== otro(color)) throw new ErrorSala('sin-oferta', 'La oferta de tablas ya no está vigente');
      if (a.acepta === true) terminar(s, { winner: null, reason: 'agreement' }, ahora);
      else s.oferta = null;
      return true;
    case 'reclamar-tablas': {
      const motivo = motor(s).claimableDraw();
      if (!motivo || turno(s) !== color) throw new ErrorSala('sin-reclamo', 'No podés reclamar tablas en esta posición');
      terminar(s, { winner: null, reason: motivo }, ahora);
      return true;
    }
    default:
      throw new ErrorSala('accion-desconocida', 'Acción desconocida', 400);
  }
}

/** Lo que ve un jugador. Las fichas nunca se incluyen. */
export function vista(s: Sala, color: Color, ahora: number, rivalPresente: boolean): VistaOnline {
  return {
    sala: s.id,
    rev: s.rev,
    partida: s.partida,
    color,
    estado: s.estado,
    nombres: s.nombres,
    ritmo: s.ritmo,
    jugadas: s.jugadas,
    reloj: relojAhora(s, ahora),
    oferta: s.oferta,
    resultado: s.resultado,
    revancha: s.revancha,
    rivalPresente,
  };
}

/** Lo que ve quien abre el link sin ser jugador. */
export function invitacion(s: Sala): InvitacionOnline {
  const libre: Color | null = s.fichas.w === null ? 'w' : s.fichas.b === null ? 'b' : null;
  return { sala: s.id, libre, anfitrion: libre ? s.nombres[otro(libre)] : '', ritmo: s.ritmo };
}
