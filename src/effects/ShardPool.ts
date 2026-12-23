import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _c2 = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

interface Shard {
  life: number;
  maxLife: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  ax: number; ay: number; az: number;
  size: number;
  stretch: number;
}

/**
 * Fragmentos de piezas destruidas. Un único InstancedMesh con geometría compartida;
 * los fragmentos se reciclan (object pooling) y rebotan sobre el tablero.
 */
export class ShardPool {
  readonly mesh: THREE.InstancedMesh;
  private shards: Shard[] = [];
  private cursor = 0;
  private active = 0;
  density = 1;

  constructor(private capacity = 220) {
    const geo = new THREE.TetrahedronGeometry(1, 0);
    geo.scale(1, 0.6, 0.8);
    const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.25, metalness: 0.2, clearcoat: 0.6, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < capacity; i++) {
      this.shards.push({ life: 0, maxLife: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, ax: 0, ay: 0, az: 0, size: 0, stretch: 1 });
      this.mesh.setMatrixAt(i, ZERO);
      this.mesh.setColorAt(i, _c.set(0xffffff));
    }
    this.mesh.visible = false;
  }

  /**
   * Rompe una pieza: emite fragmentos repartidos por su volumen.
   * `push` es el empuje del golpe (dirección y fuerza).
   */
  burst(
    origin: { x: number; y: number; z: number },
    height: number,
    radius: number,
    color: THREE.ColorRepresentation,
    count: number,
    power: number,
    push?: { x: number; y: number; z: number },
  ): void {
    const n = Math.max(4, Math.round(count * this.density));
    _c.set(color);
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const s = this.shards[i];
      const a = Math.random() * Math.PI * 2;
      const h = Math.random();
      const r = radius * (0.2 + Math.random() * 0.8) * (1 - h * 0.5);
      s.x = origin.x + Math.cos(a) * r;
      s.y = origin.y + 0.05 + h * height;
      s.z = origin.z + Math.sin(a) * r;
      const sp = power * (0.4 + Math.random() * 0.9);
      s.vx = Math.cos(a) * sp + (push?.x ?? 0) * (0.5 + Math.random() * 0.7);
      s.vy = sp * (0.5 + Math.random() * 1.1) + h * 1.2 + (push?.y ?? 0);
      s.vz = Math.sin(a) * sp + (push?.z ?? 0) * (0.5 + Math.random() * 0.7);
      s.rx = Math.random() * 6;
      s.ry = Math.random() * 6;
      s.rz = Math.random() * 6;
      s.ax = (Math.random() - 0.5) * 14;
      s.ay = (Math.random() - 0.5) * 14;
      s.az = (Math.random() - 0.5) * 14;
      s.size = 0.035 + Math.random() * 0.085;
      s.stretch = 0.7 + Math.random() * 1.1;
      s.maxLife = s.life = 1.3 + Math.random() * 1.1;
      // Ligera variación de tono por fragmento
      const v = 0.82 + Math.random() * 0.3;
      this.mesh.setColorAt(i, _c2.setRGB(_c.r * v, _c.g * v, _c.b * v));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.active = this.capacity;
    this.mesh.visible = true;
  }

  update(dt: number): void {
    if (this.active === 0) return;
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      const s = this.shards[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        this.mesh.setMatrixAt(i, ZERO);
        continue;
      }
      alive++;
      s.vy -= 9.5 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      // Rebote sobre el tablero; fuera de él, caen al vacío.
      const onBoard = Math.abs(s.x) < 4.75 && Math.abs(s.z) < 4.75;
      if (onBoard && s.y < s.size * 0.5 && s.vy < 0) {
        s.y = s.size * 0.5;
        s.vy *= -0.32;
        s.vx *= 0.62;
        s.vz *= 0.62;
        s.ax *= 0.5;
        s.ay *= 0.5;
        s.az *= 0.5;
      }
      s.rx += s.ax * dt;
      s.ry += s.ay * dt;
      s.rz += s.az * dt;
      const fade = Math.min(1, s.life / (s.maxLife * 0.3));
      const k = s.size * fade;
      _q.setFromEuler(_e.set(s.rx, s.ry, s.rz));
      _m.compose(_p.set(s.x, s.y, s.z), _q, _s.set(k * s.stretch, k, k));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.active = alive;
    if (alive === 0) this.mesh.visible = false;
  }

  activeCount(): number {
    return this.active;
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      this.shards[i].life = 0;
      this.mesh.setMatrixAt(i, ZERO);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.active = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
