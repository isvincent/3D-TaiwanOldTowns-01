/* Rapier 物理：投下貨物（茶箱、陶甕、米袋）掉落在屋頂與地面上 */
import * as THREE from 'three';
import { M } from './util.js';

let RAPIER = null, loading = null;
async function load() {
  if (RAPIER) return RAPIER;
  if (!loading) loading = import('../vendor/rapier.es.js').then(async (m) => { await m.default.init(); RAPIER = m.default; return RAPIER; });
  return loading;
}

export class CargoPhysics {
  constructor() { this.world = null; this.bodies = []; this.group = new THREE.Group(); this.colKey = null; }

  async setColliders(colliders, key) {
    const R = await load();
    if (this.colKey === key && this.world) return;
    this.clear();
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    for (const c of colliders) {
      const body = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(c.x, c.y, c.z));
      this.world.createCollider(R.ColliderDesc.cuboid(c.w / 2, c.h / 2, c.d / 2).setFriction(0.8), body);
    }
    this.colKey = key;
  }

  async drop(center, n = 10) {
    const R = await load();
    if (!this.world) return 0;
    const kinds = [
      { geo: new THREE.BoxGeometry(1, 1, 1), mat: M('#a0784c'), shape: () => R.ColliderDesc.cuboid(0.5, 0.5, 0.5) },
      { geo: new THREE.CylinderGeometry(0.45, 0.45, 1.1, 10), mat: M('#8d5a3b'), shape: () => R.ColliderDesc.cylinder(0.55, 0.45) },
      { geo: new THREE.SphereGeometry(0.5, 10, 8), mat: M('#e9d8a6'), shape: () => R.ColliderDesc.ball(0.5) },
    ];
    for (let i = 0; i < n; i++) {
      const k = kinds[i % kinds.length];
      const x = center.x + (Math.random() - 0.5) * 10, z = center.z + (Math.random() - 0.5) * 8, y = 14 + i * 1.3;
      const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setAngvel({ x: Math.random() * 3, y: Math.random() * 3, z: Math.random() * 3 }));
      this.world.createCollider(k.shape().setRestitution(0.35).setFriction(0.7).setDensity(1), body);
      const m = new THREE.Mesh(k.geo, k.mat); m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
      this.bodies.push({ body, m, born: performance.now() });
    }
    while (this.bodies.length > 60) this.remove(this.bodies[0]);
    return n;
  }

  remove(b) { this.world.removeRigidBody(b.body); this.group.remove(b.m); this.bodies.splice(this.bodies.indexOf(b), 1); }

  step(dt) {
    if (!this.world || !this.bodies.length) return;
    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step();
    for (const b of [...this.bodies]) {
      const p = b.body.translation(), q = b.body.rotation();
      b.m.position.set(p.x, p.y, p.z); b.m.quaternion.set(q.x, q.y, q.z, q.w);
      if (p.y < -20) this.remove(b);
    }
  }

  clear() {
    for (const b of this.bodies) this.group.remove(b.m);
    this.bodies = [];
    if (this.world) this.world.free();
    this.world = null; this.colKey = null;
  }
}
