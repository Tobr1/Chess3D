import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { useGame } from '../stores/gameStore';
import { useSettings } from '../stores/settingsStore';
import type { Square } from '../types';
import { squareToXZ } from '../utils/squares';
import { drawTexture } from '../utils/textures';

const Y = 0.008;

type Assets = { plane: THREE.BufferGeometry; frame: THREE.Texture | null; dot: THREE.Texture | null; capture: THREE.Texture | null; glow: THREE.Texture | null };
let shared: Assets | null = null;

/** Geometría y texturas compartidas por todos los indicadores (se crean una sola vez). */
function useHighlightAssets(): Assets {
  if (!shared) {
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const frame = drawTexture(128, 128, (ctx, w) => {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 9;
      ctx.strokeRect(8, 8, w - 16, w - 16);
    });
    const dot = drawTexture(128, 128, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w * 0.2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.7, 'rgba(255,255,255,0.95)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(w / 2, w / 2, w * 0.27, 0, Math.PI * 2);
      ctx.stroke();
    });
    // Captura: esquinas marcadas + anillo
    const capture = drawTexture(128, 128, (ctx, w) => {
      ctx.strokeStyle = '#fff';
      ctx.lineCap = 'round';
      ctx.lineWidth = 9;
      const m = 10;
      const l = 30;
      for (const [x, y, dx, dy] of [[m, m, 1, 1], [w - m, m, -1, 1], [m, w - m, 1, -1], [w - m, w - m, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(x + dx * l, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y + dy * l);
        ctx.stroke();
      }
      ctx.lineWidth = 5;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(w / 2, w / 2, w * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    });
    const glow = drawTexture(128, 128, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, w * 0.08, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.4)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
    shared = { plane, frame, dot, capture, glow };
  }
  return shared;
}

function Mark({ square, map, color, opacity = 1, scale = 0.96, y = Y, additive = false }: { square: Square; map?: THREE.Texture | null; color: number; opacity?: number; scale?: number; y?: number; additive?: boolean }) {
  const assets = useHighlightAssets();
  const { x, z } = squareToXZ(square);
  return (
    <mesh geometry={assets.plane} position={[x, y, z]} scale={scale} renderOrder={3}>
      <meshBasicMaterial map={map ?? undefined} color={color} transparent opacity={opacity} depthWrite={false} toneMapped={false} blending={additive ? THREE.AdditiveBlending : THREE.NormalBlending} polygonOffset polygonOffsetFactor={-4} />
    </mesh>
  );
}

/** Indicadores sobre el tablero: origen, destinos, capturas, última jugada, jaque y amenazas. */
export function Highlights() {
  const assets = useHighlightAssets();
  const selected = useGame((s) => s.selected);
  const targets = useGame((s) => s.targets);
  const lastMove = useGame((s) => s.lastMove);
  const check = useGame((s) => s.check);
  const threats = useGame((s) => s.threats);
  const inGame = useGame((s) => s.screen === 'game');
  const showThreats = useSettings((s) => s.showThreats);
  const pulse = useRef<THREE.Group>(null);
  const targetGroup = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (pulse.current) {
      const k = 0.5 + 0.5 * Math.sin(t * 5.2);
      pulse.current.scale.setScalar(1 + k * 0.18);
      pulse.current.children.forEach((c) => {
        const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
        m.opacity = 0.55 + k * 0.45;
      });
    }
    if (targetGroup.current) {
      const s = 1 + Math.sin(t * 3.4) * 0.05;
      targetGroup.current.children.forEach((c) => {
        if (c.userData.dot) c.scale.setScalar(0.96 * s);
      });
    }
  });

  if (!inGame) return null;
  const unique = new Map<Square, boolean>();
  for (const t of targets) unique.set(t.to, unique.get(t.to) || !!t.captured);
  const checkPos = check ? squareToXZ(check) : null;

  return (
    <group>
      {lastMove && (
        <>
          <Mark square={lastMove.from} color={0xd4af67} opacity={0.2} />
          <Mark square={lastMove.to} color={0xd4af67} opacity={0.34} />
        </>
      )}
      {selected && (
        <>
          <Mark square={selected} color={0xd4af67} opacity={0.3} />
          <Mark square={selected} map={assets.frame} color={0xffd98a} opacity={1} y={Y + 0.002} />
        </>
      )}
      <group ref={targetGroup}>
        {[...unique].map(([sq, isCapture]) => {
          const { x, z } = squareToXZ(sq);
          return isCapture ? (
            <mesh key={sq} geometry={assets.plane} position={[x, Y + 0.003, z]} scale={0.96} renderOrder={4}>
              <meshBasicMaterial map={assets.capture ?? undefined} color={0xff4b3a} transparent depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-5} />
            </mesh>
          ) : (
            <mesh key={sq} geometry={assets.plane} position={[x, Y + 0.003, z]} scale={0.96} renderOrder={4} userData={{ dot: true }}>
              <meshBasicMaterial map={assets.dot ?? undefined} color={0x7ad6ff} transparent opacity={0.95} depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-5} />
            </mesh>
          );
        })}
      </group>
      {checkPos && (
        <group position={[checkPos.x, Y + 0.004, checkPos.z]}>
          <group ref={pulse}>
            <mesh geometry={assets.plane} scale={1.5} renderOrder={4}>
              <meshBasicMaterial map={assets.glow ?? undefined} color={0xff2a1c} transparent depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} polygonOffset polygonOffsetFactor={-6} />
            </mesh>
          </group>
        </group>
      )}
      {showThreats && threats.map((sq) => <Mark key={sq} square={sq} map={assets.capture} color={0xff7a2a} y={Y + 0.003} />)}
    </group>
  );
}
