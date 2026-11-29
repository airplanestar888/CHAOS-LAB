// CHAOS LAB — DOM interface: spawn panel, tools, gravity, HUD, challenges, toasts.
import { SPAWN_TYPES } from './objects.js';
import { PRESETS } from './physics.js';

export class UI {
  constructor(hooks) {
    this.hooks = hooks; // { onSpawn(id), onTool(t), onGravity(dir, mult), onPause(), onReset(), onChallenge(id), onRotate(dir), onSnapToggle(), onMute(), onClearWelds(), tool() }
    this.tool = 'grab';
    this.gravDir = 'down';
    this.gravMult = 1;
    this.buildSpawn();
    this.buildTools();
    this.buildGravity();
    this.buildChallenges();
    this.bindSim();
    this.bindKeys();
  }

  $(id) { return document.getElementById(id); }

  buildSpawn() {
    const grid = this.$('spawnGrid');
    for (const t of SPAWN_TYPES) {
      const b = document.createElement('button');
      b.className = 'spawn-btn';
      b.dataset.spawn = t.id;
      b.innerHTML = `<span class="sw${t.shape === 'sphere' ? ' round' : ''}" style="background:#${t.color.toString(16).padStart(6, '0')}"></span>${t.label}<span class="key">key ${t.key}</span>`;
      b.addEventListener('click', () => this.hooks.onSpawn(t.id));
      grid.appendChild(b);
    }
  }

  buildTools() {
    for (const b of document.querySelectorAll('#toolSeg .tbtn')) {
      b.addEventListener('click', () => {
        this.tool = b.dataset.tool;
        for (const x of document.querySelectorAll('#toolSeg .tbtn')) x.classList.toggle('active', x === b);
        this.hooks.onTool(this.tool);
      });
    }
  }

  buildGravity() {
    const slider = this.$('gravSlider');
    const val = this.$('gravVal');
    const apply = () => {
      this.gravMult = parseFloat(slider.value);
      val.textContent = `${this.gravMult.toFixed(2)}×`;
      this.hooks.onGravity(this.gravDir, this.gravMult);
    };
    slider.addEventListener('input', apply);
    for (const b of document.querySelectorAll('#gdir .tbtn')) {
      b.addEventListener('click', () => {
        this.gravDir = b.dataset.dir;
        for (const x of document.querySelectorAll('#gdir .tbtn')) x.classList.toggle('active', x === b);
        this.hooks.onGravity(this.gravDir, this.gravMult);
      });
    }
    document.querySelector('#gdir .tbtn[data-dir="down"]').classList.add('active');
    for (const b of document.querySelectorAll('[data-preset]')) {
      b.addEventListener('click', () => {
        const p = PRESETS[b.dataset.preset];
        this.gravDir = p.dir;
        this.gravMult = p.mult;
        slider.value = String(p.mult);
        val.textContent = `${p.mult.toFixed(2)}×`;
        for (const x of document.querySelectorAll('#gdir .tbtn')) x.classList.toggle('active', x.dataset.dir === p.dir);
        this.hooks.onGravity(this.gravDir, this.gravMult);
        if (b.dataset.preset === 'zero') this.toast('Zero gravity — everything floats. Grab and throw!');
        if (b.dataset.preset === 'jupiter') this.toast('Jupiter gravity — 2.53× Earth. Heavy!');
      });
    }
  }

  buildChallenges() {
    const list = this.$('chalList');
    for (const d of this.hooks.challengeDefs()) {
      const row = document.createElement('div');
      row.className = 'chal';
      row.innerHTML = `<span><b>${d.name}</b><br><span style="color:#9aa3ad;font-size:10px">${d.desc}</span></span>`;
      const btn = document.createElement('button');
      btn.textContent = 'Start';
      btn.addEventListener('click', () => this.hooks.onChallenge(d.id));
      row.appendChild(btn);
      list.appendChild(row);
    }
  }

  bindSim() {
    this.$('btnPause').addEventListener('click', () => this.hooks.onPause());
    this.$('btnReset').addEventListener('click', () => this.hooks.onReset());
    this.$('btnMute').addEventListener('click', () => this.hooks.onMute());
    this.$('btnUnweld').addEventListener('click', () => this.hooks.onClearWelds());
  }

  bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const t = SPAWN_TYPES.find((s) => s.key && s.key.toLowerCase() === e.key.toLowerCase());
      if (t) { this.hooks.onSpawn(t.id); return; }
      if (e.code === 'Space') { e.preventDefault(); this.hooks.onPause(); }
      else if (e.key === 'r' || e.key === 'R') this.hooks.onReset();
      else if (e.key === 'Delete' || e.key === 'Backspace') this.hooks.onDeleteKey();
      else if (e.key === 'q' || e.key === 'Q') this.hooks.onRotate(1);
      else if (e.key === 'e' || e.key === 'E') this.hooks.onRotate(-1);
      else if (e.key === 'g' || e.key === 'G') this.hooks.onSnapToggle();
    });
  }

  setPaused(paused) {
    this.$('btnPause').textContent = paused ? 'Resume' : 'Pause';
    const st = this.$('physState');
    st.textContent = paused ? 'PAUSED' : 'RUNNING';
    st.classList.toggle('paused', paused);
  }

  setStats({ fps, count, grav, score, best }) {
    this.$('stFps').textContent = fps;
    this.$('stObj').textContent = count;
    this.$('stGrav').textContent = grav.toFixed(1);
    this.$('stScore').textContent = score;
    if (best != null) this.$('stBest').textContent = best;
  }

  // Combo badge: visible only while the multiplier is above x1.
  setCombo(n) {
    const el = this.$('comboBadge');
    el.style.display = n > 1 ? '' : 'none';
    if (n > 1) el.textContent = `COMBO ×${n}`;
  }

  setSnap(on) {
    this.$('snapState').textContent = on ? 'Snap: ON (0.5 m)' : 'Snap: off';
  }

  setMuted(m) {
    this.$('btnMute').textContent = m ? 'Sound: Off' : 'Sound: On';
  }

  setChallengeStatus(text) { this.$('chalStatus').textContent = text || ''; }

  toast(msg, ms = 2600) {
    const el = this.$('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => el.classList.remove('show'), ms);
  }
}
