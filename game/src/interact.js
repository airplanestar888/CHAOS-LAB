// CHAOS LAB — pointer interaction: grab & throw, orbit camera, delete, detonate, weld.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const DRAG_STIFFNESS = 9;   // how hard the mouse pulls a held body
const DRAG_MAX_SPEED = 26;  // cap so throws stay sane

export class Interact {
  constructor(canvas, camera, objects, world, hooks) {
    this.canvas = canvas;
    this.camera = camera;
    this.objects = objects;
    this.world = world;
    this.hooks = hooks; // { onBoom(pos), onDelete(item), onWeld(item, altKey), onWeldEmpty(), tool() }
    this.ray = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.drag = null; // { body, offset: Vector3, plane: Plane, last: Vector3 }
    this.lastPicked = null; // body of the last part the player grabbed or clicked (Q/E rotates it)
    this.orbit = null; // { x, y, button }
    // camera orbit state
    this.target = new THREE.Vector3(0, 1, -1);
    this.yaw = 0.35;
    this.pitch = 0.38;
    this.dist = 23;
    this.applyCamera();

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', () => this.onUp());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.dist = THREE.MathUtils.clamp(this.dist + e.deltaY * 0.02, 8, 42); this.applyCamera(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  applyCamera() {
    const p = Math.max(0.08, Math.min(1.35, this.pitch));
    const cp = Math.cos(p), sp = Math.sin(p);
    this.camera.position.set(
      this.target.x + this.dist * cp * Math.sin(this.yaw),
      this.target.y + this.dist * sp,
      this.target.z + this.dist * cp * Math.cos(this.yaw),
    );
    this.camera.lookAt(this.target);
  }

  setPointer(e) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  pick() {
    this.ray.setFromCamera(this.pointer, this.camera);
    const meshes = this.objects.list().map((i) => i.mesh);
    const hits = this.ray.intersectObjects(meshes, false);
    return hits.length ? hits[0] : null;
  }

  onDown(e) {
    this.canvas.setPointerCapture(e.pointerId);
    this.setPointer(e);
    const tool = this.hooks.tool();
    // Right button always orbits; left on empty space orbits too.
    if (e.button === 2) { this.orbit = { x: e.clientX, y: e.clientY, pan: true }; return; }
    if (e.button !== 0) return;
    const hit = this.pick();
    if (tool === 'delete') {
      if (hit) {
        const item = this.objects.byBody(hit.object.userData ? this.bodyOf(hit.object) : null);
        if (item) { this.objects.remove(item.id); this.hooks.onDelete(item); }
      }
      return;
    }
    if (tool === 'boom') {
      const p = hit ? hit.point : this.floorPoint();
      if (p) this.hooks.onBoom(new THREE.Vector3(p.x, p.y, p.z));
      return;
    }
    if (tool === 'weld') {
      // Alt+click unwelds the part; plain click picks weld endpoints A then B.
      if (hit) {
        const item = this.objects.byBody(this.bodyOf(hit.object));
        if (item) this.hooks.onWeld(item, e.altKey);
      } else {
        this.hooks.onWeldEmpty();
      }
      return;
    }
    // grab tool
    if (hit) {
      const body = this.bodyOf(hit.object);
      if (!body) return;
      this.lastPicked = body;
      body.wakeUp();
      body.velocity.set(0, 0, 0);
      body.angularVelocity.set(0, 0, 0);
      // drag on a plane facing the camera through the grab point
      const normal = new THREE.Vector3();
      this.camera.getWorldDirection(normal);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point);
      const offset = new THREE.Vector3().copy(body.position).sub(hit.point);
      this.drag = { body, offset, plane, last: new THREE.Vector3().copy(body.position) };
      this.canvas.style.cursor = 'grabbing';
    } else {
      this.orbit = { x: e.clientX, y: e.clientY, pan: false };
    }
  }

  bodyOf(mesh) {
    // mesh.userData is empty; find the item whose mesh this is via the world body
    for (const item of this.objects.list()) if (item.mesh === mesh) return item.body;
    return null;
  }

  floorPoint() {
    this.ray.setFromCamera(this.pointer, this.camera);
    const t = -this.ray.ray.origin.y / this.ray.ray.direction.y;
    if (!isFinite(t) || t < 0) return null;
    return this.ray.ray.origin.clone().addScaledVector(this.ray.ray.direction, t);
  }

  onMove(e) {
    this.setPointer(e);
    if (this.orbit) {
      const dx = e.clientX - this.orbit.x, dy = e.clientY - this.orbit.y;
      this.orbit.x = e.clientX; this.orbit.y = e.clientY;
      if (this.orbit.pan) {
        // pan the target across the camera's right/up axes
        const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
        this.target.addScaledVector(right, -dx * 0.02).addScaledVector(up, dy * 0.02);
        this.target.x = THREE.MathUtils.clamp(this.target.x, -12, 12);
        this.target.z = THREE.MathUtils.clamp(this.target.z, -12, 12);
        this.target.y = THREE.MathUtils.clamp(this.target.y, 0, 12);
      } else {
        this.yaw -= dx * 0.005;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.005, 0.08, 1.35);
      }
      this.applyCamera();
      return;
    }
    if (this.drag) {
      this.ray.setFromCamera(this.pointer, this.camera);
      const point = new THREE.Vector3();
      if (this.ray.ray.intersectPlane(this.drag.plane, point)) {
        this.drag.want = point.add(this.drag.offset);
      }
    }
  }

  onUp() {
    if (this.drag) {
      // release: keep the velocity, so the throw carries
      this.drag = null;
      this.canvas.style.cursor = '';
    }
    this.orbit = null;
  }

  // Rotate the held (dragged) part, or the last part picked, by 15° around Y.
  // Returns false when nothing is selected.
  rotateSelected(dir) {
    const body = this.drag ? this.drag.body : this.lastPicked;
    if (!body) return false;
    const q = new CANNON.Quaternion();
    q.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), dir * Math.PI / 12);
    body.quaternion = q.mult(body.quaternion);
    body.wakeUp();
    return true;
  }

  update() {
    if (!this.drag) return;
    const { body, want } = this.drag;
    if (!want) return;
    body.wakeUp();
    const v = new THREE.Vector3().copy(want).sub(body.position).multiplyScalar(DRAG_STIFFNESS);
    if (v.length() > DRAG_MAX_SPEED) v.setLength(DRAG_MAX_SPEED);
    body.velocity.set(v.x, v.y, v.z);
    body.angularVelocity.scale(0.82, body.angularVelocity);
    this.drag.last.copy(body.position);
  }

  get dragging() { return !!this.drag; }
}
