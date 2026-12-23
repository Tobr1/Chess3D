import gsap from 'gsap';
import * as THREE from 'three';
import { shieldFragment, shieldVertex } from '../shaders/particles';
import { cracksTexture, glowTexture, magicCircleTexture } from '../utils/textures';

type V3 = { x: number; y: number; z: number };

/**
 * Efectos reutilizables: ondas expansivas, destellos, rayo, círculo mágico, espada espectral,
 * escudo, grietas y tajo. Todos los objetos se crean una vez y se reciclan.
 */
export class FxKit {
  readonly group = new THREE.Group();
  private rings: THREE.Mesh[] = [];
  private ringCursor = 0;
  private lights: THREE.PointLight[] = [];
  private lightCursor = 0;
  private circleTex = magicCircleTexture(512);
  private glowTex = glowTexture(128);
  private cracksTex = cracksTexture(256);
  readonly circle: THREE.Mesh;
  readonly beam: THREE.Group;
  readonly sword: THREE.Group;
  readonly shield: THREE.Mesh;
  readonly slash: THREE.Mesh;
  readonly halo: THREE.Sprite;
  readonly boulder: THREE.Mesh;
  private cracks: THREE.Mesh[] = [];
  private cracksCursor = 0;
  private clock = 0;

  constructor() {
    this.group.name = 'efectos';
    const add = <T extends THREE.Object3D>(o: T) => {
      o.visible = false;
      this.group.add(o);
      return o;
    };

    // Ondas expansivas
    const ringGeo = new THREE.RingGeometry(0.78, 1, 64);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      );
      m.renderOrder = 8;
      this.rings.push(add(m));
    }

    // Luces de destello (siempre en escena para no recompilar shaders)
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 9, 1.6);
      this.lights.push(l);
      this.group.add(l);
    }

    // Círculo mágico
    this.circle = add(
      new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: this.circleTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      ),
    );
    this.circle.renderOrder = 7;

    // Rayo vertical: núcleo blanco + halo de color
    this.beam = add(new THREE.Group());
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, 0.5, 0);
    const core = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    const outer = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    core.scale.set(0.05, 14, 0.05);
    outer.scale.set(0.16, 14, 0.16);
    this.beam.add(core, outer);
    this.beam.userData = { core, outer };

    // Espada espectral
    this.sword = add(new THREE.Group());
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.07, 0.16);
    s.lineTo(0.06, 1.25);
    s.lineTo(0.22, 1.28);
    s.lineTo(0.22, 1.36);
    s.lineTo(0.035, 1.38);
    s.lineTo(0.035, 1.66);
    s.lineTo(0.07, 1.72);
    s.lineTo(0, 1.8);
    s.lineTo(-0.07, 1.72);
    s.lineTo(-0.035, 1.66);
    s.lineTo(-0.035, 1.38);
    s.lineTo(-0.22, 1.36);
    s.lineTo(-0.22, 1.28);
    s.lineTo(-0.06, 1.25);
    s.lineTo(-0.07, 0.16);
    s.closePath();
    const swordGeo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 1 });
    swordGeo.translate(0, 0, -0.015);
    const blade = new THREE.Mesh(swordGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    this.sword.add(blade);
    this.sword.userData = { blade };

    // Escudo del enroque
    this.shield = add(
      new THREE.Mesh(
        new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.ShaderMaterial({
          vertexShader: shieldVertex,
          fragmentShader: shieldFragment,
          uniforms: { uColor: { value: new THREE.Color() }, uOpacity: { value: 0 }, uTime: { value: 0 } },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      ),
    );

    // Proyectil de piedra de la torre: icosaedro deformado con ruido, facetado como roca tallada.
    const rock = new THREE.IcosahedronGeometry(1, 2);
    const rp = rock.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < rp.count; i++) {
      v.fromBufferAttribute(rp, i);
      const n = Math.sin(v.x * 5.1 + 1.3) * Math.cos(v.y * 4.3 - 0.7) * Math.sin(v.z * 6.2 + 2.1);
      v.multiplyScalar(0.86 + n * 0.16 + Math.sin(v.x * 11 + v.z * 9) * 0.03);
      rp.setXYZ(i, v.x, v.y, v.z);
    }
    rock.computeVertexNormals();
    this.boulder = add(
      new THREE.Mesh(
        rock,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.05, flatShading: true, emissive: 0x000000, emissiveIntensity: 0.9 }),
      ),
    );
    this.boulder.castShadow = true;

    // Tajo del alfil
    this.slash = add(
      new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      ),
    );
    this.slash.renderOrder = 9;

    // Halo (aura de la reina, carga de energía)
    this.halo = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));

    // Grietas
    const crackGeo = new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(
        crackGeo,
        new THREE.MeshBasicMaterial({ map: this.cracksTex, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
      );
      this.cracks.push(add(m));
    }
  }

  update(dt: number): void {
    this.clock += dt;
    (this.shield.material as THREE.ShaderMaterial).uniforms.uTime.value = this.clock;
    if (this.circle.visible) this.circle.rotation.y += dt * 1.6;
  }

  /** Onda circular sobre el tablero. */
  shockwave(at: V3, color: THREE.ColorRepresentation, radius = 2, duration = 0.7, y = 0.03): void {
    const m = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    const mat = m.material as THREE.MeshBasicMaterial;
    gsap.killTweensOf([m.scale, mat]);
    mat.color.set(color);
    mat.opacity = 0.4;
    m.position.set(at.x, y, at.z);
    m.scale.setScalar(0.15);
    m.visible = true;
    gsap.to(m.scale, { x: radius, y: 1, z: radius, duration, ease: 'expo.out' });
    gsap.to(mat, { opacity: 0, duration, ease: 'power2.out', onComplete: () => void (m.visible = false) });
  }

  /** Destello de luz puntual. */
  flash(at: V3, color: THREE.ColorRepresentation, intensity = 14, duration = 0.5): void {
    const l = this.lights[this.lightCursor];
    this.lightCursor = (this.lightCursor + 1) % this.lights.length;
    gsap.killTweensOf(l);
    l.color.set(color);
    l.position.set(at.x, at.y + 0.6, at.z);
    l.intensity = intensity;
    gsap.to(l, { intensity: 0, duration, ease: 'power2.out' });
  }

  showCircle(at: V3, color: THREE.ColorRepresentation, size = 2.2, y = 0.04): gsap.core.Timeline {
    const mat = this.circle.material as THREE.MeshBasicMaterial;
    mat.color.set(color);
    this.circle.position.set(at.x, y, at.z);
    this.circle.visible = true;
    this.circle.scale.setScalar(0.01);
    mat.opacity = 0;
    return gsap
      .timeline()
      .to(this.circle.scale, { x: size, y: size, z: size, duration: 0.45, ease: 'back.out(1.6)' }, 0)
      .to(mat, { opacity: 1, duration: 0.3 }, 0);
  }

  hideCircle(duration = 0.35): void {
    const mat = this.circle.material as THREE.MeshBasicMaterial;
    gsap.to(mat, { opacity: 0, duration, onComplete: () => void (this.circle.visible = false) });
    gsap.to(this.circle.scale, { x: this.circle.scale.x * 1.4, z: this.circle.scale.z * 1.4, duration });
  }

  /** Rayo vertical que cae sobre `at`. */
  strike(at: V3, color: THREE.ColorRepresentation, duration = 0.45): void {
    const { core, outer } = this.beam.userData as { core: THREE.Mesh; outer: THREE.Mesh };
    (outer.material as THREE.MeshBasicMaterial).color.set(color);
    const cm = core.material as THREE.MeshBasicMaterial;
    const om = outer.material as THREE.MeshBasicMaterial;
    gsap.killTweensOf([cm, om, core.scale, outer.scale]);
    this.beam.position.set(at.x, 0, at.z);
    this.beam.visible = true;
    cm.opacity = 1;
    om.opacity = 0.7;
    core.scale.set(0.16, 14, 0.16);
    outer.scale.set(0.5, 14, 0.5);
    gsap.to(core.scale, { x: 0.01, z: 0.01, duration, ease: 'power3.in' });
    gsap.to(outer.scale, { x: 0.04, z: 0.04, duration, ease: 'power2.in' });
    gsap.to([cm, om], { opacity: 0, duration, ease: 'power2.in', onComplete: () => void (this.beam.visible = false) });
  }

  showHalo(at: V3, color: THREE.ColorRepresentation, size = 1.6, opacity = 0.8): void {
    const mat = this.halo.material as THREE.SpriteMaterial;
    gsap.killTweensOf([mat, this.halo.scale]);
    mat.color.set(color);
    mat.opacity = 0;
    this.halo.position.set(at.x, at.y, at.z);
    this.halo.scale.setScalar(size * 0.3);
    this.halo.visible = true;
    gsap.to(mat, { opacity, duration: 0.3 });
    gsap.to(this.halo.scale, { x: size, y: size, z: size, duration: 0.4, ease: 'power2.out' });
  }

  hideHalo(duration = 0.3): void {
    const mat = this.halo.material as THREE.SpriteMaterial;
    gsap.to(mat, { opacity: 0, duration, onComplete: () => void (this.halo.visible = false) });
  }

  /** Grietas temporales sobre una casilla. */
  crack(at: V3, duration = 2.2): void {
    const m = this.cracks[this.cracksCursor];
    this.cracksCursor = (this.cracksCursor + 1) % this.cracks.length;
    const mat = m.material as THREE.MeshBasicMaterial;
    gsap.killTweensOf(mat);
    m.position.set(at.x, 0.006, at.z);
    m.rotation.y = Math.random() * Math.PI * 2;
    m.visible = true;
    mat.opacity = 0.85;
    gsap.to(mat, { opacity: 0, duration, ease: 'power2.in', onComplete: () => void (m.visible = false) });
  }

  /** Tajo luminoso entre dos puntos. */
  cut(at: V3, dir: V3, color: THREE.ColorRepresentation, length = 2.4): void {
    const mat = this.slash.material as THREE.MeshBasicMaterial;
    gsap.killTweensOf([mat, this.slash.scale]);
    mat.color.set(color);
    mat.opacity = 1;
    this.slash.position.set(at.x, at.y, at.z);
    // Plano vertical alineado con la dirección del corte e inclinado 35°.
    this.slash.rotation.set(0, Math.atan2(dir.x, dir.z) + Math.PI / 2, THREE.MathUtils.degToRad(-35), 'YXZ');
    this.slash.scale.set(0.2, 0.06, 1);
    this.slash.visible = true;
    gsap.to(this.slash.scale, { x: length, y: 0.22, duration: 0.12, ease: 'power3.out' });
    gsap.to(mat, { opacity: 0, duration: 0.45, delay: 0.08, onComplete: () => void (this.slash.visible = false) });
  }

  /** Prepara la espada espectral sobre `at`, mirando hacia `yaw`. */
  showSword(at: V3, color: THREE.ColorRepresentation, yaw: number): THREE.Group {
    const blade = (this.sword.userData as { blade: THREE.Mesh }).blade;
    const mat = blade.material as THREE.MeshBasicMaterial;
    gsap.killTweensOf([mat, this.sword.scale]);
    mat.color.set(color);
    mat.opacity = 0;
    this.sword.position.set(at.x, at.y, at.z);
    this.sword.rotation.set(0, yaw, 0, 'YXZ');
    this.sword.scale.setScalar(1);
    this.sword.visible = true;
    gsap.to(mat, { opacity: 0.95, duration: 0.3 });
    return this.sword;
  }

  hideSword(duration = 0.3): void {
    const blade = (this.sword.userData as { blade: THREE.Mesh }).blade;
    gsap.to(blade.material, { opacity: 0, duration, onComplete: () => void (this.sword.visible = false) });
  }

  showShield(at: V3, color: THREE.ColorRepresentation, radius = 1.5, hold = 0.7): void {
    const mat = this.shield.material as THREE.ShaderMaterial;
    gsap.killTweensOf([mat.uniforms.uOpacity, this.shield.scale]);
    (mat.uniforms.uColor.value as THREE.Color).set(color);
    mat.uniforms.uOpacity.value = 0;
    this.shield.position.set(at.x, 0, at.z);
    this.shield.scale.set(radius * 0.4, 0.01, radius * 0.4);
    this.shield.visible = true;
    gsap
      .timeline()
      .to(this.shield.scale, { x: radius, y: radius * 0.95, z: radius, duration: 0.4, ease: 'back.out(1.4)' }, 0)
      .to(mat.uniforms.uOpacity, { value: 1, duration: 0.25 }, 0)
      .to(mat.uniforms.uOpacity, { value: 0, duration: 0.5, ease: 'power2.in' }, 0.4 + hold)
      .call(() => void (this.shield.visible = false));
  }

  /** Prepara el proyectil de la torre en un punto, con el color de piedra y la energía del bando. */
  showBoulder(at: V3, stone: THREE.ColorRepresentation, energy: THREE.ColorRepresentation, radius = 0.2): THREE.Mesh {
    const b = this.boulder;
    const mat = b.material as THREE.MeshStandardMaterial;
    gsap.killTweensOf([b.position, b.scale, b.rotation]);
    mat.color.set(stone);
    mat.emissive.set(energy);
    mat.emissiveIntensity = 0.9;
    b.position.set(at.x, at.y, at.z);
    b.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    b.scale.setScalar(radius);
    b.visible = true;
    return b;
  }

  hideBoulder(): void {
    gsap.killTweensOf([this.boulder.position, this.boulder.scale, this.boulder.rotation]);
    this.boulder.visible = false;
  }

  /** Oculta todo de inmediato (nueva partida, salto en el historial). */
  reset(): void {
    for (const child of this.group.children) {
      if ((child as THREE.PointLight).isPointLight) (child as THREE.PointLight).intensity = 0;
      else child.visible = false;
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | undefined;
      if (mat) mat.dispose();
    });
    this.circleTex?.dispose();
    this.glowTex?.dispose();
    this.cracksTex?.dispose();
  }
}
