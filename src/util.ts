import * as THREE from 'three';

/** Small seeded random generator (mulberry32), so the town looks the same on every visit. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach of a towards b. */
export const damp = (a: number, b: number, lambda: number, dt: number): number =>
  lerp(a, b, 1 - Math.exp(-lambda * dt));

let gradient: THREE.DataTexture | null = null;
/** Three hard light bands: the flat, cel-shaded look of a vector illustration. */
export function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  gradient = new THREE.DataTexture(new Uint8Array([110, 185, 255]), 3, 1, THREE.RedFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

export function toon(
  color: THREE.ColorRepresentation,
  extra: THREE.MeshToonMaterialParameters = {},
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...extra });
}

const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x2a1c17, transparent: true, opacity: 0.55 });

/** Ink lines along the hard edges of a mesh, like a technical drawing. */
export function withEdges<T extends THREE.Mesh>(mesh: T, angle = 25): T {
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, angle), edgeMaterial);
  edges.raycast = () => {};
  mesh.add(edges);
  return mesh;
}

const hullMaterials = new Map<number, THREE.ShaderMaterial>();
function hullMaterial(thickness: number): THREE.ShaderMaterial {
  let m = hullMaterials.get(thickness);
  if (m) return m;
  m = new THREE.ShaderMaterial({
    uniforms: { uT: { value: thickness }, uColor: { value: new THREE.Color(0x24170f) } },
    vertexShader: /* glsl */ `
      uniform float uT;
      void main() {
        vec3 p = position + normal * uT;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }`,
    side: THREE.BackSide,
  });
  hullMaterials.set(thickness, m);
  return m;
}

/** A dark outline around a rounded mesh (inverted hull), for the figures. */
export function outline<T extends THREE.Mesh>(mesh: T, thickness = 0.0026): T {
  const hull = new THREE.Mesh(mesh.geometry, hullMaterial(thickness));
  hull.raycast = () => {};
  hull.userData.noShadow = true;
  mesh.add(hull);
  return mesh;
}

export function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  return m;
}
