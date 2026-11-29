// CHAOS LAB — optional lab challenges: tower, domino, demolition, launch, survival.
import { explode } from './physics.js';

// A challenge: start() sets the scene, update(dt) tracks progress, status() is the readout.
export class Challenges {
  constructor(objects, world, hooks) {
    this.objects = objects;
    this.world = world;
    this.hooks = hooks; // { toast(msg), boom(pos) }
    this.active = null; // { id, name, t, data }
    this.best = {}; // id -> best result string
  }

  defs() {
    return [
      { id: 'tower', name: 'Tallest tower', desc: 'Stack parts as high as you can.' },
      { id: 'domino', name: 'Domino run', desc: 'Tip the line — how many fall?' },
      { id: 'demolition', name: 'Demolition', desc: 'Flatten the wall with 3 explosives.' },
      { id: 'launch', name: 'Long launch', desc: 'Throw a ball as far as it goes.' },
      { id: 'survival', name: 'Survival', desc: 'Keep the core crate standing for 15 s.' },
    ];
  }

  start(id) {
    this.stop(true);
    const O = this.objects;
    if (id === 'tower') {
      this.active = { id, name: 'Tallest tower', t: 0, data: { best: 0, tier: 0, tiers: [3, 5, 7] } };
      this.hooks.toast('Tower challenge: stack parts as high as you can. Tiers: 3 m / 5 m / 7 m.');
    } else if (id === 'domino') {
      // a gentle S-curve of 14 dominoes, 0.9 m apart
      for (let i = 0; i < 14; i++) {
        const x = -6 + i * 0.95;
        const z = Math.sin(i * 0.55) * 2.2;
        const yaw = Math.atan2(Math.cos(i * 0.55) * 2.2 * 0.55, 0.95);
        const d = O.spawn('domino', [x, 0.9, z]);
        if (d) d.body.quaternion.setFromEuler(0, yaw, 0);
      }
      this.active = { id, name: 'Domino run', t: 0, data: { total: 14, down: 0 } };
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
      this.active = { id, name: 'Long launch', t: 0, data: { ballId: ball ? ball.id : null, start: [0, 2.2, -6], best: 0 } };
      this.hooks.toast('Long launch: grab the pink ball and hurl it as far as you can.');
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
      }
      this.best.tower = `${a.data.best.toFixed(1)} m`;
      const next = a.data.tiers[reached];
      return `Tallest tower — now ${top.toFixed(1)} m · best ${a.data.best.toFixed(1)} m · tier ${reached}/3${next ? ` (next: ${next} m)` : ' · ALL TIERS!'}`;
    }
    if (a.id === 'domino') {
      let down = 0;
      for (const it of O.list()) {
        if (it.type.id !== 'domino') continue;
        // a domino counts as down when it has tipped well past upright
        const q = it.body.quaternion;
        const uy = 1 - 2 * (q.x * q.x + q.z * q.z); // y of the up vector
        if (uy < 0.55) down++;
      }
      a.data.down = down;
      this.best.domino = `${down} / ${a.data.total}`;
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
      return `Long launch — now ${d.toFixed(1)} m · best ${a.data.best.toFixed(1)} m`;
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
        this.stop(true);
        this.hooks.toast('Survival complete — the core crate held for 15 seconds!');
        return 'Survival — core held for 15 s. You win!';
      }
      const q = core.body.quaternion;
      const uy = 1 - 2 * (q.x * q.x + q.z * q.z);
      return `Survival — ${left.toFixed(0)} s left · core ${uy > 0.6 ? 'standing' : 'wobbling…'}`;
    }
    return '';
  }
}
