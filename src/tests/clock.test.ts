import { describe, expect, it } from 'vitest';
import { formatClock, GameClock } from '../engine/GameClock';

const make = (initial = 60_000, inc = 0) => {
  let t = 0;
  const clock = new GameClock({ initialMs: initial, incrementMs: inc }, () => t);
  return { clock, advance: (ms: number) => (t += ms) };
};

describe('GameClock', () => {
  it('sólo descuenta al bando activo', () => {
    const { clock, advance } = make();
    clock.start('w');
    advance(5000);
    expect(clock.time('w')).toBe(55_000);
    expect(clock.time('b')).toBe(60_000);
    clock.press('w');
    advance(3000);
    expect(clock.time('w')).toBe(55_000);
    expect(clock.time('b')).toBe(57_000);
  });

  it('suma el incremento al completar la jugada', () => {
    const { clock, advance } = make(60_000, 2000);
    clock.start('w');
    advance(1000);
    clock.press('w');
    expect(clock.time('w')).toBe(61_000);
  });

  it('ignora una pulsación del bando que no está al turno (sin jugadas duplicadas)', () => {
    const { clock, advance } = make(60_000, 2000);
    clock.start('w');
    clock.press('w');
    clock.press('w');
    advance(1000);
    expect(clock.time('w')).toBe(62_000);
    expect(clock.time('b')).toBe(59_000);
  });

  it('las animaciones no consumen tiempo (hold/release)', () => {
    const { clock, advance } = make();
    clock.start('w');
    advance(1000);
    clock.press('w');
    clock.hold();
    advance(2500); // animación de captura
    expect(clock.time('b')).toBe(60_000);
    expect(clock.snapshot().running).toBeNull();
    clock.release();
    advance(1000);
    expect(clock.time('b')).toBe(59_000);
    expect(clock.snapshot().running).toBe('b');
  });

  it('detecta la caída de bandera y no baja de cero', () => {
    const { clock, advance } = make(1000);
    clock.start('b');
    expect(clock.flagged()).toBeNull();
    advance(5000);
    expect(clock.flagged()).toBe('b');
    expect(clock.time('b')).toBe(0);
  });

  it('no regala incremento a quien ya agotó su tiempo', () => {
    const { clock, advance } = make(1000, 5000);
    clock.start('w');
    advance(2000);
    clock.press('w');
    expect(clock.time('w')).toBe(0);
  });

  it('restaura tiempos guardados', () => {
    const { clock, advance } = make();
    clock.restore({ w: 12_345, b: 54_321 });
    advance(9999);
    expect(clock.snapshot()).toEqual({ w: 12_345, b: 54_321, running: null });
  });

  it('formatea el tiempo', () => {
    expect(formatClock(600_000)).toBe('10:00');
    expect(formatClock(61_000)).toBe('01:01');
    expect(formatClock(9_400)).toBe('0:09.4');
    expect(formatClock(3_725_000)).toBe('1:02:05');
    expect(formatClock(-5)).toBe('0:00.0');
  });
});
