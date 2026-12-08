import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { buildGlobe, GLOBE_R } from './globe';
import { buildHand } from './hand';
import { buildLandscape, MOON_DIR, setOuterSnowScale, skyMaterial } from './landscape';
import { StormShader, TiltShiftShader } from './post';
import { clamp, damp, smoothstep } from './util';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');
const hint = document.querySelector<HTMLElement>('#hint');
const skip = document.querySelector<HTMLElement>('#skip');
if (new URLSearchParams(location.search).has('shot')) {
  hint?.remove();
  skip?.remove();
}

const params = new URLSearchParams(location.search);
const now = new Date();
const today = now.getMonth() === 11 ? Math.min(now.getDate(), 24) : 24;

// Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x2a3358, 0.018);
const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.05, 500);

// Reflections for the glass: the night sky plus a few warm lights, baked into an environment map.
{
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial()));
  const panel = (color: THREE.Color, x: number, y: number, z: number, w: number, h: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };
  panel(new THREE.Color(6, 4.5, 3), 8, 9, 10, 6, 4);
  panel(new THREE.Color(1.6, 2, 3.2), -10, 6, -6, 4, 6);
  panel(new THREE.Color(0.35, 0.4, 0.55), 0, -8, 0, 30, 30);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.03).texture;
  scene.environmentIntensity = 0.9;
}

// Lights
scene.add(new THREE.HemisphereLight(0x9fb4ff, 0xe8eeff, 1.15));
const moon = new THREE.DirectionalLight(0xcad8ff, 2.2);
moon.position.copy(MOON_DIR).multiplyScalar(12).add(new THREE.Vector3(0, 1, 0));
moon.target.position.set(0, 1, 0);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -2.6;
moon.shadow.camera.right = 2.6;
moon.shadow.camera.top = 2.6;
moon.shadow.camera.bottom = -2.6;
moon.shadow.camera.near = 2;
moon.shadow.camera.far = 30;
moon.shadow.bias = -0.0004;
moon.shadow.normalBias = 0.01;
scene.add(moon, moon.target);
const spot = new THREE.SpotLight(0xffd2a0, 55, 16, 0.42, 0.7, 2);
spot.position.set(3.2, 5.5, 4.5);
spot.target.position.set(0, 1, 0);
scene.add(spot, spot.target);

// World
const landscape = buildLandscape();
scene.add(landscape.group);

const globe = buildGlobe(today);
const REST = new THREE.Vector3(0, 1.12, 0);
globe.carrier.position.copy(REST);
scene.add(globe.carrier);
const inner = new THREE.PointLight(0xffb060, 0.25, 2.0, 2);
inner.position.set(0.0, 0.5, 0.4);
globe.carrier.add(inner);

if (params.has('noglass')) {
  globe.glass.visible = false;
  globe.carrier.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material === globe.overlay) o.visible = false;
  });
}
const hand = buildHand();
globe.carrier.add(hand.root);

// Post-processing
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.6, 0.55, 0.92);
composer.addPass(bloom);
const tilt = new ShaderPass(TiltShiftShader);
composer.addPass(tilt);
const storm = new ShaderPass(StormShader);
composer.addPass(storm);
composer.addPass(new OutputPass());

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
  const px = h * renderer.getPixelRatio();
  tilt.uniforms.uRes!.value.set(w * renderer.getPixelRatio(), px);
  storm.uniforms.uAspect!.value = w / h;
  globe.snow.setScale(px);
  setOuterSnowScale(landscape, px);
}
window.addEventListener('resize', resize);
resize();

// Interaction: hover shows the hand, press grips, moving shakes.
const pointer = new THREE.Vector2(0, -2);
const raycaster = new THREE.Raycaster();
const hitSphere = new THREE.Sphere(new THREE.Vector3(), GLOBE_R * 1.04);
const dragPlane = new THREE.Plane();
const grabPoint = new THREE.Vector3();
const dragPoint = new THREE.Vector3();
const target = REST.clone();
const vel = new THREE.Vector3();
const acc = new THREE.Vector3();
const accSmooth = new THREE.Vector3();
let hovering = false;
let grabbing = params.has('grab');
let hoverAmt = params.has('hover') || grabbing ? 1 : 0;
let gripAmt = grabbing ? 1 : 0;
let introT = params.has('skip') || grabbing || params.has('hover') ? 30 : 0;
let introSpeed = 1;
if (params.has('it')) {
  introT = Number(params.get('it'));
  introSpeed = 0;
}
let stirred = introT > 10;
const startDist = params.has('zoom') ? Number(params.get('zoom')) : 4.2;
let camDist = startDist;
let camDistTarget = startDist;

function setPointer(e: PointerEvent): void {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
}

function overGlobe(): boolean {
  raycaster.setFromCamera(pointer, camera);
  hitSphere.center.copy(globe.carrier.position);
  return raycaster.ray.intersectsSphere(hitSphere);
}

function planeHit(out: THREE.Vector3): boolean {
  raycaster.setFromCamera(pointer, camera);
  return raycaster.ray.intersectPlane(dragPlane, out) !== null;
}

const canvas = renderer.domElement;
canvas.style.touchAction = 'none';
canvas.addEventListener('pointermove', (e) => {
  setPointer(e);
  if (grabbing) {
    if (planeHit(dragPoint)) {
      const off = dragPoint.sub(grabPoint);
      if (off.length() > 1.5) off.setLength(1.5);
      target.copy(REST).add(new THREE.Vector3(0, 0.3, 0)).add(off);
      target.y = Math.max(target.y, REST.y + 0.05);
    }
  }
});
canvas.addEventListener('pointerdown', (e) => {
  setPointer(e);
  if (introT < 9) {
    introSpeed = 5;
    return;
  }
  if (overGlobe()) {
    grabbing = true;
    canvas.setPointerCapture(e.pointerId);
    const n = new THREE.Vector3();
    camera.getWorldDirection(n).negate();
    n.y = 0;
    n.normalize();
    dragPlane.setFromNormalAndCoplanarPoint(n, globe.carrier.position);
    planeHit(grabPoint);
    grabPoint.sub(globe.carrier.position).add(REST);
    target.copy(REST).add(new THREE.Vector3(0, 0.3, 0));
    hint?.classList.add('used');
  }
});
const release = (e: PointerEvent): void => {
  if (!grabbing) return;
  grabbing = false;
  if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  target.copy(REST);
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', () => {
  if (!grabbing) pointer.set(0, -2);
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    camDistTarget = clamp(camDistTarget * Math.exp(e.deltaY * 0.0012), 2.6, 9);
  },
  { passive: false },
);

if (grabbing) target.copy(REST).add(new THREE.Vector3(0.35, 0.3, 0));

// Loop
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3(0, 1.5, 0);
const invQ = new THREE.Quaternion();
const localAcc = new THREE.Vector3();
const down = new THREE.Vector3();
const proj = new THREE.Vector3();
let t = params.has('t') ? Number(params.get('t')) : 0;

function frame(): void {
  const dt = params.has('fixed') ? 1 / 60 : Math.min(clock.getDelta(), 1 / 30);
  t += dt;
  introT += dt * introSpeed;

  // The storm: full for 2.5 s, then it dies down over about 7 s.
  const stormLevel = 1 - smoothstep(2.5, 9.5, introT);
  storm.uniforms.uStorm!.value = stormLevel;
  storm.uniforms.uTime!.value = t;
  if (!stirred && stormLevel < 0.45) {
    stirred = true;
    globe.snow.stir(1.4);
  }
  const reveal = smoothstep(0.75, 0.3, stormLevel) * (1 - smoothstep(0.3, 0.0, stormLevel) * 0.85);
  globe.overlay.uniforms.uGlow!.value = reveal * 0.6;
  skip?.classList.toggle('gone', introT > 8);
  hint?.classList.toggle('show', introT > 10);

  // Camera: comes down out of the storm, then drifts gently.
  const intro = smoothstep(0, 9.5, introT);
  camDist = damp(camDist, camDistTarget, 4, dt);
  const aspectFix = camera.aspect < 1 ? 1 / camera.aspect ** 0.85 : 1;
  const dist = THREE.MathUtils.lerp(13, camDist, intro) * aspectFix;
  // Zoomed in, look at the town rather than above it.
  camTarget.y = THREE.MathUtils.lerp(0.95, 1.5, clamp((camDist - 2.6) / 1.6, 0, 1));
  const elev = THREE.MathUtils.lerp(0.42, 0.12, intro) + Math.sin(t * 0.13) * 0.02;
  const azim = Math.sin(t * 0.09) * 0.16 + (pointer.y > -1.5 && !grabbing ? pointer.x * 0.05 : 0);
  camera.position.set(Math.sin(azim) * Math.cos(elev) * dist, camTarget.y + Math.sin(elev) * dist, Math.cos(azim) * Math.cos(elev) * dist);
  camera.lookAt(camTarget);

  // Hand: shows when the pointer is over the globe, grips when pressed.
  hovering = introT > 9 && pointer.y > -1.5 && (grabbing || overGlobe());
  if (params.has('hover') || params.has('grab')) hovering = true;
  hoverAmt = damp(hoverAmt, hovering ? 1 : 0, hovering ? 5 : 2.5, dt);
  gripAmt = damp(gripAmt, grabbing ? 1 : 0, grabbing ? 9 : 5, dt);
  canvas.style.cursor = grabbing ? 'grabbing' : hovering ? 'grab' : 'default';
  hand.setOpacity(Math.min(1, hoverAmt * 1.2));
  hand.setGrip(gripAmt);
  const bob = Math.sin(t * 1.4) * 0.05 * (1 - gripAmt);
  hand.root.position.set(0, THREE.MathUtils.lerp(1.4, 1.2, gripAmt) + bob + (1 - hoverAmt) * 0.6, THREE.MathUtils.lerp(0.25, 0.12, gripAmt));
  hand.root.rotation.set(THREE.MathUtils.lerp(-0.12, 0.0, gripAmt), 0, Math.sin(t * 0.9) * 0.04 * (1 - gripAmt));
  hand.update(t);

  if (params.has('shake') && t < 2.5) {
    // Debug: shake by itself, to check the snow without a mouse.
    target.copy(REST).add(new THREE.Vector3(Math.sin(t * 14) * 0.6, 0.3 + Math.cos(t * 11) * 0.2, 0));
  } else if (params.has('shake')) target.copy(REST).add(new THREE.Vector3(0.2, 0.3, 0));
  // Globe on a spring towards its target; its acceleration drives the snow.
  const k = grabbing ? 220 : 70;
  const c = grabbing ? 20 : 7;
  acc.copy(target).sub(globe.carrier.position).multiplyScalar(k).addScaledVector(vel, -c);
  vel.addScaledVector(acc, dt);
  globe.carrier.position.addScaledVector(vel, dt);
  if (!grabbing && globe.carrier.position.y < REST.y) {
    globe.carrier.position.y = REST.y;
    if (vel.y < 0) vel.y *= -0.25;
  }
  accSmooth.lerp(acc, 0.5);
  const tiltZ = clamp(-vel.x * 0.1, -0.5, 0.5);
  const tiltX = clamp(vel.z * 0.1 - vel.y * 0.03, -0.4, 0.4);
  globe.carrier.rotation.z = damp(globe.carrier.rotation.z, tiltZ, 10, dt);
  globe.carrier.rotation.x = damp(globe.carrier.rotation.x, tiltX, 10, dt);
  invQ.copy(globe.carrier.quaternion).invert();
  localAcc.copy(accSmooth).applyQuaternion(invQ);
  down.set(0, -1, 0).applyQuaternion(invQ);
  globe.snow.update(dt, t, localAcc, down);
  globe.overlay.uniforms.uTime!.value = t;
  globe.overlay.uniforms.uShake!.value = clamp(accSmooth.length() * 0.02, 0, 1);
  globe.overlay.uniforms.uHover!.value = hoverAmt;
  globe.town.update(t, dt);

  landscape.update(t, dt, stormLevel);

  // Keep the sharp band of the tilt-shift on the globe.
  proj.copy(globe.carrier.position).add(new THREE.Vector3(0, -0.2, 0)).project(camera);
  tilt.uniforms.uFocus!.value = proj.y * 0.5 + 0.5;
  tilt.uniforms.uTime!.value = t;

  composer.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
