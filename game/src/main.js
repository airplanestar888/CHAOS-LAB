// CHAOS LAB — bootstrap + game loop: renderer, physics, input, HUD, explosions.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { createRenderer, createScene, resize, LAB } from './world.js';
import { createWorld, setGravity, explode, stepWorld, G_EARTH } from './physics.js';
import { ObjectManager, SPAWN_TYPES } from './objects.js';
import { Interact } from './interact.js';
import { UI } from './ui.js';
import { Challenges } from './challenges.js';
import { SoundFX } from './audio.js';
import { WeldManager } from './welds.js';
import { BuildStore } from './builds.js';
import { Progress } from './progress.js';

const sfx = new SoundFX();
const canvas = document.getElementById('scene');
const renderer = createRenderer(canvas);
const { scene, camera } = createScene();
const { world, mats, floorMat } = createWorld();
const objects = new ObjectManager(world, scene, mats);
const welds = new WeldManager(world, scene);
const builds = new BuildStore();
const progress = new Progress();
// deleting a part drops every weld that touched it
objects.onRemove = (item) => welds.removeFor(item);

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
let best = 0;
try { best = parseInt(localStorage.getItem('chaoslab.best') || '0', 10) || 0; } catch { best = 0; }
let gravDir = 'down';
let gravMult = 1;
const pendingBooms = new Set(); // item ids queued to detonate (chain reactions)
let chaosTimer = 0;
// juice state
let combo = 1, lastBoomAt = 0;
let timeScale = 1, slowmoT = 0;
let shake = 0;
let snapOn = false;
let weldPick = null; // first weld endpoint, while the player picks the second

function saveBest() {
  try { localStorage.setItem('chaoslab.best', String(best)); } catch { /* storage may be unavailable */ }
}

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
  const now = performance.now();
  combo = (now - lastBoomAt < 2000) ? combo + 1 : 1;
  lastBoomAt = now;
  const hit = explode(world, pos, radius, power);
  spawnBurst(pos, big);
  const pts = (25 + Math.min(hit, 12)) * combo;
  score += pts;
  if (score > best) { best = score; saveBest(); }
  popupAt(pos, `+${pts}${combo > 1 ? ' ×' + combo : ''}`);
  sfx.boom(big);
  shake = Math.min(0.55, shake + (big ? 0.3 : 0.15) + Math.min(hit, 12) * 0.008);
  // chain: nearby explosives go off a beat later; 2+ chained = a 3+ blast,
  // which earns a brief slow-motion beat
  let chained = 0;
  for (const it of objects.list()) {
    if (it.type.id !== 'explosive') continue;
    const d = Math.hypot(it.body.position.x - pos[0], it.body.position.y - pos[1], it.body.position.z - pos[2]);
    if (d < radius + 1.5) { detonate(it, 130 + Math.random() * 160); chained++; }
  }
  if (chained >= 2) { timeScale = 0.3; slowmoT = 0.4; }
  ui.setStats({ fps: lastFps, count: objects.count, grav: currentGravity(), score, best });
  ui.setCombo(combo);
}

// ---- floating score popups (pooled divs, reused; CSS animates them) ----
const POP_N = 8;
const popPool = [];
let popNext = 0;
(function initPopups() {
  const box = document.getElementById('popups');
  for (let i = 0; i < POP_N; i++) {
    const el = document.createElement('div');
    el.className = 'pop';
    box.appendChild(el);
    popPool.push(el);
  }
})();
const _proj = new THREE.Vector3();
function popupAt(pos, text) {
  _proj.set(pos[0], pos[1] + 0.6, pos[2]).project(camera);
  if (_proj.z > 1) return;
  const el = popPool[popNext];
  popNext = (popNext + 1) % POP_N;
  el.textContent = text;
  el.style.left = `${(_proj.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-_proj.y * 0.5 + 0.5) * window.innerHeight}px`;
  el.classList.remove('show');
  void el.offsetWidth; // restart the CSS transition
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 950);
}

// ---- weld selection highlight ----
function setWeldPick(item) {
  if (weldPick) {
    weldPick.mesh.material.emissive.setHex(weldPick._savedEmissive ?? 0x000000);
    weldPick.mesh.material.emissiveIntensity = weldPick._savedEmissiveIntensity ?? 0;
  }
  weldPick = item;
  if (item) {
    item._savedEmissive = item.mesh.material.emissive.getHex();
    item._savedEmissiveIntensity = item.mesh.material.emissiveIntensity;
    item.mesh.material.emissive.setHex(0x7a3c00);
    item.mesh.material.emissiveIntensity = 0.9;
  }
}

function armExplosive(item) {
  // hard impacts set it off
  item.body.addEventListener('collide', (e) => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v > 4.5) detonate(item);
  });
}

// Quiet exact spawn at a pose (used by save/load): all listeners attached,
// no toast, no click sound, no lastPicked side effect. Unknown types and
// the spawn cap return null.
function spawnPart(typeId, pos, quat) {
  const item = objects.spawn(typeId, pos);
  if (!item) return null;
  if (quat) item.body.quaternion.set(quat[0], quat[1], quat[2], quat[3]);
  item.body.velocity.set(0, 0, 0);
  item.body.angularVelocity.set(0, 0, 0);
  if (item.type.id === 'explosive') armExplosive(item);
  item.body.addEventListener('collide', (e) => {
    sfx.thud(Math.abs(e.contact.getImpactVelocityAlongNormal()));
  });
  return item;
}

function spawn(typeId, pos, quiet = false) {
  let x, z;
  if (pos) { x = pos[0]; z = pos[2]; }
  else {
    x = (Math.random() - 0.5) * 3;
    z = (Math.random() - 0.5) * 3;
    if (snapOn) { x = Math.round(x * 2) / 2; z = Math.round(z * 2) / 2; }
  }
  const y = pos ? pos[1] : 7.5;
  const item = spawnPart(typeId, [x, y, z]);
  if (!item) return null;
  interact.lastPicked = item.body;
  sfx.click();
  if (!quiet) ui.toast(`${item.type.label} dropped — drag it, throw it, stack it.`, 1400);
  return item;
}

// ---- save/load builds ----
function saveBuild(slot) {
  const res = builds.save(slot, objects, welds);
  if (!res) { ui.toast('Save failed — storage unavailable.'); return false; }
  ui.toast(`Build saved to slot ${slot} — ${res.parts} parts, ${res.welds} welds.`);
  return true;
}

function loadBuild(slot) {
  const data = builds.load(slot);
  if (!data || !data.parts.length) { ui.toast(`No saved build in slot ${slot}.`); return false; }
  challenges.stop(true);
  setWeldPick(null);
  objects.clear();
  const spawned = [];
  let skipped = 0;
  for (const p of data.parts) {
    const item = spawnPart(p.t, p.p, p.q);
    if (item) spawned.push(item);
    else { spawned.push(null); skipped++; }
  }
  let welded = 0;
  for (const [a, b] of data.welds || []) {
    const A = spawned[a], B = spawned[b];
    if (A && B && welds.weld(A, B)) welded++;
  }
  ui.setStats({ fps: lastFps, count: objects.count, grav: currentGravity(), score, best });
  ui.toast(`Build loaded from slot ${slot} — ${spawned.filter(Boolean).length} parts, ${welded} welds.${skipped ? ` ${skipped} part(s) skipped.` : ''}`);
  return true;
}

// Deterministic spawn at an exact spot (used by the automated test).
function spawnAt(typeId, x, y, z) {
  return spawn(typeId, [x, y, z]);
}

// ---- UI wiring ----
const challenges = new Challenges(objects, world, welds, {
  toast: (m) => ui.toast(m, 3200),
  boomAt: (p) => spawnBurst(p, true),
  onComplete: (id) => {
    const fresh = progress.mark(id);
    ui.setProgress(progress.count(), challenges.defs().length, progress.level(), progress.rank());
    ui.setChallengeDone(id);
    if (fresh) {
      sfx.weld();
      const d = challenges.defs().find((x) => x.id === id);
      ui.toast(`Challenge complete — ${d ? d.name : id}! Progress ${progress.count()}/${challenges.defs().length}.`, 3200);
    }
  },
});
const ui = new UI({
  onSpawn: spawn,
  onSpawnSelect: (id) => {
    ui.setSelectedSpawn(id);
    if (document.body.classList.contains('touch')) {
      const t = SPAWN_TYPES.find((s) => s.id === id);
      ui.toast(`${t ? t.label : id} selected — tap the floor to drop it.`, 1600);
      sfx.click();
    } else {
      spawn(id);
    }
  },
  onDeleteSelected: () => {
    const item = interact.deleteSelected();
    if (item) ui.toast(`${item.type.label} deleted.`);
    else ui.toast('Nothing selected — tap a part first, then Delete.');
  },
  onTool: () => {},
  onGravity: (dir, mult) => { gravDir = dir; gravMult = mult; setGravity(world, dir, mult); },
  onPause: () => { paused = !paused; ui.setPaused(paused); },
  onReset: () => {
    objects.clear();
    challenges.stop(true);
    score = 0;
    combo = 1;
    timeScale = 1; slowmoT = 0; shake = 0;
    setWeldPick(null);
    gravDir = 'down'; gravMult = 1;
    setGravity(world, 'down', 1);
    document.getElementById('gravSlider').value = '1';
    document.getElementById('gravVal').textContent = '1.00×';
    for (const x of document.querySelectorAll('#gdir .tbtn')) x.classList.toggle('active', x.dataset.dir === 'down');
    ui.setPaused(false); paused = false;
    ui.setChallengeStatus('');
    ui.setCombo(1);
    ui.setStats({ fps: lastFps, count: objects.count, grav: currentGravity(), score, best });
    ui.toast('Lab reset — clean floor, Earth gravity.');
  },
  onChallenge: (id) => challenges.start(id),
  onSaveBuild: (slot) => saveBuild(slot),
  onLoadBuild: (slot) => loadBuild(slot),
  onDeleteKey: () => {
    const hit = interact.pick();
    if (hit) {
      const item = objects.list().find((i) => i.mesh === hit.object);
      if (item) objects.remove(item.id);
    }
  },
  onRotate: (dir) => {
    if (interact.rotateSelected(dir)) sfx.click();
  },
  onSnapToggle: () => {
    snapOn = !snapOn;
    ui.setSnap(snapOn);
    ui.toast(snapOn ? 'Grid snap ON — spawns land on the 0.5 m grid.' : 'Grid snap off.');
  },
  onMute: () => {
    sfx.setMuted(!sfx.muted);
    ui.setMuted(sfx.muted);
  },
  onClearWelds: () => {
    const n = welds.count;
    welds.clear();
    setWeldPick(null);
    ui.toast(n ? `${n} weld${n > 1 ? 's' : ''} removed.` : 'No welds to clear.');
  },
  challengeDefs: () => challenges.defs(),
  tool: () => ui.tool,
});

const interact = new Interact(canvas, camera, objects, world, {
  tool: () => ui.tool,
  onBoom: (p) => doBoom([p.x, Math.max(0.3, p.y), p.z], 6, 48, true),
  onTapSpawn: (p) => {
    // tap-to-spawn (touch mode): drop the selected part where the finger
    // landed, clamped inside the lab, snapped when snap is on
    let x = THREE.MathUtils.clamp(p.x, -13, 13);
    let z = THREE.MathUtils.clamp(p.z, -13, 13);
    if (snapOn) { x = Math.round(x * 2) / 2; z = Math.round(z * 2) / 2; }
    spawn(ui.selectedSpawn || 'crate', [x, 1.2, z], true);
  },
  onDelete: () => {},
  onWeld: (item, altKey) => {
    if (altKey) {
      const n = welds.removeFor(item);
      ui.toast(n ? `Unwelded ${item.type.label} (${n} weld${n > 1 ? 's' : ''} removed).` : `${item.type.label} has no welds.`);
      return;
    }
    if (!weldPick) {
      setWeldPick(item);
      ui.toast(`Weld: ${item.type.label} picked — click a second part to join them.`);
      return;
    }
    if (weldPick === item) { setWeldPick(null); ui.toast('Weld cancelled.'); return; }
    const first = weldPick;
    setWeldPick(null);
    const w = welds.weld(first, item);
    if (w) {
      sfx.weld();
      ui.toast(w.hinge
        ? `Wheel welded — it drives! Weld ${first.type.label} + ${item.type.label}.`
        : `Welded ${first.type.label} + ${item.type.label} — one solid structure.`);
    } else if (welds.find(first, item)) {
      ui.toast('Those two are already welded.');
    } else {
      ui.toast(`Weld cap reached (${welds.count} welds). Clear some first.`);
    }
  },
  onWeldEmpty: () => {
    if (weldPick) { setWeldPick(null); ui.toast('Weld cancelled.'); }
  },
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
// first gesture unlocks audio (headless: ensure() just no-ops if it stays suspended)
window.addEventListener('pointerdown', () => sfx.unlock());
window.addEventListener('keydown', () => sfx.unlock());

const _thrustDir = new THREE.Vector3();
let lastFps = 60, frames = 0, fpsT = 0, last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  frames++; fpsT += dt;
  if (fpsT >= 0.5) { lastFps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }

  // slow-motion beat decays on real time, then the sim eases back to 1×
  if (slowmoT > 0) { slowmoT -= dt; if (slowmoT <= 0) timeScale = 1; }
  const simDt = dt * timeScale;

  if (!paused) {
    interact.update();
    // motors push along their local +Z (nozzle at the back, -Z).
    // NOTE: a per-frame impulse, not applyForce: cannon-es clears body forces
    // after every solver substep, so a once-per-frame force only drives the
    // first substep and the thrust would be frame-rate dependent. An impulse
    // of F*dt is exact at any frame rate.
    for (const it of objects.list()) {
      if (it.type.id !== 'motor') continue;
      _thrustDir.set(0, 0, 1).applyQuaternion(it.body.quaternion);
      const j = it.body.mass * 14 * simDt;
      it.body.wakeUp();
      it.body.applyImpulse(new CANNON.Vec3(_thrustDir.x * j, _thrustDir.y * j, _thrustDir.z * j), new CANNON.Vec3(0, 0, 0));
    }
    stepWorld(world, simDt);
    objects.sync();
    welds.sync();
    // chaos points: fast-moving bodies earn a trickle
    chaosTimer += simDt;
    if (chaosTimer > 0.5) {
      chaosTimer = 0;
      let fast = 0;
      for (const it of objects.list()) if (it.body.velocity.length() > 7) fast++;
      score += fast;
      if (score > best) { best = score; saveBest(); }
    }
    // combo window: 2 s without a blast resets the multiplier
    if (combo > 1 && performance.now() - lastBoomAt > 2000) { combo = 1; ui.setCombo(1); }
    const status = challenges.update(simDt);
    ui.setChallengeStatus(status);
  }
  updateBursts(simDt);
  ui.setStats({ fps: lastFps, count: objects.count, grav: currentGravity(), score, best });
  // screen shake: re-aim from the orbit base, then jitter, then decay
  if (shake > 0.001) {
    interact.applyCamera();
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
    camera.position.z += (Math.random() - 0.5) * shake;
    camera.lookAt(interact.target);
    shake *= Math.exp(-5 * dt);
  }
  renderer.render(scene, camera);
}
ui.setStats({ fps: 60, count: objects.count, grav: G_EARTH, score: 0, best });
ui.setSnap(false);
// Restore progression: show saved completions + level in the HUD.
ui.setProgress(progress.count(), challenges.defs().length, progress.level(), progress.rank());
for (const id of progress.done) ui.setChallengeDone(id);
requestAnimationFrame(loop);

// Debug/test handle: deterministic spawns, welds and live state for the
// automated Playwright test. Harmless in normal play.
window.__chaos = {
  objects, welds, sfx, ui, interact, challenges, progress, builds,
  spawnAt, spawnPart, saveBuild, loadBuild,
  touchMode: () => document.body.classList.contains('touch'),
  setTouchMode: (on) => ui.setTouchMode(on),
  selectedSpawn: () => ui.selectedSpawn,
  weldByIds: (a, b) => welds.weld(objects.items.get(a), objects.items.get(b)),
  detonateById: (id) => { const it = objects.items.get(id); if (it) detonate(it); },
  progressState: () => ({ done: [...progress.done], count: progress.count(), level: progress.level(), rank: progress.rank() }),
  state: () => ({
    score, best, combo, timeScale, shake, snapOn,
    welds: welds.count, objects: objects.count,
    muted: sfx.muted, audioReady: !!sfx.ctx,
  }),
  itemPos: (id) => {
    const it = objects.items.get(id);
    return it ? [it.body.position.x, it.body.position.y, it.body.position.z] : null;
  },
  // Project a world point to screen pixels (for the automated test to aim
  // the mouse at a specific part).
  screenPos: (x, y, z) => {
    _proj.set(x, y, z).project(camera);
    return [(_proj.x * 0.5 + 0.5) * window.innerWidth, (-_proj.y * 0.5 + 0.5) * window.innerHeight];
  },
};
