import { motion } from 'framer-motion';
import { Bot, Globe, History, Play, RotateCcw, Settings, Users } from 'lucide-react';
import { controller, online } from '../runtime';
import { setGame, useGame } from '../stores/gameStore';
import { loadLastConfig } from './SetupScreen';
import { Button, Logo } from './common';

export function MainMenu() {
  const hasSaved = useGame((s) => s.hasSavedGame);
  const onlinePending = useGame((s) => s.onlinePending);
  const engineReady = useGame((s) => s.engineReady);
  const engineError = useGame((s) => s.engineError);

  const playNow = () => void controller.newGame(loadLastConfig());

  return (
    <motion.div
      className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-r from-obsidian/95 via-obsidian/55 to-transparent max-md:bg-gradient-to-b max-md:from-obsidian/90 max-md:via-obsidian/30 max-md:to-obsidian/95"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
    >
      <header className="p-6 md:p-10">
        <Logo size="sm" />
      </header>

      <main className="pointer-events-auto w-full max-w-[520px] px-6 pb-8 md:px-10 md:pb-16">
        <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15, duration: 0.6 }}>
          <p className="mb-3 font-display text-xs tracking-[0.4em] text-energy/90 uppercase">Ajedrez cinematográfico</p>
          <h1 className="font-display text-[44px] leading-[0.95] font-bold tracking-[0.06em] gold-text md:text-7xl">
            CHESS
            <br />
            LEGENDS
          </h1>
          <p className="mt-4 max-w-md text-base font-light text-ivory/75 md:text-lg">
            Mármol contra obsidiana. Cada captura es un duelo; cada jugada, reglamento estricto.
          </p>
        </motion.div>

        <motion.div className="mt-7 grid gap-2.5" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3, duration: 0.6 }}>
          <Button variant="primary" className="py-3.5 text-lg" icon={<Play size={20} fill="currentColor" />} onClick={playNow}>
            Jugar ahora
          </Button>
          {hasSaved && (
            <Button icon={<RotateCcw size={18} />} onClick={() => controller.resume()}>
              Continuar partida
            </Button>
          )}
          {onlinePending && (
            <Button icon={<Globe size={18} />} onClick={() => void online.abrir(onlinePending)}>
              Volver a la partida online
            </Button>
          )}
          <Button icon={<Globe size={18} />} onClick={() => setGame({ screen: 'setup', setupMode: 'online', onlineError: null })}>
            Jugar online con link
          </Button>
          <div className="grid grid-cols-2 gap-2.5">
            <Button icon={<Bot size={18} />} onClick={() => setGame({ screen: 'setup', setupMode: 'ai' })}>
              Contra la IA
            </Button>
            <Button icon={<Users size={18} />} onClick={() => setGame({ screen: 'setup', setupMode: 'local' })}>
              Con un amigo
            </Button>
            <Button variant="quiet" icon={<History size={18} />} onClick={() => setGame({ screen: 'history' })}>
              Historial
            </Button>
            <Button variant="quiet" icon={<Settings size={18} />} onClick={() => setGame({ settingsOpen: true })}>
              Configuración
            </Button>
          </div>
        </motion.div>

        <p className="mt-5 flex items-center gap-2 text-xs text-ivory/45" aria-live="polite">
          <span className={`h-1.5 w-1.5 rounded-full ${engineError ? 'bg-crimson' : engineReady ? 'bg-emerald-400' : 'animate-pulse bg-gold'}`} />
          {engineError ? `Stockfish no disponible: ${engineError}` : engineReady ? 'Stockfish listo' : 'Cargando Stockfish…'}
        </p>
      </main>
    </motion.div>
  );
}
