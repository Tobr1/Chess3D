import type { RemoteGame } from '../engine/GameController';
import { game, setGame } from '../stores/gameStore';
import type { Color, TimeControl } from '../types';
import type { AccionOnline, InvitacionOnline, VistaOnline } from './protocolo';

/** Lo que el cliente online necesita del controlador. */
export interface OnlineTable {
  applyOnline(view: VistaOnline, remote: RemoteGame): void;
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
type Respuesta = { ficha?: string; vista?: VistaOnline; invitacion?: InvitacionOnline };

/** Rechazo del servidor (la conexión funciona, pero lo pedido no corresponde). */
class Rechazo extends Error {
  constructor(
    readonly codigo: string,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

const URL_API = '/api/partida';
const CLAVE = 'chess-legends:online';
const PRESENCIA_MS = 10_000;

interface Guardada {
  sala: string;
  ficha: string;
  terminada?: boolean;
}

function guardadas(): Guardada[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
    return Array.isArray(v) ? (v as Guardada[]) : [];
  } catch {
    return [];
  }
}

function guardar(g: Guardada): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify([g, ...guardadas().filter((x) => x.sala !== g.sala)].slice(0, 10)));
  } catch {
    /* sin almacenamiento: la partida sigue mientras no se cierre la pestaña */
  }
}

function olvidar(sala: string): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(guardadas().filter((x) => x.sala !== sala)));
  } catch {
    /* nada */
  }
}

/**
 * Partida online de este navegador. Consulta el estado cada pocos segundos, envía las acciones en
 * orden y las reintenta si se corta la conexión. El servidor decide; aquí nunca se inventa estado.
 */
export class OnlineClient implements RemoteGame {
  private sala = '';
  private ficha = '';
  /** Invalida respuestas de una sala que ya se dejó. */
  private sesion = 0;
  /** Cambia con cada acción: descarta consultas que salieron antes. */
  private envios = 0;
  private cola: AccionOnline[] = [];
  private enviando = false;
  private consultando = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private fallos = 0;
  private ultima: VistaOnline | null = null;
  private presenteEn = 0;
  private tituloBase = typeof document !== 'undefined' ? document.title : '';

  constructor(
    private table: OnlineTable,
    private pedirHttp: Fetch = (u, i) => fetch(u, i),
  ) {}

  // ------------------------------------------------------------ Entrar y salir

  /** Crea una sala y queda esperando al amigo. */
  async crear(nombre: string, color: Color | 'random', ritmo: TimeControl | null): Promise<void> {
    await this.entrar(() => this.pedir({ accion: 'crear', nombre, color, ritmo }));
  }

  /** Se une a la sala de un link compartido. */
  async unirse(sala: string, nombre: string): Promise<void> {
    await this.entrar(() => this.pedir({ accion: 'unirse', sala, nombre }));
  }

  private async entrar(pedido: () => Promise<Respuesta>): Promise<void> {
    if (game().onlineBusy) return;
    setGame({ onlineBusy: true, onlineError: null });
    try {
      const r = await pedido();
      if (!r.ficha || !r.vista) throw new Error('respuesta incompleta');
      this.conectar(r.vista.sala, r.ficha);
      guardar({ sala: this.sala, ficha: this.ficha });
      this.recibir(r.vista);
    } catch (e) {
      setGame({ onlineError: mensaje(e) });
    } finally {
      setGame({ onlineBusy: false });
    }
  }

  /** Abre el link: vuelve a la partida si ya era jugador; si no, muestra la invitación. */
  async abrir(sala: string): Promise<void> {
    const mia = guardadas().find((g) => g.sala === sala);
    setGame({ screen: 'online', online: null, invite: null, onlineError: null, onlineBusy: true });
    try {
      const r = await this.pedirConReintento(() => this.consultar(sala, mia?.ficha ?? ''));
      if (r.vista && mia) {
        this.conectar(sala, mia.ficha);
        this.recibir(r.vista);
      } else if (r.invitacion) {
        setGame({ invite: r.invitacion });
      }
    } catch (e) {
      if (e instanceof Rechazo && e.codigo === 'no-existe') olvidar(sala);
      setGame({ onlineError: mensaje(e), onlinePending: this.pendiente() });
    } finally {
      setGame({ onlineBusy: false });
    }
  }

  abrirDesdeUrl(): void {
    const sala = new URLSearchParams(location.search).get('sala');
    setGame({ onlinePending: this.pendiente() });
    if (sala) void this.abrir(sala);
  }

  /** Última partida online sin terminar de este navegador. */
  private pendiente(): string | null {
    return guardadas().find((g) => !g.terminada)?.sala ?? null;
  }

  private conectar(sala: string, ficha: string): void {
    this.cortar();
    this.sala = sala;
    this.ficha = ficha;
    const url = new URL(location.href);
    url.searchParams.set('sala', sala);
    history.replaceState(null, '', url);
  }

  private cortar(): void {
    this.sesion++;
    this.sala = '';
    this.ficha = '';
    this.cola = [];
    this.enviando = false;
    this.consultando = false;
    this.fallos = 0;
    this.ultima = null;
    this.presenteEn = 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Deja la pantalla de la partida. La sala sigue en el servidor y se puede volver a entrar. */
  close(): void {
    this.cortar();
    if (typeof document !== 'undefined') document.title = this.tituloBase;
    const url = new URL(location.href);
    url.searchParams.delete('sala');
    history.replaceState(null, '', url);
    setGame({ online: null, invite: null, onlineError: null, onlinePending: this.pendiente() });
  }

  // ------------------------------------------------------------ Acciones de la partida

  send(a: AccionOnline): void {
    this.cola.push(a);
    void this.vaciarCola();
  }

  /** Adelanta la próxima consulta (se cayó una bandera, volvió la pestaña). */
  poke(): void {
    if (this.sala && !this.consultando && !this.enviando) this.programar(0);
  }

  private async vaciarCola(): Promise<void> {
    if (this.enviando) return;
    this.enviando = true;
    const sesion = this.sesion;
    let vista: VistaOnline | undefined;
    while (this.cola.length > 0) {
      this.envios++;
      try {
        const r = await this.pedir({ ...this.cola[0], sala: this.sala }, this.ficha);
        if (sesion !== this.sesion) return;
        this.cola.shift();
        this.conexion(true);
        vista = r.vista;
      } catch (e) {
        if (sesion !== this.sesion) return;
        if (e instanceof Rechazo) {
          // El servidor no la aceptó: lo que siga en la cola partía de un estado equivocado.
          this.cola = [];
          vista = undefined;
          setGame({ notice: e.message });
        } else {
          this.conexion(false);
          await new Promise((r) => setTimeout(r, this.espera()));
          if (sesion !== this.sesion) return;
        }
      }
    }
    this.envios++;
    this.enviando = false;
    if (vista) this.recibir(vista);
    this.programar(vista ? undefined : 0);
  }

  // ------------------------------------------------------------ Consulta periódica

  private programar(ms = this.ritmoConsulta()): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sondear(), ms);
  }

  /** Más seguido cuando se espera al rival; con calma en el turno propio o en segundo plano. */
  private ritmoConsulta(): number {
    const v = this.ultima;
    if (this.fallos > 0) return this.espera();
    if (!v || (typeof document !== 'undefined' && document.hidden)) return 4000;
    if (v.estado !== 'jugando') return 2500;
    return (v.jugadas.length % 2 === 0 ? 'w' : 'b') === v.color ? 3000 : 1000;
  }

  private espera(): number {
    return Math.min(8000, 700 * 2 ** Math.min(4, this.fallos));
  }

  private async sondear(): Promise<void> {
    if (!this.sala || this.enviando || this.consultando) return;
    this.consultando = true;
    const { sesion, envios } = this;
    try {
      const r = await this.consultar(this.sala, this.ficha);
      if (sesion !== this.sesion) return;
      this.conexion(true);
      // Si mientras tanto se envió algo, esta respuesta puede ser vieja.
      if (r.vista && envios === this.envios) this.recibir(r.vista);
    } catch (e) {
      if (sesion !== this.sesion) return;
      if (e instanceof Rechazo && e.codigo === 'no-existe') {
        olvidar(this.sala);
        this.cortar();
        setGame({ notice: e.message, onlineError: e.message, onlinePending: this.pendiente() });
        return;
      }
      this.conexion(false);
    }
    this.consultando = false;
    if (!this.enviando) this.programar();
  }

  private conexion(ok: boolean): void {
    this.fallos = ok ? 0 : this.fallos + 1;
    const o = game().online;
    // Un tropiezo aislado no se anuncia.
    const conectado = this.fallos < 2;
    if (o && o.connected !== conectado) setGame({ online: { ...o, connected: conectado } });
  }

  private recibir(v: VistaOnline): void {
    if (this.ultima && v.rev < this.ultima.rev) return;
    this.ultima = v;
    const rival: Color = v.color === 'w' ? 'b' : 'w';
    setGame({
      online: {
        room: v.sala,
        color: v.color,
        waiting: v.estado === 'esperando',
        connected: true,
        rivalOnline: v.rivalPresente,
        rematchMine: v.revancha[v.color],
        rematchRival: v.revancha[rival],
        timeControl: v.ritmo,
      },
      invite: null,
    });
    if (v.estado === 'esperando') setGame({ screen: 'online' });
    else this.table.applyOnline(v, this);
    if (typeof document !== 'undefined') {
      const miTurno = v.estado === 'jugando' && (v.jugadas.length % 2 === 0 ? 'w' : 'b') === v.color;
      document.title = miTurno ? `Tu turno · ${this.tituloBase}` : this.tituloBase;
    }
    if (this.sala) {
      const g = guardadas().find((x) => x.sala === this.sala);
      const terminada = v.estado === 'terminada';
      if (g && !!g.terminada !== terminada) guardar({ ...g, terminada });
      if (!this.enviando && !this.consultando) this.programar();
    }
  }

  // ------------------------------------------------------------ HTTP

  private async consultar(sala: string, ficha: string): Promise<Respuesta> {
    const q = new URLSearchParams({ sala });
    if (Date.now() - this.presenteEn > PRESENCIA_MS) {
      q.set('presente', '1');
      this.presenteEn = Date.now();
    }
    return this.http(`${URL_API}?${q}`, { headers: ficha ? { Authorization: `Bearer ${ficha}` } : {} });
  }

  private pedir(cuerpo: object, ficha = ''): Promise<Respuesta> {
    return this.http(URL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(ficha ? { Authorization: `Bearer ${ficha}` } : {}) },
      body: JSON.stringify(cuerpo),
    });
  }

  private async http(url: string, init: RequestInit): Promise<Respuesta> {
    const r = await this.pedirHttp(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(9000) });
    const d = (await r.json().catch(() => null)) as (Respuesta & { error?: string; mensaje?: string }) | null;
    if (r.ok && d) return d;
    // 4xx y "sin configurar" son respuestas definitivas; el resto se reintenta.
    if (d?.error && (r.status < 500 || d.error === 'sin-configurar')) throw new Rechazo(d.error, d.mensaje ?? 'No se pudo completar');
    throw new Error(`HTTP ${r.status}`);
  }

  private async pedirConReintento(f: () => Promise<Respuesta>): Promise<Respuesta> {
    for (let i = 0; ; i++) {
      try {
        return await f();
      } catch (e) {
        if (e instanceof Rechazo || i >= 2) throw e;
        await new Promise((r) => setTimeout(r, 800));
      }
    }
  }
}

function mensaje(e: unknown): string {
  return e instanceof Rechazo ? e.message : 'No se pudo conectar con el servidor de partidas. Revisá tu conexión.';
}

export const linkDeSala = (sala: string): string => `${location.origin}${location.pathname}?sala=${sala}`;
