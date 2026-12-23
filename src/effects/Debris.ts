import * as THREE from 'three';
import { ENERGY, pieceMaterials } from '../pieces/materials';
import { pieceGeometry } from '../pieces/geometry';
import type { PieceObject } from '../pieces/PieceFactory';
import type { Color, PieceType } from '../types';

/**
 * Fractura de piezas: la pieza capturada se parte en trozos de su propia geometría
 * (con caras de rotura interiores), que salen despedidos, rebotan contra el tablero y
 * contra las demás piezas, se quedan un momento como escombro y se desmoronan.
 *
 * Los trozos se calculan una sola vez por tipo de pieza: cada triángulo de la superficie
 * se asigna a la semilla más cercana (partición de Voronoi) y cada parche se cierra con
 * un abanico hacia un punto interior, de modo que el trozo parece macizo al girar.
 */

interface ChunkGeometry {
  geometry: THREE.BufferGeometry;
  /** Centro del trozo en coordenadas de la pieza. */
  center: THREE.Vector3;
  radius: number;
}

interface Chunk {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  w: THREE.Vector3;
  life: number;
  maxLife: number;
  radius: number;
  scale: number;
  bounced: boolean;
  resting: boolean;
}

export type DebrisSound = (kind: 'rubble', volume: number, rate: number) => void;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Parte una superficie en trozos cerrados según la semilla más cercana a cada triángulo. */
function fracture(source: THREE.BufferGeometry, seeds: THREE.Vector3[], minTriangles = 4): ChunkGeometry[] {
  const geo = source.index ? source.toNonIndexed() : source;
  const pos = geo.getAttribute('position');
  const triCount = pos.count / 3;
  const buckets: number[][] = seeds.map(() => []);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < triCount; t++) {
    a.fromBufferAttribute(pos, t * 3);
    b.fromBufferAttribute(pos, t * 3 + 1);
    c.fromBufferAttribute(pos, t * 3 + 2);
    const cx = (a.x + b.x + c.x) / 3;
    const cy = (a.y + b.y + c.y) / 3;
    const cz = (a.z + b.z + c.z) / 3;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const d = (s.x - cx) ** 2 + (s.y - cy) ** 2 * 1.3 + (s.z - cz) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    buckets[best].push(t);
  }

  const key = (v: THREE.Vector3) => `${Math.round(v.x * 2e3)},${Math.round(v.y * 2e3)},${Math.round(v.z * 2e3)}`;
  const chunks: ChunkGeometry[] = [];
  const n = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  buckets.forEach((tris) => {
    if (tris.length < minTriangles) return;
    const surface: number[] = [];
    const center = new THREE.Vector3();
    // Aristas que sólo usa un triángulo del parche = borde de la rotura.
    const edges = new Map<string, { a: THREE.Vector3; b: THREE.Vector3; count: number }>();
    for (const t of tris) {
      const vs = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, t * 3 + k));
      for (const v of vs) {
        surface.push(v.x, v.y, v.z);
        center.add(v);
      }
      for (let k = 0; k < 3; k++) {
        const p = vs[k];
        const q = vs[(k + 1) % 3];
        const kp = key(p);
        const kq = key(q);
        const id = kp < kq ? `${kp}|${kq}` : `${kq}|${kp}`;
        const e = edges.get(id);
        if (e) e.count++;
        else edges.set(id, { a: p, b: q, count: 1 });
      }
    }
    center.divideScalar(tris.length * 3);
    // Punto interior: algo más adentro que el parche, hacia el eje de la pieza. Poco
    // profundo para que la rotura sea un bloque macizo y no un abanico de púas.
    const inner = new THREE.Vector3(center.x * 0.5, center.y, center.z * 0.5);
    const caps: number[] = [];
    for (const e of edges.values()) {
      if (e.count !== 1) continue;
      caps.push(e.b.x, e.b.y, e.b.z, e.a.x, e.a.y, e.a.z, inner.x, inner.y, inner.z);
    }
    // Normales: la superficie conserva el sombreado suave de la pieza; la rotura es facetada.
    const normalsSrc = geo.getAttribute('normal');
    const uvSrc = geo.getAttribute('uv');
    const uvs: number[] = [];
    // Las caras de rotura no llevan textura: se les da una coordenada fija.
    if (uvSrc) {
      for (const t of tris) for (let k = 0; k < 3; k++) uvs.push(uvSrc.getX(t * 3 + k), uvSrc.getY(t * 3 + k));
      for (let i = 0; i < caps.length / 3; i++) uvs.push(0.5, 0.5);
    }
    const normals: number[] = [];
    for (const t of tris) for (let k = 0; k < 3; k++) normals.push(normalsSrc.getX(t * 3 + k), normalsSrc.getY(t * 3 + k), normalsSrc.getZ(t * 3 + k));
    for (let i = 0; i < caps.length; i += 9) {
      a.set(caps[i], caps[i + 1], caps[i + 2]);
      b.set(caps[i + 3], caps[i + 4], caps[i + 5]);
      c.set(caps[i + 6], caps[i + 7], caps[i + 8]);
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize();
      for (let k = 0; k < 3; k++) normals.push(n.x, n.y, n.z);
    }
    const all = new Float32Array(surface.length + caps.length);
    all.set(surface, 0);
    all.set(caps, surface.length);
    let radius = 0;
    for (let i = 0; i < all.length; i += 3) {
      all[i] -= center.x;
      all[i + 1] -= center.y;
      all[i + 2] -= center.z;
      radius = Math.max(radius, Math.hypot(all[i], all[i + 1], all[i + 2]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(all, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
    if (uvs.length) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    g.addGroup(0, surface.length / 3, 0);
    g.addGroup(surface.length / 3, caps.length / 3, 1);
    g.computeBoundingSphere();
    chunks.push({ geometry: g, center, radius });
  });
  if (geo !== source) geo.dispose();
  return chunks;
}

/** Semillas repartidas en espiral por el volumen de la pieza, cerca de su superficie. */
function seedsFor(height: number, radius: number, count: number, seed: number): THREE.Vector3[] {
  const r = rng(seed);
  const out: THREE.Vector3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = height * ((i + 0.3 + r() * 0.4) / count);
    const ang = i * golden + r() * 0.6;
    const rad = radius * (0.55 + r() * 0.35);
    out.push(new THREE.Vector3(Math.cos(ang) * rad, y, Math.sin(ang) * rad));
  }
  return out;
}

const CHUNKS_BY_TYPE: Record<PieceType, { body: number; trim: number }> = {
  p: { body: 7, trim: 3 },
  r: { body: 11, trim: 4 },
  n: { body: 11, trim: 3 },
  b: { body: 10, trim: 3 },
  q: { body: 13, trim: 5 },
  k: { body: 13, trim: 5 },
};

const cache = new Map<PieceType, { body: ChunkGeometry[]; trim: ChunkGeometry[] }>();

function chunksFor(type: PieceType) {
  let c = cache.get(type);
  if (!c) {
    const g = pieceGeometry(type);
    const counts = CHUNKS_BY_TYPE[type];
    const seed = type.charCodeAt(0) * 97;
    c = {
      body: fracture(g.body, seedsFor(g.height, g.radius, counts.body, seed)),
      trim: fracture(g.trim, seedsFor(g.height, g.radius * 1.05, counts.trim, seed + 7), 2),
    };
    cache.set(type, c);
  }
  return c;
}

/** Material de las caras de rotura: piedra en bruto con un brillo de energía en las grietas. */
const breakMaterials = new Map<string, THREE.Material>();
function breakMaterial(color: Color, part: 'body' | 'trim'): THREE.Material {
  const id = color + part;
  let m = breakMaterials.get(id);
  if (!m) {
    const base = part === 'trim' ? (color === 'w' ? 0x9c7a3c : 0x3a3238) : color === 'w' ? 0xb9b09d : 0x17151b;
    m = new THREE.MeshStandardMaterial({
      color: base,
      roughness: 0.92,
      metalness: part === 'trim' ? 0.6 : 0.05,
      emissive: ENERGY[color],
      emissiveIntensity: 0.03,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    breakMaterials.set(id, m);
  }
  return m;
}

const _q = new THREE.Quaternion();
const _dq = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _hit = new THREE.Vector3();

export interface ShatterImpact {
  /** Fuerza de la explosión radial. */
  power: number;
  /** Empuje del golpe (dirección y fuerza). */
  push?: { x: number; y: number; z: number };
  /** Punto del golpe; por defecto, el lado de la pieza opuesto al empuje. */
  at?: { x: number; y: number; z: number };
}

export class DebrisSystem {
  readonly group = new THREE.Group();
  private chunks: Chunk[] = [];
  private pool: THREE.Mesh[] = [];
  private lastSound = 0;
  private clock = 0;
  /** Escala de cantidad (calidad gráfica): con menos, algunos trozos se funden en uno. */
  maxChunks = 90;
  /** Piezas contra las que rebotan los trozos. */
  obstacles: () => PieceObject[] = () => [];
  onSound: DebrisSound | null = null;
  /** Se llama al desmoronarse un trozo (para soltar polvo). */
  onCrumble: ((p: THREE.Vector3, size: number) => void) | null = null;

  constructor() {
    this.group.name = 'escombros';
  }

  /** Precalcula la fractura de todas las piezas para que la primera captura no tironee. */
  warm(): void {
    for (const t of ['p', 'r', 'n', 'b', 'q', 'k'] as PieceType[]) chunksFor(t);
  }

  shatter(victim: PieceObject, impact: ShatterImpact): void {
    const { type, color } = victim.userData;
    victim.updateWorldMatrix(true, false);
    const sets = chunksFor(type);
    const mats = pieceMaterials(color);
    const push = impact.push ?? { x: 0, y: 0, z: 0 };
    const pushLen = Math.hypot(push.x, push.z);
    const h = victim.userData.height;
    _hit.set(
      victim.position.x - (pushLen > 0 ? (push.x / pushLen) * victim.userData.radius : 0),
      victim.position.y + h * 0.45,
      victim.position.z - (pushLen > 0 ? (push.z / pushLen) * victim.userData.radius : 0),
    );
    if (impact.at) _hit.set(impact.at.x, impact.at.y, impact.at.z);
    victim.getWorldQuaternion(_q);
    const scale = victim.scale.x;

    const spawn = (cg: ChunkGeometry, surface: THREE.Material, broken: THREE.Material) => {
      const mesh = this.pool.pop() ?? new THREE.Mesh();
      mesh.geometry = cg.geometry;
      mesh.material = [surface, broken];
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.copy(cg.center).applyMatrix4(victim.matrixWorld);
      mesh.quaternion.copy(_q);
      mesh.scale.setScalar(scale);
      mesh.visible = true;
      this.group.add(mesh);
      // Velocidad: se aleja del punto de impacto; los trozos pequeños salen más rápido.
      const small = THREE.MathUtils.clamp(0.22 / Math.max(0.05, cg.radius), 0.7, 1.8);
      _v.subVectors(mesh.position, _hit);
      _v.y = Math.max(0, _v.y) + 0.15;
      // Piedra pesada: poca velocidad radial, el golpe la arrastra y la gravedad la baja pronto.
      _v.normalize().multiplyScalar(impact.power * 0.32 * (0.6 + Math.random() * 0.7) * small);
      const v = new THREE.Vector3(
        _v.x + push.x * (0.22 + Math.random() * 0.35),
        _v.y + push.y * (0.35 + Math.random() * 0.4) + 0.7 + Math.random() * 1.3,
        _v.z + push.z * (0.22 + Math.random() * 0.35),
      );
      const spin = 5 + impact.power * 1.6 * small;
      const w = new THREE.Vector3((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin);
      const life = 3.4 + Math.random() * 1.4;
      this.chunks.push({ mesh, v, w, life, maxLife: life, radius: cg.radius * scale, scale, bounced: false, resting: false });
    };

    for (const cg of sets.body) spawn(cg, mats.body, breakMaterial(color, 'body'));
    for (const cg of sets.trim) spawn(cg, mats.trim, breakMaterial(color, 'trim'));
    // Sin límite, varias capturas seguidas acumularían escombro: se retiran los más viejos.
    while (this.chunks.length > this.maxChunks) this.release(0);
    this.group.visible = true;
  }

  private release(index: number): void {
    const [c] = this.chunks.splice(index, 1);
    this.group.remove(c.mesh);
    c.mesh.visible = false;
    this.pool.push(c.mesh);
  }

  update(dt: number): void {
    if (this.chunks.length === 0) return;
    this.clock += dt;
    const pieces = this.obstacles();
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i];
      const m = c.mesh;
      c.life -= dt;
      if (c.life <= 0 || m.position.y < -9) {
        this.release(i);
        continue;
      }
      const ground = c.radius * 0.45;
      if (!c.resting) {
        c.v.y -= 11 * dt;
        m.position.addScaledVector(c.v, dt);
        const onBoard = Math.abs(m.position.x) < 4.6 && Math.abs(m.position.z) < 4.6;
        if (onBoard && m.position.y < ground && c.v.y < 0) {
          const impact = -c.v.y;
          m.position.y = ground;
          c.v.y = impact > 1.2 ? impact * 0.32 : 0;
          c.v.x *= 0.55;
          c.v.z *= 0.55;
          c.w.multiplyScalar(0.55);
          if (impact > 1.6 && this.clock - this.lastSound > 0.05 && this.onSound) {
            this.lastSound = this.clock;
            this.onSound('rubble', Math.min(0.55, 0.12 + impact * 0.05) * (c.bounced ? 0.6 : 1), 0.8 + Math.random() * 0.7);
          }
          c.bounced = true;
          if (impact < 1.2 && Math.hypot(c.v.x, c.v.z) < 0.35) c.resting = true;
        } else if (onBoard && m.position.y <= ground + 1e-3) {
          // Deslizándose sobre el tablero: rozamiento.
          const f = Math.max(0, 1 - 6 * dt);
          c.v.x *= f;
          c.v.z *= f;
          c.w.multiplyScalar(f);
          if (Math.hypot(c.v.x, c.v.z) < 0.2) c.resting = true;
        }
        // Choque con las piezas en pie (cilindros).
        for (const p of pieces) {
          if (!p.visible) continue;
          const dx = m.position.x - p.position.x;
          const dz = m.position.z - p.position.z;
          const pr = p.userData.radius * 0.85 + c.radius * 0.7;
          const d2 = dx * dx + dz * dz;
          if (d2 >= pr * pr || m.position.y > p.position.y + p.userData.height) continue;
          const d = Math.sqrt(d2) || 1e-4;
          const nx = dx / d;
          const nz = dz / d;
          m.position.x = p.position.x + nx * pr;
          m.position.z = p.position.z + nz * pr;
          const vn = c.v.x * nx + c.v.z * nz;
          if (vn < 0) {
            c.v.x -= 1.5 * vn * nx;
            c.v.z -= 1.5 * vn * nz;
            if (-vn > 2 && this.clock - this.lastSound > 0.05 && this.onSound) {
              this.lastSound = this.clock;
              this.onSound('rubble', 0.25, 1.3 + Math.random() * 0.5);
            }
          }
        }
        const speed = c.w.length();
        if (speed > 1e-3) {
          _axis.copy(c.w).divideScalar(speed);
          _dq.setFromAxisAngle(_axis, speed * dt);
          m.quaternion.premultiply(_dq);
        }
      }
      // Al final de su vida el escombro se desmorona y se hunde.
      const fade = 0.7;
      if (c.life < fade) {
        const k = c.life / fade;
        if (c.life + dt >= fade && this.onCrumble) this.onCrumble(m.position, c.radius);
        m.scale.setScalar(c.scale * (0.15 + 0.85 * k));
        if (c.resting) m.position.y = ground * k;
      }
    }
    if (this.chunks.length === 0) this.group.visible = false;
  }

  activeCount(): number {
    return this.chunks.length;
  }

  clear(): void {
    while (this.chunks.length) this.release(this.chunks.length - 1);
    this.group.visible = false;
  }

  dispose(): void {
    this.clear();
    for (const set of cache.values()) for (const c of [...set.body, ...set.trim]) c.geometry.dispose();
    cache.clear();
    for (const m of breakMaterials.values()) m.dispose();
    breakMaterials.clear();
  }
}

export const _internals = { fracture, seedsFor, chunksFor };
