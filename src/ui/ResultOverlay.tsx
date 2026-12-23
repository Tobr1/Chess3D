import { AnimatePresence, motion } from 'framer-motion';
import { Eye, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { controller } from '../runtime';
import { useGame } from '../stores/gameStore';
import { REASON, resultScore, resultTitle } from '../utils/text';
import { Button } from './common';
import { RematchButton } from './RematchButton';

export function ResultOverlay() {
  const result = useGame((s) => s.result);
  const visible = useGame((s) => s.resultVisible);
  const config = useGame((s) => s.config);
  const moves = useGame((s) => s.history.length);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (!visible) setDismissed(false);
  }, [visible]);
  const human = config && config.mode !== 'local' ? config.humanColor : null;
  const show = !!result && visible && !dismissed;
  const tone = !result?.winner ? 'text-ivory' : human && result.winner !== human ? 'text-crimson' : 'gold-text';
  return (
    <AnimatePresence>
      {show && result && (
        <motion.div className="pointer-events-none absolute inset-0 z-30 grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div
            role="dialog"
            aria-label="Resultado de la partida"
            data-testid="resultado"
            className="panel pointer-events-auto w-full max-w-md rounded-2xl p-7 text-center"
            initial={{ scale: 0.9, y: 20, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 240, damping: 22 }}
          >
            <p className="font-display text-xs tracking-[0.4em] text-ivory/50 uppercase">Fin de la partida</p>
            <h2 className={`mt-2 font-display text-5xl font-bold tracking-[0.08em] ${tone}`}>{resultTitle(result, human)}</h2>
            <p className="mt-2 font-display text-2xl tracking-widest text-ivory/85">{resultScore(result)}</p>
            <div className="gold-rule my-4" />
            <p className="text-ivory/80">{REASON[result.reason]}</p>
            <p className="mt-1 text-sm text-ivory/45">
              {Math.ceil(moves / 2)} movimientos
              {config ? ` · ${config.names.w} vs ${config.names.b}` : ''}
            </p>
            <div className="mt-6 grid gap-2">
              <RematchButton primary />
              <div className="grid grid-cols-2 gap-2">
                <Button icon={<Eye size={17} />} onClick={() => setDismissed(true)}>
                  Ver tablero
                </Button>
                <Button icon={<LogOut size={17} />} onClick={() => controller.leave()}>
                  Menú
                </Button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
