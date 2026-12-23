import gsap from 'gsap';
import * as THREE from 'three';
import type { CameraView, Color } from '../types';

interface ControlsLike {
  enabled: boolean;
  target: THREE.Vector3;
  minDistance: number;
  maxDistance: number;
  update(): void;
}

interface Pose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

const VIEWS: Record<CameraView, { radius: number; polar: number; azimuth: number }> = {
  superior: { radius: 17.5, polar: 0.03, azimuth: 0 },
  '3d': { radius: 15.2, polar: THREE.MathUtils.degToRad(40), azimuth: 0 },
  cine: { radius: 13.4, polar: THREE.MathUtils.degToRad(62), azimuth: THREE.MathUtils.degToRad(28) },
};

const BOARD_CENTER = new THREE.Vector3(0, 0.2, 0);

/**
 * Cámara: vistas predefinidas, cambio de bando, enfoques cinematográficos con regreso
 * exacto a la perspectiva del jugador, y vibración.
 *
 * Mientras hay una transición o un enfoque, los controles orbitales quedan desactivados
 * y esta clase mueve la cámara; al terminar se devuelve el control al jugador.
 */
export class CameraController {
  camera: THREE.PerspectiveCamera | null = null;
  controls: ControlsLike | null = null;
  private saved: Pose | null = null;
  private tween: gsap.core.Timeline | null = null;
  private shakeOffset = new THREE.Vector3();
  private shakePower = 0;
  private shakeTime = 0;
  private menuOrbit = false;
  private menuAngle = 0.6;
  private aspect = 1.6;
  view: CameraView = '3d';
  side: Color = 'w';
  /** Bloquea la interacción orbital mientras se arrastra una pieza. */
  dragLock = false;

  attach(camera: THREE.PerspectiveCamera, controls: ControlsLike): void {
    this.camera = camera;
    this.controls = controls;
    this.applyLimits();
    this.snapTo(this.poseFor(this.view, this.side));
    if (this.menuOrbit) controls.enabled = false;
    this.applyMenuOffset();
  }

  private size = { w: 1, h: 1 };
  /** El lienzo cambió de proporción: hay que reencuadrar en cuanto la cámara quede libre. */
  private refit = false;

  setViewport(width: number, height: number): void {
    this.size = { w: width, h: height };
    const aspect = width / Math.max(1, height);
    if (Math.abs(aspect - this.aspect) > 0.01) this.refit = true;
    this.aspect = aspect;
    this.applyLimits();
    this.applyMenuOffset();
  }

  /** En el menú de escritorio el tablero se desplaza a la derecha para dejar sitio al título. */
  private applyMenuOffset(): void {
    const camera = this.camera;
    if (!camera) return;
    const { w, h } = this.size;
    if (this.menuOrbit && this.aspect > 1.25) camera.setViewOffset(w, h, -w * 0.17, h * 0.04, w, h);
    // En vertical el tablero sube para no quedar detrás del título y los botones.
    else if (this.menuOrbit) camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    else if (camera.view) camera.clearViewOffset();
  }

  isMenuOrbit(): boolean {
    return this.menuOrbit;
  }

  /** En pantallas estrechas hay que alejarse para que quepa el tablero. */
  private fit(): number {
    return Math.max(1, 1.36 / this.aspect);
  }

  private applyLimits(): void {
    if (!this.controls) return;
    const f = this.fit();
    this.controls.minDistance = 7 * f;
    this.controls.maxDistance = 24 * f;
  }

  poseFor(view: CameraView, side: Color): Pose {
    const v = VIEWS[view];
    const r = v.radius * this.fit();
    const az = v.azimuth + (side === 'b' ? Math.PI : 0);
    // En vertical la vista 3D es más cenital: las piezas altas tapan menos a las de atrás
    // y es más fácil acertar con el dedo.
    const polar = view === '3d' && this.aspect < 1 ? THREE.MathUtils.degToRad(29) : v.polar;
    const sin = Math.sin(polar);
    // En la vista inclinada se mira un poco por delante del centro para que el borde
    // cercano del tablero no quede cortado.
    const target = BOARD_CENTER.clone();
    if (view === '3d') target.z += side === 'b' ? -0.55 : 0.55;
    return {
      position: new THREE.Vector3(r * sin * Math.sin(az), r * Math.cos(polar), r * sin * Math.cos(az)).add(target),
      target,
    };
  }

  private snapTo(pose: Pose): void {
    if (!this.camera || !this.controls) return;
    this.camera.position.copy(pose.position);
    this.controls.target.copy(pose.target);
    this.camera.lookAt(pose.target);
    this.controls.update();
  }

  private flyTo(pose: Pose, duration: number, ease = 'power2.inOut', release = true): gsap.core.Timeline {
    const camera = this.camera!;
    const controls = this.controls!;
    this.tween?.kill();
    controls.enabled = false;
    // Interpola en coordenadas esféricas alrededor del objetivo para orbitar en vez de atravesar el tablero.
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const to = new THREE.Spherical().setFromVector3(pose.position.clone().sub(pose.target));
    let dTheta = to.theta - from.theta;
    if (dTheta > Math.PI) dTheta -= Math.PI * 2;
    if (dTheta < -Math.PI) dTheta += Math.PI * 2;
    const t0 = controls.target.clone();
    const state = { t: 0 };
    const sph = new THREE.Spherical();
    const apply = () => {
      const t = state.t;
      sph.set(from.radius + (to.radius - from.radius) * t, from.phi + (to.phi - from.phi) * t, from.theta + dTheta * t);
      controls.target.lerpVectors(t0, pose.target, t);
      camera.position.setFromSpherical(sph).add(controls.target);
      camera.lookAt(controls.target);
    };
    this.tween = gsap.timeline({
      onComplete: () => {
        camera.position.copy(pose.position);
        controls.target.copy(pose.target);
        camera.lookAt(pose.target);
        if (release) {
          controls.enabled = !this.dragLock;
          controls.update();
        }
        this.tween = null;
      },
    });
    this.tween.to(state, { t: 1, duration, ease, onUpdate: apply });
    return this.tween;
  }

  setView(view: CameraView, duration = 0.9): void {
    this.view = view;
    if (!this.camera || this.menuOrbit) return;
    this.saved = null;
    if (duration <= 0) {
      this.snapTo(this.poseFor(view, this.side));
      this.controls!.enabled = true;
    } else this.flyTo(this.poseFor(view, this.side), duration);
  }

  setSide(side: Color, duration = 1.1): void {
    if (this.side === side) return;
    this.side = side;
    this.setView(this.view, duration);
  }

  reset(duration = 0.8): void {
    this.setView(this.view, duration);
  }

  /** Órbita lenta para el menú principal. */
  setMenuOrbit(on: boolean): void {
    if (on === this.menuOrbit) return;
    this.menuOrbit = on;
    if (!this.camera || !this.controls) return;
    this.tween?.kill();
    this.tween = null;
    this.saved = null;
    this.applyMenuOffset();
    if (on) this.controls.enabled = false;
    else this.flyTo(this.poseFor(this.view, this.side), 1.4);
  }

  /** ¿Hay un enfoque cinematográfico activo? */
  isFocused(): boolean {
    return this.saved !== null;
  }

  /**
   * Acerca la cámara a un punto del tablero conservando el lado desde el que mira el jugador.
   * Guarda la perspectiva actual para `restore()`.
   */
  focus(point: { x: number; y: number; z: number }, opts: { distance?: number; height?: number; duration?: number; orbit?: number } = {}): void {
    if (!this.camera || !this.controls || this.menuOrbit) return;
    if (!this.saved) {
      this.saved = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    }
    const base = this.saved;
    const dir = base.position.clone().sub(base.target);
    const sph = new THREE.Spherical().setFromVector3(dir);
    const f = this.fit();
    sph.radius = (opts.distance ?? 7.5) * Math.min(f, 1.6);
    sph.phi = THREE.MathUtils.clamp(opts.height ?? 1.0, 0.35, 1.3);
    sph.theta += opts.orbit ?? 0;
    const target = new THREE.Vector3(point.x, point.y, point.z);
    const position = new THREE.Vector3().setFromSpherical(sph).add(target);
    this.flyTo({ position, target }, opts.duration ?? 0.6, 'power2.out', false);
  }

  /** Vuelve exactamente a la perspectiva guardada. */
  restore(duration = 0.6): void {
    if (!this.saved || !this.camera) return;
    const pose = this.saved;
    this.saved = null;
    if (duration <= 0) {
      this.tween?.kill();
      this.tween = null;
      this.snapTo(pose);
      this.controls!.enabled = !this.dragLock;
    } else this.flyTo(pose, duration, 'power2.inOut', true);
  }

  shake(power = 0.12, duration = 0.35): void {
    this.shakePower = Math.max(this.shakePower, power);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  setDragLock(lock: boolean): void {
    this.dragLock = lock;
    if (this.controls && !this.tween && !this.saved && !this.menuOrbit) this.controls.enabled = !lock;
  }

  /** Se llama antes del render de cada frame. */
  update(dt: number): void {
    const camera = this.camera;
    if (!camera || !this.controls) return;
    // Retira la vibración del frame anterior antes de que nadie lea la posición.
    camera.position.sub(this.shakeOffset);
    this.shakeOffset.set(0, 0, 0);
    if (this.refit && !this.menuOrbit && !this.saved) {
      this.refit = false;
      const pose = this.poseFor(this.view, this.side);
      if (this.tween) this.flyTo(pose, 0.6);
      else {
        this.snapTo(pose);
        this.controls.enabled = !this.dragLock;
      }
    }
    if (this.menuOrbit) {
      this.menuAngle += dt * 0.06;
      const r = 14.5 * Math.min(this.fit(), 1.75);
      const polar = THREE.MathUtils.degToRad(64);
      camera.position.set(r * Math.sin(polar) * Math.sin(this.menuAngle), r * Math.cos(polar) + 0.6, r * Math.sin(polar) * Math.cos(this.menuAngle));
      this.controls.target.set(0, 0.5, 0);
      camera.lookAt(this.controls.target);
    }
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const k = this.shakePower * Math.min(1, this.shakeTime * 5);
      this.shakeOffset.set((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
      camera.position.add(this.shakeOffset);
      if (this.shakeTime <= 0) this.shakePower = 0;
    }
  }

  currentPose(): Pose | null {
    if (!this.camera || !this.controls) return null;
    return { position: this.camera.position.clone().sub(this.shakeOffset), target: this.controls.target.clone() };
  }
}
