import * as THREE from 'three';
import { glowTexture } from './textures';
import { lerp } from './util';

/**
 * A large, glowing hand that reaches down from the sky. Right hand, palm down,
 * fingers towards -z, wrist towards +z. Built from capsules so the fingers can curl.
 */
export interface Hand {
  root: THREE.Group;
  /** 0 = open, 1 = gripping */
  setGrip(v: number): void;
  setOpacity(v: number): void;
  update(t: number): void;
}

function divineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      varying vec3 vL;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vL = position;
        vec4 mv = viewMatrix * w;
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vW;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float noise(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 n = normalize(vN);
        vec3 v = normalize(vV);
        vec3 L = normalize(vec3(-0.3, 0.8, 0.5));
        float diff = max(dot(n, L), 0.0);
        // Soft wrap light, like light passing through skin.
        float wrap = max((dot(n, L) + 0.6) / 1.6, 0.0);
        vec3 skin = vec3(1.0, 0.78, 0.6);
        vec3 gold = vec3(1.0, 0.82, 0.42);
        float marble = noise(vW * 5.0 + vec3(0.0, uTime * 0.3, 0.0)) * 0.6 + noise(vW * 13.0) * 0.4;
        vec3 base = mix(skin, gold, 0.35 + marble * 0.25);
        vec3 col = base * (0.28 + wrap * 0.6) + vec3(1.0, 0.95, 0.85) * pow(diff, 24.0) * 0.4;
        float rim = pow(1.0 - abs(dot(n, v)), 2.2);
        col += vec3(1.0, 0.8, 0.45) * rim * 1.1;
        // Shimmering lines of light moving over the skin.
        float flow = smoothstep(0.82, 1.0, sin(vW.y * 14.0 - uTime * 2.0 + marble * 5.0));
        col += vec3(1.0, 0.9, 0.6) * flow * 0.18;
        // The arm dissolves into light towards the sky.
        float fade = smoothstep(4.4, 2.8, vW.y);
        col = mix(vec3(1.05, 0.92, 0.7), col, fade);
        gl_FragColor = vec4(col, uOpacity * mix(0.0, 1.0, fade + 0.15 * (1.0 - fade)));
      }`,
    transparent: true,
    depthWrite: true,
  });
}

export function buildHand(): Hand {
  const root = new THREE.Group();
  const mat = divineMaterial();
  const handGroup = new THREE.Group();
  root.add(handGroup);

  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), mat);
  palm.scale.set(0.42, 0.13, 0.46);
  handGroup.add(palm);
  const knuckles = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.5, 8, 16), mat);
  knuckles.rotation.z = Math.PI / 2;
  knuckles.position.set(0.0, 0.01, -0.34);
  knuckles.scale.set(1, 1, 0.9);
  handGroup.add(knuckles);
  const heel = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat);
  heel.scale.set(0.34, 0.15, 0.24);
  heel.position.set(0, 0.0, 0.36);
  handGroup.add(heel);

  // Forearm reaching up and back to the sky, and a flowing sleeve.
  const armDir = new THREE.Vector3(0.0, 0.78, 0.62).normalize();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 4.2, 32, 1, true), mat);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), armDir);
  arm.position.set(0, 0.04, 0.42).addScaledVector(armDir, 2.1);
  handGroup.add(arm);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.42, 3.0, 32, 1, true), mat);
  sleeve.quaternion.copy(arm.quaternion);
  sleeve.position.set(0, 0.04, 0.42).addScaledVector(armDir, 3.4);
  handGroup.add(sleeve);

  interface Finger {
    joints: THREE.Group[];
    open: number[];
    grip: number[];
  }
  const fingers: Finger[] = [];
  const makeFinger = (
    base: THREE.Vector3,
    yaw: number,
    lens: number[],
    radius: number,
    open: number[],
    grip: number[],
    roll = 0,
  ): void => {
    const joints: THREE.Group[] = [];
    let parent: THREE.Object3D = handGroup;
    let offset = base.clone();
    lens.forEach((len, i) => {
      const j = new THREE.Group();
      j.position.copy(offset);
      if (i === 0) {
        j.rotation.order = 'YZX';
        j.rotation.y = yaw;
        j.rotation.z = roll;
      }
      parent.add(j);
      const r = radius * (1 - i * 0.08);
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, len - r), 8, 16), mat);
      seg.rotation.x = Math.PI / 2;
      seg.position.z = -len / 2;
      j.add(seg);
      if (i === lens.length - 1) {
        const nail = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), mat);
        nail.scale.set(r * 0.75, r * 0.3, r * 0.9);
        nail.position.set(0, r * 0.82, -len + r * 0.6);
        j.add(nail);
      }
      joints.push(j);
      parent = j;
      offset = new THREE.Vector3(0, 0, -len);
    });
    fingers.push({ joints, open, grip });
  };
  const fx = [-0.25, -0.085, 0.085, 0.25];
  const lens = [
    [0.27, 0.19, 0.15],
    [0.31, 0.21, 0.16],
    [0.29, 0.2, 0.15],
    [0.22, 0.15, 0.13],
  ];
  const rad = [0.07, 0.074, 0.072, 0.062];
  fx.forEach((x, i) => {
    makeFinger(
      new THREE.Vector3(x, 0, -0.38),
      -x * 0.35,
      lens[i] ?? [0.25, 0.18, 0.14],
      rad[i] ?? 0.07,
      [-0.12, -0.12, -0.08],
      [-0.75, -0.55, -0.45],
    );
  });
  // Thumb, reaching to the front left.
  makeFinger(new THREE.Vector3(-0.34, -0.04, 0.05), 2.25, [0.24, 0.18, 0.15], 0.08, [-0.15, -0.1, -0.05], [-0.65, -0.45, -0.35], -0.5);

  // Halo and rays of light.
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture('rgba(255,236,190,1)', 'rgba(255,200,120,0)'),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  halo.scale.set(3.2, 3.2, 1);
  halo.position.set(0, 0.3, 0.2);
  root.add(halo);

  const rayMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float rays = 0.5 + 0.5 * sin(vUv.x * 6.2831 * 9.0 + uTime * 0.7) * sin(vUv.x * 6.2831 * 4.0 - uTime * 0.4);
        float a = pow(rays, 3.0) * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
        gl_FragColor = vec4(vec3(1.0, 0.88, 0.6) * a * uOpacity * 0.5, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const rays = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.4, 5, 48, 1, true), rayMat);
  rays.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), armDir);
  rays.position.copy(armDir).multiplyScalar(2.3);
  rays.renderOrder = 3;
  root.add(rays);

  // Golden motes drifting round the hand.
  const motesN = 160;
  const motePos = new Float32Array(motesN * 3);
  for (let i = 0; i < motesN; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 2.4;
    motePos[i * 3 + 1] = Math.random() * 2.2 - 0.4;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 2.0;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vA;
      void main() {
        vec3 p = position;
        float s = float(gl_VertexID);
        p.y = mod(p.y + uTime * (0.15 + fract(s * 0.37) * 0.25), 2.2) - 0.4;
        p.x += sin(uTime * 0.8 + s) * 0.12;
        p.z += cos(uTime * 0.7 + s * 1.3) * 0.12;
        vA = sin(uTime * 3.0 + s * 2.1) * 0.5 + 0.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (6.0 + fract(s * 0.71) * 10.0) * 4.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vec3(1.0, 0.85, 0.45) * a * (0.5 + vA) * uOpacity * 1.5, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  root.add(motes);

  handGroup.scale.setScalar(1.55);
  root.visible = false;

  let opacity = 0;
  return {
    root,
    setGrip(v: number): void {
      for (const f of fingers) {
        f.joints.forEach((j, i) => {
          j.rotation.x = lerp(f.open[i] ?? 0, f.grip[i] ?? 0, v);
        });
      }
    },
    setOpacity(v: number): void {
      opacity = v;
      root.visible = v > 0.003;
      mat.uniforms.uOpacity!.value = v;
      rayMat.uniforms.uOpacity!.value = v;
      moteMat.uniforms.uOpacity!.value = v;
      halo.material.opacity = v * 0.35;
    },
    update(t: number): void {
      mat.uniforms.uTime!.value = t;
      rayMat.uniforms.uTime!.value = t;
      moteMat.uniforms.uTime!.value = t;
      halo.material.rotation = t * 0.05;
      halo.scale.setScalar(3.0 + Math.sin(t * 1.7) * 0.15 + opacity * 0.2);
    },
  };
}
