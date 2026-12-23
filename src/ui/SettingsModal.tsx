import { AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { setGame, useGame } from '../stores/gameStore';
import { useSettings } from '../stores/settingsStore';
import type { Quality } from '../types';
import { Button, IconButton, Modal, SectionTitle, Segmented, Toggle } from './common';

function Slider({ label, value, min, max, step, onChange, format }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string }) {
  return (
    <label className="block py-2">
      <span className="flex justify-between text-[15px]">
        <span>{label}</span>
        <span className="text-gold-soft tabular-nums">{format(value)}</span>
      </span>
      <input type="range" className="mt-1 w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
    </label>
  );
}

const pct = (v: number) => `${Math.round(v * 100)} %`;

export function SettingsModal() {
  const open = useGame((s) => s.settingsOpen);
  const s = useSettings();
  const close = () => setGame({ settingsOpen: false });
  const minimal = s.competitive || s.reducedMotion;
  return (
    <AnimatePresence>
      {open && (
        <Modal label="Configuración" onClose={close} wide>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-2xl tracking-[0.12em] gold-text">Configuración</h2>
            <IconButton label="Cerrar" onClick={close}>
              <X size={18} />
            </IconButton>
          </div>

          <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
            <section>
              <SectionTitle>Gráficos</SectionTitle>
              <div className="mt-3">
                <Segmented<Quality>
                  label="Calidad gráfica"
                  value={s.quality}
                  onChange={(quality) => s.set({ quality })}
                  options={[
                    { value: 'baja', label: 'Baja' },
                    { value: 'media', label: 'Media' },
                    { value: 'alta', label: 'Alta' },
                    { value: 'ultra', label: 'Ultra' },
                  ]}
                />
              </div>
              <Toggle label="Sombras" checked={s.shadows} onChange={(shadows) => s.set({ shadows })} />
              <Toggle label="Partículas" checked={s.particles} onChange={(particles) => s.set({ particles })} />
              <Toggle label="Bloom" hint="Resplandor de las energías" checked={s.bloom} onChange={(bloom) => s.set({ bloom })} />

              <SectionTitle>Sonido</SectionTitle>
              <Slider label="Música" value={s.musicVolume} min={0} max={1} step={0.05} onChange={(musicVolume) => s.set({ musicVolume })} format={pct} />
              <Slider label="Efectos" value={s.sfxVolume} min={0} max={1} step={0.05} onChange={(sfxVolume) => s.set({ sfxVolume })} format={pct} />
            </section>

            <section>
              <SectionTitle>Animación</SectionTitle>
              <Toggle
                label="Modo competitivo"
                hint="Animaciones mínimas: prioriza la partida"
                checked={s.competitive}
                onChange={(competitive) => s.set({ competitive })}
              />
              <Toggle label="Reducir movimiento" hint="Sin cámara, vibración ni secuencias" checked={s.reducedMotion} onChange={(reducedMotion) => s.set({ reducedMotion })} />
              <Toggle label="Animaciones cinematográficas" checked={s.cinematics} disabled={minimal} onChange={(cinematics) => s.set({ cinematics })} />
              <Toggle label="Movimiento de cámara" hint="Acercamientos en las capturas" checked={s.cameraMotion} disabled={minimal} onChange={(cameraMotion) => s.set({ cameraMotion })} />
              <Toggle label="Vibración de cámara" checked={s.cameraShake} disabled={minimal} onChange={(cameraShake) => s.set({ cameraShake })} />
              <Slider label="Velocidad de animación" value={s.animationSpeed} min={0.5} max={2} step={0.25} onChange={(animationSpeed) => s.set({ animationSpeed })} format={(v) => `${v.toFixed(2)}×`} />

              <SectionTitle>Partida</SectionTitle>
              <Toggle label="Resaltar amenazas en jaque" checked={s.showThreats} onChange={(showThreats) => s.set({ showThreats })} />
              <Toggle label="Girar el tablero en cada turno" hint="Sólo en partida local" checked={s.autoRotate} onChange={(autoRotate) => s.set({ autoRotate })} />
            </section>
          </div>

          <p className="mt-4 text-xs text-ivory/45">
            Durante cualquier animación podés tocar el tablero para acelerarla. El reloj se detiene mientras se reproducen.
          </p>
          <div className="mt-4 flex justify-between gap-2">
            <Button variant="quiet" onClick={() => s.reset()}>
              Restablecer
            </Button>
            <Button variant="primary" onClick={close}>
              Listo
            </Button>
          </div>
        </Modal>
      )}
    </AnimatePresence>
  );
}
