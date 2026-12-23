/**
 * Síntesis de sonido original: todos los efectos y la música se generan por código
 * (no hay archivos de audio de terceros). Cada función devuelve muestras mono en [-1, 1].
 */
export const SAMPLE_RATE = 22050;
const TAU = Math.PI * 2;

function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

function buffer(seconds: number): Float32Array {
  return new Float32Array(Math.ceil(seconds * SAMPLE_RATE));
}

/** Paso bajo de un polo, en sitio. */
function lowpass(buf: Float32Array, cutoff: number | ((t: number) => number)): Float32Array {
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    const fc = typeof cutoff === 'number' ? cutoff : cutoff(i / SAMPLE_RATE);
    const a = 1 - Math.exp((-TAU * fc) / SAMPLE_RATE);
    y += a * (buf[i] - y);
    buf[i] = y;
  }
  return buf;
}

function highpass(buf: Float32Array, cutoff: number): Float32Array {
  const low = lowpass(buf.slice(), cutoff);
  for (let i = 0; i < buf.length; i++) buf[i] -= low[i];
  return buf;
}

function noise(seconds: number, seed: number): Float32Array {
  const r = seeded(seed);
  const b = buffer(seconds);
  for (let i = 0; i < b.length; i++) b[i] = r();
  return b;
}

function shape(buf: Float32Array, env: (t: number, d: number) => number): Float32Array {
  const d = buf.length / SAMPLE_RATE;
  for (let i = 0; i < buf.length; i++) buf[i] *= env(i / SAMPLE_RATE, d);
  return buf;
}

const decay = (rate: number, attack = 0.004) => (t: number) => Math.min(1, t / attack) * Math.exp(-t * rate);

function tone(seconds: number, freq: number | ((t: number) => number), env: (t: number, d: number) => number, wave: 'sin' | 'saw' | 'tri' = 'sin'): Float32Array {
  const b = buffer(seconds);
  let phase = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SAMPLE_RATE;
    const f = typeof freq === 'number' ? freq : freq(t);
    phase += f / SAMPLE_RATE;
    const p = phase % 1;
    const v = wave === 'sin' ? Math.sin(phase * TAU) : wave === 'saw' ? p * 2 - 1 : 1 - 4 * Math.abs(p - 0.5);
    b[i] = v * env(t, seconds);
  }
  return b;
}

function mix(seconds: number, ...layers: [Float32Array, number, number?][]): Float32Array {
  const out = buffer(seconds);
  for (const [layer, gain, at = 0] of layers) {
    const off = Math.floor(at * SAMPLE_RATE);
    for (let i = 0; i < layer.length && i + off < out.length; i++) out[i + off] += layer[i] * gain;
  }
  return out;
}

function normalize(buf: Float32Array, peak = 0.9): Float32Array {
  let max = 0;
  for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i]));
  if (max > 0) for (let i = 0; i < buf.length; i++) buf[i] = (buf[i] / max) * peak;
  // Fundido final para evitar chasquidos
  const tail = Math.min(buf.length, 300);
  for (let i = 0; i < tail; i++) buf[buf.length - 1 - i] *= i / tail;
  return buf;
}

/** Eco de dos repeticiones: da sensación de sala de piedra. */
function echo(buf: Float32Array, delay: number, _feedback: number, wet: number): Float32Array {
  const d = Math.floor(delay * SAMPLE_RATE);
  const dry = buf.slice();
  for (let i = d; i < buf.length; i++) {
    buf[i] += dry[i - d] * wet + (i >= 2 * d ? dry[i - 2 * d] * wet * 0.45 : 0);
  }
  return buf;
}

/** Cuerda pulsada (Karplus-Strong): timbre de laúd/arpa. */
function pluck(freq: number, seconds: number, seed: number, brightness = 0.5): Float32Array {
  const n = Math.max(2, Math.round(SAMPLE_RATE / freq));
  const r = seeded(seed);
  const line = new Float32Array(n);
  for (let i = 0; i < n; i++) line[i] = r();
  lowpass(line, 1500 + brightness * 5000);
  const out = buffer(seconds);
  let idx = 0;
  const damp = 0.994 - 0.004 * (1 - brightness);
  for (let i = 0; i < out.length; i++) {
    const next = (idx + 1) % n;
    out[i] = line[idx];
    line[idx] = (line[idx] + line[next]) * 0.5 * damp;
    idx = next;
  }
  return out;
}

// ------------------------------------------------------------------ Efectos

const stoneThud = (dur: number, pitch: number, seed: number) =>
  mix(
    dur,
    [shape(lowpass(noise(dur, seed), 900), decay(22)), 0.9],
    [tone(dur, (t) => pitch * (1 + Math.exp(-t * 40) * 0.8), decay(18)), 1],
  );

const whoosh = (dur: number, f0: number, f1: number, seed: number) =>
  shape(
    highpass(lowpass(noise(dur, seed), (t) => f0 + (f1 - f0) * (t / dur)), 180),
    (t, d) => Math.sin(Math.PI * Math.min(1, t / d)) ** 1.5,
  );

const clang = (dur: number, f: number, seed: number) =>
  mix(
    dur,
    [tone(dur, f, decay(6)), 0.5],
    [tone(dur, f * 2.76, decay(8)), 0.35],
    [tone(dur, f * 5.4, decay(12)), 0.22],
    [tone(dur, f * 8.93, decay(18)), 0.14],
    [shape(highpass(noise(0.05, seed), 2500), decay(80)), 0.5],
  );

function shatter(dur: number, seed: number): Float32Array {
  const r = seeded(seed);
  const layers: [Float32Array, number, number?][] = [
    [shape(highpass(noise(dur, seed), 1200), decay(9)), 0.7],
    [shape(lowpass(noise(0.25, seed + 1), 500), decay(16)), 0.9],
  ];
  for (let i = 0; i < 14; i++) {
    const f = 1400 + (r() * 0.5 + 0.5) * 4200;
    const at = (r() * 0.5 + 0.5) * dur * 0.55;
    layers.push([tone(0.18, f, decay(26)), 0.16, at]);
  }
  return mix(dur, ...layers);
}

const shimmer = (dur: number, f0: number, f1: number) =>
  mix(
    dur,
    ...[1, 1.5, 2, 3].map(
      (h, i) =>
        [
          tone(dur, (t) => (f0 + (f1 - f0) * (t / dur) ** 1.4) * h * (1 + 0.006 * Math.sin(t * 34 + i)), (t, d) => Math.sin(Math.PI * Math.min(1, t / d)) ** 0.8),
          0.3 / (i + 1),
        ] as [Float32Array, number],
    ),
  );

function chord(dur: number, freqs: number[], wave: 'sin' | 'saw' | 'tri', env: (t: number, d: number) => number, cutoff = 1400): Float32Array {
  const layers = freqs.flatMap((f, i) => [
    [tone(dur, f * 1.003, env, wave), 0.5] as [Float32Array, number],
    [tone(dur, f * 0.997, env, wave), 0.5] as [Float32Array, number],
  ]);
  return lowpass(mix(dur, ...layers), cutoff);
}

const swell = (a: number, r: number) => (t: number, d: number) => Math.min(1, t / a) * Math.min(1, Math.max(0, (d - t) / r));

function fanfare(notes: number[], step: number, last: number, wave: 'saw' | 'tri', cutoff: number): Float32Array {
  const dur = step * (notes.length - 1) + last;
  const layers: [Float32Array, number, number?][] = notes.map((f, i) => {
    const d = i === notes.length - 1 ? last : step * 1.6;
    return [chord(d, [f, f * 2], wave, swell(0.03, d * 0.6), cutoff), 0.6, i * step];
  });
  return echo(mix(dur + 0.4, ...layers), 0.19, 0, 0.3);
}

export type SoundName =
  | 'select' | 'move' | 'moveHeavy' | 'slide' | 'whoosh' | 'land' | 'impact' | 'shatter' | 'metal'
  | 'magic' | 'charge' | 'thunder' | 'slash' | 'sword' | 'check' | 'castle' | 'promote' | 'dissolve'
  | 'victory' | 'defeat' | 'draw' | 'assemble' | 'illegal' | 'tick' | 'crush' | 'rubble';

const N = (semi: number) => 220 * 2 ** (semi / 12); // semitonos desde La3

export const SOUNDS: Record<SoundName, () => Float32Array> = {
  select: () => mix(0.16, [tone(0.16, 1320, decay(30)), 0.5], [tone(0.16, 1980, decay(40)), 0.25]),
  tick: () => tone(0.05, 900, decay(90)),
  illegal: () => lowpass(tone(0.18, 150, decay(14), 'saw'), 600),
  move: () => stoneThud(0.22, 120, 11),
  moveHeavy: () => mix(0.5, [shape(lowpass(noise(0.5, 21), 350), (t, d) => Math.sin(Math.PI * Math.min(1, t / d))), 0.9], [stoneThud(0.25, 70, 22), 1, 0.25]),
  slide: () => mix(0.4, [whoosh(0.4, 500, 2600, 31), 0.5], [shimmer(0.4, 700, 1100), 0.4]),
  whoosh: () => whoosh(0.45, 300, 3200, 41),
  land: () => mix(0.3, [stoneThud(0.3, 85, 51), 1], [shape(highpass(noise(0.12, 52), 1800), decay(50)), 0.25]),
  impact: () => mix(0.6, [stoneThud(0.6, 55, 61), 1.2], [shape(lowpass(noise(0.6, 62), 1400), decay(10)), 0.8]),
  shatter: () => shatter(0.85, 71),
  // Piedra que revienta: golpe grave, crujido y lluvia de cascotes.
  crush: () =>
    mix(
      1.3,
      [stoneThud(0.7, 48, 171), 1.4],
      [shape(lowpass(noise(0.5, 172), 2600), decay(9)), 1.0],
      [shatter(0.9, 173), 0.7, 0.03],
      [shape(lowpass(noise(1.2, 174), (t) => 900 * Math.exp(-t * 2) + 150), (t, d) => Math.exp(-t * 2.2) * (0.6 + 0.4 * Math.sin(t * 90))), 0.6, 0.12],
    ),
  // Cascote que rebota sobre el tablero.
  rubble: () => mix(0.18, [stoneThud(0.16, 170, 181), 0.9], [shape(highpass(noise(0.08, 182), 1500), decay(70)), 0.5]),
  metal: () => clang(0.8, 520, 81),
  magic: () => mix(1.0, [shimmer(1.0, 380, 1280), 0.8], [shape(highpass(noise(1.0, 91), 3000), (t, d) => (t / d) ** 2 * 0.6), 0.25]),
  charge: () => lowpass(tone(0.8, (t) => 70 + t * t * 420, (t, d) => (t / d) ** 1.5, 'saw'), (t) => 300 + t * 2600),
  thunder: () =>
    mix(
      1.4,
      [shape(highpass(noise(0.12, 101), 1500), decay(40)), 1],
      [shape(lowpass(noise(1.4, 102), (t) => 2200 * Math.exp(-t * 3) + 90), decay(3.2)), 1.3],
      [tone(1.0, (t) => 60 - t * 20, decay(4)), 0.9],
    ),
  slash: () => mix(0.5, [whoosh(0.16, 2500, 7000, 111), 0.9], [clang(0.5, 1250, 112), 0.4, 0.06]),
  sword: () => mix(0.9, [whoosh(0.25, 900, 5000, 121), 0.8], [clang(0.8, 340, 122), 0.6, 0.12], [stoneThud(0.4, 60, 123), 0.9, 0.14]),
  check: () => mix(1.1, [chord(1.1, [N(-12), N(-11)], 'saw', swell(0.02, 0.8), 520), 0.9], [tone(1.1, N(-24), swell(0.02, 0.9)), 0.8], [clang(0.5, 196, 131), 0.2]),
  castle: () => mix(0.9, [shimmer(0.9, 240, 480), 0.7], [chord(0.9, [N(-5), N(2)], 'tri', swell(0.1, 0.6), 1600), 0.5], [stoneThud(0.3, 80, 141), 0.8, 0.1]),
  promote: () => fanfare([N(0), N(4), N(7), N(12)], 0.11, 0.9, 'tri', 2600),
  dissolve: () => shape(highpass(noise(0.8, 151), 2600), (t, d) => (1 - t / d) ** 2 * Math.min(1, t * 30)),
  victory: () => fanfare([N(-7), N(-3), N(0), N(5), N(9), N(12)], 0.2, 1.6, 'saw', 1900),
  defeat: () => fanfare([N(3), N(0), N(-4), N(-9), N(-12)], 0.34, 1.9, 'saw', 800),
  draw: () => fanfare([N(-5), N(-7), N(-5)], 0.5, 1.5, 'tri', 1200),
  assemble: () => mix(1.6, [shape(lowpass(noise(1.6, 161), (t) => 200 + t * 700), (t, d) => Math.sin(Math.PI * Math.min(1, t / d))), 0.8], [shimmer(1.6, 180, 540), 0.5]),
};

export function renderSound(name: SoundName): Float32Array {
  return normalize(SOUNDS[name]());
}

// ------------------------------------------------------------------ Música

/**
 * Bucle ambiental modal (re dórico): pedal grave, colchón de acordes y un arpa
 * que improvisa de forma determinista. Se escribe en un búfer circular para que
 * las colas enlacen con el principio y el bucle no tenga costura.
 */
export function renderMusic(): Float32Array {
  const bar = 6;
  const progression = [
    [N(-19), N(-12), N(-9), N(-5)], // Re m
    [N(-21), N(-14), N(-9), N(-5)], // Do
    [N(-14), N(-7), N(-4), N(0)], // Sol m (Si♭ en el bajo implícito)
    [N(-19), N(-12), N(-7), N(-4)], // Re m (inversión)
    [N(-23), N(-16), N(-11), N(-7)], // Si♭
    [N(-21), N(-14), N(-9), N(-2)], // Do add
    [N(-17), N(-10), N(-5), N(-2)], // Mi m7♭5 de paso
    [N(-19), N(-12), N(-9), N(-5)], // Re m
  ];
  const total = bar * progression.length;
  const out = buffer(total);
  const n = out.length;
  const add = (layer: Float32Array, gain: number, at: number) => {
    const off = Math.floor(at * SAMPLE_RATE);
    for (let i = 0; i < layer.length; i++) out[(i + off) % n] += layer[i] * gain;
  };
  // Pedal
  add(lowpass(tone(total, N(-31), () => 1, 'saw'), 160), 0.22, 0);
  for (let i = 0; i < n; i++) out[i] *= 0.8 + 0.2 * Math.sin((i / n) * TAU * 4);
  // Colchón
  progression.forEach((ch, i) => {
    add(chord(bar + 2.5, ch, 'saw', swell(2.2, 3.2), 620), 0.085, i * bar);
    add(tone(bar + 2, ch[0] / 2, swell(1.5, 2.5)), 0.2, i * bar);
  });
  // Arpa
  const r = seeded(4242);
  const scale = [-12, -10, -9, -7, -5, -3, -2, 0, 2, 3, 5, 7];
  let degree = 5;
  for (let i = 0; i < progression.length; i++) {
    for (let beat = 0; beat < 8; beat++) {
      const roll = r();
      if (roll > 0.35) continue;
      degree = Math.max(0, Math.min(scale.length - 1, degree + Math.round(r() * 2.4)));
      const at = i * bar + beat * (bar / 8) + r() * 0.02;
      add(pluck(N(scale[degree]), 3.2, 1000 + i * 16 + beat, 0.35), 0.34, at);
      if (roll < -0.55) add(pluck(N(scale[degree] + 7), 3.0, 3000 + i * 16 + beat, 0.3), 0.2, at + 0.28);
    }
  }
  // Campana lejana
  add(clang(4, N(-12), 77), 0.05, bar * 2.5);
  add(clang(4, N(-7), 78), 0.045, bar * 6.5);
  // Eco circular
  const d = Math.floor(0.37 * SAMPLE_RATE);
  const dry = out.slice();
  for (let i = 0; i < n; i++) out[i] += dry[(i - d + n) % n] * 0.32 + dry[(i - 2 * d + n) % n] * 0.14;
  let max = 0;
  for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(out[i]));
  for (let i = 0; i < n; i++) out[i] = (out[i] / max) * 0.85;
  return out;
}

/** Codifica muestras mono como WAV PCM de 16 bits. */
export function encodeWav(samples: Float32Array): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, v * 32767, true);
  }
  return bytes;
}
