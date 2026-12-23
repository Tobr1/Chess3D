import type { Color } from '../src/types/index.js';
import type { Sala } from './sala.js';

/** Dónde viven las salas. `guardar` sólo escribe si nadie la cambió desde que se leyó. */
export interface Almacen {
  leer(id: string): Promise<{ sala: Sala; presentes: Record<Color, boolean> } | null>;
  crear(sala: Sala): Promise<boolean>;
  guardar(sala: Sala, revAnterior: number): Promise<boolean>;
  marcarPresente(id: string, ficha: string): Promise<void>;
}

/** Una sala sin actividad durante una semana se borra sola. */
const VIDA_S = 7 * 24 * 3600;
const PRESENCIA_S = 25;

const claveSala = (id: string) => `ajedrez:sala:${id}`;
/** Primer carácter de la ficha: 'a' quien creó la sala, 'b' quien se unió. No cambia con la revancha. */
const puesto = (ficha: string) => ficha[0];
const clavePresente = (id: string, puesto: string) => `ajedrez:presente:${id}:${puesto}`;

/** Se guarda «revisión⏎JSON»: el script compara la revisión sin tener que interpretar el JSON. */
const empaquetar = (s: Sala) => `${s.rev}\n${JSON.stringify(s)}`;
const desempaquetar = (v: string) => JSON.parse(v.slice(v.indexOf('\n') + 1)) as Sala;

/** Compara la revisión y escribe en una sola operación atómica. */
const GUARDAR = `local a = redis.call('GET', KEYS[1])
if not a or string.match(a, '^%d+') ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
return 1`;

/** Redis de Upstash por su API REST: funciona desde funciones sin conexión persistente. */
export class AlmacenRedis implements Almacen {
  constructor(
    private url: string,
    private token: string,
  ) {}

  private async comando<T>(...args: (string | number)[]): Promise<T> {
    const r = await fetch(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(6000),
    });
    const d = (await r.json().catch(() => ({}))) as { result?: T; error?: string };
    if (!r.ok || d.error) throw new Error(`Redis respondió ${r.status}: ${d.error ?? 'sin detalle'}`);
    return d.result as T;
  }

  async leer(id: string) {
    const cruda = await this.comando<(string | null)[]>('MGET', claveSala(id), clavePresente(id, 'a'), clavePresente(id, 'b'));
    if (!cruda[0]) return null;
    const sala = desempaquetar(cruda[0]);
    const visto = (c: Color) => {
      const f = sala.fichas[c];
      return !!f && cruda[puesto(f) === 'a' ? 1 : 2] !== null;
    };
    return { sala, presentes: { w: visto('w'), b: visto('b') } };
  }
  async crear(sala: Sala) {
    return (await this.comando<string | null>('SET', claveSala(sala.id), empaquetar(sala), 'NX', 'EX', VIDA_S)) === 'OK';
  }
  async guardar(sala: Sala, revAnterior: number) {
    return (await this.comando<number>('EVAL', GUARDAR, 1, claveSala(sala.id), String(revAnterior), empaquetar(sala), VIDA_S)) === 1;
  }
  async marcarPresente(id: string, ficha: string) {
    await this.comando('SET', clavePresente(id, puesto(ficha)), 1, 'EX', PRESENCIA_S);
  }
}

/** En memoria: para desarrollo y pruebas. Nunca se usa en producción (cada función vería otra). */
export class AlmacenMemoria implements Almacen {
  private salas = new Map<string, string>();
  private vistos = new Map<string, number>();
  async leer(id: string) {
    const cruda = this.salas.get(id);
    if (!cruda) return null;
    const sala = JSON.parse(cruda) as Sala;
    const visto = (c: Color) => Date.now() - (this.vistos.get(`${id}:${sala.fichas[c]}`) ?? 0) < PRESENCIA_S * 1000;
    return { sala, presentes: { w: visto('w'), b: visto('b') } };
  }
  async crear(sala: Sala) {
    if (this.salas.has(sala.id)) return false;
    this.salas.set(sala.id, JSON.stringify(sala));
    return true;
  }
  async guardar(sala: Sala, revAnterior: number) {
    const cruda = this.salas.get(sala.id);
    if (!cruda || (JSON.parse(cruda) as Sala).rev !== revAnterior) return false;
    this.salas.set(sala.id, JSON.stringify(sala));
    return true;
  }
  async marcarPresente(id: string, ficha: string) {
    this.vistos.set(`${id}:${ficha}`, Date.now());
  }
}
