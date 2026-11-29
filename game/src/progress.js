// CHAOS LAB — light progression: which challenges are done, persisted in
// localStorage, plus a level/rank derived from the completion count.
// No accounts, no servers — just a local record of what the player finished.
const KEY = 'chaoslab.done';

export const RANKS = ['Rookie', 'Tinkerer', 'Builder', 'Engineer', 'Master Builder', 'Chaos Legend', 'Lab Legend'];

export class Progress {
  constructor() {
    this.done = new Set();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) for (const id of arr) this.done.add(id);
      }
    } catch {
      this.done = new Set();
    }
  }

  has(id) {
    return this.done.has(id);
  }

  // Returns true when this is a new completion (so the caller can celebrate).
  mark(id) {
    if (this.done.has(id)) return false;
    this.done.add(id);
    try {
      localStorage.setItem(KEY, JSON.stringify([...this.done]));
    } catch {
      /* storage may be unavailable; the in-memory record still counts */
    }
    return true;
  }

  count() {
    return this.done.size;
  }

  level() {
    return this.done.size;
  }

  rank() {
    return RANKS[Math.min(this.done.size, RANKS.length - 1)];
  }
}
