// CHAOS LAB — save/load builds: serialize parts + welds to localStorage.
// A build is { v: 1, parts: [{ t, p: [x,y,z], q: [x,y,z,w] }], welds: [[i, j]] },
// where weld endpoints are indices into the parts array (stable across a
// save/load round-trip, unlike runtime ids). Unknown part types are skipped
// on load rather than crashing; an empty or corrupt slot loads as null.
export const BUILD_SLOTS = [1, 2, 3];
const KEY = (slot) => `chaoslab.build.${slot}`;

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

export class BuildStore {
  has(slot) {
    try {
      return !!localStorage.getItem(KEY(slot));
    } catch {
      return false;
    }
  }

  // Returns { parts, welds } counts, or null when storage failed.
  save(slot, objects, welds) {
    const list = objects.list();
    const index = new Map(list.map((it, i) => [it.id, i]));
    const parts = list.map((it) => ({
      t: it.type.id,
      p: [round3(it.body.position.x), round3(it.body.position.y), round3(it.body.position.z)],
      q: [round3(it.body.quaternion.x), round3(it.body.quaternion.y), round3(it.body.quaternion.z), round3(it.body.quaternion.w)],
    }));
    const pairs = [];
    for (const w of welds.welds) {
      const a = index.get(w.a.id), b = index.get(w.b.id);
      if (a !== undefined && b !== undefined) pairs.push([a, b]);
    }
    const data = { v: 1, parts, welds: pairs };
    try {
      localStorage.setItem(KEY(slot), JSON.stringify(data));
      return { parts: parts.length, welds: pairs.length };
    } catch {
      return null;
    }
  }

  load(slot) {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY(slot));
    } catch {
      return null;
    }
    if (!raw) return null;
    try {
      const data = JSON.parse(raw);
      if (!data || data.v !== 1 || !Array.isArray(data.parts)) return null;
      return data;
    } catch {
      return null;
    }
  }
}
