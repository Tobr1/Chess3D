import { motion } from 'framer-motion';
import { ArrowLeft, Bot, Globe, Link, Swords, Users } from 'lucide-react';
import { useState } from 'react';
import { controller, online } from '../runtime';
import { setGame, useGame } from '../stores/gameStore';
import { useSettings } from '../stores/settingsStore';
import type { Color, Difficulty, GameConfig, GameMode, TimeControl } from '../types';
import { LEVELS } from '../workers/StockfishWorker';
import { Button, SectionTitle, Segmented, Toggle } from './common';

const KEY = 'chess-legends:ultima-configuracion';

interface Prefs {
  mode: GameMode;
  difficulty: Difficulty;
  side: Color | 'random';
  time: string;
  name: string;
  name2: string;
}

const TIMES: { id: string; label: string; hint: string; tc: TimeControl | null }[] = [
  { id: 'none', label: 'Sin reloj', hint: 'Libre', tc: null },
  { id: '1+0', label: '1 min', hint: 'Bala', tc: { initialMs: 60_000, incrementMs: 0 } },
  { id: '3+2', label: '3 | 2', hint: 'Blitz', tc: { initialMs: 180_000, incrementMs: 2000 } },
  { id: '5+0', label: '5 min', hint: 'Blitz', tc: { initialMs: 300_000, incrementMs: 0 } },
  { id: '10+0', label: '10 min', hint: 'Rápida', tc: { initialMs: 600_000, incrementMs: 0 } },
  { id: '15+10', label: '15 | 10', hint: 'Rápida', tc: { initialMs: 900_000, incrementMs: 10_000 } },
  { id: '30+0', label: '30 min', hint: 'Clásica', tc: { initialMs: 1_800_000, incrementMs: 0 } },
];

const DEFAULT: Prefs = { mode: 'ai', difficulty: 'intermedio', side: 'w', time: '10+0', name: 'Jugador', name2: 'Invitado' };

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULT, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) };
  } catch {
    return DEFAULT;
  }
}

function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* sin almacenamiento */
  }
}

export const loadName = (): string => loadPrefs().name;
export const saveName = (name: string): void => savePrefs({ ...loadPrefs(), name });

function toConfig(p: Prefs): GameConfig {
  const tc = TIMES.find((t) => t.id === p.time)?.tc ?? null;
  if (p.mode === 'local') {
    return { mode: 'local', humanColor: 'w', difficulty: p.difficulty, timeControl: tc, names: { w: p.name.trim() || 'Blancas', b: p.name2.trim() || 'Negras' } };
  }
  const human: Color = p.side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : p.side;
  const me = p.name.trim() || 'Jugador';
  const bot = `Stockfish · ${LEVELS[p.difficulty].label}`;
  return { mode: 'ai', humanColor: human, difficulty: p.difficulty, timeControl: tc, names: human === 'w' ? { w: me, b: bot } : { w: bot, b: me } };
}

/** Configuración de la última partida, para «Jugar ahora». */
export function loadLastConfig(): GameConfig {
  return toConfig({ ...loadPrefs(), mode: 'ai' });
}

export function SetupScreen() {
  const initialMode = useGame((s) => s.setupMode);
  const engineError = useGame((s) => s.engineError);
  const onlineError = useGame((s) => s.onlineError);
  const onlineBusy = useGame((s) => s.onlineBusy);
  const autoRotate = useSettings((s) => s.autoRotate);
  const setSettings = useSettings((s) => s.set);
  const [prefs, setPrefs] = useState<Prefs>(() => ({ ...loadPrefs(), mode: initialMode }));
  const patch = (p: Partial<Prefs>) => setPrefs((prev) => ({ ...prev, ...p }));

  const start = () => {
    savePrefs(prefs);
    if (prefs.mode === 'online') {
      void online.crear(prefs.name, prefs.side, TIMES.find((t) => t.id === prefs.time)?.tc ?? null);
      return;
    }
    void controller.newGame(toConfig(prefs));
  };

  return (
    <motion.div
      className="absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-obsidian/70 p-3 backdrop-blur-sm md:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div className="panel w-full max-w-2xl rounded-2xl p-5 md:p-8" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }}>
        <div className="mb-5 flex items-center gap-3">
          <button aria-label="Volver al menú" onClick={() => setGame({ screen: 'menu' })} className="grid h-10 w-10 place-items-center rounded-lg border border-gold/30 text-ivory/80 hover:border-gold">
            <ArrowLeft size={18} />
          </button>
          <h2 className="font-display text-2xl tracking-[0.12em] gold-text md:text-3xl">Nueva partida</h2>
        </div>

        <div className="grid gap-2.5 md:grid-cols-3">
          {(
            [
              { id: 'ai', title: 'Contra la IA', sub: 'Stockfish, seis niveles', icon: <Bot size={22} /> },
              { id: 'local', title: 'Con un amigo', sub: 'Dos jugadores, un dispositivo', icon: <Users size={22} /> },
              { id: 'online', title: 'Online', sub: 'Compartí un link', icon: <Globe size={22} /> },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => patch({ mode: m.id })}
              aria-pressed={prefs.mode === m.id}
              className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-colors ${prefs.mode === m.id ? 'border-gold bg-gold/10' : 'border-white/10 bg-black/25 hover:border-gold/40'}`}
            >
              <span className={prefs.mode === m.id ? 'text-gold-soft' : 'text-ivory/60'}>{m.icon}</span>
              <span>
                <span className="block font-medium">{m.title}</span>
                <span className="block text-xs text-ivory/55">{m.sub}</span>
              </span>
            </button>
          ))}
        </div>

        {prefs.mode !== 'local' ? (
          <div className="mt-5 space-y-4">
            {prefs.mode === 'ai' && (
              <>
                <SectionTitle>Dificultad</SectionTitle>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-3" role="radiogroup" aria-label="Dificultad">
                  {(Object.keys(LEVELS) as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      role="radio"
                      aria-checked={prefs.difficulty === d}
                      onClick={() => patch({ difficulty: d })}
                      className={`rounded-xl border p-3 text-left transition-colors ${prefs.difficulty === d ? 'border-gold bg-gold/10' : 'border-white/10 bg-black/25 hover:border-gold/40'}`}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="font-medium">{LEVELS[d].label}</span>
                        <span className="text-[11px] text-energy/80 tabular-nums">{LEVELS[d].elo}</span>
                      </span>
                      <span className="mt-0.5 block text-xs text-ivory/55">{LEVELS[d].description}</span>
                    </button>
                  ))}
                </div>
                {engineError && <p className="rounded-lg border border-crimson/40 bg-crimson/10 p-3 text-sm">Stockfish no está disponible ({engineError}). La IA no podrá jugar hasta que cargue.</p>}
              </>
            )}

            <SectionTitle>Tu color</SectionTitle>
            <Segmented
              label="Color"
              value={prefs.side}
              onChange={(side) => patch({ side })}
              options={[
                { value: 'w', label: '♔ Blancas' },
                { value: 'random', label: 'Aleatorio' },
                { value: 'b', label: '♚ Negras' },
              ]}
            />
            <label className="block text-sm text-ivory/70">
              Tu nombre
              <input value={prefs.name} maxLength={18} onChange={(e) => patch({ name: e.target.value })} className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-base text-ivory outline-none focus:border-gold" />
            </label>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <SectionTitle>Jugadores</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-ivory/70">
                ♔ Blancas
                <input value={prefs.name} maxLength={18} onChange={(e) => patch({ name: e.target.value })} className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-base text-ivory outline-none focus:border-gold" />
              </label>
              <label className="block text-sm text-ivory/70">
                ♚ Negras
                <input value={prefs.name2} maxLength={18} onChange={(e) => patch({ name2: e.target.value })} className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-base text-ivory outline-none focus:border-gold" />
              </label>
            </div>
            <Toggle checked={autoRotate} onChange={(v) => setSettings({ autoRotate: v })} label="Girar el tablero en cada turno" hint="La cámara pasa al lado del jugador que mueve" />
          </div>
        )}

        <div className="mt-5 space-y-3">
          <SectionTitle>Ritmo de juego</SectionTitle>
          <div className="grid grid-cols-4 gap-2 md:grid-cols-7" role="radiogroup" aria-label="Ritmo de juego">
            {TIMES.map((t) => (
              <button
                key={t.id}
                role="radio"
                aria-checked={prefs.time === t.id}
                onClick={() => patch({ time: t.id })}
                className={`rounded-lg border px-1 py-2 text-center transition-colors ${prefs.time === t.id ? 'border-gold bg-gold/10' : 'border-white/10 bg-black/25 hover:border-gold/40'}`}
              >
                <span className="block text-sm font-medium tabular-nums">{t.label}</span>
                <span className="block text-[10px] tracking-wider text-ivory/50 uppercase">{t.hint}</span>
              </button>
            ))}
          </div>
        </div>

        {prefs.mode === 'online' && onlineError && (
          <p role="alert" className="mt-5 rounded-lg border border-crimson/40 bg-crimson/10 p-3 text-sm">
            {onlineError}
          </p>
        )}
        <Button variant="primary" block disabled={onlineBusy} className="mt-7 py-3.5 text-lg" icon={prefs.mode === 'online' ? <Link size={20} /> : <Swords size={20} />} onClick={start}>
          {prefs.mode === 'online' ? (onlineBusy ? 'Creando…' : 'Crear partida y obtener link') : 'Comenzar'}
        </Button>
      </motion.div>
    </motion.div>
  );
}
