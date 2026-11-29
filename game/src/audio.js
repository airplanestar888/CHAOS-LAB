// CHAOS LAB — synthesized sound effects (Web Audio, zero audio files, zero network).
// Every sound is generated from oscillators and a shared noise buffer. The
// AudioContext is created lazily and never throws: in headless Chrome (no user
// gesture) it may stay suspended, in which case every call is a silent no-op.
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.lastThud = 0;
  }

  // Create/resume the context. Safe to call on every gesture; idempotent.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  unlock() { this.ensure(); }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  // One-shot filtered noise burst.
  _noise(dur, filterType, freq, peak, when = 0) {
    const t0 = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // One-shot sine with a falling pitch.
  _sweep(f0, f1, dur, peak, when = 0) {
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  // Collision thud. Volume scales with impact velocity; globally throttled
  // so a pile settling does not become a drum roll.
  thud(v) {
    if (this.muted || v < 2.2) return;
    const now = performance.now();
    if (now - this.lastThud < 70) return;
    if (!this.ensure()) return;
    this.lastThud = now;
    try {
      this._noise(0.12, 'lowpass', 260, Math.min(0.55, (v / 14) * 0.55));
      this._sweep(95, 55, 0.1, Math.min(0.3, (v / 14) * 0.3));
    } catch { /* audio is cosmetic; never break the game */ }
  }

  // Explosion boom: low rumble + a falling sub tone.
  boom(big) {
    if (this.muted) return;
    if (!this.ensure()) return;
    try {
      this._noise(big ? 0.7 : 0.45, 'lowpass', 700, big ? 0.9 : 0.6);
      this._sweep(big ? 130 : 110, 36, big ? 0.55 : 0.4, big ? 0.85 : 0.6);
    } catch { /* cosmetic */ }
  }

  // Short UI click (spawn / button).
  click() {
    if (this.muted) return;
    if (!this.ensure()) return;
    try { this._sweep(660, 520, 0.07, 0.18); } catch { /* cosmetic */ }
  }

  // Metallic weld clink: two quick high blips.
  weld() {
    if (this.muted) return;
    if (!this.ensure()) return;
    try {
      this._sweep(1180, 900, 0.06, 0.22);
      this._sweep(1560, 1200, 0.05, 0.16, 0.05);
    } catch { /* cosmetic */ }
  }
}
