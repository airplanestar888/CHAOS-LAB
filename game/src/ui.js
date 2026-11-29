// CHAOS LAB — DOM interface: spawn panel, tools, gravity, HUD, challenges, toasts.
// Touch mode (body.touch) turns the spawn buttons into a palette: tap a part to
// select it, then tap the floor to drop it. Desktop keeps click-to-spawn.
import { SPAWN_TYPES } from './objects.js';
import { PRESETS } from './physics.js';

export class UI {
  constructor(hooks) {
    this.hooks = hooks; // { onSpawn(id), onSpawnSelect(id), onTool(t), onGravity(dir, mult), onPause(), onReset(), onDeleteSelected(), onChallenge(id), onRotate(dir), onSnapToggle(), onMute(), onClearWelds(), tool() }
    this.tool = 'grab';
    this.gravDir = 'down';
    this.gravMult = 1;
    this.selectedSpawn = 'crate';
    this.buildSpawn();
    this.buildTools();
    this.buildGravity();
    this.buildChallenges();
    this.buildTouchBar();
    this.buildSaveLoad();
    this.bindSim();
    this.bindKeys();
    this.setSelectedSpawn('crate');
    this.detectTouch();
  }

  // Saved-build slot (1–3); the select lives in the right panel.
  buildSlot() {
    const sel = this.$('buildSlot');
    return sel ? parseInt(sel.value, 10) || 1 : 1;
  }

  buildSaveLoad() {
    const on = (id, fn) => { const el = this.$(id); if (el) el.addEventListener('click', fn); };
    on('btnSaveBuild', () => this.hooks.onSaveBuild(this.buildSlot()));
    on('btnLoadBuild', () => this.hooks.onLoadBuild(this.buildSlot()));
    on('tbSave', () => this.hooks.onSaveBuild(this.buildSlot()));
    on('tbLoad', () => this.hooks.onLoadBuild(this.buildSlot()));
  }

  $(id) { return document.getElementById(id); }

  // Touch mode: coarse pointer (phone/tablet) or a real touch point. A HUD
  // toggle in the top bar can force it on or off at any time.
  detectTouch() {
    const coarse = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.setTouchMode(coarse);
  }

  setTouchMode(on) {
    document.body.classList.toggle('touch', on);
    const b = this.$('btnTouch');
    if (b) b.textContent = on ? 'Touch: On' : 'Touch: Off';
  }

  buildSpawn() {
    const grid = this.$('spawnGrid');
    for (const t of SPAWN_TYPES) {
      const b = document.createElement('button');
      b.className = 'spawn-btn';
      b.dataset.spawn = t.id;
      b.innerHTML = `<span class="sw${t.shape === 'sphere' ? ' round' : ''}" style="background:#${t.color.toString(16).padStart(6, '0')}"></span>${t.label}<span class="key">key ${t.key}</span>`;
      b.addEventListener('click', () => this.hooks.onSpawnSelect(t.id));
      grid.appendChild(b);
    }
  }

  // The palette selection (touch tap-to-spawn drops this type). Desktop also
  // highlights the last type spawned.
  setSelectedSpawn(id) {
    this.selectedSpawn = id;
    for (const x of document.querySelectorAll('#spawnGrid .spawn-btn')) {
      x.classList.toggle('active', x.dataset.spawn === id);
    }
  }

  setTool(tool) {
    this.tool = tool;
    for (const x of document.querySelectorAll('#toolSeg .tbtn')) x.classList.toggle('active', x.dataset.tool === tool);
    const tb = this.$('tbWeld');
    if (tb) tb.classList.toggle('active', tool === 'weld');
    this.hooks.onTool(tool);
  }

  buildTools() {
    for (const b of document.querySelectorAll('#toolSeg .tbtn')) {
      b.addEventListener('click', () => this.setTool(b.dataset.tool));
    }
  }

  applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return;
    this.gravDir = p.dir;
    this.gravMult = p.mult;
    const slider = this.$('gravSlider');
    slider.value = String(p.mult);
    this.$('gravVal').textContent = `${p.mult.toFixed(2)}×`;
    for (const x of document.querySelectorAll('#gdir .tbtn')) x.classList.toggle('active', x.dataset.dir === p.dir);
    this.hooks.onGravity(this.gravDir, this.gravMult);
    if (name === 'zero') this.toast('Zero gravity — everything floats. Grab and throw!');
    if (name === 'jupiter') this.toast('Jupiter gravity — 2.53× Earth. Heavy!');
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
      b.addEventListener('click', () => this.applyPreset(b.dataset.preset));
    }
  }

  buildChallenges() {
    const list = this.$('chalList');
    this.chalRows = {};
    for (const d of this.hooks.challengeDefs()) {
      const row = document.createElement('div');
      row.className = 'chal';
      row.innerHTML = `<span><b>${d.name}</b><span class="chal-check" style="display:none; color:#39d98a; font-weight:800"> ✓</span><br><span style="color:#9aa3ad;font-size:10px">${d.desc}</span></span>`;
      const btn = document.createElement('button');
      btn.textContent = 'Start';
      btn.addEventListener('click', () => this.hooks.onChallenge(d.id));
      row.appendChild(btn);
      list.appendChild(row);
      this.chalRows[d.id] = row;
    }
  }

  // Mark a challenge done in the list (green check next to its name).
  setChallengeDone(id) {
    const row = this.chalRows && this.chalRows[id];
    if (!row) return;
    const check = row.querySelector('.chal-check');
    if (check) check.style.display = '';
  }

  // On-screen buttons for everything the keyboard did, so a phone needs no
  // keyboard at all. They reuse the same hooks as the keys and the panels.
  buildTouchBar() {
    const on = (id, fn) => { const el = this.$(id); if (el) el.addEventListener('click', fn); };
    on('tbPause', () => this.hooks.onPause());
    on('tbReset', () => this.hooks.onReset());
    on('tbDelete', () => this.hooks.onDeleteSelected());
    on('tbWeld', () => this.setTool(this.tool === 'weld' ? 'grab' : 'weld'));
    on('tbRotate', () => this.hooks.onRotate(1));
    on('tbSnap', () => this.hooks.onSnapToggle());
    on('tbMute', () => this.hooks.onMute());
    on('tbEarth', () => this.applyPreset('earth'));
    on('tbMoon', () => this.applyPreset('moon'));
    on('tbZero', () => this.applyPreset('zero'));
    on('tbTools', () => this.$('right').classList.toggle('open'));
    on('btnTouch', () => this.setTouchMode(!document.body.classList.contains('touch')));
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
    const tb = this.$('tbPause');
    if (tb) tb.textContent = paused ? 'Resume' : 'Pause';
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

  // Progression readout: "3/6 done" + "Lv 2 · Engineer".
  setProgress(done, total, level, rank) {
    const d = this.$('stDone');
    if (d) d.textContent = `${done}/${total}`;
    const l = this.$('stLevel');
    if (l) l.textContent = `Lv ${level} · ${rank}`;
  }

  // Combo badge: visible only while the multiplier is above x1.
  setCombo(n) {
    const el = this.$('comboBadge');
    el.style.display = n > 1 ? '' : 'none';
    if (n > 1) el.textContent = `COMBO ×${n}`;
  }

  setSnap(on) {
    this.$('snapState').textContent = on ? 'Snap: ON (0.5 m)' : 'Snap: off';
    const tb = this.$('tbSnap');
    if (tb) tb.classList.toggle('active', on);
  }

  setMuted(m) {
    this.$('btnMute').textContent = m ? 'Sound: Off' : 'Sound: On';
    const tb = this.$('tbMute');
    if (tb) tb.textContent = m ? 'Sound: Off' : 'Sound: On';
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
