import * as THREE from 'three';
import { plaqueTexture } from './textures';
import { buildTown, groundHeight, type Town } from './town';

export const GLOBE_R = 1;
const CUT = -0.55; // where the glass meets the base, in globe-local units
const INNER_R = 0.95;

/**
 * Snow inside the globe. Flakes sink slowly through the liquid, settle on the town,
 * and are whirled up again by the motion of the globe.
 */
class Snow {
  readonly count: number;
  readonly points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private resting: Uint8Array;
  private energy = 0;
  private material: THREE.ShaderMaterial;

  constructor(count: number) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.resting = new Uint8Array(count);
    const size = new Float32Array(count);
    const kind = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.spawn(i);
      size[i] = 0.6 + Math.random() * 0.9;
      kind[i] = Math.random() < 0.14 ? 1 : 0; // glitter
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), GLOBE_R);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aKind;
        uniform float uTime;
        uniform float uScale;
        varying float vKind;
        varying float vTw;
        void main() {
          vKind = aKind;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vTw = 0.5 + 0.5 * sin(uTime * 9.0 + float(gl_VertexID) * 1.7);
          gl_PointSize = aSize * uScale * 0.012 / -mv.z * (aKind > 0.5 ? 0.8 : 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vKind;
        varying float vTw;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (vKind > 0.5) {
            // A glittering four-pointed sparkle.
            float s = max(1.0 - abs(c.x) * 14.0 - abs(c.y) * 2.0, 1.0 - abs(c.y) * 14.0 - abs(c.x) * 2.0);
            if (s <= 0.0 && d > 0.18) discard;
            vec3 gold = mix(vec3(1.0, 0.82, 0.4), vec3(0.85, 0.95, 1.0), step(0.5, fract(gl_FragCoord.x * 0.37)));
            gl_FragColor = vec4(gold * (0.8 + vTw * 3.0), 1.0);
          } else {
            if (d > 0.5) discard;
            gl_FragColor = vec4(vec3(1.0, 1.0, 1.04) * (1.05 - d * 0.5), 1.0);
          }
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
  }

  private spawn(i: number): void {
    // Start settled on the ground, scattered.
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 0.84;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = groundHeight(x, z) + 0.004;
    this.pos[i * 3 + 2] = z;
    this.resting[i] = 1;
  }

  /** Throw the snow up, as if the globe had just been shaken. */
  stir(amount: number): void {
    this.energy = Math.max(this.energy, amount);
    for (let i = 0; i < this.count; i++) {
      if (Math.random() < 0.85) {
        this.resting[i] = 0;
        this.vel[i * 3] = (Math.random() - 0.5) * amount * 0.6;
        this.vel[i * 3 + 1] = (0.4 + Math.random()) * amount * 0.5;
        this.vel[i * 3 + 2] = (Math.random() - 0.5) * amount * 0.6;
      }
    }
  }

  /**
   * @param accel acceleration of the globe, in globe-local axes
   * @param down direction of gravity, in globe-local axes
   */
  update(dt: number, t: number, accel: THREE.Vector3, down: THREE.Vector3): void {
    this.material.uniforms.uTime!.value = t;
    const shake = accel.length();
    this.energy = Math.min(3, this.energy * Math.exp(-0.45 * dt) + shake * dt * 0.09);
    const E = this.energy;
    const g = 0.22;
    const drag = 2.6;
    const lift = Math.min(1, shake * 0.004);
    const p = this.pos;
    const v = this.vel;
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      const x = p[ix]!;
      const y = p[ix + 1]!;
      const z = p[ix + 2]!;
      if (this.resting[i]) {
        if (lift > 0.02 && Math.random() < lift * dt * 60 * 0.12) {
          this.resting[i] = 0;
          v[ix] = -accel.x * 0.04 + (Math.random() - 0.5) * 0.4;
          v[ix + 1] = 0.25 + Math.random() * 0.5 + Math.abs(accel.y) * 0.02;
          v[ix + 2] = -accel.z * 0.04 + (Math.random() - 0.5) * 0.4;
        } else continue;
      }
      // Liquid flow: a swirl around the axis plus curly turbulence, both driven by the shaking.
      const sw = E * 0.55;
      const ux = -z * sw + Math.sin(y * 6.1 + t * 1.3 + z * 3.0) * E * 0.22;
      const uy = Math.sin(x * 5.3 - t * 1.1) * Math.cos(z * 4.7 + t * 0.7) * E * 0.25;
      const uz = x * sw + Math.cos(x * 5.7 - t * 1.2 + y * 2.0) * E * 0.22;
      // The liquid lags behind the glass: flakes feel the opposite of the globe's acceleration.
      const ax = (ux - v[ix]!) * drag - accel.x * 0.05 + down.x * g;
      const ay = (uy - v[ix + 1]!) * drag - accel.y * 0.05 + down.y * g;
      const az = (uz - v[ix + 2]!) * drag - accel.z * 0.05 + down.z * g;
      v[ix] = v[ix]! + ax * dt;
      v[ix + 1] = v[ix + 1]! + ay * dt;
      v[ix + 2] = v[ix + 2]! + az * dt;
      let nx = x + v[ix]! * dt;
      let ny = y + v[ix + 1]! * dt;
      let nz = z + v[ix + 2]! * dt;
      // Stay inside the glass.
      const r = Math.hypot(nx, ny, nz);
      if (r > INNER_R) {
        const k = INNER_R / r;
        nx *= k;
        ny *= k;
        nz *= k;
        const vn = (v[ix]! * nx + v[ix + 1]! * ny + v[ix + 2]! * nz) / INNER_R;
        if (vn > 0) {
          v[ix] = v[ix]! - (1.6 * vn * nx) / INNER_R;
          v[ix + 1] = v[ix + 1]! - (1.6 * vn * ny) / INNER_R;
          v[ix + 2] = v[ix + 2]! - (1.6 * vn * nz) / INNER_R;
        }
      }
      // Settle on the snow floor.
      const fr = Math.hypot(nx, nz);
      if (fr > 0.85) {
        nx *= 0.85 / fr;
        nz *= 0.85 / fr;
      }
      const floor = groundHeight(nx, nz) + 0.004;
      if (ny < floor) {
        ny = floor;
        if (E < 0.35 && v[ix + 1]! < 0.05) {
          this.resting[i] = 1;
          v[ix] = 0;
          v[ix + 1] = 0;
          v[ix + 2] = 0;
        } else {
          v[ix + 1] = Math.abs(v[ix + 1]!) * 0.3;
        }
      }
      p[ix] = nx;
      p[ix + 1] = ny;
      p[ix + 2] = nz;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  setScale(px: number): void {
    this.material.uniforms.uScale!.value = px;
  }
}

export interface Globe {
  carrier: THREE.Group;
  glass: THREE.Mesh;
  overlay: THREE.ShaderMaterial;
  snow: Snow;
  town: Town;
}

function wood(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#4a2916', roughness: 0.45, metalness: 0.0 });
}

function brass(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#d9a537', roughness: 0.25, metalness: 1.0 });
}

/** The globe: wooden base with brass rings and the name plate, the glass, the town and the snow. */
export function buildGlobe(today: number): Globe {
  const carrier = new THREE.Group();

  // Base, turned on a lathe.
  const profile = [
    [0.0, -1.12],
    [1.08, -1.12],
    [1.1, -1.08],
    [1.08, -1.02],
    [1.0, -0.98],
    [0.96, -0.9],
    [0.95, -0.72],
    [0.93, -0.64],
    [0.9, -0.6],
    [0.87, -0.56],
    [0.84, -0.53],
    [0.0, -0.53],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const base = new THREE.Mesh(new THREE.LatheGeometry(profile, 96), wood());
  base.castShadow = true;
  base.receiveShadow = true;
  carrier.add(base);
  const plaque = new THREE.Mesh(
    new THREE.CylinderGeometry(0.972, 0.972, 0.17, 128, 1, true, -Math.PI, Math.PI * 2),
    new THREE.MeshStandardMaterial({ map: plaqueTexture(), roughness: 0.4, metalness: 0.3 }),
  );
  plaque.position.y = -0.81;
  carrier.add(plaque);
  for (const [y, r] of [
    [-0.555, 0.875],
    [-0.98, 1.005],
  ] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 12, 128), brass());
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    carrier.add(ring);
  }

  const town = buildTown(today);
  carrier.add(town.group);

  const snow = new Snow(2600);
  carrier.add(snow.points);

  // Glass: physically based transmission, so the town is seen (slightly) through it.
  const thetaMax = Math.acos(CUT / GLOBE_R);
  const glassGeo = new THREE.SphereGeometry(GLOBE_R, 96, 64, 0, Math.PI * 2, 0, thetaMax);
  const glass = new THREE.Mesh(
    glassGeo,
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      metalness: 0,
      roughness: 0.03,
      transmission: 1,
      thickness: 0.06,
      ior: 1.33,
      envMapIntensity: 1.1,
      clearcoat: 0.5,
      clearcoatRoughness: 0.02,
      iridescence: 0.15,
      iridescenceIOR: 1.3,
      specularIntensity: 1,
      depthWrite: false,
    }),
  );
  carrier.add(glass);

  // A second shell for the shader effects: rim light, highlights, rainbow sheen and the glow when it appears.
  const overlay = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGlow: { value: 0 }, uShake: { value: 0 }, uHover: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlow;
      uniform float uShake;
      uniform float uHover;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
      void main() {
        vec3 n = normalize(vN);
        vec3 v = normalize(vV);
        float ndv = abs(dot(n, v));
        float f = pow(1.0 - ndv, 3.0);
        vec3 col = vec3(0.45, 0.65, 1.0) * f * 0.5;
        // Window reflections, fixed in view space.
        vec2 q = n.xy - vec2(-0.42, 0.46);
        float hl = smoothstep(0.2, 0.0, length(q * vec2(1.0, 1.8)));
        float bar = smoothstep(0.03, 0.0, abs(q.x + q.y * 0.3 - 0.06)) * smoothstep(0.32, 0.12, length(q));
        float dot2 = smoothstep(0.05, 0.0, length(n.xy - vec2(0.4, 0.4)));
        col += vec3(1.0, 0.98, 0.95) * (hl * 0.16 + dot2 * 0.7 + bar * 0.12);
        // Rainbow sheen, stronger while it is shaken.
        vec3 irid = 0.5 + 0.5 * cos(6.2831 * (f * 1.4 + vec3(0.0, 0.33, 0.67)) + uTime * 0.6 + vP.y * 3.0);
        col += irid * f * (0.12 + uShake * 0.5 + uHover * 0.15);
        // Magic sparkles running over the surface.
        vec2 sp = vec2(atan(vP.z, vP.x) * 18.0, vP.y * 22.0 - uTime * 0.6);
        vec2 cell = floor(sp);
        float h = hash(cell);
        float tw = pow(0.5 + 0.5 * sin(uTime * 3.0 + h * 40.0), 12.0);
        float star = smoothstep(0.18, 0.0, length(fract(sp) - 0.5)) * step(0.93, h) * tw;
        col += vec3(1.0, 0.9, 0.7) * star * (0.6 + uGlow * 3.0 + uHover);
        // Glow as the globe appears out of the storm.
        col += vec3(0.7, 0.85, 1.0) * (f * 2.5 + 0.15) * uGlow;
        gl_FragColor = vec4(col, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shell = new THREE.Mesh(glassGeo, overlay);
  shell.scale.setScalar(1.002);
  shell.renderOrder = 2;
  carrier.add(shell);

  return { carrier, glass, overlay, snow, town };
}

export type { Snow };
