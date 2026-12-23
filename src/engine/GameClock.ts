import type { ClockSnapshot, Color, TimeControl } from '../types';

/**
 * Reloj de partida. Lógica pura: la fuente de tiempo es inyectable para poder probarlo.
 *
 * El tiempo reglamentario está separado de la reproducción visual: mientras una animación
 * se reproduce el controlador llama a `hold()` y nadie consume tiempo; al terminar, `release()`.
 */
export class GameClock {
  private remaining: Record<Color, number>;
  private active: Color | null = null;
  private lastTick = 0;
  private held = false;
  private increment: number;

  constructor(
    control: TimeControl,
    private now: () => number = () => performance.now(),
  ) {
    this.remaining = { w: control.initialMs, b: control.initialMs };
    this.increment = control.incrementMs;
  }

  /** Descuenta el tiempo transcurrido al bando activo. */
  private settle(): void {
    const t = this.now();
    if (this.active && !this.held) {
      this.remaining[this.active] = Math.max(0, this.remaining[this.active] - (t - this.lastTick));
    }
    this.lastTick = t;
  }

  /** Pone en marcha el reloj de `color`. */
  start(color: Color): void {
    this.settle();
    this.active = color;
  }

  /** `color` completó su jugada: suma incremento y pasa el turno. */
  press(color: Color): void {
    this.settle();
    if (this.active !== color) return;
    if (this.remaining[color] > 0) this.remaining[color] += this.increment;
    this.active = color === 'w' ? 'b' : 'w';
  }

  stop(): void {
    this.settle();
    this.active = null;
  }

  /** Congela el reloj (animaciones, pausa) sin cambiar de bando activo. */
  hold(): void {
    this.settle();
    this.held = true;
  }
  release(): void {
    this.settle();
    this.held = false;
  }
  isHeld(): boolean {
    return this.held;
  }

  time(color: Color): number {
    this.settle();
    return this.remaining[color];
  }

  /** Bando al que se le cayó la bandera, si lo hay. */
  flagged(): Color | null {
    this.settle();
    if (this.remaining.w <= 0) return 'w';
    if (this.remaining.b <= 0) return 'b';
    return null;
  }

  snapshot(): ClockSnapshot {
    this.settle();
    return { w: this.remaining.w, b: this.remaining.b, running: this.held ? null : this.active };
  }

  /** Restaura tiempos guardados (el reloj queda detenido). */
  restore(times: { w: number; b: number }): void {
    this.settle();
    this.remaining = { w: times.w, b: times.b };
    this.active = null;
  }
}

export function formatClock(ms: number): string {
  const total = Math.max(0, ms);
  if (total < 10_000) {
    const s = Math.floor(total / 1000);
    const d = Math.floor((total % 1000) / 100);
    return `0:${String(s).padStart(2, '0')}.${d}`;
  }
  const secs = Math.ceil(total / 1000);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
