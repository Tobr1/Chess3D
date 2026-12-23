import { motion } from 'framer-motion';
import { ArrowLeft, Check, Copy, Share2, Swords } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { linkDeSala } from '../online/OnlineClient';
import { online } from '../runtime';
import { setGame, useGame } from '../stores/gameStore';
import type { TimeControl } from '../types';
import { COLOR_NAME } from '../utils/text';
import { loadName, saveName } from './SetupScreen';
import { Button } from './common';

function ritmoTexto(tc: TimeControl | null): string {
  if (!tc) return 'Sin reloj';
  const min = tc.initialMs / 60_000;
  return tc.incrementMs ? `${min} min + ${tc.incrementMs / 1000} s por jugada` : `${min} min por jugador`;
}

/** Sala de espera con el link, o invitación para quien lo abre. */
export function OnlineScreen() {
  const room = useGame((s) => s.online);
  const invite = useGame((s) => s.invite);
  const error = useGame((s) => s.onlineError);
  const busy = useGame((s) => s.onlineBusy);

  const back = () => {
    online.close();
    setGame({ screen: 'menu' });
  };

  let title = 'Partida online';
  if (room?.waiting) title = 'Invitá a tu amigo';
  else if (invite?.libre) title = 'Te invitaron a jugar';

  return (
    <motion.div className="absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-obsidian/70 p-3 backdrop-blur-sm md:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="panel w-full max-w-lg rounded-2xl p-5 md:p-8" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }}>
        <div className="mb-5 flex items-center gap-3">
          <button aria-label="Volver al menú" onClick={back} className="grid h-10 w-10 place-items-center rounded-lg border border-gold/30 text-ivory/80 hover:border-gold">
            <ArrowLeft size={18} />
          </button>
          <h2 className="font-display text-2xl tracking-[0.1em] gold-text">{title}</h2>
        </div>
        {error && (
          <p role="alert" className="mb-4 rounded-lg border border-crimson/40 bg-crimson/10 p-3 text-sm">
            {error}
          </p>
        )}
        {room?.waiting ? <Waiting /> : invite ? <Join /> : busy ? <p className="py-6 text-center text-ivory/60">Buscando la partida…</p> : <Button block onClick={back}>Volver al menú</Button>}
      </motion.div>
    </motion.div>
  );
}

function Waiting() {
  const room = useGame((s) => s.online)!;
  const link = linkDeSala(room.room);
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    input.current?.select();
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Sin permiso de portapapeles el link queda seleccionado para copiarlo a mano.
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-ivory/75">Mandale este link. La partida empieza apenas lo abra y entre.</p>
      <input ref={input} readOnly value={link} aria-label="Link de la partida" onFocus={(e) => e.target.select()} className="w-full rounded-lg border border-gold/40 bg-black/40 px-3 py-3 text-center text-sm text-gold-soft outline-none focus:border-gold" />
      <div className={`grid gap-2 ${'share' in navigator ? 'grid-cols-2' : ''}`}>
        <Button variant="primary" icon={copied ? <Check size={18} /> : <Copy size={18} />} onClick={() => void copy()}>
          {copied ? 'Copiado' : 'Copiar link'}
        </Button>
        {'share' in navigator && (
          <Button icon={<Share2 size={18} />} onClick={() => void navigator.share({ title: 'Chess Legends', text: '¿Jugamos al ajedrez?', url: link }).catch(() => undefined)}>
            Compartir
          </Button>
        )}
      </div>
      <p className="flex items-center justify-center gap-2.5 pt-2 text-sm text-ivory/60" role="status">
        <span className={`h-2 w-2 animate-pulse rounded-full ${room.connected ? 'bg-gold' : 'bg-crimson'}`} />
        {room.connected ? 'Esperando a tu amigo…' : 'Sin conexión, reintentando…'}
      </p>
      <p className="text-center text-xs text-ivory/45">
        Jugás con {COLOR_NAME[room.color].toLowerCase()} · {ritmoTexto(room.timeControl)}
      </p>
    </div>
  );
}

function Join() {
  const invite = useGame((s) => s.invite)!;
  const busy = useGame((s) => s.onlineBusy);
  const [name, setName] = useState(loadName);
  if (!invite.libre) return <p className="py-4 text-center text-ivory/75">Esta partida ya tiene dos jugadores. Pedile a tu amigo un link nuevo.</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        saveName(name);
        void online.unirse(invite.sala, name);
      }}
    >
      <p className="text-ivory/80">
        <strong className="text-gold-soft">{invite.anfitrion}</strong> te desafía. Jugás con {COLOR_NAME[invite.libre].toLowerCase()}, {ritmoTexto(invite.ritmo).toLowerCase()}.
      </p>
      <label className="block text-sm text-ivory/70">
        Tu nombre
        <input value={name} maxLength={18} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-base text-ivory outline-none focus:border-gold" />
      </label>
      <Button type="submit" variant="primary" block disabled={busy} className="py-3.5 text-lg" icon={<Swords size={20} />}>
        {busy ? 'Entrando…' : 'Entrar a jugar'}
      </Button>
    </form>
  );
}
