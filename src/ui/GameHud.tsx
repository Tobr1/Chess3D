import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Flag,
  FlipVertical2,
  Handshake,
  ListOrdered,
  LogOut,
  RotateCcw,
  Scale,
  Settings,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatClock } from '../engine/GameClock';
import { useClock } from '../hooks/useClock';
import { camera, controller } from '../runtime';
import { setGame, useGame } from '../stores/gameStore';
import type { CameraView, Color, PromotionPiece } from '../types';
import { COLOR_ARTICLE, COLOR_NAME, materialFromFen, PIECE_GLYPH, PIECE_NAME, sanEs } from '../utils/text';
import { Avatar, Button, IconButton, Modal } from './common';
import { RematchButton } from './RematchButton';

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

// ------------------------------------------------------------------ Piezas compartidas

function Clock({ color, compact }: { color: Color; compact?: boolean }) {
  const snap = useClock();
  const config = useGame((s) => s.config);
  const replay = useGame((s) => s.replay);
  if (!config?.timeControl || replay) return null;
  const ms = snap ? snap[color] : config.timeControl.initialMs;
  const running = snap?.running === color;
  const low = ms < 20_000;
  return (
    <div
      data-testid={`reloj-${color}`}
      className={`rounded-lg border px-3 text-center font-medium tabular-nums transition-colors ${compact ? 'py-1 text-lg' : 'py-2 text-2xl'} ${
        running ? (low ? 'border-crimson bg-crimson/20 text-white' : 'border-gold bg-gold/15 text-white') : 'border-white/15 bg-black/35 text-ivory/70'
      }`}
      aria-label={`Reloj de ${COLOR_ARTICLE[color]}`}
    >
      {formatClock(ms)}
    </div>
  );
}

function Captured({ color }: { color: Color }) {
  const fen = useGame((s) => s.fen);
  const history = useGame((s) => s.history);
  const viewPly = useGame((s) => s.viewPly);
  const shown = viewPly === null ? fen : viewPly === 0 ? (history[0]?.fenBefore ?? fen) : history[viewPly - 1].fenAfter;
  const { captured, diff } = materialFromFen(shown);
  const lead = color === 'w' ? diff : -diff;
  return (
    <div className="flex min-h-5 items-center gap-1.5 text-sm" aria-label={`Piezas capturadas por ${COLOR_ARTICLE[color]}`}>
      <span className="tracking-[-0.12em]" style={{ color: color === 'w' ? '#4b4a55' : '#e8dcc6', textShadow: color === 'w' ? '0 0 1px #d4af67' : '0 0 1px #000' }}>
        {captured[color].map((p, i) => (
          <span key={i}>{PIECE_GLYPH[p]}</span>
        ))}
      </span>
      {lead > 0 && <span className="text-xs font-medium text-gold-soft">+{lead}</span>}
    </div>
  );
}

function PlayerCard({ color, compact }: { color: Color; compact?: boolean }) {
  const config = useGame((s) => s.config);
  const turn = useGame((s) => s.turn);
  const result = useGame((s) => s.result);
  const thinking = useGame((s) => s.thinking);
  const online = useGame((s) => s.online);
  if (!config) return null;
  const ai = config.mode === 'ai' && config.humanColor !== color;
  const active = !result && turn === color;
  const rival = online && config.mode === 'online' && config.humanColor !== color;
  return (
    <div data-testid={`jugador-${color}`} className={`flex items-center gap-3 rounded-xl border p-2.5 transition-colors ${active ? 'border-gold/60 bg-gold/[0.07]' : 'border-transparent'}`}>
      <Avatar color={color} ai={ai} size={compact ? 40 : 56} />
      <div className="min-w-0 flex-1">
        <div className={`truncate font-medium ${compact ? 'text-base' : 'text-lg'}`}>{config.names[color]}</div>
        <div className="flex items-center gap-2 text-sm text-ivory/55">
          <span>{COLOR_NAME[color]}</span>
          {rival && (
            <span className="flex items-center gap-1 text-[11px]" data-testid="presencia">
              <span className={`h-1.5 w-1.5 rounded-full ${online.rivalOnline ? 'bg-emerald-400' : 'bg-ivory/30'}`} />
              {online.rivalOnline ? 'En línea' : 'Desconectado'}
            </span>
          )}
          {active && <span className="rounded-full bg-gold/20 px-2 py-px text-[11px] text-gold-soft">{ai && thinking ? 'Pensando…' : 'Su turno'}</span>}
        </div>
        <Captured color={color} />
      </div>
      <Clock color={color} compact={compact} />
    </div>
  );
}

function MoveList() {
  const history = useGame((s) => s.history);
  const viewPly = useGame((s) => s.viewPly);
  const current = viewPly ?? history.length;
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const rows: { n: number; w?: number; b?: number }[] = [];
  history.forEach((r, i) => {
    const n = Math.floor((r.ply + (history[0].color === 'b' ? 1 : 0) - 1) / 2) + 1;
    let row = rows.find((x) => x.n === n);
    if (!row) rows.push((row = { n }));
    row[r.color] = i;
  });

  const cell = (i: number | undefined) =>
    i === undefined ? (
      <span />
    ) : (
      <button
        ref={i + 1 === current ? active : undefined}
        onClick={() => controller.view(i + 1)}
        className={`rounded px-2 py-1 text-left tabular-nums transition-colors ${i + 1 === current ? 'bg-gold/20 font-semibold text-gold-soft' : 'text-ivory/85 hover:bg-white/5'}`}
      >
        {sanEs(history[i].san)}
      </button>
    );

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto rounded-xl border border-white/10 bg-black/25 p-2" data-testid="movimientos">
      {rows.length === 0 ? (
        <p className="p-4 text-center text-sm text-ivory/40">Todavía no hay jugadas</p>
      ) : (
        <ol className="grid grid-cols-[2.4rem_1fr_1fr] items-center gap-y-0.5 text-[15px]">
          {rows.map((row) => (
            <li key={row.n} className="contents">
              <span className="pl-1 text-ivory/40 tabular-nums">{row.n}.</span>
              {cell(row.w)}
              {cell(row.b)}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function NavButtons() {
  const history = useGame((s) => s.history);
  const viewPly = useGame((s) => s.viewPly);
  const current = viewPly ?? history.length;
  const atEnd = current >= history.length;
  return (
    <div className="grid grid-cols-4 gap-2">
      <IconButton label="Ir al inicio" className="w-full" disabled={current === 0} onClick={() => controller.view(0)}>
        <ChevronFirst size={18} />
      </IconButton>
      <IconButton label="Jugada anterior" className="w-full" disabled={current === 0} onClick={() => controller.view(current - 1)}>
        <ChevronLeft size={18} />
      </IconButton>
      <IconButton label="Jugada siguiente" className="w-full" disabled={atEnd} onClick={() => controller.stepForward()}>
        <ChevronRight size={18} />
      </IconButton>
      <IconButton label="Ir a la última jugada" className="w-full" disabled={atEnd} onClick={() => controller.view(null)}>
        <ChevronLast size={18} />
      </IconButton>
    </div>
  );
}

function StatusLine() {
  const turn = useGame((s) => s.turn);
  const result = useGame((s) => s.result);
  const check = useGame((s) => s.check);
  const viewPly = useGame((s) => s.viewPly);
  const replay = useGame((s) => s.replay);
  const notice = useGame((s) => s.notice);
  const engineError = useGame((s) => s.engineError);
  const config = useGame((s) => s.config);
  const online = useGame((s) => s.online);
  let text = `Juegan ${COLOR_ARTICLE[turn]}`;
  if (config?.mode === 'online') text = turn === config.humanColor ? 'Tu turno' : `Juega ${config.names[turn]}`;
  let tone = 'text-ivory/70';
  if (replay) text = 'Repetición de partida';
  else if (result) text = 'Partida terminada';
  else if (viewPly !== null) text = 'Revisando una jugada anterior';
  else if (check) {
    text = `¡Jaque a ${COLOR_ARTICLE[turn]}!`;
    tone = 'text-crimson font-medium';
  }
  if (notice) {
    text = notice;
    tone = 'text-gold-soft';
  }
  if (engineError && config?.mode === 'ai' && !result) {
    text = `Motor no disponible: ${engineError}`;
    tone = 'text-crimson';
  }
  if (online && !online.connected) {
    text = 'Sin conexión, reintentando…';
    tone = 'text-crimson';
  }
  return (
    <p className={`text-center text-sm ${tone}`} role="status" aria-live="polite" data-testid="estado">
      {text}
    </p>
  );
}

function Actions({ compact }: { compact?: boolean }) {
  const result = useGame((s) => s.result);
  const replay = useGame((s) => s.replay);
  const claimable = useGame((s) => s.claimable);
  const config = useGame((s) => s.config);
  const viewPly = useGame((s) => s.viewPly);
  const turn = useGame((s) => s.turn);
  const [confirm, setConfirm] = useState(false);

  if (result || replay) {
    return (
      <div className="grid grid-cols-2 gap-2">
        {!replay && (
          <RematchButton />
        )}
        <Button className={replay ? 'col-span-2' : ''} icon={<LogOut size={17} />} onClick={() => controller.leave()}>
          Salir al menú
        </Button>
      </div>
    );
  }
  return (
    <>
      {viewPly !== null && (
        <Button variant="primary" block onClick={() => controller.view(null)}>
          Volver a la partida
        </Button>
      )}
      {claimable && (config?.mode !== 'online' || turn === config.humanColor) && (
        <Button block icon={<Scale size={17} />} onClick={() => controller.claimDraw()}>
          Reclamar tablas ({claimable === 'threefold' ? 'triple repetición' : '50 movimientos'})
        </Button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button icon={<Handshake size={17} />} onClick={() => controller.offerDraw()} className={compact ? 'py-2 text-sm' : ''}>
          Tablas
        </Button>
        <Button variant="danger" icon={<Flag size={17} />} onClick={() => setConfirm(true)} className={compact ? 'py-2 text-sm' : ''}>
          Abandonar
        </Button>
      </div>
      <AnimatePresence>
        {confirm && (
          <Modal label="Confirmar abandono" onClose={() => setConfirm(false)}>
            <h3 className="font-display text-xl tracking-wider gold-text">¿Abandonar la partida?</h3>
            <p className="mt-2 text-sm text-ivory/70">
              {config?.mode === 'local' ? 'Pierde el bando que tiene el turno.' : 'La partida se dará por perdida.'}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Button onClick={() => setConfirm(false)}>Seguir jugando</Button>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirm(false);
                  controller.resign();
                }}
              >
                Abandonar
              </Button>
            </div>
          </Modal>
        )}
      </AnimatePresence>
    </>
  );
}

/** Controles de cámara sobre la escena. */
export function CameraBar({ vertical }: { vertical?: boolean }) {
  const view = useGame((s) => s.cameraView);
  const orientation = useGame((s) => s.orientation);
  const views: { id: CameraView; label: string }[] = [
    { id: 'superior', label: 'Superior' },
    { id: '3d', label: '3D' },
    { id: 'cine', label: 'Cine' },
  ];
  return (
    <div className={`panel pointer-events-auto flex items-center gap-1.5 rounded-xl p-1.5 ${vertical ? 'flex-col' : ''}`} role="toolbar" aria-label="Cámara">
      {!vertical && <Camera size={16} className="mx-1.5 text-gold-soft" aria-hidden />}
      {views.map((v) => (
        <button
          key={v.id}
          onClick={() => setGame({ cameraView: v.id })}
          aria-pressed={view === v.id}
          className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${view === v.id ? 'bg-gold text-obsidian font-semibold' : 'text-ivory/75 hover:bg-white/10'}`}
        >
          {v.label}
        </button>
      ))}
      <span className={vertical ? 'h-px w-6 bg-white/15' : 'mx-1 h-6 w-px bg-white/15'} />
      <IconButton label="Cambiar de bando" className="h-9 w-9" onClick={() => setGame({ orientation: other(orientation) })}>
        <FlipVertical2 size={16} />
      </IconButton>
      <IconButton label="Restablecer cámara" className="h-9 w-9" onClick={() => camera.reset()}>
        <RotateCcw size={16} />
      </IconButton>
    </div>
  );
}

/** Alternativa accesible al selector 3D de promoción. */
export function PromotionBar() {
  const promotion = useGame((s) => s.promotion);
  return (
    <AnimatePresence>
      {promotion && (
        <motion.div
          className="panel pointer-events-auto absolute top-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-2.5"
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -20, opacity: 0 }}
          role="dialog"
          aria-label="Elegir pieza de promoción"
        >
          <span className="text-sm text-ivory/80 max-md:hidden">Elegí la pieza</span>
          {(['q', 'r', 'b', 'n'] as PromotionPiece[]).map((p) => (
            <button
              key={p}
              aria-label={`Promocionar a ${PIECE_NAME[p]}`}
              onClick={() => controller.choosePromotion(p)}
              className="grid h-11 w-11 place-items-center rounded-lg border border-gold/40 bg-black/40 text-2xl hover:border-gold hover:bg-gold/15"
            >
              {PIECE_GLYPH[p]}
            </button>
          ))}
          <IconButton label="Cancelar" className="h-9 w-9" onClick={() => controller.cancelPromotion()}>
            <X size={16} />
          </IconButton>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function DrawOfferDialog() {
  const offer = useGame((s) => s.drawOffer);
  const config = useGame((s) => s.config);
  return (
    <AnimatePresence>
      {offer && (
        <Modal label="Oferta de tablas">
          <h3 className="font-display text-xl tracking-wider gold-text">Oferta de tablas</h3>
          <p className="mt-2 text-ivory/75">
            {config?.mode === 'online' ? `${config.names[offer]} te ofrece tablas. ¿Aceptás?` : `${COLOR_NAME[offer]} ofrecen tablas. ¿${COLOR_NAME[other(offer)]} aceptan?`}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button onClick={() => controller.answerDraw(false)}>Rechazar</Button>
            <Button variant="primary" onClick={() => controller.answerDraw(true)}>
              Aceptar
            </Button>
          </div>
        </Modal>
      )}
    </AnimatePresence>
  );
}

function modeTitle(): string {
  const { config, replay } = useGame.getState();
  if (replay) return 'Repetición';
  if (!config) return '';
  return config.mode === 'ai' ? 'Contra la IA' : config.mode === 'online' ? 'Partida online' : 'Partida local';
}

// ------------------------------------------------------------------ Escritorio

/** Panel lateral (30 % del ancho en escritorio). */
export function GamePanel() {
  const orientation = useGame((s) => s.orientation);
  const config = useGame((s) => s.config);
  // El jugador (o las blancas en local) queda abajo; si se gira el tablero, se invierte.
  const bottom: Color = config && config.mode !== 'local' ? config.humanColor : orientation;
  return (
    <aside className="panel absolute inset-y-0 right-0 z-10 flex w-[30%] max-w-[470px] min-w-[330px] flex-col gap-3 border-y-0 border-r-0 p-5" aria-label="Información de la partida">
      <header className="flex items-center justify-between">
        <h2 className="font-display text-2xl tracking-[0.1em] gold-text">{modeTitle()}</h2>
        <div className="flex gap-2">
          <IconButton label="Configuración" onClick={() => setGame({ settingsOpen: true })}>
            <Settings size={18} />
          </IconButton>
          <IconButton label="Salir al menú" onClick={() => controller.leave()}>
            <LogOut size={18} />
          </IconButton>
        </div>
      </header>
      <div className="gold-rule" />
      <PlayerCard color={other(bottom)} />
      <div className="flex items-center gap-3 text-ivory/60">
        <span className="h-px flex-1 bg-white/15" />
        <span className="font-display text-sm tracking-[0.2em] uppercase">Movimientos</span>
        <span className="h-px flex-1 bg-white/15" />
      </div>
      <MoveList />
      <NavButtons />
      <StatusLine />
      <div className="gold-rule" />
      <PlayerCard color={bottom} />
      <div className="space-y-2">
        <Actions />
      </div>
    </aside>
  );
}

// ------------------------------------------------------------------ Móvil

/** HUD vertical: rival arriba, jugador abajo y paneles secundarios desplegables. */
export function MobileHud() {
  const orientation = useGame((s) => s.orientation);
  const config = useGame((s) => s.config);
  const history = useGame((s) => s.history);
  const [sheet, setSheet] = useState<'moves' | 'camera' | null>(null);
  const bottom: Color = config && config.mode !== 'local' ? config.humanColor : orientation;
  const last = history.at(-1);
  return (
    <>
      <div className="panel absolute inset-x-0 top-0 z-10 rounded-b-2xl border-x-0 border-t-0 px-2 pt-[max(0.4rem,env(safe-area-inset-top))] pb-1.5">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <PlayerCard color={other(bottom)} compact />
          </div>
          <IconButton label="Configuración" className="h-9 w-9" onClick={() => setGame({ settingsOpen: true })}>
            <Settings size={16} />
          </IconButton>
          <IconButton label="Salir al menú" className="h-9 w-9" onClick={() => controller.leave()}>
            <LogOut size={16} />
          </IconButton>
        </div>
      </div>

      <div className="panel absolute inset-x-0 bottom-0 z-10 space-y-1.5 rounded-t-2xl border-x-0 border-b-0 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <StatusLine />
        <PlayerCard color={bottom} compact />
        <div className="flex items-stretch gap-2">
          <IconButton label="Movimientos" className="h-auto w-11" active={sheet === 'moves'} onClick={() => setSheet(sheet === 'moves' ? null : 'moves')}>
            <ListOrdered size={18} />
          </IconButton>
          <IconButton label="Cámara" className="h-auto w-11" active={sheet === 'camera'} onClick={() => setSheet(sheet === 'camera' ? null : 'camera')}>
            <Camera size={18} />
          </IconButton>
          <div className="flex-1 space-y-1.5">
            <Actions compact />
          </div>
        </div>
        {last && sheet === null && (
          <p className="text-center text-xs text-ivory/45">
            Última jugada: {Math.ceil(last.ply / 2)}
            {last.color === 'w' ? '.' : '…'} {sanEs(last.san)}
          </p>
        )}
      </div>

      <AnimatePresence>
        {sheet && (
          <motion.div
            className="panel absolute inset-x-2 bottom-[13.5rem] z-20 rounded-2xl p-3"
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
          >
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-display text-sm tracking-[0.2em] text-gold-soft uppercase">{sheet === 'moves' ? 'Movimientos' : 'Cámara'}</h3>
              <IconButton label="Cerrar" className="h-8 w-8" onClick={() => setSheet(null)}>
                <X size={15} />
              </IconButton>
            </div>
            {sheet === 'moves' ? (
              <div className="flex max-h-[34dvh] flex-col gap-2">
                <MoveList />
                <NavButtons />
              </div>
            ) : (
              <div className="flex justify-center">
                <CameraBar />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
