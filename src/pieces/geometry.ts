import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PieceType } from '../types';

/**
 * Geometrías procedurales de las piezas. Cada pieza se compone de tres mallas:
 *  - body: cuerpo torneado (mármol / obsidiana)
 *  - trim: ornamentos metálicos (anillos, corona, cruz, crin)
 *  - glow: canales de energía emisiva
 * Todas miran hacia -Z (dirección de avance de las blancas).
 */
export interface PieceGeometry {
  body: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
  height: number;
  radius: number;
}

type P = [number, number];
const SEG = 36;

function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(n.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') n.deleteAttribute(name);
    }
    return n;
  });
  const merged = mergeGeometries(flat, false)!;
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

function lathe(points: P[]): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)),
    SEG,
  );
}

/** Arco de esfera para el perfil: de `a0` a `a1` grados. */
function arc(cy: number, r: number, a0: number, a1: number, n = 10): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = THREE.MathUtils.degToRad(a0 + ((a1 - a0) * i) / n);
    out.push([Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

/** Peana común: zócalo, garganta para el anillo metálico y arranque del fuste. */
function base(R: number): P[] {
  return [
    [0, 0],
    [R * 0.96, 0],
    [R, 0.02],
    [R, 0.05],
    [R * 0.94, 0.078],
    [R * 0.84, 0.095],
    [R * 0.84, 0.125],
    [R * 0.9, 0.14],
    [R * 0.86, 0.165],
    [R * 0.7, 0.195],
  ];
}

function ring(radius: number, tube: number, y: number, radial = 10): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(radius, tube, radial, SEG);
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function sphere(r: number, x: number, y: number, z: number, detail = 12): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, detail, Math.max(6, detail - 4));
  g.translate(x, y, z);
  return g;
}

/** Anillo metálico de la peana y canal de energía, comunes a todas. */
function baseTrim(R: number): THREE.BufferGeometry {
  return ring(R * 0.86, 0.026, 0.11);
}
function baseGlow(R: number): THREE.BufferGeometry {
  return ring(R * 0.885, 0.007, 0.172, 6);
}

// ---------------------------------------------------------------- Peón
function pawn(): PieceGeometry {
  const R = 0.27;
  const body = lathe([
    ...base(R),
    [0.15, 0.25],
    [0.108, 0.35],
    [0.094, 0.44],
    [0.17, 0.455],
    [0.186, 0.476],
    [0.17, 0.497],
    [0.1, 0.507],
    ...arc(0.635, 0.152, -57, 90, 12),
  ]);
  return {
    body,
    trim: merge([baseTrim(R), ring(0.176, 0.016, 0.476, 8)]),
    glow: merge([baseGlow(R)]),
    height: 0.79,
    radius: R,
  };
}

// ---------------------------------------------------------------- Torre
function rook(): PieceGeometry {
  const R = 0.31;
  const body = lathe([
    ...base(R),
    [0.2, 0.25],
    [0.185, 0.36],
    [0.18, 0.56],
    [0.2, 0.6],
    [0.262, 0.635],
    [0.275, 0.655],
    [0.275, 0.8],
    [0.205, 0.8],
    [0.205, 0.735],
    [0, 0.735],
  ]);
  // Almenas: sectores de corona circular extruidos hacia arriba.
  const merlons: THREE.BufferGeometry[] = [];
  const count = 6;
  const span = (Math.PI * 2) / count;
  for (let i = 0; i < count; i++) {
    const a0 = i * span + span * 0.16;
    const a1 = (i + 1) * span - span * 0.16;
    const s = new THREE.Shape();
    s.absarc(0, 0, 0.278, a0, a1, false);
    s.absarc(0, 0, 0.202, a1, a0, true);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
      curveSegments: 8,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.795, 0);
    merlons.push(g);
  }
  // Aspilleras grabadas en el fuste
  const slits: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.BoxGeometry(0.03, 0.14, 0.02);
    g.translate(0, 0.44, 0.176);
    g.rotateY((i / 4) * Math.PI * 2 + Math.PI / 4);
    slits.push(g);
  }
  return {
    body: merge([body, ...merlons]),
    trim: merge([baseTrim(R), ring(0.204, 0.02, 0.6, 8), ring(0.279, 0.014, 0.72, 8)]),
    glow: merge([baseGlow(R), ...slits]),
    height: 0.91,
    radius: R,
  };
}

// ---------------------------------------------------------------- Alfil
function bishop(): PieceGeometry {
  const R = 0.3;
  const body = lathe([
    ...base(R),
    [0.14, 0.26],
    [0.1, 0.4],
    [0.085, 0.52],
    [0.17, 0.54],
    [0.192, 0.562],
    [0.17, 0.585],
    [0.1, 0.6],
    [0.125, 0.64],
    [0.162, 0.71],
    [0.172, 0.78],
    [0.155, 0.87],
    [0.11, 0.96],
    [0.05, 1.025],
    ...arc(1.07, 0.052, -62, 90, 8),
  ]);
  // Corte característico de la mitra: una incrustación metálica oblicua.
  const slit = new THREE.CylinderGeometry(0.163, 0.163, 0.024, 28);
  slit.rotateX(THREE.MathUtils.degToRad(-38));
  slit.translate(0, 0.845, -0.012);
  return {
    body,
    trim: merge([baseTrim(R), ring(0.182, 0.018, 0.562, 8), slit]),
    glow: merge([baseGlow(R), ring(0.106, 0.009, 0.612, 6)]),
    height: 1.12,
    radius: R,
  };
}

// ---------------------------------------------------------------- Reina
function queen(): PieceGeometry {
  const R = 0.33;
  const body = lathe([
    ...base(R),
    [0.16, 0.28],
    [0.115, 0.44],
    [0.095, 0.62],
    [0.09, 0.72],
    [0.18, 0.74],
    [0.212, 0.765],
    [0.18, 0.79],
    [0.11, 0.8],
    [0.12, 0.84],
    [0.16, 0.93],
    [0.212, 1.02],
    [0.236, 1.065],
    [0.2, 1.07],
    [0.16, 1.03],
    [0, 1.03],
  ]);
  const dome = sphere(0.15, 0, 1.03, 0, 16);
  const crown: THREE.BufferGeometry[] = [];
  const points = 8;
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const x = Math.cos(a) * 0.216;
    const z = Math.sin(a) * 0.216;
    const spike = new THREE.ConeGeometry(0.046, 0.11, 8);
    spike.translate(x, 1.112, z);
    crown.push(spike, sphere(0.03, x, 1.178, z, 8));
  }
  return {
    body: merge([body, dome]),
    trim: merge([baseTrim(R), ring(0.2, 0.02, 0.765, 8), ring(0.225, 0.02, 1.06, 8), ...crown]),
    glow: merge([baseGlow(R), sphere(0.05, 0, 1.2, 0, 12), ring(0.118, 0.007, 0.815, 6)]),
    height: 1.27,
    radius: R,
  };
}

// ---------------------------------------------------------------- Rey
function king(): PieceGeometry {
  const R = 0.35;
  const body = lathe([
    ...base(R),
    [0.17, 0.29],
    [0.125, 0.47],
    [0.105, 0.68],
    [0.1, 0.8],
    [0.2, 0.82],
    [0.232, 0.846],
    [0.2, 0.872],
    [0.12, 0.882],
    [0.13, 0.92],
    [0.17, 1.02],
    [0.224, 1.12],
    [0.242, 1.165],
    [0.2, 1.195],
    [0.11, 1.228],
    [0, 1.238],
  ]);
  // Cruz: perfil extruido con bisel.
  const s = new THREE.Shape();
  const w = 0.034;
  const arm = 0.105;
  const h = 0.3;
  const armY = 0.185;
  const armH = 0.034;
  s.moveTo(-w * 1.15, 0);
  s.lineTo(w * 1.15, 0);
  s.lineTo(w, armY - armH);
  s.lineTo(arm, armY - armH * 1.25);
  s.lineTo(arm, armY + armH * 1.25);
  s.lineTo(w, armY + armH);
  s.lineTo(w * 1.25, h);
  s.lineTo(-w * 1.25, h);
  s.lineTo(-w, armY + armH);
  s.lineTo(-arm, armY + armH * 1.25);
  s.lineTo(-arm, armY - armH * 1.25);
  s.lineTo(-w, armY - armH);
  s.closePath();
  const cross = new THREE.ExtrudeGeometry(s, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  cross.translate(0, 1.235, -0.025);
  const pommel = sphere(0.045, 0, 1.24, 0, 10);
  return {
    body,
    trim: merge([baseTrim(R), ring(0.218, 0.021, 0.846, 8), ring(0.236, 0.02, 1.15, 8), cross, pommel]),
    glow: merge([baseGlow(R), sphere(0.03, 0, 1.42, 0.03, 10), sphere(0.03, 0, 1.42, -0.03, 10), ring(0.128, 0.009, 0.9, 6)]),
    height: 1.55,
    radius: R,
  };
}

// ---------------------------------------------------------------- Caballo

/**
 * Superficie lofteada a lo largo de una curva plana (x hacia delante, y hacia arriba).
 * En cada punto se traza una sección elíptica asimétrica: `outer` hacia el lomo/frente,
 * `inner` hacia la garganta/quijada y `width` hacia los lados.
 */
function loft(
  spine: THREE.CatmullRomCurve3,
  radii: THREE.CatmullRomCurve3,
  t0: number,
  t1: number,
  rings: number,
  sides: number,
  section: (t: number, r: THREE.Vector3) => { outer: number; inner: number; width: number; shift: number } = (_t, r) => ({ outer: r.x, inner: r.y, width: r.z, shift: 0 }),
  cap = true,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const rad = new THREE.Vector3();
  const capRings = cap ? 5 : 0;
  const total = rings + capRings;
  for (let i = 0; i <= total; i++) {
    const beyond = Math.max(0, i - rings) / Math.max(1, capRings);
    const t = t0 + (t1 - t0) * Math.min(1, i / rings);
    spine.getPoint(t, p);
    spine.getTangent(t, tan);
    radii.getPoint(t, rad);
    const nx = -tan.y;
    const ny = tan.x;
    const sec = section(t, rad);
    // Remate redondeado: los últimos anillos avanzan sobre la tangente y se cierran.
    const shrink = Math.cos((beyond * Math.PI) / 2);
    const push = Math.sin((beyond * Math.PI) / 2) * sec.outer * 0.9;
    const cx = p.x + tan.x * push + nx * sec.shift;
    const cy = p.y + tan.y * push + ny * sec.shift;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const c = Math.cos(a);
      const r = (c >= 0 ? sec.outer : sec.inner) * shrink;
      pos.push(cx + nx * c * r, cy + ny * c * r, Math.sin(a) * sec.width * Math.max(shrink, 0.001));
      uv.push(k / sides, i / total);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < total; i++) {
    for (let k = 0; k < sides; k++) {
      const a0 = i * row + k;
      const a1 = a0 + 1;
      const b0 = a0 + row;
      const b1 = b0 + 1;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function knight(): PieceGeometry {
  const R = 0.32;
  const pedestal = lathe([...base(R), [0.21, 0.24], [0.235, 0.265], [0.21, 0.295], [0, 0.3]]);

  // Espina dorsal: sube por el cuello, se curva en la nuca y baja por la cara hasta el hocico.
  const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  const spine = new THREE.CatmullRomCurve3(
    [V(0.0, 0.24), V(-0.075, 0.47), V(-0.085, 0.7), V(-0.03, 0.885), V(0.065, 0.965), V(0.17, 0.905), V(0.255, 0.775), V(0.305, 0.655)],
    false,
    'catmullrom',
    0.5,
  );
  // (lomo/frente, garganta/quijada, ancho)
  const radii = new THREE.CatmullRomCurve3(
    [V(0.175, 0.2, 0.2), V(0.14, 0.175, 0.165), V(0.112, 0.145, 0.135), V(0.098, 0.125, 0.118), V(0.082, 0.118, 0.11), V(0.066, 0.14, 0.116), V(0.058, 0.092, 0.086), V(0.05, 0.066, 0.07)],
    false,
    'catmullrom',
    0.5,
  );
  const head = loft(spine, radii, 0, 1, 56, 22);

  // Orejas
  const ears: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.036, 0.15, 7);
    ear.scale(1, 1, 0.6);
    ear.rotateX(side * 0.26);
    ear.rotateZ(0.32);
    ear.translate(0.03, 1.055, side * 0.06);
    ears.push(ear);
  }

  // Crin: cresta metálica a lo largo del lomo del cuello, de la cruz a la nuca.
  const mane = loft(spine, radii, 0.06, 0.6, 30, 10, (t, r) => {
    const k = Math.sin(((t - 0.06) / 0.54) * Math.PI);
    return { outer: 0.03 + 0.03 * k, inner: 0.03, width: 0.032 + 0.012 * k, shift: r.x + 0.004 };
  });
  // Cabezada: aro alrededor del hocico y otro en la frente.
  const band = (t: number, grow: number) =>
    loft(spine, radii, t - 0.012, t + 0.012, 2, 22, (_t, r) => ({ outer: r.x + grow, inner: r.y + grow, width: r.z + grow, shift: 0 }), false);

  const eyes = [sphere(0.022, 0.165, 0.895, 0.106, 8), sphere(0.022, 0.165, 0.895, -0.106, 8)];
  const nostrils = [sphere(0.012, 0.325, 0.665, 0.05, 6), sphere(0.012, 0.325, 0.665, -0.05, 6)];

  // De "x hacia delante" a "-z hacia delante".
  const trims = [mane, band(0.9, 0.007), band(0.74, 0.007)];
  for (const g of [head, ...ears, ...trims, ...eyes, ...nostrils]) g.rotateY(Math.PI / 2);

  return {
    body: merge([pedestal, head, ...ears]),
    trim: merge([baseTrim(R), ring(0.222, 0.016, 0.266, 8), ...trims]),
    glow: merge([baseGlow(R), ...eyes, ...nostrils]),
    height: 1.12,
    radius: R,
  };
}

const builders: Record<PieceType, () => PieceGeometry> = {
  p: pawn,
  r: rook,
  n: knight,
  b: bishop,
  q: queen,
  k: king,
};

const cache = new Map<PieceType, PieceGeometry>();

/** Geometría compartida (se construye una sola vez por tipo). */
export function pieceGeometry(type: PieceType): PieceGeometry {
  let g = cache.get(type);
  if (!g) {
    g = builders[type]();
    cache.set(type, g);
  }
  return g;
}

export function disposePieceGeometries(): void {
  for (const g of cache.values()) {
    g.body.dispose();
    g.trim.dispose();
    g.glow.dispose();
  }
  cache.clear();
}
