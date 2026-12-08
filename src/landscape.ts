import * as THREE from 'three';
import { firGeometry } from './figures';
import { rng, toon, withEdges } from './util';

/** The world round the globe: night sky, snowfield with glitter, forest, hills, falling snow. */
export interface Landscape {
  group: THREE.Group;
  sky: THREE.Mesh;
  update(t: number, dt: number, storm: number): void;
}

export const MOON_DIR = new THREE.Vector3(-0.55, 0.42, -0.72).normalize();

export function skyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uMoon: { value: MOON_DIR } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uMoon;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = hash(vec3(i, 0.0)), b = hash(vec3(i + vec2(1, 0), 0.0));
        float c = hash(vec3(i + vec2(0, 1), 0.0)), d = hash(vec3(i + vec2(1, 1), 0.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 horizon = vec3(0.36, 0.3, 0.5);
        vec3 mid = vec3(0.07, 0.1, 0.27);
        vec3 top = vec3(0.012, 0.02, 0.07);
        vec3 col = mix(horizon, mid, smoothstep(-0.02, 0.22, h));
        col = mix(col, top, smoothstep(0.22, 0.85, h));
        // Stars that twinkle.
        vec3 sp = d * 260.0;
        vec3 cell = floor(sp);
        float s = hash(cell);
        float star = step(0.9965, s) * smoothstep(0.45, 0.0, length(fract(sp) - 0.5));
        col += vec3(0.9, 0.95, 1.0) * star * (0.5 + 0.5 * sin(uTime * 2.5 + s * 300.0)) * smoothstep(0.04, 0.3, h) * 2.5;
        // Faint northern lights.
        vec2 ap = vec2(atan(d.x, -d.z) * 2.0, h * 4.0);
        float band = noise(vec2(ap.x * 3.0 + uTime * 0.05, uTime * 0.03)) ;
        float curtain = smoothstep(0.2, 0.0, abs(h - 0.32 - band * 0.18)) * noise(vec2(ap.x * 22.0 + uTime * 0.3, 0.0));
        col += mix(vec3(0.1, 0.9, 0.55), vec3(0.5, 0.3, 0.9), band) * curtain * 0.22 * smoothstep(-0.2, 0.6, -d.z);
        // Moon with a halo.
        float m = dot(d, normalize(uMoon));
        col += vec3(1.0, 0.96, 0.86) * smoothstep(0.99925, 0.9995, m) * 2.5;
        col += vec3(0.45, 0.5, 0.8) * pow(max(m, 0.0), 300.0) * 0.6 + vec3(0.25, 0.28, 0.5) * pow(max(m, 0.0), 18.0) * 0.25;
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

/** Snow with glitter that catches the light as the view moves. */
function glitterSnow(timeUniform: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#e9f0ff', roughness: 0.92 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vWPos;\nuniform float uTime;\nfloat gh(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 gc = floor(vWPos * 70.0);
        float gr = gh(gc);
        vec3 vd = normalize(cameraPosition - vWPos);
        float tw = pow(0.5 + 0.5 * sin(dot(vd, vec3(31.0, 47.0, 23.0)) * 4.0 + gr * 80.0 + uTime * 0.6), 8.0);
        float fadeD = smoothstep(18.0, 3.0, length(cameraPosition - vWPos));
        totalEmissiveRadiance += vec3(0.85, 0.92, 1.0) * step(0.993, gr) * tw * 3.0 * fadeD;`,
      );
  };
  return m;
}

/** Falling snow round the viewer, moved in the vertex shader. */
function outerSnow(): { points: THREE.Points; mat: THREE.ShaderMaterial } {
  const n = 7000;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 24;
    pos[i * 3 + 1] = Math.random() * 12;
    pos[i * 3 + 2] = Math.random() * 20 - 14;
    seed[i * 3] = Math.random();
    seed[i * 3 + 1] = Math.random();
    seed[i * 3 + 2] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFall: { value: 0 },
      uWind: { value: 0 },
      uStorm: { value: 1 },
      uScale: { value: 600 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uFall;
      uniform float uWind;
      uniform float uStorm;
      uniform float uScale;
      varying float vA;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - uFall * (0.6 + aSeed.x * 0.8), 12.0) - 0.5;
        p.x = mod(p.x + 12.0 + uWind * (0.5 + aSeed.y) + sin(uTime * (0.5 + aSeed.z) + aSeed.x * 6.28) * 0.3, 24.0) - 12.0;
        p.z += cos(uTime * (0.4 + aSeed.y) + aSeed.z * 6.28) * 0.3;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float near = smoothstep(0.4, 1.6, -mv.z);
        vA = near * mix(0.55, 1.0, uStorm) * (0.5 + aSeed.z * 0.5);
        gl_PointSize = (0.6 + aSeed.x) * uScale * 0.03 / -mv.z * (1.0 + uStorm * 0.8);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.15, d) * vA;
        gl_FragColor = vec4(vec3(0.95, 0.97, 1.0) * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, mat };
}

/** The Walberla: the table mountain near Forchheim with its little chapel, on the horizon. */
function walberla(): THREE.Group {
  const g = new THREE.Group();
  const hillMat = toon('#9fb2d8');
  const geo = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    // Flatten the top into a plateau with a dip in the middle: the two summits.
    const x = p.getX(i);
    const flat = Math.min(y, 0.82) - Math.max(0, 0.08 - Math.abs(x) * 0.12) * (y > 0.8 ? 1 : 0);
    p.setY(i, flat);
  }
  geo.computeVertexNormals();
  const hill = new THREE.Mesh(geo, hillMat);
  hill.scale.set(9, 3.2, 3.5);
  g.add(hill);
  const chapel = new THREE.Group();
  chapel.position.set(2.5, 2.6, 0.4);
  chapel.add(withEdges(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.3), toon('#e8e0d0'))));
  const roof = withEdges(new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.25, 4), toon('#5a4a6a')));
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = 0.6;
  roof.position.y = 0.28;
  chapel.add(roof);
  const turret = withEdges(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.35, 6), toon('#5a4a6a')));
  turret.position.set(0.18, 0.45, 0);
  chapel.add(turret);
  g.add(chapel);
  return g;
}

export function buildLandscape(): Landscape {
  const group = new THREE.Group();
  const time = { value: 0 };

  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 64, 32), skyMaterial());
  sky.renderOrder = -1;
  group.add(sky);

  const groundGeo = new THREE.PlaneGeometry(120, 120, 220, 220);
  groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.getAttribute('position');
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const z = gp.getZ(i);
    const r = Math.hypot(x, z);
    const dune = Math.sin(x * 0.35 + Math.sin(z * 0.2) * 2) * 0.25 + Math.cos(z * 0.27 + x * 0.1) * 0.3;
    const lift = Math.min(1, Math.max(0, (r - 2.2) / 6));
    gp.setY(i, dune * lift + Math.max(0, r - 30) * 0.08);
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, glitterSnow(time));
  ground.receiveShadow = true;
  group.add(ground);

  // Forest round the clearing, as instanced firs.
  const r = rng(4242);
  const n = 220;
  const firs = new THREE.InstancedMesh(firGeometry(), toon('#ffffff', { vertexColors: true }), n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  let placed = 0;
  for (let i = 0; i < n * 3 && placed < n; i++) {
    const a = r() * Math.PI * 2;
    const d = 5 + Math.pow(r(), 0.7) * 26;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    // Keep the view to the front open.
    if (z > -9 && Math.abs(x) < 3.5 + Math.max(0, -z) * 0.25) continue;
    if (z > 2.5) continue;
    const s = 0.9 + r() * 1.6;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6);
    m.compose(new THREE.Vector3(x, -0.05, z), q, new THREE.Vector3(s, s * (0.9 + r() * 0.4), s));
    firs.setMatrixAt(placed++, m);
  }
  firs.count = placed;
  firs.castShadow = true;
  firs.receiveShadow = true;
  group.add(firs);

  // Distant hills.
  for (const [x, z, sx, sy, c] of [
    [24, -48, 22, 5, '#7f93bd'],
    [-34, -55, 26, 6, '#7a8db8'],
    [6, -62, 30, 7.5, '#6e82ad'],
    [50, -30, 16, 4, '#8a9cc4'],
    [-50, -24, 14, 4, '#8a9cc4'],
  ] as const) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), toon(c));
    hill.scale.set(sx, sy, sx * 0.4);
    hill.position.set(x, -0.5, z);
    group.add(hill);
  }
  const wb = walberla();
  wb.position.set(-16, -0.3, -38);
  wb.rotation.y = 0.25;
  group.add(wb);

  // A few warm windows of farmsteads at the edge of the forest.
  const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, 0.7) });
  for (const [x, z] of [
    [-7, -12],
    [9, -15],
    [-13, -20],
    [15, -22],
  ] as const) {
    const cot = new THREE.Group();
    cot.add(withEdges(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 0.8), toon('#d9c3a0'))));
    const roof = withEdges(new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.6, 4), toon('#f3f7ff')));
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = 0.7;
    roof.position.y = 0.65;
    cot.add(roof);
    for (const wx of [-0.3, 0.3]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.2), winMat);
      w.position.set(wx, 0.05, 0.401);
      cot.add(w);
    }
    cot.position.set(x, 0.3, z);
    cot.lookAt(0, 0.3, 0);
    group.add(cot);
  }

  const snow = outerSnow();
  group.add(snow.points);
  let fall = 0;
  let wind = 0;

  return {
    group,
    sky,
    update(t: number, dt: number, storm: number): void {
      time.value = t;
      (sky.material as THREE.ShaderMaterial).uniforms.uTime!.value = t;
      fall += dt * (0.55 + storm * 3.2);
      wind += dt * (0.25 + storm * 7.5);
      const u = snow.mat.uniforms;
      u.uTime!.value = t;
      u.uFall!.value = fall;
      u.uWind!.value = wind;
      u.uStorm!.value = storm;
    },
  };
}

export function setOuterSnowScale(l: Landscape, px: number): void {
  l.group.traverse((o) => {
    if (o instanceof THREE.Points && o.material instanceof THREE.ShaderMaterial && o.material.uniforms.uScale) {
      o.material.uniforms.uScale.value = px;
    }
  });
}
