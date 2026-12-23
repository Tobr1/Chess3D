import { Environment, Lightformer } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sceneFx } from '../animations/context';
import { dustFragment, dustVertex, shaftFragment, shaftVertex } from '../shaders/particles';
import { QUALITY, useSettings } from '../stores/settingsStore';
import { glowTexture } from '../utils/textures';

/** Luces de la escena. Reaccionan al estado ambiental (jaque mate, tablas). */
export function Lights() {
  const quality = useSettings((s) => s.quality);
  const shadows = useSettings((s) => s.shadows);
  const preset = QUALITY[quality];
  const key = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const blue = useRef<THREE.PointLight>(null);
  const red = useRef<THREE.PointLight>(null);

  useFrame(() => {
    const dim = sceneFx.dim;
    const neutral = sceneFx.neutral;
    if (key.current) {
      key.current.intensity = 2.2 * (1 - dim * 0.6);
      key.current.color.setRGB(1, 0.945 + neutral * 0.04, 0.84 + neutral * 0.14);
    }
    if (fill.current) fill.current.intensity = 0.8 * (1 - dim * 0.5) * (1 - neutral * 0.7);
    if (hemi.current) hemi.current.intensity = 0.32 * (1 - dim * 0.45) + neutral * 0.25;
    if (blue.current) blue.current.intensity = 7 * (1 - neutral);
    if (red.current) red.current.intensity = 4.5 * (1 - neutral);
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={[0x9db9ff, 0x0b0b14, 0.42]} />
      <directionalLight
        ref={key}
        position={[5.5, 13, 6.5]}
        intensity={2.2}
        castShadow={shadows}
        shadow-mapSize={[preset.shadowMap, preset.shadowMap]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={4}
      >
        <orthographicCamera attach="shadow-camera" args={[-7.5, 7.5, 7.5, -7.5, 1, 32]} />
      </directionalLight>
      <directionalLight ref={fill} position={[-9, 6, -7]} intensity={0.8} color={0x6aa8ff} />
      <pointLight ref={blue} position={[0, 1.6, 8.2]} color={0x38bdf8} intensity={7} distance={12} decay={1.8} />
      <pointLight ref={red} position={[0, 1.6, -8.2]} color={0xdc2626} intensity={4.5} distance={12} decay={1.8} />
    </>
  );
}

/** Entorno de reflejos generado por código (sin HDR externo). */
export function Reflections() {
  const quality = useSettings((s) => s.quality);
  return (
    <Environment resolution={QUALITY[quality].envResolution} frames={1} background={false}>
      <color attach="background" args={['#04060a']} />
      <Lightformer form="rect" intensity={3.2} color="#fff3dc" position={[4, 9, 5]} rotation-x={-Math.PI / 2} scale={[9, 9, 1]} />
      <Lightformer form="rect" intensity={2.2} color="#4aa8ff" position={[-10, 3, 4]} rotation-y={Math.PI / 2} scale={[8, 5, 1]} />
      <Lightformer form="rect" intensity={1.8} color="#ff5a3c" position={[10, 2.5, -5]} rotation-y={-Math.PI / 2} scale={[7, 4, 1]} />
      <Lightformer form="ring" intensity={2.4} color="#d4af67" position={[0, 5, -11]} scale={5} />
      <Lightformer form="rect" intensity={1.1} color="#c8d8ff" position={[0, 4, 11]} rotation-y={Math.PI} scale={[12, 3, 1]} />
    </Environment>
  );
}

/** Cielo degradado, columnas lejanas, haces de luz y polvo en suspensión. */
export function Backdrop() {
  const quality = useSettings((s) => s.quality);
  const particlesOn = useSettings((s) => s.particles);
  const preset = QUALITY[quality];
  const dustMat = useRef<THREE.ShaderMaterial>(null);
  const shaftMats = useRef<THREE.ShaderMaterial[]>([]);
  const clock = useRef(0);

  const sky = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uDim: { value: 0 } },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          uniform float uDim; varying vec3 vDir;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
          void main(){
            float h = vDir.y;
            vec3 low = vec3(0.012, 0.018, 0.034);
            vec3 mid = vec3(0.04, 0.066, 0.13);
            vec3 top = vec3(0.008, 0.012, 0.024);
            vec3 c = mix(low, mid, smoothstep(-0.5, 0.12, h));
            c = mix(c, top, smoothstep(0.12, 0.85, h));
            // Resplandor de luna
            vec3 moon = normalize(vec3(-0.42, 0.42, -0.8));
            float m = max(dot(vDir, moon), 0.0);
            c += vec3(0.5, 0.62, 0.9) * (pow(m, 900.0) * 3.0 + pow(m, 40.0) * 0.16 + pow(m, 6.0) * 0.05);
            // Estrellas tenues
            vec2 g = floor(vDir.xz / max(0.2, abs(vDir.y) + 0.3) * 140.0);
            float s = step(0.9975, hash(g)) * smoothstep(0.05, 0.4, h);
            c += vec3(0.7, 0.8, 1.0) * s * 0.55;
            gl_FragColor = vec4(c * (1.0 - uDim * 0.5), 1.0);
          }`,
      }),
    [],
  );

  const pillars = useMemo(() => {
    const profile = [
      [0, 0], [1.5, 0], [1.5, 0.5], [1.2, 0.8], [1.05, 1.2], [1.0, 20], [1.25, 20.5], [1.55, 21], [1.55, 21.6], [0, 21.6],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const geo = new THREE.LatheGeometry(profile, 14);
    const mat = new THREE.MeshStandardMaterial({ color: 0x1b2030, roughness: 0.9, metalness: 0.05, flatShading: true });
    const list: { pos: [number, number, number]; scale: number; tilt: number }[] = [];
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.26;
      const r = 27 + (i % 3) * 5;
      list.push({ pos: [Math.cos(a) * r, -13 - (i % 4) * 2.5, Math.sin(a) * r], scale: 1 + (i % 3) * 0.25, tilt: ((i * 37) % 7) * 0.012 - 0.04 });
    }
    return { geo, mat, list };
  }, []);

  const dust = useMemo(() => {
    const count = preset.dust;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.random() * 14;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0;
      pos[i * 3 + 2] = Math.sin(a) * r;
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);
    return geo;
  }, [preset.dust]);

  const shaftGeo = useMemo(() => new THREE.CylinderGeometry(0.7, 3.4, 26, 24, 1, true), []);
  const moonTex = useMemo(() => glowTexture(128), []);

  useEffect(
    () => () => {
      sky.dispose();
      pillars.geo.dispose();
      pillars.mat.dispose();
      shaftGeo.dispose();
      moonTex?.dispose();
    },
    [sky, pillars, shaftGeo, moonTex],
  );
  useEffect(() => () => dust.dispose(), [dust]);

  useFrame((state, dt) => {
    clock.current += dt * sceneFx.dustSpeed;
    sky.uniforms.uDim.value = sceneFx.dim;
    if (dustMat.current) {
      dustMat.current.uniforms.uTime.value = clock.current;
      dustMat.current.uniforms.uScale.value = state.size.height * state.viewport.dpr * 0.9;
      dustMat.current.uniforms.uOpacity.value = 0.75 * (1 - sceneFx.dim * 0.4);
    }
    for (const m of shaftMats.current) {
      if (!m) continue;
      m.uniforms.uTime.value = state.clock.elapsedTime;
      m.uniforms.uOpacity.value = (m.userData.base as number) * (1 - sceneFx.dim * 0.65) * (1 - sceneFx.neutral * 0.3);
    }
  });

  const shafts: { pos: [number, number, number]; rot: [number, number, number]; color: number; opacity: number }[] = [
    { pos: [-3.2, 11.5, -2.5], rot: [0.12, 0, 0.3], color: 0x9fc4ff, opacity: 0.16 },
    { pos: [2.6, 11.5, -4], rot: [0.2, 0, -0.18], color: 0xffe2b0, opacity: 0.1 },
    { pos: [5.5, 11.5, 2.5], rot: [-0.08, 0, -0.42], color: 0x8fb8ff, opacity: 0.09 },
  ];

  return (
    <group>
      <mesh material={sky} scale={90} renderOrder={-10}>
        <sphereGeometry args={[1, 32, 20]} />
      </mesh>
      {pillars.list.map((p, i) => (
        <mesh key={i} geometry={pillars.geo} material={pillars.mat} position={p.pos} scale={[p.scale, p.scale * (i % 5 === 2 ? 0.55 : 1), p.scale]} rotation={[p.tilt, i, p.tilt * 0.6]} />
      ))}
      {shafts.map((s, i) => (
        <mesh key={i} geometry={shaftGeo} position={s.pos} rotation={s.rot} renderOrder={5}>
          <shaderMaterial
            ref={(m) => {
              if (m) {
                m.userData.base = s.opacity;
                shaftMats.current[i] = m;
              }
            }}
            vertexShader={shaftVertex}
            fragmentShader={shaftFragment}
            uniforms={{ uColor: { value: new THREE.Color(s.color) }, uOpacity: { value: s.opacity }, uTime: { value: 0 } }}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ))}
      {particlesOn && (
        <points geometry={dust} frustumCulled={false} renderOrder={6}>
          <shaderMaterial
            ref={dustMat}
            vertexShader={dustVertex}
            fragmentShader={dustFragment}
            uniforms={{ uTime: { value: 0 }, uScale: { value: 600 }, uSpeed: { value: 1 }, uColor: { value: new THREE.Color(0xbcd4ff) }, uOpacity: { value: 0.75 } }}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </points>
      )}
    </group>
  );
}
