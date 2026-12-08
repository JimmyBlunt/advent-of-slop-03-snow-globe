import * as THREE from 'three';

/**
 * Tilt-shift: sharp band across the globe, blur above and below it, so everything looks
 * like a photographed miniature. Also a vignette, a warm grade and a little film grain.
 */
export const TiltShiftShader = {
  name: 'TiltShift',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uFocus: { value: 0.5 },
    uBand: { value: 0.2 },
    uAmount: { value: 7 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uFocus;
    uniform float uBand;
    uniform float uAmount;
    uniform float uTime;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      float d = abs(vUv.y - uFocus);
      float blur = smoothstep(uBand, uBand + 0.32, d) * uAmount;
      vec3 col = vec3(0.0);
      float total = 0.0;
      // Golden-angle disc of samples.
      for (int i = 0; i < 24; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / 24.0);
        float a = fi * 2.39996;
        vec2 off = vec2(cos(a), sin(a)) * r * blur / uRes;
        vec3 s = texture2D(tDiffuse, vUv + off).rgb;
        float w = 1.0 + dot(s, vec3(0.3)) * 0.5; // a hint of bokeh on bright lights
        col += s * w;
        total += w;
      }
      col /= total;
      // Vignette.
      vec2 q = vUv - 0.5;
      col *= 1.0 - dot(q, q) * 0.85;
      // Grain.
      col += (hash(vUv * uRes + uTime) - 0.5) * 0.025;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/**
 * The snowstorm at the start: rushing clouds and streaks of snow over the whole screen.
 * uStorm runs from 1 (white-out) to 0 (clear night).
 */
export const StormShader = {
  name: 'Storm',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uStorm: { value: 1 },
    uTime: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStorm;
    uniform float uTime;
    uniform float uAspect;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0; float a = 0.5;
      for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
      return v;
    }
    // One layer of snow streaks blown sideways.
    float flakes(vec2 uv, float scale, float speed, float t) {
      vec2 p = uv * scale;
      p.x -= t * speed * 1.6;
      p.y += t * speed * 0.9;
      p.y += p.x * 0.35;
      vec2 cell = floor(p);
      vec2 f = fract(p) - 0.5;
      float h = hash(cell);
      vec2 o = vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5;
      vec2 d = f - o * 0.7;
      d.x *= 0.35 + 0.4 * (1.0 - speed * 0.1); // streak along the wind
      float s = smoothstep(0.09, 0.0, length(d)) * step(0.35, h);
      return s;
    }
    void main() {
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      float s = uStorm;
      if (s <= 0.001) { gl_FragColor = vec4(base, 1.0); return; }
      vec2 uv = vec2(vUv.x * uAspect, vUv.y);
      float t = uTime;
      // Two layers of cloud racing past.
      float c1 = fbm(uv * 2.2 + vec2(t * 0.9, -t * 0.2));
      float c2 = fbm(uv * 4.5 + vec2(t * 1.6, -t * 0.5) + c1 * 1.5);
      float cloud = c1 * 0.6 + c2 * 0.5;
      // The clouds open from the middle as the storm ends.
      float hole = length((vUv - vec2(0.5, 0.48)) * vec2(uAspect, 1.0));
      float cov = cloud + s * 0.9 - 0.45 + (hole - 0.4) * (1.0 - s) * 0.8;
      float cover = smoothstep(0.25, 0.6, cov) * smoothstep(0.0, 0.3, s);
      vec3 dark = vec3(0.1, 0.12, 0.2);
      vec3 light = vec3(0.72, 0.77, 0.9);
      vec3 cloudCol = mix(dark, light, smoothstep(0.3, 0.9, c2 + c1 * 0.3));
      vec3 col = mix(base, cloudCol, cover);
      // Snow streaks in front of everything.
      float fl = flakes(uv, 14.0, 4.0, t) + flakes(uv, 26.0, 3.0, t) * 0.7 + flakes(uv, 45.0, 2.2, t) * 0.5;
      col += vec3(1.0) * fl * s * 0.9;
      // White-out at the very start.
      col = mix(col, vec3(0.62, 0.67, 0.8), pow(s, 3.0) * 0.3);
      gl_FragColor = vec4(col, 1.0);
    }`,
};
