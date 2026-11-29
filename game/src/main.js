// CHAOS LAB — bootstrap + game loop: renderer, physics, input, HUD, explosions.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { createRenderer, createScene, resize, LAB } from './world.js';
import { createWorld, setGravity, explode, stepWorld, G_EARTH } from './physics.js';
import { ObjectManager, SPAWN_TYPES } from './objects.js';
import { Interact } from './interact.js';
import { UI } from './ui.js';
import { Challenges } from './challenges.js';

const canvas = document.getElementById('scene');
const renderer = createRenderer(canvas);
const { scene, camera } = createScene();
const { world, mats, floorMat } = createWorld();
const objects = new ObjectManager(world, scene, mats);

// ---- static lab colliders (match the visible room) ----
function addStaticBox(sx, sy, sz, x, y, z, rotX = 0, rotY = 0) {
  const body = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)) });
  body.position.set(x, y, z);
  body.quaternion.setFromEuler(rotX, rotY, 0);
  world.addBody(body);
  return body;
}
addStaticBox(LAB.half * 2, 0.4, LAB.half * 2, 0, -0.2, 0);           // floor
addStaticBox(LAB.half * 2, LAB.wallH, 0.5, 0, LAB.wallH / 2, -LAB.half); // back wall
addStaticBox(0.5, LAB.wallH, LAB.half * 2, -LAB.half, LAB.wallH / 2, 0); // left wall
addStaticBox(0.5, LAB.wallH, LAB.half * 2, LAB.half, LAB.wallH / 2, 0);  // right wall
addStaticBox(6, 0.5, 4, -8.5, 1.0, -8.5);                              // test platform
addStaticBox(3.2, 0.3, 4.4, -8.5, 0.55, -5.4, -0.42);                 // platform ramp

// ---- explosion visuals: particle burst + flash light + shock ring ----
const MAX_BURSTS = 6;
const BURST_N = 140;
const burstGeo = new THREE.BufferGeometry();
const burstPos = new Float32Array(MAX_BURSTS * BURST_N * 3);
// park every particle far below the floor until its burst fires
for (let i = 0; i < burstPos.length; i += 3) { burstPos[i + 1] = -100; }
burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
const burstMat = new THREE.PointsMaterial({ color: 0xffb347, size: 0.22, transparent: true, opacity: 0.95, depthWrite: false });
const burstPoints = new THREE.Points(burstGeo, burstMat);
burstPoints.frustumCulled = false;
scene.add(burstPoints);
const flash = new THREE.PointLight(0xffa040, 0, 26, 1.6);
scene.add(flash);
const ringGeo = new THREE.RingGeometry(0.85, 1, 40);
const ringMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
const ring = new THREE.Mesh(ringGeo, ringMat);
ring.rotation.x = -Math.PI / 2;
scene.add(ring);
const bursts = []; // { slot, pos, vel[], life, n }
let nextSlot = 0;

function spawnBurst(pos, big) {
  const slot = nextSlot;
  nextSlot = (nextSlot + 1) % MAX_BURSTS;
  const n = big ? BURST_N : 90;
  const vel = [];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.35) * Math.PI;
    const s = (big ? 13 : 9) * (0.4 + Math.random() * 0.8);
    vel.push(new THREE.Vector3(Math.cos(a) * Math.cos(e) * s, Math.abs(Math.sin(e)) * s + 3, Math.sin(a) * Math.cos(e) * s));
    const idx = (slot * BURST_N + i) * 3;
    burstPos[idx] = pos[0]; burstPos[idx + 1] = pos[1]; burstPos[idx + 2] = pos[2];
  }
  // clear the rest of this slot
  for (let i = n; i < BURST_N; i++) burstPos[(slot * BURST_N + i) * 3 + 1] = -100;
  // drop any older burst that held this slot
  for (let i = bursts.length - 1; i >= 0; i--) if (bursts[i].slot === slot) bursts.splice(i, 1);
  bursts.push({ slot, vel, life: 0.9, n });
  flash.position.set(pos[0], pos[1] + 0.5, pos[2]);
  flash.intensity = big ? 260 : 160;
  ring.position.set(pos[0], 0.06, pos[2]);
  ring.scale.setScalar(0.5);
  ringMat.opacity = 0.85;
}

function updateBursts(dt) {
  for (const b of bursts) {
    b.life -= dt;
    for (let i = 0; i < b.n; i++) {
      const v = b.vel[i];
      v.y -= 12 * dt;
      const idx = (b.slot * BURST_N + i) * 3;
      burstPos[idx] += v.x * dt;
      burstPos[idx + 1] += v.y * dt;
      burstPos[idx + 2] += v.z * dt;
      if (burstPos[idx + 1] < 0.05) { burstPos[idx + 1] = 0.05; v.y *= -0.4; }
    }
  }
  burstGeo.attributes.position.needsUpdate = true;
  burstMat.opacity = bursts.length ? 0.95 : 0;
  flash.intensity = Math.max(0, flash.intensity - dt * 700);
  if (ringMat.opacity > 0) {
    ring.scale.setScalar(ring.scale.x + dt * 22);
    ringMat.opacity = Math.max(0, ringMat.opacity - dt * 1.6);
  }
  for (let i = bursts.length - 1; i >= 0; i--) {
    if (bursts[i].life <= 0) {
      const s = bursts[i].slot;
      for (let j = 0; j < BURST_N; j++) burstPos[(s * BURST_N + j) * 3 + 1] = -100;
      bursts.splice(i, 1);
    }
  }
}

// ---- game state ----
let paused = false;
let score = 0;
let gravDir = 'down';
let gravMult = 1;
const pendingBooms = new Set(); // item ids queued to detonate (chain reactions)
let chaosTimer = 0;

function currentGravity() {
  const d = { down: [0, -1, 0], up: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0], fwd: [0, 0, -1], back: [0, 0, 1] }[gravDir];
  return Math.abs(d[1]) * G_EARTH * gravMult + (d[1] === 0 ? G_EARTH * gravMult : 0);
}

function detonate(item, delay = 0) {
  if (!item || pendingBooms.has(item.id)) return;
  pendingBooms.add(item.id);
  setTimeout(() => {
    pendingBooms.delete(item.id);
    const it = objects.items.get(item.id);
    if (!it) return;
    const p = [it.body.position.x, it.body.position.y, it.body.position.z];
    objects.remove(it.id);
    doBoom(p, 7, 55, true);
  }, delay);
}

function doBoom(pos, radius, power, big) {
  const hit = explode(world, pos, radius, power);
  spawnBurst(pos, big);
  score += 25 + Math.min(hit, 12);
  // chain: nearby explosives go off a beat later
  for (const it of objects.list()) {
    if (it.type.id !== 'explosive') continue;
    const d = Math.hypot(it.body.position.x - pos[0], it.body.position.y - pos[1], it.body.position.z - pos[2]);
    if (d < radius + 1.5) detonate(it, 130 + Math.random() * 160);
  }
  ui.setStats({ fps: lastFps, count: objects.count, grav: currentGravity(), score });
}

function armExplosive(item) {
  // hard impacts set it off
  item.body.addEventListener('collide', (e) => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v > 4.5) detonate(item);
  });
}

function spawn(typeId) {
  const x = (Math.random() - 0.5) * 3, z = (Math.random() - 0.5) * 3;
  const item = objects.spawn(typeId, [x, 7.5, z]);
  if (!item) return;
  if (item.type.id === 'explosive') armExplosive(item);
  ui.toast(`${item.type.label} dropped — drag it, throw it, stack it.`, 1400);
}

// ---- UI wiring ----
const challenges = new Challenges(objects, world, {
  toast: (m) => ui.toast(m, 3200),
  boomAt: (p) => spawnBurst(p, true),
});
const ui = new UI({
  onSpawn: spawn,
  onTool: () => {},
  onGravity: (dir, mult) => { gravDir = dir; gravMult = mult; setGravity(world, dir, mult); },
  onPause: () => { paused = !paused; ui.setPaused(paused); },
  onReset: () => {
    objects.clear();
    challenges.stop(true);
    score = 0;
    gravDir = 'down'; gravMult = 1;
    setGravity(world, 'down', 1);
    document.getElementById('gravSlider').value = '1';
    document.getElementById('gravVal').textContent = '1.00×';
    for (const x of document.querySelectorAll('#gdir .tbtn')) x.classList.toggle('active', x.dataset.dir === 'down');
    ui.setPaused(false); paused = false;
    ui.setChallengeStatus('');
    ui.toast('Lab reset — clean floor, Earth gravity.');
  },
  onChallenge: (id) => challenges.start(id),
  onDeleteKey: () => {
    const hit = interact.pick();
    if (hit) {
      const item = objects.list().find((i) => i.mesh === hit.object);
      if (item) objects.remove(item.id);
    }
  },
  onToolCycle: () => {},
  challengeDefs: () => challenges.defs(),
  tool: () => ui.tool,
});

const interact = new Interact(canvas, camera, objects, world, {
  tool: () => ui.tool,
  onBoom: (p) => doBoom([p.x, Math.max(0.3, p.y), p.z], 6, 48, true),
  onDelete: () => {},
});

// ---- starter scene: a small welcome stack + one explosive, so the lab is alive ----
(function seed() {
  const s = (id, x, y, z, ry = 0) => { const it = objects.spawn(id, [x, y, z]); if (it) { it.body.quaternion.setFromEuler(0, ry, 0); if (id === 'explosive') armExplosive(it); } };
  s('crate', -1.2, 0.55, -2, 0.2);
  s('crate', -1.2, 1.6, -2, 0.5);
  s('metal', 0.1, 0.35, -2.2, 0);
  s('concrete', 1.4, 0.55, -2.4, 0.1);
  s('bouncy', 2.6, 0.6, -1.2);
  s('barrel', -2.6, 0.6, -0.6, 0.4);
  s('explosive', 2.8, 0.6, 0.8, 0);
  s('sphere', -0.4, 0.6, 0.6);
})();

// ---- main loop ----
resize(renderer, camera);
window.addEventListener('resize', () => resize(renderer, camera));

let lastFps = 60, frames = 0, fpsT = 0, last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  frames++; fpsT += dt;
  if (fpsT >= 0.5) { lastFps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }

  if (!paused) {
    interact.update();
    stepWorld(world, dt);
    objects.sync();
    // chaos points: fast-moving bodies earn a trickle
    chaosTimer += dt;
    if (chaosTimer > 0.5) {
      chaosTimer = 0;
      let fast = 0;
      for (const it of objects.list()) if (it.body.velocity.length() > 7) fast++;
      score += fast;
    }
    const status = challenges.update(dt);
    ui.setChallengeStatus(status);
  }
  updateBursts(dt);
  ui.setStats({ fps: lastFps, count: objects.count, grav: currentGravity(), score });
  renderer.render(scene, camera);
}
ui.setStats({ fps: 60, count: objects.count, grav: G_EARTH, score: 0 });
requestAnimationFrame(loop);
