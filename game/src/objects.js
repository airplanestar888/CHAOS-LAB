// CHAOS LAB — spawnable objects: physics bodies + meshes, kept in sync.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { bodyFor } from './physics.js';
import { getTexture } from './textures.js';

export const MAX_OBJECTS = 120;

// id, label, colour, shape, size, material kind, keyboard shortcut
export const SPAWN_TYPES = [
  { id: 'crate',     label: 'Wood crate',    color: 0xb07a3e, shape: 'box',      size: [1, 1, 1],       kind: 'wood',      key: '1' },
  { id: 'metal',     label: 'Metal block',   color: 0x8f9aa8, shape: 'box',      size: [1.3, 0.65, 1.3], kind: 'metal',     key: '2' },
  { id: 'concrete',  label: 'Concrete',      color: 0x9a9a94, shape: 'box',      size: [1, 1, 1],       kind: 'concrete',  key: '3' },
  { id: 'sphere',    label: 'Steel sphere',  color: 0xc7d0da, shape: 'sphere',   size: [0.55],          kind: 'metal',     key: '4' },
  { id: 'bouncy',    label: 'Bouncy ball',   color: 0xff4d6d, shape: 'sphere',   size: [0.5],           kind: 'rubber',    key: '5' },
  { id: 'barrel',    label: 'Barrel',        color: 0x3e7cb1, shape: 'cylinder', size: [0.45, 1.1],     kind: 'barrel',    key: '6' },
  { id: 'explosive', label: 'Explosive',     color: 0xd23b2e, shape: 'cylinder', size: [0.45, 1.1],     kind: 'explosive', key: '7' },
  { id: 'ramp',      label: 'Ramp',          color: 0x5a6472, shape: 'ramp',     size: [2.4, 0.25, 1.6], kind: 'metal',     key: '8' },
  { id: 'domino',    label: 'Domino',        color: 0xf2f2f2, shape: 'box',      size: [0.55, 1.25, 0.16], kind: 'wood',     key: '9' },
  { id: 'heavy',     label: 'Heavy ball',    color: 0x2b2f36, shape: 'sphere',   size: [0.95],          kind: 'metal',     key: '0' },
  { id: 'wheel',     label: 'Wheel',         color: 0x17181a, shape: 'cylinder', size: [0.45, 0.3],     kind: 'wheel',     key: 'w' },
  { id: 'motor',     label: 'Motor',         color: 0x3a3f47, shape: 'box',      size: [1.2, 0.7, 0.9], kind: 'motor',     key: 'm' },
];

const byId = Object.fromEntries(SPAWN_TYPES.map((t) => [t.id, t]));
let nextId = 1;

function makeMesh(type) {
  // Procedural texture (near-white, so it multiplies with the colour and
  // keeps the palette) + the same map as a cheap bump for surface feel.
  const tex = getTexture(type.kind);
  const mat = new THREE.MeshStandardMaterial({
    color: type.color,
    roughness: type.kind === 'metal' ? 0.35 : 0.8,
    metalness: type.kind === 'metal' ? 0.75 : 0.05,
    emissive: type.id === 'explosive' ? 0x571008 : 0x000000,
    emissiveIntensity: type.id === 'explosive' ? 0.7 : 0,
    map: tex || null,
    bumpMap: tex || null,
    bumpScale: 0.02,
  });
  let geo;
  if (type.shape === 'sphere') geo = new THREE.SphereGeometry(type.size[0], 24, 18);
  else if (type.shape === 'cylinder') geo = new THREE.CylinderGeometry(type.size[0], type.size[0], type.size[1], 20);
  else geo = new THREE.BoxGeometry(type.size[0], type.size[1], type.size[2]);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // crisp edges on boxes so structures read at a glance
  if (type.shape === 'box' || type.shape === 'ramp') {
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }),
    );
    mesh.add(edges);
  }
  if (type.id === 'explosive') {
    // glowing fuse band so explosives are unmistakable
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(type.size[0] * 0.99, 0.045, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff7a1a, emissiveIntensity: 1.4 }),
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = type.size[1] * 0.28;
    mesh.add(band);
  }
  if (type.id === 'wheel') {
    // orange hub disc through the tyre, so the spin reads at a glance
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(type.size[0] * 0.55, type.size[0] * 0.55, type.size[1] + 0.08, 16),
      new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.4, metalness: 0.6, emissive: 0xff7a1a, emissiveIntensity: 0.25 }),
    );
    mesh.add(hub);
  }
  if (type.id === 'motor') {
    // exhaust nozzle at the back (-Z): thrust pushes the motor toward +Z
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.3, 0.3, 14),
      new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.4, metalness: 0.8, emissive: 0xff7a1a, emissiveIntensity: 0.9 }),
    );
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.z = -type.size[2] / 2 - 0.1;
    mesh.add(nozzle);
  }
  return mesh;
}

export class ObjectManager {
  constructor(world, scene, mats) {
    this.world = world;
    this.scene = scene;
    this.mats = mats;
    this.items = new Map(); // id -> { id, type, body, mesh, born }
    this.order = []; // spawn order for the cap
  }

  // Called by the owner (main.js) when an item is removed, so constraints,
  // listeners or other per-item state can be cleaned up.
  onRemove = null;

  spawn(typeId, pos) {
    const type = byId[typeId];
    if (!type) return null;
    // Cap: retire the oldest loose object so the frame rate holds.
    if (this.order.length >= MAX_OBJECTS) {
      const old = this.items.get(this.order[0]);
      if (old) this.remove(old.id);
    }
    const mesh = makeMesh(type);
    let body;
    if (type.shape === 'ramp') {
      // ramps are static structure pieces, angled 30 degrees
      body = new CANNON.Body({ mass: 0, material: this.mats.metal, shape: new CANNON.Box(new CANNON.Vec3(type.size[0] / 2, type.size[1] / 2, type.size[2] / 2)) });
      body.position.set(pos[0], Math.max(0.6, pos[1]), pos[2]);
      body.quaternion.setFromEuler(-0.5, 0, 0);
    } else {
      body = bodyFor(this.mats, type.kind, type.size, pos, type.shape);
      if (type.id === 'wheel') {
        // lay the cylinder flat: its local Y axis (the axle) points along world X,
        // so the wheel rolls along Z. The mesh follows the body quaternion.
        body.quaternion.setFromEuler(0, 0, Math.PI / 2);
      }
    }
    this.world.addBody(body);
    this.scene.add(mesh);
    const id = nextId++;
    const item = { id, type, body, mesh, born: performance.now() };
    this.items.set(id, item);
    this.order.push(id);
    body.userData = { itemId: id, typeId: type.id };
    return item;
  }

  remove(id) {
    const item = this.items.get(id);
    if (!item) return false;
    this.world.removeBody(item.body);
    this.scene.remove(item.mesh);
    item.mesh.geometry.dispose();
    this.items.delete(id);
    this.order = this.order.filter((x) => x !== id);
    if (this.onRemove) this.onRemove(item);
    return true;
  }

  clear() {
    for (const id of [...this.order]) this.remove(id);
  }

  sync() {
    for (const item of this.items.values()) {
      item.mesh.position.copy(item.body.position);
      item.mesh.quaternion.copy(item.body.quaternion);
    }
  }

  get count() { return this.items.size; }
  list() { return [...this.items.values()]; }
  byBody(body) { return body.userData ? this.items.get(body.userData.itemId) : null; }
}
