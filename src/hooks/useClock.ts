import { useEffect, useState } from 'react';
import { controller } from '../runtime';
import type { ClockSnapshot } from '../types';

/** Lectura periódica del reloj: sólo se re-renderiza el componente que lo muestra. */
export function useClock(): ClockSnapshot | null {
  const [snap, setSnap] = useState<ClockSnapshot | null>(() => controller.clock?.snapshot() ?? null);
  useEffect(() => {
    const tick = () => {
      const next = controller.clock?.snapshot() ?? null;
      setSnap((prev) => {
        if (!next || !prev) return next;
        const same = Math.floor(prev.w / 100) === Math.floor(next.w / 100) && Math.floor(prev.b / 100) === Math.floor(next.b / 100) && prev.running === next.running;
        return same ? prev : next;
      });
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, []);
  return snap;
}
