import { RotateCcw } from 'lucide-react';
import { controller } from '../runtime';
import { useGame } from '../stores/gameStore';
import { Button } from './common';

/** Online la revancha empieza cuando la aceptan los dos. */
export function RematchButton({ primary }: { primary?: boolean }) {
  const online = useGame((s) => s.online);
  const label = !online ? 'Revancha' : online.rematchMine ? 'Esperando a tu amigo…' : online.rematchRival ? 'Aceptar revancha' : 'Revancha';
  return (
    <Button variant={primary ? 'primary' : 'ghost'} icon={<RotateCcw size={17} />} disabled={online?.rematchMine} onClick={() => controller.rematch()}>
      {label}
    </Button>
  );
}
