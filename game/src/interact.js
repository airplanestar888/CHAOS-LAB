// CHAOS LAB — pointer interaction: grab & throw, orbit camera, delete, detonate, weld.
// Mouse and touch share the pointer-event path. Touch adds: tap empty ground to
// spawn the selected part, two-finger pinch to zoom, and drag-empty to orbit.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const DRAG_STIFFNESS = 9;   // how hard the mouse pulls a held body
const DRAG_MAX_SPEED = 26;  // cap so throws stay sane
const TAP_MAX_MOVE = 12;    // px a touch may wander and still count as a tap
const TAP_MAX_MS = 2000;    // ms a touch may last and still count as a tap (generous:
// the move threshold is what really separates a tap from an orbit-drag, and
// slow devices can report the lift late, so the clock must not be the gate)

export class Interact {
  constructor(canvas, camera, objects, world, hooks) {
    this.canvas = canvas;
    this.camera = camera;
    this.objects = objects;
    this.world = world;
    this.hooks = hooks; // { onBoom(pos), onDelete(item), onWeld(item, altKey), onWeldEmpty(), onTapSpawn(point), tool() }
    this.ray = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.drag = null; // { body, offset: Vector3, plane: Plane, last: Vector3 }
    this.dragPointerId = null;
    this.lastPicked = null; // body of the last part the player grabbed or clicked (Q/E rotates it)
    this.orbit = null; // { x, y, button }
    this.orbitPointerId = null;
    // multi-pointer state (pinch + tap detection)
    this.pointers = new Map(); // pointerId -> { x, y, type }
    this.pinch = null; // { d0, dist0, midX, midY }
    this.pendingTap = null; // { x, y, t, pointerId }
    // camera orbit state
    this.target = new THREE.Vector3(0, 1, -1);
    this.yaw = 0.35;
    this.pitch = 0.38;
    this.dist = 23;
    this.applyCamera();

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onUp(e));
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

  // Touch mode is a body class (auto-detected, toggleable from the HUD).
  touchMode() { return document.body.classList.contains('touch'); }

  setPointer(e) {
    this.setPointerXY(e.clientX, e.clientY);
  }

  setPointerXY(x, y) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  pick() {
    this.ray.setFromCamera(this.pointer, this.camera);
    const meshes = this.objects.list().map((i) => i.mesh);
    const hits = this.ray.intersectObjects(meshes, false);
    return hits.length ? hits[0] : null;
  }

  clearDragOrbit() {
    if (this.drag) { this.drag = null; this.dragPointerId = null; this.canvas.style.cursor = ''; }
    this.orbit = null;
    this.orbitPointerId = null;
  }

  onDown(e) {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    // Second non-mouse pointer starts a pinch: zoom + orbit from the midpoint.
    // Any drag/orbit in progress is dropped so the two fingers own the camera.
    if (this.pointers.size === 2) {
      const types = [...this.pointers.values()].map((p) => p.type);
      if (types.every((t) => t !== 'mouse')) {
        this.clearDragOrbit();
        this.pendingTap = null;
        const pts = [...this.pointers.values()];
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.pinch = { d0: d, dist0: this.dist, midX: (pts[0].x + pts[1].x) / 2, midY: (pts[0].y + pts[1].y) / 2 };
        return;
      }
    }
    if (this.pinch) return; // a third finger does nothing while pinching
    this.setPointer(e);
    const tool = this.hooks.tool();
    // Right button always orbits; left on empty space orbits too.
    if (e.button === 2) { this.orbit = { x: e.clientX, y: e.clientY, pan: true }; this.orbitPointerId = e.pointerId; return; }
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
      this.dragPointerId = e.pointerId;
      this.canvas.style.cursor = 'grabbing';
    } else if (e.pointerType === 'touch' && this.touchMode()) {
      // Touch on empty ground: maybe a tap (spawn) or the start of an orbit
      // drag — decided on move/up, so the camera does not jump on a tap.
      this.pendingTap = { x: e.clientX, y: e.clientY, t: performance.now(), pointerId: e.pointerId };
    } else {
      this.orbit = { x: e.clientX, y: e.clientY, pan: false };
      this.orbitPointerId = e.pointerId;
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
    const rec = this.pointers.get(e.pointerId);
    if (rec) { rec.x = e.clientX; rec.y = e.clientY; }
    this.setPointer(e);
    // Pinch: distance sets the zoom, midpoint drift orbits.
    if (this.pinch && this.pointers.size >= 2) {
      const pts = [...this.pointers.values()];
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
      if (this.pinch.d0 > 0 && d > 0) {
        this.dist = THREE.MathUtils.clamp(this.pinch.dist0 * this.pinch.d0 / d, 8, 42);
      }
      this.yaw -= (midX - this.pinch.midX) * 0.005;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (midY - this.pinch.midY) * 0.005, 0.08, 1.35);
      this.pinch.midX = midX;
      this.pinch.midY = midY;
      this.applyCamera();
      return;
    }
    // A touch that started on empty ground: wandered far enough to be a drag,
    // so it becomes an orbit anchored here (no camera jump).
    if (this.pendingTap && e.pointerId === this.pendingTap.pointerId) {
      if (Math.hypot(e.clientX - this.pendingTap.x, e.clientY - this.pendingTap.y) > TAP_MAX_MOVE) {
        this.pendingTap = null;
        this.orbit = { x: e.clientX, y: e.clientY, pan: false };
        this.orbitPointerId = e.pointerId;
      }
      return;
    }
    if (this.orbit && e.pointerId === this.orbitPointerId) {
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
    if (this.drag && e.pointerId === this.dragPointerId) {
      this.ray.setFromCamera(this.pointer, this.camera);
      const point = new THREE.Vector3();
      if (this.ray.ray.intersectPlane(this.drag.plane, point)) {
        this.drag.want = point.add(this.drag.offset);
      }
    }
  }

  onUp(e) {
    if (!e) { // no event (defensive): drop everything
      this.pointers.clear();
      this.pinch = null;
      this.pendingTap = null;
      this.clearDragOrbit();
      return;
    }
    const id = e.pointerId;
    this.pointers.delete(id);
    // A pinch ends when a finger lifts; the finger that stays keeps orbiting
    // from its current spot, so the camera does not jump.
    if (this.pinch) {
      if (this.pointers.size < 2) {
        this.pinch = null;
        if (this.pointers.size === 1) {
          const [pid, p] = [...this.pointers.entries()][0];
          this.orbit = { x: p.x, y: p.y, pan: false };
          this.orbitPointerId = pid;
        }
      }
      return;
    }
    // Quick touch lift on empty ground = a tap: spawn the selected part there.
    if (this.pendingTap && id === this.pendingTap.pointerId) {
      const t = this.pendingTap;
      this.pendingTap = null;
      const moved = Math.hypot(e.clientX - t.x, e.clientY - t.y);
      if (performance.now() - t.t < TAP_MAX_MS && moved < TAP_MAX_MOVE) {
        this.setPointerXY(t.x, t.y);
        const p = this.floorPoint();
        if (p && this.hooks.onTapSpawn) this.hooks.onTapSpawn(p);
      }
      return;
    }
    if (this.drag && id === this.dragPointerId) {
      // release: keep the velocity, so the throw carries
      this.drag = null;
      this.dragPointerId = null;
      this.canvas.style.cursor = '';
      return;
    }
    if (this.orbit && id === this.orbitPointerId) {
      this.orbit = null;
      this.orbitPointerId = null;
    }
  }

  // Delete the part being dragged, or the last part picked. Returns the
  // removed item, or null when nothing is selected.
  deleteSelected() {
    const body = this.drag ? this.drag.body : this.lastPicked;
    if (!body) return null;
    const item = this.objects.byBody(body);
    if (!item) return null;
    if (this.drag) { this.drag = null; this.dragPointerId = null; this.canvas.style.cursor = ''; }
    if (this.lastPicked === body) this.lastPicked = null;
    this.objects.remove(item.id);
    return item;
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
