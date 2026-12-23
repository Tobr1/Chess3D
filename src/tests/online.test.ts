import { describe, expect, it } from 'vitest';
import { AlmacenMemoria, type Almacen } from '../../server/almacen';
import { atender } from '../../server/http';
import { aplicar, crearSala, GRACIA_MS, revisarBandera, unirse, vista, type Sala } from '../../server/sala';
import type { VistaOnline } from '../online/protocolo';
import type { Color } from '../types';

const T0 = 1_000_000;
function sala(ritmo: { initialMs: number; incrementMs: number } | null = null): Sala {
  const s = crearSala({ id: 'AAAAAAAAAA', ficha: 'aX', nombre: 'Ana', color: 'w', ritmo });
  unirse(s, 'bX', 'Beto', T0);
  return s;
}
const jugar = (s: Sala, lan: string, ahora = T0, color: Color = s.jugadas.length % 2 ? 'b' : 'w') =>
  aplicar(s, color, { accion: 'jugar', partida: s.partida, ply: s.jugadas.length, jugada: lan }, ahora);

describe('sala online: reglas', () => {
  it('rechaza jugadas ilegales, fuera de turno y de otra partida', () => {
    const s = sala();
    expect(() => jugar(s, 'e2e5')).toThrow('ilegal');
    expect(() => jugar(s, 'e7e5', T0, 'b')).toThrow('No es tu turno');
    expect(() => aplicar(s, 'w', { accion: 'jugar', partida: 9, ply: 0, jugada: 'e2e4' }, T0)).toThrow();
    expect(s.jugadas).toEqual([]);
  });

  it('un reintento de la misma jugada no la duplica', () => {
    const s = sala();
    expect(jugar(s, 'e2e4')).toBe(true);
    expect(aplicar(s, 'w', { accion: 'jugar', partida: 1, ply: 0, jugada: 'e2e4' }, T0)).toBe(false);
    expect(s.jugadas).toEqual(['e2e4']);
  });

  it('detecta el mate y no admite más jugadas', () => {
    const s = sala();
    for (const m of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) jugar(s, m);
    expect(s.resultado).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(() => jugar(s, 'e2e4')).toThrow('ya terminó');
  });

  it('tablas: ofrecer, rechazar jugando y aceptar', () => {
    const s = sala();
    aplicar(s, 'b', { accion: 'ofrecer-tablas' }, T0);
    expect(() => aplicar(s, 'b', { accion: 'responder-tablas', acepta: true }, T0)).toThrow();
    jugar(s, 'e2e4');
    expect(s.oferta).toBeNull();
    aplicar(s, 'w', { accion: 'ofrecer-tablas' }, T0);
    aplicar(s, 'b', { accion: 'responder-tablas', acepta: true }, T0);
    expect(s.resultado).toEqual({ winner: null, reason: 'agreement' });
  });

  it('no deja reclamar tablas sin motivo', () => {
    expect(() => aplicar(sala(), 'w', { accion: 'reclamar-tablas' }, T0)).toThrow();
  });

  it('la revancha necesita a los dos y cambia los colores', () => {
    const s = sala();
    aplicar(s, 'w', { accion: 'abandonar' }, T0);
    expect(s.resultado?.winner).toBe('b');
    aplicar(s, 'w', { accion: 'revancha' }, T0);
    expect(s.estado).toBe('terminada');
    aplicar(s, 'b', { accion: 'revancha' }, T0);
    expect(s).toMatchObject({ estado: 'jugando', partida: 2, nombres: { w: 'Beto', b: 'Ana' }, fichas: { w: 'bX', b: 'aX' }, jugadas: [], resultado: null });
  });
});

describe('sala online: reloj', () => {
  const ritmo = { initialMs: 60_000, incrementMs: 2000 };
  it('no corre hasta la primera jugada de cada uno, y descuenta la gracia', () => {
    const s = sala(ritmo);
    jugar(s, 'e2e4', T0 + 50_000);
    jugar(s, 'e7e5', T0 + 90_000);
    expect(s.reloj).toEqual({ w: 60_000, b: 60_000 });
    // 10 s de turno − 4 s de gracia + 2 s de incremento
    jugar(s, 'g1f3', T0 + 100_000);
    expect(s.reloj).toEqual({ w: 60_000 - (10_000 - GRACIA_MS) + 2000, b: 60_000 });
  });

  it('la bandera cae en el servidor, aunque nadie juegue', () => {
    const s = sala(ritmo);
    jugar(s, 'e2e4');
    jugar(s, 'e7e5');
    expect(revisarBandera(s, T0 + 60_000 + GRACIA_MS - 1)).toBe(false);
    expect(revisarBandera(s, T0 + 60_000 + GRACIA_MS)).toBe(true);
    expect(s.resultado).toEqual({ winner: 'b', reason: 'timeout' });
    expect(vista(s, 'w', T0 + 999_999, true).reloj).toMatchObject({ w: 0, corre: null });
  });
});

describe('API de partidas', () => {
  const pedir = async (alm: Almacen | null, cuerpo: object | null, ficha = '', consulta = '') => {
    const r = await atender(
      new Request(`http://x/api/partida${consulta}`, { method: cuerpo ? 'POST' : 'GET', body: cuerpo ? JSON.stringify(cuerpo) : undefined, headers: { authorization: `Bearer ${ficha}` } }),
      alm,
    );
    return { status: r.status, texto: await r.clone().text(), d: (await r.json()) as { ficha: string; vista: VistaOnline; invitacion: { libre: Color | null; anfitrion: string }; error: string } };
  };

  it('sin base de datos configurada lo dice, no simula', async () => {
    const r = await pedir(null, { accion: 'crear' });
    expect(r.status).toBe(503);
    expect(r.d.error).toBe('sin-configurar');
  });

  it('crear, invitar, unirse, jugar; las credenciales no se filtran', async () => {
    const alm = new AlmacenMemoria();
    const ana = (await pedir(alm, { accion: 'crear', nombre: 'Ana', color: 'w', ritmo: null })).d;
    const id = ana.vista.sala;
    const inv = await pedir(alm, null, '', `?sala=${id}`);
    expect(inv.d.invitacion).toMatchObject({ libre: 'b', anfitrion: 'Ana' });
    expect(inv.texto).not.toContain(ana.ficha);

    const beto = (await pedir(alm, { accion: 'unirse', sala: id, nombre: 'Beto' })).d;
    expect(beto.vista).toMatchObject({ color: 'b', estado: 'jugando' });
    // Un tercero no puede entrar ni jugar.
    expect((await pedir(alm, { accion: 'unirse', sala: id, nombre: 'Colado' })).d.error).toBe('sala-llena');
    const jugada = { accion: 'jugar', sala: id, partida: 1, ply: 0, jugada: 'e2e4' };
    expect((await pedir(alm, jugada, 'intruso')).status).toBe(403);
    // Las negras no pueden mover por las blancas.
    expect((await pedir(alm, jugada, beto.ficha)).status).toBe(409);
    expect((await pedir(alm, jugada, ana.ficha)).d.vista.jugadas).toEqual(['e2e4']);
    const r = await pedir(alm, null, beto.ficha, `?sala=${id}&presente=1`);
    expect(r.d.vista.jugadas).toEqual(['e2e4']);
    expect(r.texto).not.toContain(ana.ficha);
    expect((await pedir(alm, null, ana.ficha, `?sala=${id}`)).d.vista.rivalPresente).toBe(true);
  });

  it('dos personas abriendo el link a la vez: entra una sola', async () => {
    const alm = new AlmacenMemoria();
    const id = (await pedir(alm, { accion: 'crear', nombre: 'Ana', color: 'w', ritmo: null })).d.vista.sala;
    const r = await Promise.all([1, 2, 3].map((n) => pedir(alm, { accion: 'unirse', sala: id, nombre: `J${n}` })));
    expect(r.filter((x) => x.status === 200)).toHaveLength(1);
  });

  it('datos inválidos no rompen el servidor', async () => {
    const alm = new AlmacenMemoria();
    expect((await pedir(alm, { accion: 'crear', ritmo: { initialMs: -1, incrementMs: 0 } })).status).toBe(400);
    expect((await pedir(alm, { accion: 'jugar', sala: { a: 1 } })).status).toBe(404);
    expect((await pedir(alm, null, '', '?sala=../../x')).status).toBe(404);
    expect((await pedir(alm, { accion: 'crear', nombre: 'x'.repeat(5000) })).status).toBe(413);
  });
});
