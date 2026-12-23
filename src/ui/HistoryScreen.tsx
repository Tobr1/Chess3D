import { motion } from 'framer-motion';
import { ArrowLeft, Check, Copy, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { persistence } from '../engine/persistence';
import { controller } from '../runtime';
import { setGame } from '../stores/gameStore';
import type { SavedGame } from '../types';
import { REASON, resultScore } from '../utils/text';
import { Button, IconButton } from './common';

const dateFmt = new Intl.DateTimeFormat('es', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function Row({ game, onRemove }: { game: SavedGame; onRemove: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(game.pgn);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* portapapeles no disponible */
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-black/25 p-3">
      <div className="w-16 text-center font-display text-xl tracking-wider text-gold-soft">{game.result ? resultScore(game.result) : '—'}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">
          {game.config.names.w} <span className="text-ivory/40">vs</span> {game.config.names.b}
        </div>
        <div className="text-xs text-ivory/55">
          {dateFmt.format(game.startedAt)} · {Math.ceil(game.moves.length / 2)} movimientos
          {game.result ? ` · ${REASON[game.result.reason]}` : ''}
        </div>
      </div>
      <div className="flex gap-1.5">
        <IconButton label="Repasar partida" onClick={() => controller.openReplay(game)}>
          <Play size={16} />
        </IconButton>
        <IconButton label="Copiar PGN" onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </IconButton>
        <IconButton label="Eliminar" onClick={onRemove}>
          <Trash2 size={16} />
        </IconButton>
      </div>
    </li>
  );
}

export function HistoryScreen() {
  const [games, setGames] = useState(() => persistence.history());
  return (
    <motion.div className="absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-obsidian/70 p-3 backdrop-blur-sm md:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="panel flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-2xl p-5 md:p-8">
        <div className="mb-5 flex items-center gap-3">
          <button aria-label="Volver al menú" onClick={() => setGame({ screen: 'menu' })} className="grid h-10 w-10 place-items-center rounded-lg border border-gold/30 text-ivory/80 hover:border-gold">
            <ArrowLeft size={18} />
          </button>
          <h2 className="flex-1 font-display text-2xl tracking-[0.12em] gold-text md:text-3xl">Historial</h2>
          {games.length > 0 && (
            <Button
              variant="quiet"
              className="text-sm"
              onClick={() => {
                persistence.clearHistory();
                setGames([]);
              }}
            >
              Borrar todo
            </Button>
          )}
        </div>
        {games.length === 0 ? (
          <p className="py-12 text-center text-ivory/50">Todavía no terminaste ninguna partida. Las partidas finalizadas se guardan acá, en este dispositivo.</p>
        ) : (
          <ul className="scroll-thin grid gap-2 overflow-y-auto pr-1">
            {games.map((g) => (
              <Row
                key={g.id}
                game={g}
                onRemove={() => {
                  persistence.remove(g.id);
                  setGames(persistence.history());
                }}
              />
            ))}
          </ul>
        )}
      </div>
    </motion.div>
  );
}
