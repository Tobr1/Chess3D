import { motion, type HTMLMotionProps } from 'framer-motion';
import { useEffect, type ReactNode } from 'react';
import type { Color } from '../types';

export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const s = size === 'lg' ? 84 : size === 'md' ? 52 : 38;
  const text = size === 'lg' ? 'text-5xl md:text-6xl' : size === 'md' ? 'text-2xl' : 'text-lg';
  return (
    <div className="flex items-center gap-3 select-none">
      <svg width={s} height={s * 1.1} viewBox="0 0 64 70" aria-hidden>
        <defs>
          <linearGradient id="lg-gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f6e3b4" />
            <stop offset="0.5" stopColor="#d4af67" />
            <stop offset="1" stopColor="#8f6a2c" />
          </linearGradient>
        </defs>
        <path d="M32 2 58 11v25c0 15-11 26-26 32C17 62 6 51 6 36V11z" fill="#0b0e15" stroke="url(#lg-gold)" strokeWidth="2.5" />
        <path d="M21 51h24v-4H21zm3-7h18c1-9-2-14-6-19 3-1 6 0 8 3 1-8-5-15-15-14l-3-4-2 5c-5 3-7 7-8 12l5 4 5-4c2 5-1 8-2 17z" fill="url(#lg-gold)" />
      </svg>
      <div className={`font-display font-bold leading-[0.92] tracking-[0.08em] gold-text ${text}`}>
        CHESS
        <br />
        LEGENDS
      </div>
    </div>
  );
}

type ButtonProps = HTMLMotionProps<'button'> & { variant?: 'primary' | 'ghost' | 'danger' | 'quiet'; icon?: ReactNode; children?: ReactNode; block?: boolean };

export function Button({ variant = 'ghost', icon, children, block, className = '', ...rest }: ButtonProps) {
  const styles = {
    primary:
      'bg-gradient-to-b from-[#f0d594] via-gold to-[#a37c35] text-obsidian font-semibold shadow-[0_8px_30px_rgba(212,175,103,0.35)] hover:brightness-110 border border-[#f6e3b4]/60',
    ghost: 'bg-night/60 text-ivory border border-gold/35 hover:border-gold hover:bg-night',
    danger: 'bg-night/60 text-ivory border border-crimson/50 hover:border-crimson hover:bg-crimson/15',
    quiet: 'bg-transparent text-ivory/75 border border-white/10 hover:border-gold/50 hover:text-ivory',
  }[variant];
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      className={`inline-flex items-center justify-center gap-2.5 rounded-lg px-4 py-2.5 text-[15px] tracking-wide transition-colors disabled:opacity-40 ${styles} ${block ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </motion.button>
  );
}

export function IconButton({ label, children, active, className = '', ...rest }: HTMLMotionProps<'button'> & { label: string; children: ReactNode; active?: boolean }) {
  return (
    <motion.button
      whileTap={{ scale: 0.92 }}
      aria-label={label}
      title={label}
      className={`grid h-10 w-10 place-items-center rounded-lg border transition-colors disabled:opacity-35 ${
        active ? 'border-gold bg-gold/15 text-gold-soft' : 'border-gold/30 bg-obsidian/70 text-ivory/85 hover:border-gold hover:text-ivory'
      } ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
}

export function Avatar({ color, ai, size = 56 }: { color: Color; ai?: boolean; size?: number }) {
  const ring = color === 'w' ? '#38bdf8' : '#dc2626';
  return (
    <div
      className="relative grid shrink-0 place-items-center rounded-full"
      style={{
        width: size,
        height: size,
        background: color === 'w' ? 'radial-gradient(circle at 35% 30%, #fff8e7, #b9a988 70%)' : 'radial-gradient(circle at 35% 30%, #3b3946, #07070b 70%)',
        boxShadow: `0 0 0 2px #d4af67, 0 0 18px ${ring}55`,
      }}
    >
      <span style={{ fontSize: size * 0.56, lineHeight: 1, color: color === 'w' ? '#1b1a17' : '#e8dcc6', textShadow: `0 0 10px ${ring}` }}>{ai ? '♞' : '♚'}</span>
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={`flex cursor-pointer items-center justify-between gap-4 py-2 ${disabled ? 'opacity-40' : ''}`}>
      <span>
        <span className="block text-[15px]">{label}</span>
        {hint && <span className="block text-xs text-ivory/50">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${checked ? 'border-gold bg-gold/80' : 'border-white/20 bg-white/10'}`}
      >
        <span className={`absolute top-0.5 h-[18px] w-[18px] rounded-full bg-ivory shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-lg border border-white/10 bg-black/30 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-2 py-1.5 text-sm transition-colors ${value === o.value ? 'bg-gold text-obsidian font-semibold' : 'text-ivory/70 hover:text-ivory'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 pt-1">
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-gold/50" />
      <h3 className="font-display text-sm tracking-[0.22em] text-gold-soft uppercase">{children}</h3>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-gold/50" />
    </div>
  );
}

export function Modal({ children, onClose, wide, label }: { children: ReactNode; onClose?: () => void; wide?: boolean; label: string }) {
  // Escape cierra el diálogo.
  useEffect(() => {
    if (!onClose) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-3 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`panel scroll-thin max-h-[92dvh] w-full overflow-y-auto rounded-2xl p-5 md:p-7 ${wide ? 'max-w-2xl' : 'max-w-md'}`}
        initial={{ y: 18, scale: 0.97, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 10, scale: 0.98, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
