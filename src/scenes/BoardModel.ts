import * as THREE from 'three';
import { PALETTE } from '../pieces/materials';
import type { Square } from '../types';
import { allSquares, FILES, isLightSquare, squareToXZ } from '../utils/squares';
import { drawTexture, fbm, marbleTexture, rockBumpTexture } from '../utils/textures';

const HALF = 4;
const INNER = 4.03;
const OUTER = 4.72;

/**
 * Tablero: 64 losas individuales (para poder ensamblarlo en la intro), marco con molduras
 * doradas, coordenadas grabadas y pedestal de roca flotante.
 */
export class BoardModel {
  readonly group = new THREE.Group();
  readonly squares = new Map<Square, THREE.Mesh>();
  readonly frame = new THREE.Group();
  readonly pedestal = new THREE.Group();
  private disposables: { dispose(): void }[] = [];

  constructor() {
    this.group.name = 'tablero';
    this.buildSquares();
    this.buildFrame();
    this.buildPedestal();
    this.group.add(this.frame, this.pedestal);
  }

  private track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  private buildSquares(): void {
    const lightMap = marbleTexture({
      size: 512,
      base: [222, 210, 186],
      tint: [198, 184, 158],
      vein: [128, 110, 86],
      scale: 3.2,
      veinAmount: 0.6,
      veinSharpness: 11,
      seed: 21,
    });
    const darkMap = marbleTexture({
      size: 512,
      base: [40, 46, 64],
      tint: [27, 31, 44],
      vein: [104, 114, 142],
      scale: 3.4,
      veinAmount: 0.42,
      veinSharpness: 16,
      seed: 33,
    });
    const light = this.track(
      new THREE.MeshPhysicalMaterial({
        color: lightMap ? 0xffffff : PALETTE.ivory,
        map: lightMap,
        roughness: 0.32,
        clearcoat: 0.5,
        clearcoatRoughness: 0.3,
        envMapIntensity: 0.7,
      }),
    );
    const dark = this.track(
      new THREE.MeshPhysicalMaterial({
        color: darkMap ? 0xffffff : 0x1b1f2a,
        map: darkMap,
        roughness: 0.26,
        metalness: 0.15,
        clearcoat: 0.7,
        clearcoatRoughness: 0.2,
        envMapIntensity: 0.9,
      }),
    );
    if (lightMap) this.track(lightMap);
    if (darkMap) this.track(darkMap);

    // Cuatro variantes de UV para que ninguna losa repita el veteado de su vecina.
    const variants: THREE.BufferGeometry[] = [];
    for (let v = 0; v < 4; v++) {
      const g = this.track(new THREE.BoxGeometry(0.965, 0.12, 0.965));
      const uv = g.attributes.uv as THREE.BufferAttribute;
      const ox = (v % 2) * 0.5;
      const oy = Math.floor(v / 2) * 0.5;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, ox + uv.getX(i) * 0.5, oy + uv.getY(i) * 0.5);
      g.translate(0, -0.06, 0);
      variants.push(g);
    }
    allSquares().forEach((sq, i) => {
      const { x, z } = squareToXZ(sq);
      const mesh = new THREE.Mesh(variants[(i * 7 + Math.floor(i / 8) * 3) % 4], isLightSquare(sq) ? light : dark);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = (Math.PI / 2) * ((i * 5) % 4);
      mesh.receiveShadow = true;
      mesh.userData = { kind: 'square', square: sq, baseRot: mesh.rotation.y };
      this.squares.set(sq, mesh);
      this.group.add(mesh);
    });

    // Lámina dorada bajo las losas: asoma por las juntas.
    const inlay = new THREE.Mesh(
      this.track(new THREE.BoxGeometry(HALF * 2 + 0.02, 0.06, HALF * 2 + 0.02)),
      this.track(new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 1, roughness: 0.35 })),
    );
    inlay.position.y = -0.045;
    inlay.receiveShadow = true;
    this.frame.add(inlay);
  }

  private squareRing(outer: number, inner: number): THREE.Shape {
    const s = new THREE.Shape();
    s.moveTo(-outer, -outer);
    s.lineTo(outer, -outer);
    s.lineTo(outer, outer);
    s.lineTo(-outer, outer);
    s.closePath();
    const h = new THREE.Path();
    h.moveTo(-inner, -inner);
    h.lineTo(-inner, inner);
    h.lineTo(inner, inner);
    h.lineTo(inner, -inner);
    h.closePath();
    s.holes.push(h);
    return s;
  }

  private buildFrame(): void {
    const gold = this.track(new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 1, roughness: 0.28, envMapIntensity: 1.2 }));
    const bump = rockBumpTexture(256, 4);
    if (bump) {
      bump.repeat.set(0.35, 0.35);
      this.track(bump);
    }
    const stone = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x12151d,
        roughness: 0.42,
        metalness: 0.35,
        clearcoat: 0.6,
        clearcoatRoughness: 0.35,
        bumpMap: bump,
        bumpScale: 0.6,
      }),
    );

    const extrude = (shape: THREE.Shape, depth: number, bevel: number) => {
      const g = this.track(
        new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 }),
      );
      g.rotateX(-Math.PI / 2);
      return g;
    };

    // Cuerpo del marco
    const body = new THREE.Mesh(extrude(this.squareRing(OUTER, INNER), 0.26, 0.03), stone);
    body.position.y = -0.3;
    body.receiveShadow = true;
    body.castShadow = true;
    // Molduras doradas interior y exterior
    const innerTrim = new THREE.Mesh(extrude(this.squareRing(INNER + 0.07, INNER - 0.005), 0.05, 0.012), gold);
    innerTrim.position.y = -0.03;
    const outerTrim = new THREE.Mesh(extrude(this.squareRing(OUTER + 0.03, OUTER - 0.09), 0.06, 0.014), gold);
    outerTrim.position.y = -0.02;
    innerTrim.castShadow = outerTrim.castShadow = true;
    this.frame.add(body, innerTrim, outerTrim);

    // Remates de las esquinas
    const cornerGeo = this.track(new THREE.OctahedronGeometry(0.13, 0));
    const gemMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x000000, emissive: PALETTE.gold, emissiveIntensity: 1.4, toneMapped: false }),
    );
    const gemGeo = this.track(new THREE.OctahedronGeometry(0.05, 0));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const c = new THREE.Mesh(cornerGeo, gold);
        c.position.set(sx * (OUTER - 0.36), 0.03, sz * (OUTER - 0.36));
        c.scale.set(1, 0.5, 1);
        c.rotation.y = Math.PI / 4;
        const gem = new THREE.Mesh(gemGeo, gemMat);
        gem.position.set(sx * (OUTER - 0.36), 0.115, sz * (OUTER - 0.36));
        this.frame.add(c, gem);
      }
    }

    // Losa inferior
    const slab = new THREE.Mesh(this.track(new THREE.BoxGeometry(OUTER * 2 + 0.5, 0.36, OUTER * 2 + 0.5)), stone);
    slab.position.y = -0.5;
    slab.receiveShadow = true;
    slab.castShadow = true;
    this.frame.add(slab);

    this.buildCoordinates();
  }

  /** Coordenadas grabadas en el marco, legibles desde ambos bandos. */
  private buildCoordinates(): void {
    const band = (OUTER - 0.09 + INNER + 0.07) / 2;
    const files = [...FILES];
    const ranks = ['1', '2', '3', '4', '5', '6', '7', '8'];
    const hGeo = this.track(new THREE.PlaneGeometry(8, 0.42));
    const vGeo = this.track(new THREE.PlaneGeometry(0.42, 8));
    const strip = (labels: string[], vertical: boolean, pos: [number, number], rotY: number) => {
      const tex = drawTexture(vertical ? 128 : 2048, vertical ? 2048 : 128, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#e7c98a';
        ctx.font = `600 ${Math.min(w, h) * 0.7}px Cinzel, Georgia, "Times New Roman", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        labels.forEach((l, i) => {
          if (vertical) ctx.fillText(l, w / 2, (h / 8) * (i + 0.5) + w * 0.04);
          else ctx.fillText(l, (w / 8) * (i + 0.5), h * 0.54);
        });
      });
      if (!tex) return;
      this.track(tex);
      const mat = this.track(
        new THREE.MeshStandardMaterial({
          map: tex,
          transparent: true,
          metalness: 0.9,
          roughness: 0.35,
          emissive: 0x6b5222,
          emissiveMap: tex,
          emissiveIntensity: 0.9,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      const m = new THREE.Mesh(vertical ? vGeo : hGeo, mat);
      m.rotation.order = 'YXZ';
      m.rotation.set(-Math.PI / 2, rotY, 0);
      m.position.set(pos[0], 0.004, pos[1]);
      this.frame.add(m);
    };
    // Lado de las blancas (+Z): a→h. Lado de las negras (-Z): girado 180°.
    strip(files, false, [0, band], 0);
    strip([...files].reverse(), false, [0, -band], Math.PI);
    // Filas: a la izquierda de cada bando, con los números derechos para ese bando.
    strip([...ranks].reverse(), true, [-band, 0], 0);
    strip(ranks, true, [band, 0], Math.PI);
  }

  private buildPedestal(): void {
    const bump = rockBumpTexture(256, 12);
    if (bump) {
      bump.repeat.set(3, 2);
      this.track(bump);
    }
    const mat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x0f1118, roughness: 0.92, metalness: 0.08, bumpMap: bump, bumpScale: 2.2, flatShading: true }),
    );
    // Isla de roca: cilindro deformado que se afila hacia abajo.
    const geo = this.track(new THREE.CylinderGeometry(7.2, 0.6, 9, 44, 16, false));
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const t = (y + 4.5) / 9; // 0 abajo, 1 arriba
      const a = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      if (r < 0.001) continue;
      // Perfil de estalactita + ruido
      const profile = Math.pow(t, 0.55);
      const n = fbm(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + y * 0.45 + 5, 7, 4);
      const n2 = fbm(a * 3 + 20, y * 1.2, 13, 3);
      const rel = r / (0.6 + (7.2 - 0.6) * t); // 1 en el borde, <1 en la tapa
      const edge = 0.62 + n * 0.62 + (n2 - 0.5) * 0.3;
      const nr = rel * (0.5 + 6.3 * profile) * edge;
      // El borde superior se desmorona; la tapa queda irregular bajo el tablero.
      const crumble = t > 0.9 ? rel * rel * (0.35 + n2 * 1.3) : 0;
      pos.setXYZ(i, Math.cos(a) * nr, y - (1 - t) * n * 1.4 - crumble, Math.sin(a) * nr);
    }
    geo.computeVertexNormals();
    const rock = new THREE.Mesh(geo, mat);
    rock.position.y = -0.62 - 4.5;
    rock.receiveShadow = true;
    this.pedestal.add(rock);

    // Rocas menores flotando alrededor
    const chunkGeo = this.track(new THREE.DodecahedronGeometry(1, 0));
    const chunks = [
      [-9.5, -2.2, -4.5, 0.9],
      [10.2, -1.2, -2.5, 0.65],
      [-8.2, -3.8, 5.5, 0.5],
      [8.8, -3.2, 6.2, 0.75],
      [-11.5, 0.6, 1.5, 0.4],
      [12.2, 1.4, 3.5, 0.32],
      [3.5, -5.5, 9, 0.55],
      [-4.5, -4.8, -9.5, 0.8],
    ];
    chunks.forEach(([x, y, z, s], i) => {
      const m = new THREE.Mesh(chunkGeo, mat);
      m.position.set(x, y, z);
      m.scale.set(s, s * (0.7 + (i % 3) * 0.25), s * 0.85);
      m.rotation.set(i * 1.3, i * 2.1, i * 0.7);
      m.userData.float = { baseY: y, phase: i * 1.7, speed: 0.25 + (i % 4) * 0.07 };
      this.pedestal.add(m);
    });
  }

  /** Movimiento lento de las rocas flotantes. */
  update(time: number): void {
    for (const m of this.pedestal.children) {
      const f = m.userData.float as { baseY: number; phase: number; speed: number } | undefined;
      if (!f) continue;
      m.position.y = f.baseY + Math.sin(time * f.speed + f.phase) * 0.25;
      m.rotation.y += 0.0008;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }
}
