import { Howl, Howler } from 'howler';
import { encodeWav, renderMusic, renderSound, SOUNDS, type SoundName } from './synth';

function toUrl(samples: Float32Array): string {
  return URL.createObjectURL(new Blob([encodeWav(samples) as BlobPart], { type: 'audio/wav' }));
}

/**
 * Sonido del juego. Los efectos se sintetizan la primera vez que se piden y se reproducen
 * con Howler; música y efectos tienen volúmenes independientes.
 */
export class AudioManager {
  private sounds = new Map<SoundName, Howl>();
  private music: Howl | null = null;
  private musicRequested = false;
  private musicLoading = false;
  private unlocked = false;
  private sfxVolume = 0.7;
  private musicVolume = 0.35;
  private urls: string[] = [];

  /** Debe llamarse desde un gesto del usuario (política de autoplay). */
  unlock(): void {
    if (this.unlocked || typeof window === 'undefined') return;
    this.unlocked = true;
    // Precalienta los efectos más usados sin bloquear el hilo principal.
    const names = Object.keys(SOUNDS) as SoundName[];
    let i = 0;
    const step = () => {
      if (i >= names.length) return;
      this.get(names[i++]);
      setTimeout(step, 12);
    };
    setTimeout(step, 200);
    if (this.musicRequested) this.startMusic();
  }

  private get(name: SoundName): Howl {
    let h = this.sounds.get(name);
    if (!h) {
      const url = toUrl(renderSound(name));
      this.urls.push(url);
      h = new Howl({ src: [url], format: ['wav'], volume: this.sfxVolume });
      this.sounds.set(name, h);
    }
    return h;
  }

  play(name: SoundName, opts: { volume?: number; rate?: number } = {}): void {
    if (!this.unlocked || this.sfxVolume <= 0) return;
    try {
      const h = this.get(name);
      const id = h.play();
      h.volume(this.sfxVolume * (opts.volume ?? 1), id);
      // Pequeña variación de tono para que no suene siempre igual.
      h.rate((opts.rate ?? 1) * (0.96 + Math.random() * 0.08), id);
    } catch {
      /* el audio nunca debe interrumpir la partida */
    }
  }

  setVolumes(sfx: number, music: number): void {
    this.sfxVolume = sfx;
    this.musicVolume = music;
    if (this.music) {
      this.music.volume(music);
      if (music <= 0 && this.music.playing()) this.music.pause();
      else if (music > 0 && this.musicRequested && !this.music.playing()) this.music.play();
    } else if (music > 0 && this.musicRequested) this.startMusic();
  }

  startMusic(): void {
    this.musicRequested = true;
    if (!this.unlocked || this.musicVolume <= 0 || this.music || this.musicLoading) {
      if (this.music && !this.music.playing() && this.musicVolume > 0) this.music.play();
      return;
    }
    this.musicLoading = true;
    // La música tarda unos cientos de ms en sintetizarse: se hace fuera del gesto.
    setTimeout(() => {
      const url = toUrl(renderMusic());
      this.urls.push(url);
      this.music = new Howl({ src: [url], format: ['wav'], loop: true, volume: 0 });
      this.musicLoading = false;
      if (this.musicRequested && this.musicVolume > 0) {
        this.music.play();
        this.music.fade(0, this.musicVolume, 2500);
      }
    }, 600);
  }

  /** Atenúa la música durante secuencias dramáticas. */
  duck(factor: number, ms = 600): void {
    if (this.music && this.music.playing()) this.music.fade(this.music.volume(), this.musicVolume * factor, ms);
  }

  dispose(): void {
    Howler.unload();
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
    this.sounds.clear();
    this.music = null;
  }
}
