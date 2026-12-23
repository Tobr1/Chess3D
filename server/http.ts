import { randomBytes, randomInt } from 'node:crypto';
import type { AccionOnline } from '../src/online/protocolo.js';
import type { Color } from '../src/types/index.js';
import { AlmacenRedis, type Almacen } from './almacen.js';
import { porConexion, porHttp } from './redis.js';
import { aplicar, colorDe, crearSala, ErrorSala, invitacion, limpiarNombre, limpiarRitmo, revisarBandera, unirse, vista, type Sala } from './sala.js';

const LETRAS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
const nuevaId = () => Array.from({ length: 10 }, () => LETRAS[randomInt(LETRAS.length)]).join('');
const nuevaFicha = (puesto: 'a' | 'b') => puesto + randomBytes(24).toString('base64url');
const otro = (c: Color): Color => (c === 'w' ? 'b' : 'w');

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

/** Base según las claves que haya: las de Upstash (KV_REST_API_*) o la de Redis (REDIS_URL). */
export function almacenDesdeEntorno(env: Record<string, string | undefined>): Almacen | null {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return new AlmacenRedis(porHttp(url, token));
  const directa = env.REDIS_URL || env.KV_URL;
  return directa ? new AlmacenRedis(porConexion(directa)) : null;
}

/** Lee, modifica y guarda sin pisar cambios simultáneos: si otro guardó antes, se reintenta. */
async function modificar<T>(alm: Almacen, id: string, cambio: (s: Sala, presentes: Record<Color, boolean>) => { cambio: boolean; valor: () => T }): Promise<T> {
  for (let i = 0; i < 6; i++) {
    const leida = await alm.leer(id);
    if (!leida) throw new ErrorSala('no-existe', 'Esta partida no existe o ya venció', 404);
    const rev = leida.sala.rev;
    const r = cambio(leida.sala, leida.presentes);
    if (!r.cambio) return r.valor();
    leida.sala.rev = rev + 1;
    if (await alm.guardar(leida.sala, rev)) return r.valor();
  }
  throw new ErrorSala('ocupada', 'La partida está ocupada, probá de nuevo', 503);
}

/** Único punto de entrada: GET consulta, POST crea, une o juega. */
export async function atender(req: Request, alm: Almacen | null): Promise<Response> {
  if (!alm) return json({ error: 'sin-configurar', mensaje: 'El juego online todavía no está configurado en este servidor' }, 503);
  try {
    const ficha = req.headers.get('authorization')?.replace(/^Bearer /, '') || null;
    if (req.method === 'GET') return json(await consultar(alm, new URL(req.url, 'http://local').searchParams, ficha));
    if (req.method !== 'POST') return json({ error: 'metodo', mensaje: 'Método no permitido' }, 405);
    const texto = await req.text();
    if (texto.length > 2000) throw new ErrorSala('muy-grande', 'Pedido demasiado grande', 413);
    let d: Record<string, unknown>;
    try {
      d = JSON.parse(texto) as Record<string, unknown>;
    } catch {
      d = {};
    }
    if (!d || typeof d !== 'object') d = {};
    return json(await actuar(alm, d, ficha));
  } catch (e) {
    if (e instanceof ErrorSala) return json({ error: e.codigo, mensaje: e.message }, e.http);
    console.error('[online]', e);
    return json({ error: 'interno', mensaje: 'El servidor de partidas no responde' }, 500);
  }
}

function idValida(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z0-9]{10}$/.test(v)) throw new ErrorSala('no-existe', 'Esta partida no existe o ya venció', 404);
  return v;
}

async function consultar(alm: Almacen, q: URLSearchParams, ficha: string | null) {
  const id = idValida(q.get('sala'));
  const leida = await alm.leer(id);
  if (!leida) throw new ErrorSala('no-existe', 'Esta partida no existe o ya venció', 404);
  const color = colorDe(leida.sala, ficha);
  if (!color) return { invitacion: invitacion(leida.sala) };
  if (q.has('presente')) await alm.marcarPresente(id, ficha!);
  const ahora = Date.now();
  if (revisarBandera(structuredClone(leida.sala), ahora)) {
    return { vista: await modificar(alm, id, (s, p) => ({ cambio: revisarBandera(s, ahora), valor: () => vista(s, color, ahora, p[otro(color)]) })) };
  }
  return { vista: vista(leida.sala, color, ahora, leida.presentes[otro(color)]) };
}

async function actuar(alm: Almacen, d: Record<string, unknown>, ficha: string | null) {
  const ahora = Date.now();
  if (d.accion === 'crear') {
    const color: Color = d.color === 'w' || d.color === 'b' ? d.color : randomInt(2) ? 'w' : 'b';
    const mia = nuevaFicha('a');
    const sala = crearSala({ id: nuevaId(), ficha: mia, nombre: limpiarNombre(d.nombre, 'Anfitrión'), color, ritmo: limpiarRitmo(d.ritmo) });
    if (!(await alm.crear(sala))) throw new ErrorSala('ocupada', 'No se pudo crear la partida, probá de nuevo', 503);
    return { ficha: mia, vista: vista(sala, color, ahora, false) };
  }
  const id = idValida(d.sala);
  if (d.accion === 'unirse') {
    const mia = nuevaFicha('b');
    return modificar(alm, id, (s) => {
      const color = unirse(s, mia, limpiarNombre(d.nombre, 'Invitado'), ahora);
      return { cambio: true, valor: () => ({ ficha: mia, vista: vista(s, color, ahora, true) }) };
    });
  }
  return modificar(alm, id, (s, p) => {
    const color = colorDe(s, ficha);
    if (!color) throw new ErrorSala('sin-permiso', 'No sos jugador de esta partida', 403);
    // Si se cayó la bandera antes de que llegara la acción, vale la bandera.
    const cambio = revisarBandera(s, ahora) || aplicar(s, color, d as unknown as AccionOnline, ahora);
    // El color puede haber cambiado (la revancha los invierte); la presencia es la del rival de antes.
    return { cambio, valor: () => ({ vista: vista(s, colorDe(s, ficha)!, ahora, p[otro(color)]) }) };
  });
}
