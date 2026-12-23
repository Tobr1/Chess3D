import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, DepthOfField, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing';
import gsap from 'gsap';
import { ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { PieceFactory, type PieceObject } from '../pieces/PieceFactory';
import { ENERGY } from '../pieces/materials';
import { animations, board, camera as cameraController, controller, debris, fx, model, particles, shards } from '../runtime';
import { game, useGame } from '../stores/gameStore';
import { QUALITY, useSettings } from '../stores/settingsStore';
import type { PromotionPiece, Square } from '../types';
import { squareToXZ, xzToSquare } from '../utils/squares';
import { Backdrop, Lights, Reflections } from './Atmosphere';
import { Highlights } from './Highlights';

const PROMO: PromotionPiece[] = ['q', 'r', 'b', 'n'];
const promoGroup = new THREE.Group();
promoGroup.name = 'selector-promocion';

/** Bucle por frame: cámara, partículas y efectos. */
function Loop() {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  useEffect(() => {
    cameraController.setViewport(size.width, size.height);
    particles.setViewportHeight(size.height * dpr);
    if (!animations.busy && !cameraController.isFocused() && !cameraController.isMenuOrbit()) cameraController.reset(0);
  }, [size, dpr]);
  useFrame((state, dt) => {
    const d = Math.min(dt, 0.05);
    cameraController.update(d);
    animations.update(d);
    model.update(state.clock.elapsedTime);
  });
  return null;
}

function CameraRig() {
  const cam = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controls = useRef<any>(null);
  useEffect(() => {
    if (controls.current) cameraController.attach(cam, controls.current);
  }, [cam]);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.12}
      rotateSpeed={0.55}
      zoomSpeed={0.7}
      minPolarAngle={0.02}
      maxPolarAngle={THREE.MathUtils.degToRad(76)}
      target={[0, 0.2, 0]}
    />
  );
}

/** Selector 3D de promoción: cuatro piezas flotando sobre la casilla de coronación. */
function PromotionSelector() {
  const promotion = useGame((s) => s.promotion);
  const cam = useThree((s) => s.camera);
  const hover = useRef<PromotionPiece | null>(null);
  const discGeo = useMemo(() => new THREE.CircleGeometry(0.46, 40).rotateX(-Math.PI / 2), []);
  const discMats = useMemo(() => new Map<PromotionPiece, THREE.MeshBasicMaterial>(), []);

  useEffect(() => {
    promoGroup.clear();
    discMats.forEach((m) => m.dispose());
    discMats.clear();
    if (!promotion) return;
    const { x, z } = squareToXZ(promotion.to);
    // La fila se alinea con la horizontal de la cámara para que siempre se lea de frente.
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).setY(0).normalize();
    const cx = THREE.MathUtils.clamp(x, -2.3, 2.3);
    const cz = THREE.MathUtils.clamp(z, -2.3, 2.3);
    PROMO.forEach((type, i) => {
      const piece = PieceFactory.create(type, promotion.color);
      const off = (i - 1.5) * 1.15;
      const holder = new THREE.Group();
      holder.position.set(cx + right.x * off, 1.9, cz + right.z * off);
      holder.userData = { promo: type, baseY: 1.9, phase: i * 0.8 };
      piece.traverse((o) => void (o.castShadow = false));
      const mat = new THREE.MeshBasicMaterial({ color: ENERGY[promotion.color], transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      discMats.set(type, mat);
      const disc = new THREE.Mesh(discGeo, mat);
      disc.position.y = -0.03;
      holder.add(piece, disc);
      holder.scale.setScalar(0.01);
      gsap.to(holder.scale, { x: 0.95, y: 0.95, z: 0.95, duration: 0.35, delay: i * 0.06, ease: 'back.out(2)' });
      promoGroup.add(holder);
    });
    fx.showCircle({ x, y: 0, z }, ENERGY[promotion.color], 1.5);
    return () => fx.hideCircle(0.2);
  }, [promotion, cam, discGeo, discMats]);

  useFrame(({ clock }) => {
    if (!promoGroup.children.length) return;
    for (const h of promoGroup.children) {
      const u = h.userData as { promo: PromotionPiece; baseY: number; phase: number };
      h.position.y = u.baseY + Math.sin(clock.elapsedTime * 2 + u.phase) * 0.06;
      h.rotation.y += 0.012;
      const mat = discMats.get(u.promo);
      if (mat) mat.opacity = hover.current === u.promo ? 0.85 : 0.35;
    }
  });

  // El hover lo informa la capa de interacción.
  useEffect(() => {
    promoGroup.userData.setHover = (p: PromotionPiece | null) => void (hover.current = p);
  }, []);
  return <primitive object={promoGroup} />;
}

/**
 * Entrada del jugador: click para seleccionar y mover, arrastrar y soltar, y táctil.
 * Usa listeners nativos en fase de captura para decidir ANTES que los controles orbitales
 * si el gesto mueve una pieza o gira la cámara.
 */
function Interaction() {
  const gl = useThree((s) => s.gl);
  const cam = useThree((s) => s.camera);

  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    const squares = [...model.squares.values()];
    let drag: { from: Square; x: number; y: number; active: boolean; wasSelected: boolean; piece: PieceObject | undefined; id: number } | null = null;
    let tap: { square: Square | null; x: number; y: number; id: number } | null = null;

    const aim = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
    };
    /** Casilla bajo el puntero: primero las piezas (son altas), después las losas. */
    const pick = (e: PointerEvent): Square | null => {
      aim(e);
      const hits = ray.intersectObjects([board.group, ...squares], true);
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object;
        while (o) {
          const kind = o.userData.kind as string | undefined;
          if ((kind === 'piece' || kind === 'square') && o.userData.square) return o.userData.square as Square;
          o = o.parent;
        }
      }
      return null;
    };
    /** Casilla del tablero bajo el puntero, ignorando las piezas. */
    const groundSquare = (e: PointerEvent): Square | null => {
      const p = onPlane(e, 0.06);
      return p && Math.abs(p.x) <= 4 && Math.abs(p.z) <= 4 ? xzToSquare(p.x, p.z) : null;
    };
    /**
     * Casilla que el jugador quiere tocar. Con una pieza seleccionada, una casilla de destino
     * legal gana a una pieza alta que la tape en pantalla (salvo que sea otra pieza propia).
     */
    const resolve = (e: PointerEvent): Square | null => {
      const picked = pick(e);
      const g = game();
      if (!g.selected) return picked;
      const isTarget = (sq: Square | null) => !!sq && g.targets.some((t) => t.to === sq);
      if (isTarget(picked)) return picked;
      if (picked && picked !== g.selected && controller.canPick(picked)) return picked;
      const ground = groundSquare(e);
      return isTarget(ground) ? ground : picked;
    };
    const pickPromotion = (e: PointerEvent): PromotionPiece | null => {
      aim(e);
      const hits = ray.intersectObjects(promoGroup.children, true);
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object;
        while (o) {
          if (o.userData.promo) return o.userData.promo as PromotionPiece;
          o = o.parent;
        }
      }
      return null;
    };
    const onPlane = (e: PointerEvent, y: number): THREE.Vector3 | null => {
      aim(e);
      plane.constant = -y;
      return ray.ray.intersectPlane(plane, hit);
    };

    const down = (e: PointerEvent) => {
      if (e.button !== 0 || game().screen !== 'game') return;
      if (game().promotion) {
        const p = pickPromotion(e);
        e.stopPropagation();
        if (p) controller.choosePromotion(p);
        else controller.cancelPromotion();
        return;
      }
      const square = resolve(e);
      if (animations.busy) {
        if (square) controller.clickSquare(square);
        return;
      }
      if (square && controller.canPick(square)) {
        const wasSelected = game().selected === square;
        controller.select(square);
        drag = { from: square, x: e.clientX, y: e.clientY, active: false, wasSelected, piece: board.get(square), id: e.pointerId };
        cameraController.setDragLock(true);
        e.stopPropagation();
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* puntero ya liberado */
        }
      } else {
        tap = { square, x: e.clientX, y: e.clientY, id: e.pointerId };
      }
    };

    let hoverFrame = 0;
    const move = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) {
        if (!drag.active && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) {
          drag.active = true;
          el.style.cursor = 'grabbing';
        }
        if (drag.active && drag.piece) {
          const p = onPlane(e, 0.45);
          if (p) {
            gsap.killTweensOf(drag.piece.position);
            drag.piece.position.set(THREE.MathUtils.clamp(p.x, -4.4, 4.4), 0.4, THREE.MathUtils.clamp(p.z, -4.4, 4.4));
          }
        }
        return;
      }
      if (e.pointerType !== 'mouse' || tap || hoverFrame) return;
      hoverFrame = requestAnimationFrame(() => {
        hoverFrame = 0;
        if (game().screen !== 'game') return void (el.style.cursor = '');
        if (game().promotion) {
          const p = pickPromotion(e);
          (promoGroup.userData.setHover as ((p: PromotionPiece | null) => void) | undefined)?.(p);
          el.style.cursor = p ? 'pointer' : '';
          return;
        }
        const sq = pick(e);
        const g = game();
        const interactive = !!sq && (controller.canPick(sq) || g.targets.some((t) => t.to === sq));
        el.style.cursor = interactive ? 'pointer' : '';
      });
    };

    const up = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) {
        const d = drag;
        drag = null;
        cameraController.setDragLock(false);
        el.style.cursor = '';
        if (d.active) {
          const p = onPlane(e, 0);
          const target = p ? xzToSquare(p.x, p.z) : null;
          let ok = false;
          if (target && target !== d.from) {
            animations.dropHint = d.from;
            ok = controller.attempt(d.from, target);
            if (!ok) animations.dropHint = null;
          }
          const pending = game().promotion !== null;
          if ((!ok || pending) && d.piece) {
            // Jugada ilegal o promoción pendiente: la pieza vuelve a su casilla.
            animations.dropHint = null;
            const { x, z } = squareToXZ(d.from);
            gsap.to(d.piece.position, { x, z, y: game().selected === d.from ? 0.16 : 0, duration: 0.22, ease: 'power2.out', overwrite: true });
          }
        } else if (d.wasSelected) {
          controller.deselect();
        }
        return;
      }
      if (tap && e.pointerId === tap.id) {
        const t = tap;
        tap = null;
        if (Math.hypot(e.clientX - t.x, e.clientY - t.y) > 7) return; // fue un giro de cámara
        if (t.square) controller.clickSquare(t.square);
        else controller.deselect();
      }
    };

    const cancel = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) {
        const d = drag;
        drag = null;
        cameraController.setDragLock(false);
        if (d.piece && d.active) {
          const { x, z } = squareToXZ(d.from);
          gsap.to(d.piece.position, { x, z, y: 0.16, duration: 0.2, overwrite: true });
        }
      }
      tap = null;
    };

    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (game().promotion) controller.cancelPromotion();
      else controller.deselect();
    };

    el.addEventListener('pointerdown', down, { capture: true });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('pointerdown', down, { capture: true });
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      cancelAnimationFrame(hoverFrame);
    };
  }, [gl, cam]);
  return null;
}

/** Postproceso: bloom, profundidad de campo en las capturas, viñeta y tone mapping. */
function PostFx() {
  const quality = useSettings((s) => s.quality);
  const bloom = useSettings((s) => s.bloom);
  const cinematics = useSettings((s) => s.cinematics);
  const preset = QUALITY[quality];
  const dof = useRef<DepthOfFieldEffect>(null);
  const target = useMemo(() => new THREE.Vector3(), []);
  const useDof = preset.dof && cinematics;

  useFrame((_, dt) => {
    const effect = dof.current;
    if (!effect) return;
    const pose = cameraController.currentPose();
    if (pose) target.copy(pose.target);
    const goal = cameraController.isFocused() ? 3.2 : 0;
    effect.bokehScale += (goal - effect.bokehScale) * Math.min(1, dt * 5);
  });

  return (
    <EffectComposer multisampling={preset.msaa} enableNormalPass={false}>
      {useDof ? <DepthOfField ref={dof} target={target} worldFocusRange={5} bokehScale={0} height={480} /> : <></>}
      {bloom ? <Bloom mipmapBlur intensity={0.85} luminanceThreshold={1.05} luminanceSmoothing={0.25} radius={0.72} /> : <></>}
      <Vignette offset={0.28} darkness={0.72} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}

export function GameScene() {
  const bloomOn = useSettings((s) => s.bloom);
  const quality = useSettings((s) => s.quality);
  const shadows = useSettings((s) => s.shadows);
  const preset = QUALITY[quality];
  const maxDpr = Math.min(preset.dpr, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  // Resolución adaptativa: baja si el rendimiento cae y se recupera si sobra.
  const [dpr, setDpr] = useState(maxDpr);
  useEffect(() => setDpr(maxDpr), [maxDpr]);

  return (
    <Canvas
      shadows={shadows ? 'soft' : false}
      dpr={dpr}
      camera={{ fov: 36, near: 0.5, far: 220, position: [0, 11.8, 9.8] }}
      gl={{ antialias: preset.msaa === 0 && quality !== 'baja', powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        (window as unknown as { __renderer?: THREE.WebGLRenderer }).__renderer = gl;
      }}
    >
      <PerformanceMonitor
        bounds={(refresh) => (refresh > 90 ? [50, 90] : [45, 58])}
        onDecline={() => setDpr((d) => Math.max(0.75, d - 0.25))}
        onIncline={() => setDpr((d) => Math.min(maxDpr, d + 0.25))}
        flipflops={3}
      />
      <color attach="background" args={['#05070c']} />
      <fogExp2 attach="fog" args={['#070b14', 0.02]} />
      <Lights />
      <Reflections />
      <Backdrop />
      <primitive object={model.group} />
      <primitive object={board.group} />
      <primitive object={shards.mesh} />
      <primitive object={debris.group} />
      <primitive object={fx.group} />
      <primitive object={particles.points} />
      <Highlights />
      <PromotionSelector />
      <CameraRig />
      <Interaction />
      <Loop />
      {quality !== 'baja' || bloomOn ? <PostFx /> : null}
    </Canvas>
  );
}
