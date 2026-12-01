// camera.js – freie Verfolgerkamera (Dritte-Person) um die eigene Figur.
// yaw = Blickrichtung um die Hochachse. Die Figur läuft relativ dazu (Ragdoll.setInput(input, rig.yaw)).
// Die Kamera weicht Wänden und Objekten per Strahltest aus.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0; this.pitch = .3; this.dist = 5.8; this.cur = 5.8;
    this.focus = new THREE.Vector3(); this.goal = new THREE.Vector3();
  }

  // Drehung (Radiant) und Zoom von Maus, Touch oder Pfeiltasten.
  look(yaw, pitch, zoom) {
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, -.12, 1.25);
    this.dist = clamp(this.dist + zoom, 3, 12);
  }

  update(dt, target, physics, snap) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 9);
    this.goal.set(target.x, target.y + .8, target.z);
    this.focus.lerp(this.goal, k);
    const f = this.focus, cp = Math.cos(this.pitch);
    const dx = Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), dz = Math.cos(this.yaw) * cp;
    let d = this.dist;
    if (physics) {                                         // Wand zwischen Figur und Kamera: näher heranrücken
      const hit = physics.raycast(f, { x: f.x + dx * d, y: f.y + dy * d, z: f.z + dz * d });
      if (hit) d = Math.max(1.4, hit.distance - .35);
    }
    this.cur = snap || d < this.cur ? d : this.cur + (d - this.cur) * (1 - Math.exp(-dt * 4));
    this.camera.position.set(f.x + dx * this.cur, f.y + dy * this.cur, f.z + dz * this.cur);
    this.camera.lookAt(f);
  }
}
