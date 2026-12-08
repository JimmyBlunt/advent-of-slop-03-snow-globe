import * as THREE from 'three';
import {
  firGeometry,
  makeKid,
  makeSled,
  makeSnowman,
  rest,
  walk,
  type Kid,
} from './figures';
import { adventFacade, churchFacade, clockTexture, facade, stripeTexture } from './textures';
import { clamp, mesh, outline, rng, smoothstep, toon, withEdges } from './util';

/**
 * The old town of Forchheim as a model-railway miniature, inside the globe.
 * Globe-local units: the glass has radius 1, the snow floor is at y = -0.5 and reaches r = 0.86.
 */

export const FLOOR = -0.5;
export const FLOOR_R = 0.86;
const HILL = { x: -0.36, z: -0.3, r: 0.34, h: 0.24 };

export function groundHeight(x: number, z: number): number {
  const d = Math.hypot(x - HILL.x, z - HILL.z) / HILL.r;
  const hill = d < 1 ? HILL.h * Math.pow(Math.cos((d * Math.PI) / 2), 2) : 0;
  const bumps = 0.004 * Math.sin(x * 23 + z * 7) * Math.cos(z * 19 - x * 5);
  return FLOOR + hill + bumps;
}

const BEAM = '#5b2a1a';
const WALLS = ['#f2e6cf', '#f4d9a8', '#e9c9b8', '#f0ead8', '#d9e2cf', '#f6e3b4'];
const ROOFS = ['#9c3b2a', '#8a3324', '#a84a30', '#7c2e22'];

interface HouseOpts {
  w: number;
  d: number;
  h: number;
  roofH: number;
  floors: number;
  seed: number;
  wall?: string;
  roof?: string;
  shutter?: string | null;
  style?: 'fachwerk' | 'plaster' | 'stone';
  front?: { map: THREE.Texture; emissive: THREE.Texture };
}

function roofSlabs(group: THREE.Group, w: number, d: number, h: number, roofH: number, roof: string): void {
  const angle = Math.atan2(roofH, w / 2);
  const len = Math.hypot(w / 2, roofH) + 0.018;
  const t = 0.012;
  const tiles = toon(roof);
  const snow = toon('#f6f9ff');
  const mats = [tiles, tiles, snow, tiles, tiles, tiles];
  for (const side of [-1, 1]) {
    const slab = withEdges(new THREE.Mesh(new THREE.BoxGeometry(len, t, d + 0.024), mats));
    const nx = side * Math.sin(angle);
    const ny = Math.cos(angle);
    slab.position.set(side * (w / 4) + (nx * t) / 2, h + roofH / 2 + (ny * t) / 2, 0);
    slab.rotation.z = -side * angle;
    group.add(slab);
  }
}

function gable(group: THREE.Group, w: number, d: number, h: number, roofH: number, wall: string): void {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, roofH);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  const m = withEdges(new THREE.Mesh(geo, toon(wall)));
  m.position.y = h;
  group.add(m);
  // A little lit attic window on the gable.
  const win = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.14, roofH * 0.22),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.0, 0.45) }),
  );
  win.position.set(0, h + roofH * 0.32, d / 2 + 0.001);
  group.add(win);
}

/** Franconian house: timber-framed body, gable, snowy roof, chimney. Front at +z, base at y = 0. */
function house(o: HouseOpts): THREE.Group {
  const r = rng(o.seed);
  const g = new THREE.Group();
  const wall = o.wall ?? WALLS[Math.floor(r() * WALLS.length)] ?? '#f2e6cf';
  const roof = o.roof ?? ROOFS[Math.floor(r() * ROOFS.length)] ?? '#9c3b2a';
  const style = o.style ?? 'fachwerk';
  const cols = Math.max(1, Math.round((o.w / o.h) * o.floors * (120 / 96)));
  const sideCols = Math.max(1, Math.round((o.d / o.h) * o.floors * (120 / 96)));
  const front =
    o.front ??
    facade({ cols, floors: o.floors, wall, beam: BEAM, seed: o.seed, door: true, shutter: o.shutter, style });
  const side = facade({ cols: sideCols, floors: o.floors, wall, beam: BEAM, seed: o.seed + 7, style });
  const back = facade({ cols, floors: o.floors, wall, beam: BEAM, seed: o.seed + 13, style, lit: 0.4 });
  const mat = (f: { map: THREE.Texture; emissive: THREE.Texture }) =>
    toon('#ffffff', { map: f.map, emissiveMap: f.emissive, emissive: new THREE.Color(2.2, 1.6, 1.0) });
  const plain = toon(wall);
  const sideMat = mat(side);
  const body = withEdges(
    new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), [sideMat, sideMat, plain, plain, mat(front), mat(back)]),
  );
  body.position.y = o.h / 2;
  g.add(body);
  gable(g, o.w, o.d, o.h, o.roofH, wall);
  roofSlabs(g, o.w, o.d, o.h, o.roofH, roof);
  if (r() < 0.8) {
    const ch = withEdges(mesh(new THREE.BoxGeometry(0.018, 0.05, 0.018), toon('#8a5a44'), o.w * 0.22, o.h + o.roofH * 0.7, -o.d * 0.2));
    g.add(ch);
    const cap = mesh(new THREE.BoxGeometry(0.024, 0.008, 0.024), toon('#f6f9ff'), 0, 0.028, 0);
    ch.add(cap);
  }
  return g;
}

function placeOnGround(obj: THREE.Object3D, x: number, z: number, rotY = 0, sink = 0.004): void {
  obj.position.set(x, groundHeight(x, z) - sink, z);
  obj.rotation.y = rotY;
}

/** Forchheim's town hall: timber frame, Advent calendar windows and a slender clock tower. */
function rathaus(today: number): THREE.Group {
  const g = house({
    w: 0.36,
    d: 0.14,
    h: 0.18,
    roofH: 0.13,
    floors: 3,
    seed: 3,
    wall: '#efe2c8',
    roof: '#8a3324',
    front: adventFacade(today),
  });
  const tower = new THREE.Group();
  tower.position.set(-0.2, 0, 0.0);
  g.add(tower);
  const shaft = withEdges(mesh(new THREE.BoxGeometry(0.06, 0.32, 0.06), toon('#efe2c8'), 0, 0.16, 0));
  tower.add(shaft);
  const clock = new THREE.MeshBasicMaterial({ map: clockTexture() });
  const face = mesh(new THREE.PlaneGeometry(0.046, 0.046), clock, 0, 0.27, 0.031);
  tower.add(face);
  for (let i = 0; i < 4; i++) {
    const beam = mesh(new THREE.BoxGeometry(0.062, 0.006, 0.062), toon(BEAM), 0, 0.06 + i * 0.065, 0);
    tower.add(beam);
  }
  const spire = withEdges(mesh(new THREE.ConeGeometry(0.05, 0.16, 4), toon('#2f4a52'), 0, 0.4, 0));
  spire.rotation.y = Math.PI / 4;
  tower.add(spire);
  const ball = mesh(new THREE.SphereGeometry(0.008, 10, 8), toon('#e2ab2f', { emissive: '#7a5500' }), 0, 0.485, 0);
  tower.add(ball);
  return g;
}

/** St. Martin: long sandstone nave and a tall pointed spire. */
function church(): THREE.Group {
  const g = new THREE.Group();
  const nave = new THREE.Group();
  const w = 0.16;
  const d = 0.32;
  const h = 0.15;
  const roofH = 0.12;
  const side = churchFacade(4, 11);
  const sideMat = toon('#ffffff', {
    map: side.map,
    emissiveMap: side.emissive,
    emissive: new THREE.Color(2.0, 1.5, 1.0),
  });
  const stone = toon('#d8bf94');
  const body = withEdges(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [sideMat, sideMat, stone, stone, stone, stone]));
  body.position.y = h / 2;
  nave.add(body);
  gable(nave, w, d, h, roofH, '#d8bf94');
  roofSlabs(nave, w, d, h, roofH, '#5a6a70');
  // Choir: a lower rounded end.
  const apse = withEdges(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.13, 8, 1, false, 0, Math.PI), stone, 0, 0.065, -d / 2));
  apse.rotation.y = Math.PI;
  nave.add(apse);
  const apseRoof = withEdges(mesh(new THREE.ConeGeometry(0.078, 0.07, 8, 1, false, 0, Math.PI), toon('#f6f9ff'), 0, 0.165, -d / 2));
  apseRoof.rotation.y = Math.PI;
  nave.add(apseRoof);
  g.add(nave);

  const tower = new THREE.Group();
  tower.position.set(0, 0, d / 2 + 0.05);
  g.add(tower);
  const shaft = withEdges(mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), stone, 0, 0.15, 0));
  tower.add(shaft);
  const clock = new THREE.MeshBasicMaterial({ map: clockTexture() });
  for (let i = 0; i < 4; i++) {
    const f = mesh(new THREE.PlaneGeometry(0.06, 0.06), clock);
    const a = (i * Math.PI) / 2;
    f.position.set(Math.sin(a) * 0.051, 0.24, Math.cos(a) * 0.051);
    f.rotation.y = a;
    tower.add(f);
  }
  const belfry = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.9, 0.4) });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const f = mesh(new THREE.PlaneGeometry(0.024, 0.04), belfry);
    f.position.set(Math.sin(a) * 0.0505, 0.15, Math.cos(a) * 0.0505);
    f.rotation.y = a;
    tower.add(f);
  }
  const ledge = withEdges(mesh(new THREE.BoxGeometry(0.115, 0.012, 0.115), toon('#f6f9ff'), 0, 0.302, 0));
  tower.add(ledge);
  const spire = withEdges(mesh(new THREE.ConeGeometry(0.062, 0.34, 8), toon('#3d5560'), 0, 0.478, 0));
  spire.rotation.y = Math.PI / 8;
  tower.add(spire);
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const p = withEdges(mesh(new THREE.ConeGeometry(0.014, 0.07, 4), toon('#3d5560'), sx * 0.045, 0.34, sz * 0.045));
    tower.add(p);
  }
  const ball = mesh(new THREE.SphereGeometry(0.009, 10, 8), toon('#e2ab2f', { emissive: '#7a5500' }), 0, 0.655, 0);
  tower.add(ball);
  const cross = mesh(new THREE.BoxGeometry(0.004, 0.04, 0.004), toon('#e2ab2f', { emissive: '#7a5500' }), 0, 0.68, 0);
  tower.add(cross);
  const bar = mesh(new THREE.BoxGeometry(0.022, 0.004, 0.004), toon('#e2ab2f', { emissive: '#7a5500' }), 0, 0.688, 0);
  tower.add(bar);
  return g;
}

/** The Kaiserpfalz, the old palace: stone block, hipped roof, round corner tower. */
function kaiserpfalz(): THREE.Group {
  const g = new THREE.Group();
  const w = 0.26;
  const d = 0.15;
  const h = 0.17;
  const front = facade({ cols: 5, floors: 3, wall: '#d6a878', beam: BEAM, seed: 21, style: 'stone', shutter: '#b8232f', lit: 0.75, door: true });
  const side = facade({ cols: 3, floors: 3, wall: '#d6a878', beam: BEAM, seed: 22, style: 'stone', shutter: '#b8232f', lit: 0.5 });
  const fm = toon('#ffffff', { map: front.map, emissiveMap: front.emissive, emissive: new THREE.Color(2.2, 1.6, 1.0) });
  const sm = toon('#ffffff', { map: side.map, emissiveMap: side.emissive, emissive: new THREE.Color(2.2, 1.6, 1.0) });
  const plain = toon('#d6a878');
  const body = withEdges(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [sm, sm, plain, plain, fm, sm]));
  body.position.y = h / 2;
  g.add(body);
  const roofGeo = new THREE.ConeGeometry(0.5, 0.11, 4, 1);
  roofGeo.rotateY(Math.PI / 4);
  roofGeo.scale((w + 0.03) / 0.707, 1, (d + 0.03) / 0.707);
  const roof = withEdges(mesh(roofGeo, toon('#f6f9ff'), 0, h + 0.055, 0));
  g.add(roof);
  const eave = withEdges(mesh(new THREE.BoxGeometry(w + 0.03, 0.01, d + 0.03), toon('#8a3324'), 0, h + 0.002, 0));
  g.add(eave);
  const tower = withEdges(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.24, 12), toon('#c99a6a'), w / 2, 0.12, d / 2));
  g.add(tower);
  const tRoof = withEdges(mesh(new THREE.ConeGeometry(0.06, 0.12, 12), toon('#8a3324'), w / 2, 0.3, d / 2));
  g.add(tRoof);
  const tSnow = mesh(new THREE.ConeGeometry(0.035, 0.07, 12), toon('#f6f9ff'), w / 2, 0.33, d / 2);
  g.add(tSnow);
  const slit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.0, 0.4) });
  for (let i = 0; i < 2; i++) {
    const s = mesh(new THREE.PlaneGeometry(0.01, 0.03), slit, w / 2 + 0.018, 0.09 + i * 0.08, d / 2 + 0.046);
    s.rotation.y = 0.4;
    g.add(s);
  }
  return g;
}

/** Round tower of the town wall, with a bit of wall. */
function wallTower(): THREE.Group {
  const g = new THREE.Group();
  const stone = toon('#b9a184');
  g.add(withEdges(mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.17, 12), stone, 0, 0.085, 0)));
  g.add(withEdges(mesh(new THREE.ConeGeometry(0.066, 0.11, 12), toon('#8a3324'), 0, 0.225, 0)));
  g.add(mesh(new THREE.ConeGeometry(0.04, 0.06, 12), toon('#f6f9ff'), 0, 0.255, 0));
  const wall = withEdges(mesh(new THREE.BoxGeometry(0.16, 0.06, 0.03), stone, 0.1, 0.03, 0));
  g.add(wall);
  g.add(mesh(new THREE.BoxGeometry(0.16, 0.008, 0.034), toon('#f6f9ff'), 0.1, 0.063, 0));
  const slit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.0, 0.4) });
  g.add(mesh(new THREE.PlaneGeometry(0.012, 0.03), slit, 0, 0.12, 0.054));
  return g;
}

function riverCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(
    [
      [-0.86, 0.3],
      [-0.5, 0.42],
      [-0.12, 0.36],
      [0.25, 0.44],
      [0.55, 0.38],
      [0.86, 0.26],
    ].map(([x, z]) => new THREE.Vector3(x, FLOOR + 0.004, z)),
  );
}

/** The Wiesent: a ribbon of dark ice water with a shimmer, cut from the snow. */
function river(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const curve = riverCurve();
  const n = 80;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const width = 0.075;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const nx = -tan.z;
    const nz = tan.x;
    const l = Math.hypot(nx, nz);
    for (const s of [-1, 1]) {
      const x = p.x + ((nx / l) * width * s) / 2;
      const z = p.z + ((nz / l) * width * s) / 2;
      pos.push(x, groundHeight(x, z) + 0.003, z);
      uv.push(t, (s + 1) / 2);
    }
    if (i < n) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float edge = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float w = sin(vUv.x * 90.0 - uTime * 1.6 + sin(vUv.y * 9.0) * 2.0) * 0.5 + 0.5;
        float w2 = sin(vUv.x * 210.0 + uTime * 0.9 + vUv.y * 13.0) * 0.5 + 0.5;
        vec3 deep = vec3(0.05, 0.16, 0.32);
        vec3 ice = vec3(0.55, 0.75, 0.95);
        vec3 col = mix(ice, deep, edge);
        col += vec3(0.6, 0.75, 1.0) * pow(w * w2, 6.0) * edge * 0.9;
        col = mix(vec3(0.96, 0.98, 1.0), col, smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return { mesh: new THREE.Mesh(geo, mat), mat };
}

function bridge(): THREE.Group {
  const g = new THREE.Group();
  const stone = toon('#c9b08e');
  g.add(withEdges(mesh(new THREE.BoxGeometry(0.06, 0.012, 0.15), stone, 0, 0.028, 0)));
  g.add(mesh(new THREE.BoxGeometry(0.062, 0.006, 0.152), toon('#f6f9ff'), 0, 0.036, 0));
  const arch = withEdges(mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 14, Math.PI), stone, 0, -0.012, 0));
  arch.rotation.y = Math.PI / 2;
  g.add(arch);
  for (const sx of [-1, 1]) {
    g.add(withEdges(mesh(new THREE.BoxGeometry(0.006, 0.018, 0.15), stone, sx * 0.028, 0.043, 0)));
  }
  return g;
}

function lamp(): { group: THREE.Group; light: THREE.Mesh } {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.0025, 0.003, 0.08, 6), toon('#1e2226'), 0, 0.04, 0));
  const light = mesh(
    new THREE.SphereGeometry(0.008, 10, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 2.0, 0.9) }),
    0,
    0.085,
    0,
  );
  g.add(light);
  g.add(mesh(new THREE.ConeGeometry(0.012, 0.01, 6), toon('#1e2226'), 0, 0.096, 0));
  return { group: g, light };
}

/** Christmas tree of the market, with coloured lights and a star. */
function marketTree(): { group: THREE.Group; bulbs: THREE.InstancedMesh; star: THREE.Mesh } {
  const g = new THREE.Group();
  const fir = new THREE.Mesh(firGeometry(), toon('#ffffff', { vertexColors: true }));
  fir.scale.setScalar(0.13);
  g.add(fir);
  const r = rng(77);
  const n = 34;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0045, 6, 4), new THREE.MeshBasicMaterial(), n);
  const m = new THREE.Matrix4();
  const palette = [
    new THREE.Color(3, 0.4, 0.3),
    new THREE.Color(3, 2.2, 0.5),
    new THREE.Color(0.5, 1.2, 3),
    new THREE.Color(0.6, 3, 0.8),
  ];
  for (let i = 0; i < n; i++) {
    const y = 0.05 + r() * 0.13;
    const rad = (1 - (y - 0.03) / 0.2) * 0.07 + 0.005;
    const a = i * 2.39996;
    m.makeTranslation(Math.cos(a) * rad, y, Math.sin(a) * rad);
    bulbs.setMatrixAt(i, m);
    bulbs.setColorAt(i, palette[i % palette.length] ?? new THREE.Color(3, 2, 1));
  }
  g.add(bulbs);
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? 0.018 : 0.008;
    if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const star = mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false }),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3, 0.8) }),
    0,
    0.205,
    0,
  );
  g.add(star);
  return { group: g, bulbs, star };
}

function stall(seed: number): THREE.Group {
  const g = new THREE.Group();
  const r = rng(seed);
  const wood = toon('#8a5a34');
  g.add(withEdges(mesh(new THREE.BoxGeometry(0.07, 0.045, 0.045), wood, 0, 0.0225, 0)));
  const counter = mesh(
    new THREE.PlaneGeometry(0.06, 0.02),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.4, 0.6) }),
    0,
    0.035,
    0.0228,
  );
  g.add(counter);
  const roof = withEdges(
    mesh(new THREE.BoxGeometry(0.085, 0.008, 0.06), [toon('#c42a2a'), toon('#c42a2a'), toon('#ffffff', { map: stripeTexture() }), toon('#c42a2a'), toon('#c42a2a'), toon('#c42a2a')], 0, 0.06, 0.004),
  );
  roof.rotation.x = 0.25;
  g.add(roof);
  for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.004, 0.06, 0.004), wood, sx * 0.034, 0.03, 0.024));
  // A string of little lights along the front.
  for (let i = 0; i < 5; i++) {
    const c = [new THREE.Color(3, 2, 0.6), new THREE.Color(3, 0.6, 0.4)][Math.floor(r() * 2)] ?? new THREE.Color(3, 2, 0.6);
    g.add(mesh(new THREE.SphereGeometry(0.003, 6, 4), new THREE.MeshBasicMaterial({ color: c }), -0.03 + i * 0.015, 0.052, 0.032));
  }
  return g;
}

interface Train {
  group: THREE.Group;
  cars: THREE.Group[];
  puffs: THREE.Mesh[];
  chimney: THREE.Object3D;
}

const TRACK_R = 0.775;

function trackPoint(a: number, out: THREE.Vector3): THREE.Vector3 {
  const x = Math.cos(a) * TRACK_R;
  const z = Math.sin(a) * TRACK_R;
  return out.set(x, groundHeight(x, z) + 0.006, z);
}

/** A model railway round the town: rails, sleepers, steam engine and two coaches with lit windows. */
function train(): Train {
  const group = new THREE.Group();
  const rail = toon('#5b6168');
  for (const off of [-0.011, 0.011]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2;
      const x = Math.cos(a) * (TRACK_R + off);
      const z = Math.sin(a) * (TRACK_R + off);
      pts.push(new THREE.Vector3(x, groundHeight(x, z) + 0.008, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 320, 0.0025, 5, true), rail));
  }
  const nSleepers = 110;
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.034, 0.004, 0.008), toon('#6b4a30'), nSleepers);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  for (let i = 0; i < nSleepers; i++) {
    const a = (i / nSleepers) * Math.PI * 2;
    trackPoint(a, p);
    p.y -= 0.002;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
    m.compose(p, q, new THREE.Vector3(1, 1, 1));
    sleepers.setMatrixAt(i, m);
  }
  group.add(sleepers);

  const cars: THREE.Group[] = [];
  // Engine, front at +z.
  const engine = new THREE.Group();
  engine.add(withEdges(mesh(new THREE.BoxGeometry(0.036, 0.008, 0.075), toon('#1e2226'), 0, 0.01, 0)));
  const boiler = withEdges(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 12), toon('#1e2226'), 0, 0.028, 0.012));
  boiler.rotation.x = Math.PI / 2;
  engine.add(boiler);
  engine.add(mesh(new THREE.TorusGeometry(0.014, 0.002, 6, 16), toon('#e2ab2f'), 0, 0.028, 0.03));
  engine.add(withEdges(mesh(new THREE.BoxGeometry(0.034, 0.034, 0.026), toon('#b8232f'), 0, 0.03, -0.022)));
  engine.add(withEdges(mesh(new THREE.BoxGeometry(0.04, 0.005, 0.03), toon('#1e2226'), 0, 0.049, -0.022)));
  const chimney = mesh(new THREE.CylinderGeometry(0.0055, 0.004, 0.018, 8), toon('#1e2226'), 0, 0.048, 0.03);
  engine.add(chimney);
  engine.add(mesh(new THREE.SphereGeometry(0.005, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 1.5) }), 0, 0.03, 0.039));
  const wheel = toon('#b8232f');
  for (const sx of [-1, 1]) {
    for (const sz of [-0.022, 0.0, 0.022]) {
      const w = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 10), wheel, sx * 0.018, 0.008, sz);
      w.rotation.z = Math.PI / 2;
      engine.add(w);
    }
  }
  cars.push(engine);
  const window = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.8, 0.7) });
  for (const color of ['#1f6b4a', '#2b4a9b']) {
    const car = new THREE.Group();
    car.add(withEdges(mesh(new THREE.BoxGeometry(0.032, 0.03, 0.07), toon(color), 0, 0.024, 0)));
    car.add(withEdges(mesh(new THREE.BoxGeometry(0.036, 0.006, 0.074), toon('#f6f9ff'), 0, 0.042, 0)));
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const wnd = mesh(new THREE.PlaneGeometry(0.011, 0.01), window, sx * 0.0162, 0.028, -0.024 + i * 0.016);
        wnd.rotation.y = (sx * Math.PI) / 2;
        car.add(wnd);
      }
      for (const sz of [-0.022, 0.022]) {
        const w = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 10), toon('#1e2226'), sx * 0.016, 0.007, sz);
        w.rotation.z = Math.PI / 2;
        car.add(w);
      }
    }
    cars.push(car);
  }
  for (const c of cars) group.add(c);
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.012, 10, 8),
      new THREE.MeshToonMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false }),
    );
    puff.userData.noShadow = true;
    group.add(puff);
    puffs.push(puff);
  }
  return { group, cars, puffs, chimney };
}

export interface Town {
  group: THREE.Group;
  update(t: number, dt: number): void;
}

export function buildTown(today: number): Town {
  const group = new THREE.Group();

  // Snow floor with the hill for sledging.
  // A grid squeezed into the circle, so the hill has enough vertices.
  const grid = new THREE.PlaneGeometry(FLOOR_R * 2, FLOOR_R * 2, 110, 110);
  grid.rotateX(-Math.PI / 2);
  const gp = grid.getAttribute('position');
  for (let i = 0; i < gp.count; i++) {
    let x = gp.getX(i);
    let z = gp.getZ(i);
    const rr = Math.hypot(x, z);
    if (rr > FLOOR_R) {
      x = (x / rr) * FLOOR_R;
      z = (z / rr) * FLOOR_R;
    }
    gp.setXYZ(i, x, groundHeight(x, z), z);
  }
  grid.computeVertexNormals();
  const ground = new THREE.Mesh(grid, toon('#f3f7ff'));
  ground.receiveShadow = true;
  group.add(ground);
  // Side wall of the snow layer, down into the base.
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(FLOOR_R, FLOOR_R, 0.08, 96, 1, true),
    toon('#e6eefc'),
  );
  skirt.position.y = FLOOR - 0.04;
  group.add(skirt);

  const riv = river();
  group.add(riv.mesh);

  const br = bridge();
  placeOnGround(br, -0.12, 0.36, 0.1, 0.02);
  group.add(br);

  const rh = rathaus(today);
  placeOnGround(rh, 0.1, 0.02, 0);
  group.add(rh);

  const ch = church();
  placeOnGround(ch, 0.34, -0.46, 0.1);
  group.add(ch);

  const kp = kaiserpfalz();
  placeOnGround(kp, 0.6, 0.02, -Math.PI / 2 + 0.25);
  group.add(kp);

  const wt = wallTower();
  placeOnGround(wt, -0.42, 0.6, 0.3);
  group.add(wt);

  const houses: Array<[number, number, number, HouseOpts]> = [
    [0.08, -0.24, 0.05, { w: 0.15, d: 0.12, h: 0.13, roofH: 0.1, floors: 2, seed: 31 }],
    [-0.12, -0.04, 0.35, { w: 0.11, d: 0.11, h: 0.12, roofH: 0.09, floors: 2, seed: 32, shutter: '#1f6b4a' }],
    [0.47, 0.26, -0.35, { w: 0.12, d: 0.1, h: 0.13, roofH: 0.09, floors: 2, seed: 33 }],
    [0.62, -0.26, -0.9, { w: 0.1, d: 0.1, h: 0.12, roofH: 0.08, floors: 2, seed: 34, style: 'plaster', shutter: '#2b4a9b' }],
    [0.15, -0.58, 0.2, { w: 0.12, d: 0.1, h: 0.12, roofH: 0.09, floors: 2, seed: 35 }],
    [-0.02, -0.46, 0.4, { w: 0.1, d: 0.1, h: 0.1, roofH: 0.08, floors: 2, seed: 36, style: 'plaster', shutter: '#b8232f' }],
    [-0.66, 0.06, 1.2, { w: 0.1, d: 0.09, h: 0.1, roofH: 0.08, floors: 2, seed: 37 }],
    [0.64, 0.3, -0.9, { w: 0.09, d: 0.09, h: 0.11, roofH: 0.08, floors: 2, seed: 38, style: 'plaster', shutter: '#1f6b4a' }],
  ];
  for (const [x, z, ry, o] of houses) {
    const hs = house(o);
    placeOnGround(hs, x, z, ry);
    group.add(hs);
  }

  const tree = marketTree();
  placeOnGround(tree.group, 0.33, 0.2, 0);
  group.add(tree.group);
  const s1 = stall(5);
  placeOnGround(s1, -0.02, 0.2, 0.15);
  group.add(s1);
  const s2 = stall(6);
  placeOnGround(s2, 0.15, 0.22, -0.1);
  group.add(s2);

  const lamps: THREE.Mesh[] = [];
  for (const [x, z] of [
    [-0.08, 0.13],
    [0.25, 0.12],
    [-0.25, 0.27],
    [0.05, 0.5],
    [0.42, 0.52],
    [0.45, -0.12],
  ] as const) {
    const l = lamp();
    placeOnGround(l.group, x, z);
    group.add(l.group);
    lamps.push(l.light);
  }

  const fir = firGeometry();
  const firMat = toon('#ffffff', { vertexColors: true });
  const r = rng(99);
  const firSpots: Array<[number, number, number]> = [
    [-0.48, -0.5, 0.06],
    [-0.22, -0.52, 0.05],
    [-0.56, -0.2, 0.055],
    [-0.4, -0.08, 0.045],
    [-0.62, -0.42, 0.05],
    [-0.15, -0.3, 0.045],
    [0.62, 0.5, 0.05],
    [0.72, -0.08, 0.045],
    [-0.72, 0.25, 0.045],
    [0.0, 0.7, 0.04],
    [0.55, -0.42, 0.05],
    [0.32, -0.66, 0.045],
    [-0.7, -0.05, 0.05],
    [0.28, 0.72, 0.035],
  ];
  for (const [x, z, s] of firSpots) {
    const f = new THREE.Mesh(fir, firMat);
    placeOnGround(f, x, z, r() * 6, 0.01);
    f.scale.setScalar(s + r() * 0.015);
    group.add(f);
  }

  // Children building a snowman, on the near bank of the river.
  const snowmanSpot = new THREE.Vector3(0.2, 0, 0.64);
  snowmanSpot.y = groundHeight(snowmanSpot.x, snowmanSpot.z);
  const sm = makeSnowman();
  sm.root.position.copy(snowmanSpot);
  sm.root.rotation.y = -0.2;
  group.add(sm.root);
  const kidA = makeKid({ jacket: '#d6402e', pants: '#2b3a67', hat: '#2f7d4f', hair: '#6b3a1f', skin: '#f3c7a2', scarf: '#f2c230', seed: 1 });
  const kidB = makeKid({ jacket: '#2f6fd0', pants: '#3a2c2c', hat: '#d6402e', hair: '#e8c26a', skin: '#f6d2b5', scarf: '#d6402e', seed: 2 });
  group.add(kidA.root, kidB.root);
  const rolling = outline(new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), toon('#f3f7ff')));
  group.add(rolling);

  // Children sledging down the hill.
  const sledders: Array<{ kid: Kid; sled: THREE.Group; from: THREE.Vector2; to: THREE.Vector2; offset: number }> = [
    {
      kid: makeKid({ jacket: '#f2c230', pants: '#2b3a67', hat: '#2b4a9b', hair: '#3a2418', skin: '#e0ac85', scarf: '#2b4a9b', seed: 3 }),
      sled: makeSled(),
      from: new THREE.Vector2(-0.38, -0.33),
      to: new THREE.Vector2(-0.5, 0.16),
      offset: 0,
    },
    {
      kid: makeKid({ jacket: '#8e44ad', pants: '#1e2226', hat: '#f2c230', hair: '#b5651d', skin: '#f3c7a2', scarf: '#2f7d4f', seed: 4 }),
      sled: makeSled(),
      from: new THREE.Vector2(-0.33, -0.3),
      to: new THREE.Vector2(-0.22, 0.12),
      offset: 3.6,
    },
  ];
  for (const s of sledders) group.add(s.kid.root, s.sled);

  const tr = train();
  group.add(tr.group);

  group.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.noShadow && !(o.material instanceof THREE.ShaderMaterial)) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  ground.castShadow = false;

  // Reused vectors for the animation.
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  let trainAngle = 0.8;
  let puffClock = 0;
  let puffIndex = 0;
  const chimneyWorld = new THREE.Vector3();

  const at = (x: number, z: number, out: THREE.Vector3): THREE.Vector3 => out.set(x, groundHeight(x, z), z);
  const face = (obj: THREE.Object3D, dx: number, dz: number): void => {
    obj.rotation.y = Math.atan2(dx, dz);
  };

  function snowmanScene(t: number): void {
    const T = 16;
    const k = t % T;
    const sx = snowmanSpot.x;
    const sz = snowmanSpot.z;
    rest(kidA);
    rest(kidB);
    // Parts of the snowman appear as they are built.
    sm.bottom.visible = k > 5;
    sm.middle.visible = k > 8.5;
    sm.head.visible = k > 11;
    const melt = smoothstep(15.2, 16, k);
    sm.root.scale.set(1, 1 - melt * 0.9, 1);
    rolling.visible = false;

    // Kid A rolls the big ball in an arc to the spot (0..5), then the head ball (8.5..11).
    if (k < 5) {
      const u = k / 5;
      const a = -2.4 + u * 2.2;
      const bx = sx + Math.cos(a) * 0.16;
      const bz = sz + Math.sin(a) * 0.08;
      const rad = 0.012 + u * 0.033;
      rolling.visible = true;
      rolling.scale.setScalar(rad);
      rolling.position.set(bx, groundHeight(bx, bz) + rad, bz);
      rolling.rotation.z = -u * 14;
      const dx = -Math.sin(a) * 0.16;
      const dz = Math.cos(a) * 0.08;
      const l = Math.hypot(dx, dz);
      at(bx - (dx / l) * (rad + 0.03), bz - (dz / l) * (rad + 0.03), pA);
      kidA.root.position.copy(pA);
      face(kidA.root, dx, dz);
      walk(kidA, t * 9, 0.8);
      kidA.armL.rotation.x = -1.2;
      kidA.armR.rotation.x = -1.2;
      kidA.body.rotation.x = 0.25;
    } else if (k < 8.5) {
      at(sx - 0.1, sz + 0.03, pA);
      kidA.root.position.copy(pA);
      face(kidA.root, 1, -0.2);
      kidA.armR.rotation.x = -0.8 - Math.max(0, Math.sin(t * 8)) * 0.6;
    } else if (k < 11) {
      const u = (k - 8.5) / 2.5;
      // Carries the head above the head, walking to the snowman.
      const x = sx - 0.2 + u * 0.13;
      at(x, sz + 0.06, pA);
      kidA.root.position.copy(pA);
      face(kidA.root, 1, -0.1);
      walk(kidA, t * 9, 0.7);
      kidA.armL.rotation.set(-Math.PI + 0.3, 0, -0.3);
      kidA.armR.rotation.set(-Math.PI + 0.3, 0, 0.3);
      rolling.visible = true;
      rolling.scale.setScalar(0.024);
      rolling.position.set(x, pA.y + 0.2, sz + 0.06);
    } else {
      at(sx - 0.08, sz + 0.07, pA);
      kidA.root.position.copy(pA);
      face(kidA.root, 0.4, 1);
    }

    // Kid B rolls the middle ball (5..8.5) and lifts it on.
    if (k < 5) {
      at(sx + 0.11, sz + 0.02, pB);
      kidB.root.position.copy(pB);
      face(kidB.root, -1, 0.3);
      kidB.armL.rotation.z = -0.3 - Math.max(0, Math.sin(t * 5)) * 1.6;
      kidB.head.rotation.z = Math.sin(t * 2.5) * 0.2;
    } else if (k < 8.5) {
      const u = (k - 5) / 3.5;
      const lift = smoothstep(0.7, 1, u);
      const a = 0.9 - u * 0.9;
      const bx = sx + Math.cos(a) * 0.14 * (1 - lift);
      const bz = sz + Math.sin(a) * 0.1 * (1 - lift);
      const rad = 0.014 + Math.min(u / 0.7, 1) * 0.019;
      rolling.visible = true;
      rolling.scale.setScalar(rad);
      rolling.position.set(bx, groundHeight(bx, bz) + rad + lift * 0.075, bz);
      rolling.rotation.x = u * 10;
      at(bx + 0.05, bz + 0.02, pB);
      kidB.root.position.copy(pB);
      face(kidB.root, -1, -0.2);
      walk(kidB, t * 9, 0.7 * (1 - lift));
      kidB.armL.rotation.x = -1.2 - lift * 0.6;
      kidB.armR.rotation.x = -1.2 - lift * 0.6;
    } else {
      at(sx + 0.08, sz + 0.07, pB);
      kidB.root.position.copy(pB);
      face(kidB.root, -0.4, 1);
    }

    // Both cheer when it is done.
    if (k > 11.3 && k < 15.2) {
      for (const [kid, ph] of [
        [kidA, 0],
        [kidB, 1.3],
      ] as const) {
        const j = Math.max(0, Math.sin(t * 7 + ph));
        kid.body.position.y = j * 0.03;
        kid.armL.rotation.set(0, 0, -2.6 + j * 0.3);
        kid.armR.rotation.set(0, 0, 2.6 - j * 0.3);
        kid.legL.rotation.x = j * 0.4;
        kid.legR.rotation.x = j * 0.4;
      }
    }
  }

  function sledScene(t: number): void {
    const T = 7.2;
    for (const s of sledders) {
      const k = (t + s.offset) % T;
      const { kid, sled, from, to } = s;
      rest(kid);
      let u: number;
      let riding = false;
      if (k < 2.4) {
        const v = k / 2.4;
        u = v * v;
        riding = true;
      } else if (k < 3.0) {
        u = 1;
        riding = true;
      } else {
        u = 1 - (k - 3.0) / (T - 3.0);
      }
      const x = from.x + (to.x - from.x) * u;
      const z = from.y + (to.y - from.y) * u;
      const y = groundHeight(x, z);
      const dx = to.x - from.x;
      const dz = to.y - from.y;
      const len = Math.hypot(dx, dz);
      const slope = Math.atan2(groundHeight(x + (dx / len) * 0.02, z + (dz / len) * 0.02) - y, 0.02);
      if (riding) {
        sled.position.set(x, y, z);
        sled.rotation.set(0, Math.atan2(dx, dz), 0);
        sled.rotateX(-slope);
        kid.root.position.set(x, y + 0.012, z);
        kid.root.rotation.copy(sled.rotation);
        kid.body.position.y = -0.03;
        kid.legL.rotation.x = -1.45;
        kid.legR.rotation.x = -1.45;
        const cheer = k < 2.4 ? 1 : 0;
        kid.armL.rotation.set(0, 0, -0.4 - cheer * (2.0 + Math.sin(t * 12) * 0.2));
        kid.armR.rotation.set(0, 0, 0.4 + cheer * (2.0 + Math.cos(t * 12) * 0.2));
        kid.body.rotation.x = -0.15;
      } else {
        // Walking back up, pulling the sled behind.
        kid.root.position.set(x, y, z);
        kid.root.rotation.set(0, Math.atan2(-dx, -dz), 0);
        walk(kid, t * 8, 1);
        kid.armR.rotation.x = 0.6;
        const bx = x + (dx / len) * 0.08;
        const bz = z + (dz / len) * 0.08;
        const by = groundHeight(bx, bz);
        sled.position.set(bx, by, bz);
        sled.rotation.set(0, Math.atan2(-dx, -dz), 0);
        sled.rotateX(slope);
      }
    }
  }

  function trainScene(t: number, dt: number): void {
    trainAngle -= dt * 0.22;
    const spacing = 0.105;
    tr.cars.forEach((car, i) => {
      const a = trainAngle + i * spacing;
      trackPoint(a, pA);
      car.position.copy(pA);
      // Moving towards decreasing angle: tangent (sin a, 0, -cos a).
      car.rotation.set(0, Math.atan2(Math.sin(a), -Math.cos(a)), 0);
    });
    puffClock += dt;
    if (puffClock > 0.28) {
      puffClock = 0;
      const p = tr.puffs[puffIndex % tr.puffs.length];
      puffIndex++;
      if (p) {
        tr.chimney.getWorldPosition(chimneyWorld);
        group.worldToLocal(chimneyWorld);
        p.position.copy(chimneyWorld);
        p.userData.age = 0;
      }
    }
    for (const p of tr.puffs) {
      const age = (p.userData.age as number | undefined) ?? 99;
      p.userData.age = age + dt;
      const a = clamp(age / 2.2, 0, 1);
      p.visible = a < 1;
      p.position.y += dt * 0.05;
      p.scale.setScalar(0.4 + a * 1.4);
      (p.material as THREE.MeshToonMaterial).opacity = 0.85 * (1 - a);
    }
  }

  function update(t: number, dt: number): void {
    riv.mat.uniforms.uTime!.value = t;
    snowmanScene(t);
    sledScene(t);
    trainScene(t, dt);
    tree.star.rotation.y = t * 0.8;
    const blink = (Math.sin(t * 3) + 1) / 2;
    tree.bulbs.rotation.y = Math.floor(t * 2) * 0.4;
    (tree.star.material as THREE.MeshBasicMaterial).color.setRGB(3 + blink, 2.2 + blink * 0.6, 0.6);
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      if (l) l.scale.setScalar(1 + Math.sin(t * 7 + i * 1.7) * 0.06);
    }
  }

  // Let the first frame have everything in place.
  update(0, 0);
  return { group, update };
}
