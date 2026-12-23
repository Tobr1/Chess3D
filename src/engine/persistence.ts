import type { SavedGame } from '../types';

const CURRENT = 'chess-legends:partida';
const HISTORY = 'chess-legends:historial';
const MAX_HISTORY = 60;

const storage = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

function read<T>(key: string): T | null {
  try {
    const raw = storage()?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch {
    /* almacenamiento lleno o no disponible: la partida sigue en memoria */
  }
}

export const persistence = {
  loadCurrent(): SavedGame | null {
    const g = read<SavedGame>(CURRENT);
    return g && g.version === 1 && !g.result ? g : null;
  },
  saveCurrent(game: SavedGame): void {
    write(CURRENT, game);
  },
  clearCurrent(): void {
    try {
      storage()?.removeItem(CURRENT);
    } catch {
      /* nada */
    }
  },
  history(): SavedGame[] {
    return read<SavedGame[]>(HISTORY) ?? [];
  },
  /** Archiva una partida terminada (las más recientes primero). */
  archive(game: SavedGame): void {
    const list = persistence.history().filter((g) => g.id !== game.id);
    list.unshift(game);
    write(HISTORY, list.slice(0, MAX_HISTORY));
  },
  remove(id: string): void {
    write(HISTORY, persistence.history().filter((g) => g.id !== id));
  },
  clearHistory(): void {
    write(HISTORY, []);
  },
};
