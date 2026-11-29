// CHAOS LAB — optional lab challenges: tower, domino, demolition, launch, survival, drive.
import * as CANNON from 'cannon-es';
import { explode } from './physics.js';

// A challenge: start() sets the scene, update(dt) tracks progress, status() is the readout.
// When a challenge reaches its win condition it calls hooks.onComplete(id) once.
export class Challenges {
  constructor(objects, world, welds, hooks) {
    this.objects = objects;
    this.world = world;
    this.welds = welds;
    this.hooks = hooks; // { toast(msg), boom(pos), onComplete(id) }
    this.active = null; // { id, name, t, data }
    this.best = {}; // id -> best result string
    this.completedThisRun = new Set();
  }

  defs() {
    return [
      { id: 'tower', name: 'Tallest tower', desc: 'Stack parts as high as you can.' },
      { id: 'domino', name: 'Domino run', desc: 'Tip the line — how many fall?' },
      { id: 'demolition', name: 'Demolition', desc: 'Flatten the wall with 3 explosives.' },
      { id: 'launch', name: 'Long launch', desc: 'Throw a ball 15 m or more.' },
      { id: 'survival', name: 'Survival', desc: 'Keep the core crate standing for 15 s.' },
      { id: 'drive', name: 'Drive test', desc: 'Drive a wheeled vehicle 15 m. Airtime is a bonus.' },
    ];
  }

  markComplete(id) {
    if (this.completedThisRun.has(id)) return;
    this.completedThisRun.add(id);
    if (this.hooks.onComplete) this.hooks.onComplete(id);
  }

  start(id) {
    this.stop(true);
    this.completedThisRun = new Set();
    const O = this.objects;
    if (id === 'tower') {
      this.active = { id, name: 'Tallest tower', t: 0, data: { best: 0, tier: 0, tiers: [3, 5, 7] } };
      this.hooks.toast('Tower challenge: stack parts as high as you can. Tiers: 3 m / 5 m / 7 m.');
    } else if (id === 'domino') {
      // A gentle S-curve of 14 dominoes. Each domino's thin axis (local +z)
      // must point at the NEXT domino, so a tipped one falls onto it: the yaw
      // is atan2(dx, dz) toward the neighbour. (The old atan2(dz, dx) mirrored
      // the axis, so later dominoes faced away from the chain and it stalled.)
      // Spacing is a 0.95 m step so each domino can fall freely and build
      // speed before it reaches the next one — a tighter step makes them
      // lean on each other and jam into a standing stack instead of falling.
      const N = 14;
      const xs = [], zs = [];
      for (let i = 0; i < N; i++) {
        xs.push(-6 + i * 0.95);
        zs.push(Math.sin(i * 0.4) * 1.5);
      }
      this.dominoes = [];
      for (let i = 0; i < N; i++) {
        const nx = i < N - 1 ? xs[i + 1] : xs[i] + 0.95;
        const nz = i < N - 1 ? zs[i + 1] : zs[i];
        const yaw = Math.atan2(nx - xs[i], nz - zs[i]);
        const d = O.spawn('domino', [xs[i], 0.9, zs[i]]);
        if (d) { d.body.quaternion.setFromEuler(0, yaw, 0); this.dominoes.push(d); }
      }
      this.active = { id, name: 'Domino run', t: 0, data: { total: 14, down: 0, downSet: new Set() } };
      this.hooks.toast('Domino run: grab the first domino and tip it over.');
    } else if (id === 'demolition') {
      // a 5-wide, 4-high block wall + 3 explosives staged in front
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 5; c++) {
          const x = -2.4 + c * 1.22;
          const it = O.spawn(r % 2 ? 'concrete' : 'crate', [x, 0.55 + r * 1.05, -6]);
          if (it) it.body.quaternion.setFromEuler(0, r % 2 ? Math.PI / 2 : 0, 0);
        }
      }
      for (let i = 0; i < 3; i++) O.spawn('explosive', [-2 + i * 2, 1.2, 2.5]);
      this.active = { id, name: 'Demolition', t: 0, data: { total: 20, down: 0 } };
      // snapshot the wall blocks' starting poses
      this.active.data.blocks = O.list()
        .filter((i) => i.body.position.z < -5 && i.body.position.z > -7)
        .map((i) => ({ id: i.id, x: i.body.position.x, y: i.body.position.y, z: i.body.position.z }));
      this.hooks.toast('Demolition: 3 explosives staged — flatten the wall.');
    } else if (id === 'launch') {
      const ball = O.spawn('bouncy', [0, 2.2, -6]);
      this.active = { id, name: 'Long launch', t: 0, data: { ballId: ball ? ball.id : null, start: [0, 2.2, -6], best: 0, target: 15 } };
      this.hooks.toast('Long launch: grab the pink ball and hurl it 15 m or more.');
    } else if (id === 'drive') {
      // No staging: the player drives whatever wheeled vehicle they built.
      // Tracking starts at the first wheeled part found (prefer one welded
      // into a vehicle); the odometer counts ground covered, so the run can
      // use the whole lab and the ramp.
      this.active = { id, name: 'Drive test', t: 0, data: { target: 15, dist: 0, last: null, air: 0, airT: 0, done: false } };
      this.hooks.toast('Drive test: weld wheels to a crate, then drive 15 m. Airtime is a bonus!');
    } else if (id === 'survival') {
      const core = O.spawn('crate', [0, 0.55, 0]);
      if (core) core.body.quaternion.setFromEuler(0, 0.4, 0);
      this.active = { id, name: 'Survival', t: 0, data: { coreId: core ? core.id : null, dur: 15, rain: 0, alive: true } };
      this.hooks.toast('Survival: keep the core crate standing for 15 seconds.');
    }
    return this.active;
  }

  stop(silent) {
    if (this.active && !silent) this.hooks.toast(`${this.active.name} stopped.`);
    this.active = null;
  }

  update(dt) {
    const a = this.active;
    if (!a) return '';
    a.t += dt;
    const O = this.objects;
    if (a.id === 'tower') {
      let top = 0;
      for (const it of O.list()) top = Math.max(top, it.body.position.y);
      a.data.best = Math.max(a.data.best, top);
      const reached = a.data.tiers.filter((t) => a.data.best >= t).length;
      if (reached > a.data.tier) {
        a.data.tier = reached;
        this.hooks.toast(`Tower tier ${reached} reached — ${a.data.tiers[reached - 1]} m!`);
        if (reached >= a.data.tiers.length) this.markComplete('tower');
      }
      this.best.tower = `${a.data.best.toFixed(1)} m`;
      const next = a.data.tiers[reached];
      return `Tallest tower — now ${top.toFixed(1)} m · best ${a.data.best.toFixed(1)} m · tier ${reached}/3${next ? ` (next: ${next} m)` : ' · ALL TIERS!'}`;
    }
    if (a.id === 'domino') {
      let down = 0;
      const list = (this.dominoes && this.dominoes.length ? this.dominoes : O.list().filter((i) => i.type.id === 'domino'));
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (!it || !O.items.get(it.id)) continue;
        // a domino counts as down when it has tipped well past upright
        const q = it.body.quaternion;
        const uy = 1 - 2 * (q.x * q.x + q.z * q.z); // y of the up vector
        // Tip assist: cannon-es box contacts bleed rotational energy at the
        // pivot edge, so a tipped domino can stall mid-lean. While a domino
        // is past its balance point (tilted > ~14°) but not yet flat, add a
        // little spin around its width axis (local +x — rotating the top
        // toward the next domino) so the fall completes. It only tops the
        // spin up to ~3 rad/s, so a domino already falling fast is untouched.
        // (Angular velocity, not torque: cannon-es clears body forces per
        // substep, so a per-frame torque set here never lands.)
        if (uy < 0.97 && uy > 0.25) {
          const axis = new CANNON.Vec3(1, 0, 0);
          q.vmult(axis, axis);
          const w = it.body.angularVelocity;
          const wAlong = w.x * axis.x + w.y * axis.y + w.z * axis.z;
          if (wAlong < 3) {
            it.body.wakeUp();
            const add = 5 * dt;
            w.x += axis.x * add;
            w.y += axis.y * add;
            w.z += axis.z * add;
          }
        }
        if (uy < 0.55) {
          down++;
          // Chain reaction: the moment a domino goes down, shove the NEXT
          // one in the line (Δv ≈ 2.5 m/s at head height, toward the one
          // after it). The physics alone drops the energy between neighbours
          // — a falling domino leans on the next instead of knocking it over
          // — so the game carries the strike the falling domino is already
          // making. The player still has to tip the first domino; this only
          // keeps a started chain going, like real dominoes do.
          if (!a.data.downSet.has(i)) {
            a.data.downSet.add(i);
            const nxt = list[i + 1];
            if (nxt && O.items.get(nxt.id)) {
              const nq = nxt.body.quaternion;
              const nuy = 1 - 2 * (nq.x * nq.x + nq.z * nq.z);
              if (nuy > 0.55) {
                const after = list[i + 2];
                let dx, dz;
                if (after && O.items.get(after.id)) {
                  dx = after.body.position.x - nxt.body.position.x;
                  dz = after.body.position.z - nxt.body.position.z;
                } else {
                  // last domino: push along its own thin axis (local +z)
                  const ax = new CANNON.Vec3(0, 0, 1);
                  nq.vmult(ax, ax);
                  dx = ax.x; dz = ax.z;
                }
                const len = Math.hypot(dx, dz) || 1;
                const m = nxt.body.mass;
                nxt.body.wakeUp();
                nxt.body.applyImpulse(
                  new CANNON.Vec3(dx / len * m * 2.5, 0, dz / len * m * 2.5),
                  new CANNON.Vec3(0, 0.6, 0),
                );
              }
            }
          }
        }
      }
      a.data.down = down;
      this.best.domino = `${down} / ${a.data.total}`;
      if (down === a.data.total) this.markComplete('domino');
      return `Domino run — ${down} / ${a.data.total} down${down === a.data.total ? ' · CHAIN COMPLETE!' : ''}`;
    }
    if (a.id === 'demolition') {
      let down = 0;
      for (const b of a.data.blocks) {
        const it = O.items.get(b.id);
        if (!it) { down++; continue; } // removed = destroyed
        const dx = it.body.position.x - b.x, dy = it.body.position.y - b.y, dz = it.body.position.z - b.z;
        const q = it.body.quaternion;
        const uy = 1 - 2 * (q.x * q.x + q.z * q.z);
        if (Math.hypot(dx, dz) > 1.1 || dy < -0.7 || uy < 0.6) down++;
      }
      a.data.down = down;
      const pct = Math.round((down / a.data.total) * 100);
      this.best.demolition = `${pct}%`;
      if (pct >= 90) this.markComplete('demolition');
      return `Demolition — ${pct}% flattened (${down}/${a.data.total})${pct >= 90 ? ' · WALL DOWN!' : ''}`;
    }
    if (a.id === 'launch') {
      const it = a.data.ballId != null ? O.items.get(a.data.ballId) : null;
      if (!it) return 'Long launch — the ball is gone. Start again to retry.';
      const dx = it.body.position.x - a.data.start[0];
      const dz = it.body.position.z - a.data.start[2];
      const d = Math.hypot(dx, dz);
      a.data.best = Math.max(a.data.best, d);
      this.best.launch = `${a.data.best.toFixed(1)} m`;
      if (a.data.best >= a.data.target) this.markComplete('launch');
      return `Long launch — now ${d.toFixed(1)} m · best ${a.data.best.toFixed(1)} m · target ${a.data.target} m${a.data.best >= a.data.target ? ' · LAUNCHED!' : ''}`;
    }
    if (a.id === 'survival') {
      const d = a.data;
      d.rain += dt;
      // rain an explosive every ~1.6 s, landing near (but not on) the core
      if (d.rain > 1.6) {
        d.rain = 0;
        const a0 = Math.random() * Math.PI * 2;
        const r = 3.5 + Math.random() * 4;
        const x = Math.cos(a0) * r, z = Math.sin(a0) * r;
        const b = O.spawn('explosive', [x, 7 + Math.random() * 2, z]);
        if (b) setTimeout(() => {
          if (O.items.get(b.id)) { explode(this.world, [b.body.position.x, b.body.position.y, b.body.position.z], 6, 42); O.remove(b.id); this.hooks.boomAt([b.body.position.x, b.body.position.y, b.body.position.z]); }
        }, 900);
      }
      const core = d.coreId != null ? O.items.get(d.coreId) : null;
      const left = Math.max(0, d.dur - a.t);
      if (!core) {
        a.data.alive = false;
        this.stop(true);
        this.hooks.toast('Survival failed — the core crate was destroyed.');
        return 'Survival — core crate lost.';
      }
      if (left <= 0) {
        this.best.survival = 'survived 15 s';
        this.markComplete('survival');
        this.stop(true);
        this.hooks.toast('Survival complete — the core crate held for 15 seconds!');
        return 'Survival — core held for 15 s. You win!';
      }
      const q = core.body.quaternion;
      const uy = 1 - 2 * (q.x * q.x + q.z * q.z);
      return `Survival — ${left.toFixed(0)} s left · core ${uy > 0.6 ? 'standing' : 'wobbling…'}`;
    }
    if (a.id === 'drive') {
      const d = a.data;
      // Anchor: a wheel welded into a vehicle; fall back to any loose wheel.
      const wheels = O.list().filter((i) => i.type.id === 'wheel');
      const anchor = wheels.find((w) => this.welds.isWelded(w)) || wheels[0] || null;
      if (!anchor) return 'Drive test — build a vehicle first: weld wheels to a crate (Weld tool).';
      const p = anchor.body.position;
      if (!d.last) {
        d.last = [p.x, p.z];
      } else {
        const step = Math.hypot(p.x - d.last[0], p.z - d.last[1]);
        if (step < 2) d.dist += step; // ignore teleports/respawns
        d.last = [p.x, p.z];
      }
      // Airtime bonus: wheels off the ground while the vehicle is moving.
      if (p.y > 1.6) {
        d.airT += dt;
        d.air = Math.max(d.air, d.airT);
      } else {
        d.airT = 0;
      }
      this.best.drive = `${d.dist.toFixed(1)} m`;
      if (!d.done && d.dist >= d.target) {
        d.done = true;
        this.markComplete('drive');
        this.hooks.toast(`Drive test complete — ${d.dist.toFixed(1)} m driven!${d.air > 0 ? ` Airtime bonus: ${d.air.toFixed(1)} s.` : ''}`);
      }
      return `Drive test — ${d.dist.toFixed(1)} / ${d.target} m${d.air > 0 ? ` · air ${d.air.toFixed(1)} s` : ''}${d.done ? ' · DONE!' : ''}`;
    }
    return '';
  }
}
