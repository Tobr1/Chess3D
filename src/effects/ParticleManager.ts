import * as THREE from 'three';
import { particleFragment, particleVertex } from '../shaders/particles';
import { glowTexture } from '../utils/textures';

export interface EmitOptions {
  position: THREE.Vector3 | { x: number; y: number; z: number };
  count: number;
  color: THREE.ColorRepresentation;
  /** Segundo color: cada partícula interpola al azar entre ambos. */
  color2?: THREE.ColorRepresentation;
  speed?: [number, number];
  /** Dirección dominante; sin ella, la emisión es esférica. */
  direction?: { x: number; y: number; z: number };
  /** 0 = haz, 1 = esfera completa */
  spread?: number;
  life?: [number, number];
  size?: [number, number];
  gravity?: number;
  drag?: number;
  /** Radio de la zona de nacimiento */
  radius?: number;
  /** Nace sobre un anillo horizontal de este radio y sale hacia fuera. */
  ring?: number;
}

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
const _dir = new THREE.Vector3();

/**
 * Sistema de partículas con pooling: un único `Points` de capacidad fija.
 * Las partículas muertas se reciclan con un cursor circular; no hay asignaciones por frame.
 */
export class ParticleManager {
  readonly points: THREE.Points;
  private capacity: number;
  private cursor = 0;
  private pos: Float32Array;
  private col: Float32Array;
  private aux: Float32Array; // tamaño, vida normalizada
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private geometry: THREE.BufferGeometry;
  private material: THREE.ShaderMaterial;
  private alive = 0;
  /** Multiplica la cantidad emitida según la calidad gráfica. */
  density = 1;
  enabled = true;

  constructor(capacity = 5000) {
    this.capacity = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.aux = new Float32Array(capacity * 2);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aux', new THREE.BufferAttribute(this.aux, 2).setUsage(THREE.DynamicDrawUsage));
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
    this.material = new THREE.ShaderMaterial({
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      uniforms: { uMap: { value: glowTexture(64) }, uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  setViewportHeight(h: number): void {
    this.material.uniforms.uScale.value = h * 0.9;
  }

  emit(o: EmitOptions): void {
    if (!this.enabled) return;
    const count = Math.max(1, Math.round(o.count * this.density));
    const [s0, s1] = o.speed ?? [0.5, 2];
    const [l0, l1] = o.life ?? [0.4, 1];
    const [z0, z1] = o.size ?? [0.05, 0.12];
    const spread = o.spread ?? 1;
    _c1.set(o.color);
    _c2.set(o.color2 ?? o.color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const i3 = i * 3;
      // Dirección aleatoria en la esfera
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      _dir.set(s * Math.cos(th), u, s * Math.sin(th));
      let px = o.position.x;
      let py = o.position.y;
      let pz = o.position.z;
      if (o.ring !== undefined) {
        const a = Math.random() * Math.PI * 2;
        px += Math.cos(a) * o.ring;
        pz += Math.sin(a) * o.ring;
        _dir.set(Math.cos(a), (Math.random() - 0.3) * spread, Math.sin(a)).normalize();
      } else if (o.direction) {
        _dir.multiplyScalar(spread).add(o.direction as THREE.Vector3).normalize();
      }
      if (o.radius) {
        px += (Math.random() - 0.5) * 2 * o.radius;
        py += (Math.random() - 0.5) * 2 * o.radius;
        pz += (Math.random() - 0.5) * 2 * o.radius;
      }
      const speed = s0 + Math.random() * (s1 - s0);
      this.pos[i3] = px;
      this.pos[i3 + 1] = py;
      this.pos[i3 + 2] = pz;
      this.vel[i3] = _dir.x * speed;
      this.vel[i3 + 1] = _dir.y * speed;
      this.vel[i3 + 2] = _dir.z * speed;
      const t = Math.random();
      this.col[i3] = _c1.r + (_c2.r - _c1.r) * t;
      this.col[i3 + 1] = _c1.g + (_c2.g - _c1.g) * t;
      this.col[i3 + 2] = _c1.b + (_c2.b - _c1.b) * t;
      this.maxLife[i] = this.life[i] = l0 + Math.random() * (l1 - l0);
      this.size[i] = z0 + Math.random() * (z1 - z0);
      this.grav[i] = o.gravity ?? 0;
      this.drag[i] = o.drag ?? 1.5;
    }
    this.alive = Math.min(this.capacity, this.alive + count);
  }

  update(dt: number): void {
    if (this.alive === 0) {
      if (this.points.visible) this.points.visible = false;
      return;
    }
    this.points.visible = true;
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      const life = this.life[i];
      if (life <= 0) continue;
      const nl = life - dt;
      const i3 = i * 3;
      const i2 = i * 2;
      if (nl <= 0) {
        this.life[i] = 0;
        this.aux[i2] = 0;
        continue;
      }
      this.life[i] = nl;
      const damp = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= damp;
      this.vel[i3 + 1] = this.vel[i3 + 1] * damp - this.grav[i] * dt;
      this.vel[i3 + 2] *= damp;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.aux[i2] = this.size[i];
      this.aux[i2 + 1] = nl / this.maxLife[i];
      alive++;
    }
    this.alive = alive;
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    this.geometry.attributes.aux.needsUpdate = true;
  }

  aliveCount(): number {
    return this.alive;
  }

  clear(): void {
    this.life.fill(0);
    this.aux.fill(0);
    this.alive = 0;
    this.geometry.attributes.aux.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.uniforms.uMap.value?.dispose();
    this.material.dispose();
  }
}
