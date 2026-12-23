export const particleVertex = /* glsl */ `
  attribute vec3 color;
  attribute vec2 aux; // x: tamaño, y: vida restante 0..1
  uniform float uScale;
  varying vec3 vColor;
  varying float vLife;
  void main() {
    vColor = color;
    vLife = aux.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float grow = mix(0.35, 1.0, smoothstep(0.0, 0.25, 1.0 - aux.y)) * mix(0.3, 1.0, aux.y);
    gl_PointSize = aux.x * grow * uScale / max(0.1, -mv.z);
  }
`;

export const particleFragment = /* glsl */ `
  uniform sampler2D uMap;
  varying vec3 vColor;
  varying float vLife;
  void main() {
    if (vLife <= 0.0) discard;
    float a = texture2D(uMap, gl_PointCoord).a;
    float fade = smoothstep(0.0, 0.35, vLife);
    gl_FragColor = vec4(vColor * 1.6 * a * fade, a * fade);
  }
`;

/** Polvo ambiental: se mueve en el shader, sin coste de CPU. */
export const dustVertex = /* glsl */ `
  attribute float seed;
  uniform float uTime;
  uniform float uScale;
  uniform float uSpeed;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float t = uTime * uSpeed;
    p.y += mod(t * (0.12 + seed * 0.18) + seed * 20.0, 14.0) - 5.0;
    p.x += sin(t * 0.3 + seed * 40.0) * 0.6;
    p.z += cos(t * 0.24 + seed * 31.0) * 0.6;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.55 + 0.45 * sin(t * (1.0 + seed * 2.0) + seed * 60.0);
    vAlpha = tw * smoothstep(-5.0, -2.5, p.y) * (1.0 - smoothstep(6.0, 9.0, p.y));
    gl_PointSize = (0.03 + seed * 0.06) * uScale / max(0.1, -mv.z);
  }
`;

export const dustFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * vAlpha * uOpacity;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

/** Haz de luz volumétrica simulada. */
export const shaftVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

export const shaftFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    float edge = pow(clamp(abs(dot(normalize(vNormal), normalize(vView))), 0.0, 1.0), 1.6);
    float along = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    float streak = 0.75 + 0.25 * sin(vUv.x * 60.0 + uTime * 0.2) * sin(vUv.x * 23.0 - uTime * 0.13);
    float a = edge * along * streak * uOpacity;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

/** Escudo de energía del enroque (fresnel + hexágonos). */
export const shieldVertex = shaftVertex;
export const shieldFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    // Acotado: una base negativa en pow() produce NaN y el bloom lo propaga a toda la pantalla.
    float fres = pow(clamp(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 0.0, 1.0), 2.2);
    vec2 g = vUv * vec2(28.0, 14.0);
    g.x += step(1.0, mod(g.y, 2.0)) * 0.5;
    vec2 f = abs(fract(g) - 0.5);
    float cell = smoothstep(0.42, 0.5, max(f.x, f.y));
    float sweep = 0.5 + 0.5 * sin(vUv.y * 9.0 - uTime * 6.0);
    float a = (fres * 0.9 + cell * 0.35 * sweep + 0.05) * uOpacity;
    gl_FragColor = vec4(uColor * a * 1.8, a);
  }
`;
