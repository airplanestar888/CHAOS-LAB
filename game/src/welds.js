// CHAOS LAB — weld constraints: join two parts into one rigid structure or vehicle.
// Ordinary parts weld with a LockConstraint (fully rigid). A wheel welded to a
// chassis uses a HingeConstraint on the wheel axle with the motor on, so the
// wheel spins and drives the vehicle. Welds are drawn as a glowing link line
// with a dot at the midpoint, and are removed when either part is deleted.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export const MAX_WELDS = 60;
// Hinge motor speed (rad/s). Negative drives the vehicle toward +Z (the open
// front of the lab): the motor spins the chassis relative to the wheel, so the
// wheel's ground contact pushes the assembly forward.
export const WHEEL_MOTOR_SPEED = -6;

export class WeldManager {
  constructor(world, scene) {
    this.world = world;
    this.scene = scene;
    this.welds = []; // { a, b, constraint, line, dot, hinge }
  }

  get count() { return this.welds.length; }

  isWelded(item) {
    return this.welds.some((w) => w.a === item || w.b === item);
  }

  find(a, b) {
    return this.welds.find((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a));
  }

  // Join two items. Returns the weld record, or null (same item, already
  // welded, or the weld cap reached).
  weld(a, b) {
    if (!a || !b || a === b) return null;
    if (this.find(a, b)) return null;
    if (this.welds.length >= MAX_WELDS) return null;
    const wheel = a.type.id === 'wheel' ? a : (b.type.id === 'wheel' ? b : null);
    const chassis = wheel === a ? b : (wheel === b ? a : null);
    let constraint;
    let hinge = false;
    if (wheel && chassis) {
      // Axle hinge: the wheel's local cylinder axis (0,1,0) is the axle; the
      // chassis side takes world +X mapped into the chassis local frame.
      const axisB = chassis.body.quaternion.inverse().vmult(new CANNON.Vec3(1, 0, 0));
      constraint = new CANNON.HingeConstraint(wheel.body, chassis.body, {
        pivotA: new CANNON.Vec3(0, 0, 0),
        axisA: new CANNON.Vec3(0, 1, 0),
        pivotB: chassis.body.pointToLocalFrame(wheel.body.position),
        axisB,
        collideConnected: false,
        maxForce: 1e4,
      });
      constraint.enableMotor();
      constraint.setMotorSpeed(WHEEL_MOTOR_SPEED);
      hinge = true;
    } else {
      constraint = new CANNON.LockConstraint(a.body, b.body, { maxForce: 1e6 });
    }
    this.world.addConstraint(constraint);
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9 }));
    line.frustumCulled = false;
    this.scene.add(line);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffb347 }),
    );
    this.scene.add(dot);
    const w = { a, b, constraint, line, dot, hinge };
    this.welds.push(w);
    a.body.wakeUp();
    b.body.wakeUp();
    this.syncOne(w);
    return w;
  }

  // Remove every weld touching `item`. Returns how many were removed.
  removeFor(item) {
    let n = 0;
    for (let i = this.welds.length - 1; i >= 0; i--) {
      const w = this.welds[i];
      if (w.a !== item && w.b !== item) continue;
      this.world.removeConstraint(w.constraint);
      this.scene.remove(w.line);
      this.scene.remove(w.dot);
      w.line.geometry.dispose();
      w.line.material.dispose();
      w.dot.geometry.dispose();
      w.dot.material.dispose();
      this.welds.splice(i, 1);
      n++;
    }
    return n;
  }

  clear() {
    for (let i = this.welds.length - 1; i >= 0; i--) {
      const w = this.welds[i];
      this.world.removeConstraint(w.constraint);
      this.scene.remove(w.line);
      this.scene.remove(w.dot);
      w.line.geometry.dispose();
      w.line.material.dispose();
      w.dot.geometry.dispose();
      w.dot.material.dispose();
    }
    this.welds.length = 0;
  }

  syncOne(w) {
    const pa = w.a.body.position, pb = w.b.body.position;
    const pos = w.line.geometry.attributes.position;
    pos.setXYZ(0, pa.x, pa.y, pa.z);
    pos.setXYZ(1, pb.x, pb.y, pb.z);
    pos.needsUpdate = true;
    w.dot.position.set((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, (pa.z + pb.z) / 2);
  }

  sync() {
    for (const w of this.welds) this.syncOne(w);
  }
}
