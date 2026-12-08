import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { faceTexture } from './textures';
import { outline, toon } from './util';

export interface Kid {
  root: THREE.Group;
  body: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  head: THREE.Group;
}

export interface KidLook {
  jacket: string;
  pants: string;
  hat: string;
  hair: string;
  skin: string;
  scarf: string;
  seed: number;
}

const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 12);

/** A small child, about 0.17 units tall, facing +z, feet at y = 0. */
export function makeKid(look: KidLook): Kid {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const jacket = toon(look.jacket);
  const pants = toon(look.pants);
  const hat = toon(look.hat);
  const boot = toon('#3a2418');

  const leg = (x: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.05, 0);
    const m = outline(new THREE.Mesh(capsule(0.012, 0.026), pants));
    m.position.y = -0.022;
    pivot.add(m);
    const b = outline(new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8), boot));
    b.scale.set(1, 0.7, 1.35);
    b.position.set(0, -0.043, 0.004);
    pivot.add(b);
    body.add(pivot);
    return pivot;
  };
  const legL = leg(-0.013);
  const legR = leg(0.013);

  const torso = outline(new THREE.Mesh(capsule(0.026, 0.032), jacket));
  torso.position.y = 0.083;
  torso.scale.z = 0.85;
  body.add(torso);
  // Zip and buttons, a little vector detail.
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.04, 0.002), toon('#f4efe6'));
  zip.position.set(0, 0.08, 0.022);
  body.add(zip);

  const arm = (x: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.104, 0);
    const m = outline(new THREE.Mesh(capsule(0.0095, 0.03), jacket));
    m.position.y = -0.021;
    pivot.add(m);
    const mitt = outline(new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8), hat));
    mitt.position.y = -0.045;
    pivot.add(mitt);
    pivot.rotation.z = x < 0 ? -0.25 : 0.25;
    body.add(pivot);
    return pivot;
  };
  const armL = arm(-0.032);
  const armR = arm(0.032);

  const scarf = outline(new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0075, 8, 20), toon(look.scarf)));
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 0.113;
  body.add(scarf);
  const tail = outline(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.028, 0.004), toon(look.scarf)));
  tail.position.set(0.012, 0.098, 0.02);
  tail.rotation.z = 0.25;
  body.add(tail);

  const head = new THREE.Group();
  head.position.y = 0.142;
  body.add(head);
  const face = new THREE.MeshToonMaterial({
    map: faceTexture(look.hair, look.skin, look.seed),
    gradientMap: (torso.material as THREE.MeshToonMaterial).gradientMap,
  });
  const skull = outline(new THREE.Mesh(new THREE.SphereGeometry(0.03, 32, 20), face));
  head.add(skull);
  const cap = outline(
    new THREE.Mesh(new THREE.SphereGeometry(0.032, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hat),
  );
  cap.position.y = 0.006;
  cap.rotation.x = -0.18;
  head.add(cap);
  const brim = outline(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0055, 8, 24), toon('#f4efe6')));
  brim.rotation.x = Math.PI / 2 - 0.18;
  brim.position.set(0, 0.008, 0.002);
  head.add(brim);
  const pom = outline(new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8), toon('#f4efe6')));
  pom.position.set(0, 0.04, -0.007);
  head.add(pom);

  root.scale.setScalar(0.85);
  return { root, body, legL, legR, armL, armR, head };
}

/** Walk cycle: legs and arms swing, body bobs. */
export function walk(k: Kid, phase: number, amount = 1): void {
  const s = Math.sin(phase);
  k.legL.rotation.x = s * 0.6 * amount;
  k.legR.rotation.x = -s * 0.6 * amount;
  k.armL.rotation.x = -s * 0.5 * amount;
  k.armR.rotation.x = s * 0.5 * amount;
  k.body.position.y = Math.abs(Math.cos(phase)) * 0.006 * amount;
}

export function rest(k: Kid): void {
  k.legL.rotation.set(0, 0, 0);
  k.legR.rotation.set(0, 0, 0);
  k.armL.rotation.set(0, 0, -0.25);
  k.armR.rotation.set(0, 0, 0.25);
  k.body.position.set(0, 0, 0);
  k.body.rotation.set(0, 0, 0);
  k.head.rotation.set(0, 0, 0);
}

export interface Snowman {
  root: THREE.Group;
  bottom: THREE.Mesh;
  middle: THREE.Mesh;
  head: THREE.Group;
}

const snowMaterial = toon('#f3f7ff');

export function makeSnowman(): Snowman {
  const root = new THREE.Group();
  const bottom = outline(new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 16), snowMaterial));
  bottom.position.y = 0.04;
  root.add(bottom);
  const middle = outline(new THREE.Mesh(new THREE.SphereGeometry(0.033, 24, 16), snowMaterial));
  middle.position.y = 0.105;
  root.add(middle);
  const coal = toon('#151515');
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), coal);
    b.position.set(0, -0.012 + i * 0.012, 0.032);
    middle.add(b);
  }
  const stick = toon('#5a3320');
  for (const sx of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.06, 5), stick);
    a.position.set(sx * 0.05, 0.012, 0);
    a.rotation.z = sx * -1.0;
    middle.add(a);
  }
  const head = new THREE.Group();
  head.position.y = 0.155;
  root.add(head);
  const ball = outline(new THREE.Mesh(new THREE.SphereGeometry(0.024, 24, 16), snowMaterial));
  head.add(ball);
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 8, 6), coal);
    e.position.set(sx * 0.008, 0.006, 0.022);
    head.add(e);
  }
  const nose = outline(new THREE.Mesh(new THREE.ConeGeometry(0.0055, 0.03, 8), toon('#ff7a1a')));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.001, 0.036);
  head.add(nose);
  const hat = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.024, 16), toon('#1d1d24')));
  hat.position.y = 0.03;
  head.add(hat);
  const rim = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.004, 16), toon('#1d1d24')));
  rim.position.y = 0.019;
  head.add(rim);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.005, 16), toon('#b8232f'));
  band.position.y = 0.024;
  head.add(band);
  return { root, bottom, middle, head };
}

/** A wooden sled with red runners, about 0.09 long, front at +z. */
export function makeSled(): THREE.Group {
  const g = new THREE.Group();
  const wood = toon('#c98a4b');
  const runner = toon('#b8232f');
  const seat = outline(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.085), wood));
  seat.position.y = 0.022;
  g.add(seat);
  for (const sx of [-1, 1]) {
    const r = outline(new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.005, 0.1), runner));
    r.position.set(sx * 0.022, 0.003, 0);
    g.add(r);
    const curl = outline(
      new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0025, 6, 12, Math.PI), runner),
    );
    curl.rotation.y = Math.PI / 2;
    curl.position.set(sx * 0.022, 0.015, 0.05);
    curl.rotation.z = -Math.PI / 2;
    g.add(curl);
    for (const sz of [-0.025, 0.025]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.02, 0.004), runner);
      post.position.set(sx * 0.022, 0.012, sz);
      g.add(post);
    }
  }
  return g;
}

/** Fir with snow on each tier, as one geometry with vertex colours. */
export function firGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (geo: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = color.r;
      col[i * 3 + 1] = color.g;
      col[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const green = new THREE.Color('#1f5a3c');
  const snow = new THREE.Color('#f3f7ff');
  const trunk = new THREE.CylinderGeometry(0.06, 0.08, 0.3, 6);
  trunk.translate(0, 0.15, 0);
  parts.push(paint(trunk, new THREE.Color('#5a3320')));
  const tiers = [
    [0.55, 0.62, 0.25],
    [0.44, 0.55, 0.62],
    [0.32, 0.48, 0.97],
  ] as const;
  for (const [r, h, y] of tiers) {
    const c = new THREE.ConeGeometry(r, h, 7);
    c.translate(0, y + h / 2, 0);
    parts.push(paint(c, green));
    const s = new THREE.ConeGeometry(r * 0.62, h * 0.5, 7);
    s.translate(0, y + h * 0.75 + 0.01, 0);
    parts.push(paint(s, snow));
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('fir merge failed');
  merged.computeVertexNormals();
  return merged;
}
