// CHAOS LAB — physics core (cannon-es). Gravity, materials, explosions.
import * as CANNON from 'cannon-es';

export const G_EARTH = 9.82;

export const DIRS = {
  down:  [0, -1, 0],
  up:    [0, 1, 0],
  left:  [-1, 0, 0],
  right: [1, 0, 0],
  fwd:   [0, 0, -1],
  back:  [0, 0, 1],
};

export const PRESETS = {
  earth:   { dir: 'down', mult: 1.0 },
  moon:    { dir: 'down', mult: 0.17 },
  zero:    { dir: 'down', mult: 0 },
  jupiter: { dir: 'down', mult: 2.53 },
};

// Material physical properties: friction, restitution (bounciness), density (kg/m^3).
export const MATERIALS = {
  wood:      { friction: 0.45, restitution: 0.12, density: 520 },
  metal:     { friction: 0.25, restitution: 0.25, density: 7800 },
  concrete:  { friction: 0.70, restitution: 0.04, density: 2400 },
  rubber:    { friction: 0.90, restitution: 0.88, density: 1100 },
  barrel:    { friction: 0.40, restitution: 0.30, density: 900 },
  explosive: { friction: 0.40, restitution: 0.30, density: 900 },
  wheel:     { friction: 0.95, restitution: 0.25, density: 350 },
  motor:     { friction: 0.40, restitution: 0.20, density: 900 },
  glass:     { friction: 0.15, restitution: 0.35, density: 2500 },
};

export function createWorld() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G_EARTH, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
  // more solver iterations so weld (lock/hinge) constraints hold rigidly
  // instead of stretching under load
  world.solver.iterations = 15;
  world.defaultContactMaterial.friction = 0.5;
  world.defaultContactMaterial.restitution = 0.1;

  // Per-material contact behaviour against the floor and each other.
  const mats = {};
  for (const [name, p] of Object.entries(MATERIALS)) {
    mats[name] = new CANNON.Material(name);
  }
  const floorMat = new CANNON.Material('floor');
  const names = Object.keys(mats);
  for (let i = 0; i < names.length; i++) {
    for (let j = i; j < names.length; j++) {
      const a = mats[names[i]], b = mats[names[j]];
      const pa = MATERIALS[names[i]], pb = MATERIALS[names[j]];
      world.addContactMaterial(new CANNON.ContactMaterial(a, b, {
        friction: Math.min(pa.friction, pb.friction) + 0.15,
        restitution: Math.max(pa.restitution, pb.restitution) * 0.85,
      }));
    }
    world.addContactMaterial(new CANNON.ContactMaterial(mats[names[i]], floorMat, {
      friction: MATERIALS[names[i]].friction + 0.2,
      restitution: MATERIALS[names[i]].restitution * 0.6,
    }));
  }
  return { world, mats, floorMat };
}

export function setGravity(world, dirName, mult) {
  const d = DIRS[dirName] || DIRS.down;
  const g = G_EARTH * mult;
  world.gravity.set(d[0] * g, d[1] * g, d[2] * g);
}

export function bodyFor(mats, kind, size, pos, shape = 'box') {
  // kind: material name; size: [sx, sy, sz] for box, [r] for sphere, [r, h] for cylinder.
  // shape picks the collision shape explicitly (a wheel is a rubber cylinder,
  // not a rubber sphere).
  const mat = mats[kind] || mats.wood;
  const density = (MATERIALS[kind] || MATERIALS.wood).density;
  let shapeObj, volume;
  if (shape === 'sphere') {
    shapeObj = new CANNON.Sphere(size[0]);
    volume = (4 / 3) * Math.PI * Math.pow(size[0], 3);
  } else if (shape === 'cylinder') {
    shapeObj = new CANNON.Cylinder(size[0], size[0], size[1], 14);
    volume = Math.PI * size[0] * size[0] * size[1];
  } else {
    shapeObj = new CANNON.Box(new CANNON.Vec3(size[0] / 2, size[1] / 2, size[2] / 2));
    volume = size[0] * size[1] * size[2];
  }
  const mass = Math.max(0.2, volume * density);
  const body = new CANNON.Body({ mass, material: mat, shape: shapeObj });
  body.position.set(pos[0], pos[1], pos[2]);
  body.angularDamping = 0.12;
  body.linearDamping = 0.01;
  body.sleepSpeedLimit = 0.25;
  body.sleepTimeLimit = 0.6;
  // A little random spin so stacks never look staged.
  body.angularVelocity.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4);
  return body;
}

// Radial explosion: shove every dynamic body away from `pos`, stronger up close.
export function explode(world, pos, radius = 7, power = 55) {
  const center = new CANNON.Vec3(pos[0], pos[1], pos[2]);
  let hit = 0;
  for (const body of world.bodies) {
    if (body.type !== CANNON.Body.DYNAMIC || body.mass <= 0) continue;
    const d = new CANNON.Vec3();
    body.position.vsub(center, d);
    const dist = d.length();
    if (dist > radius || dist < 0.001) continue;
    const fall = 1 - dist / radius;
    const imp = (power * fall + 6) * body.mass * 0.14;
    d.normalize();
    d.y = Math.abs(d.y) * 0.6 + 0.55; // always some lift, so things fly, not slide
    d.normalize();
    body.wakeUp();
    body.applyImpulse(new CANNON.Vec3(d.x * imp, d.y * imp, d.z * imp), body.position);
    body.angularVelocity.set(
      (Math.random() - 0.5) * 14 * fall,
      (Math.random() - 0.5) * 14 * fall,
      (Math.random() - 0.5) * 14 * fall,
    );
    hit++;
  }
  return hit;
}

export function stepWorld(world, dt) {
  world.step(1 / 60, dt, 3);
}
