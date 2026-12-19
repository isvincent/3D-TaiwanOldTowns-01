import * as THREE from 'three';
import { M, G, box, sph, cone, cyl, mesh } from './util.js';

const SKIN = ['#f1c9a5', '#e0ac85', '#c68a62', '#f5d6b8'];
const CLOTH = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#f39c12', '#16a085', '#d35400', '#34495e', '#ecf0f1', '#e84393', '#6c5ce7'];
const ROLE_NAME = { tourist: '遊客', vendor: '攤販', fisher: '漁夫', miner: '礦工', farmer: '農友', staff: '站務員', guide: '導覽員', elder: '老鎮民', kid: '小朋友', potter: '陶藝師', worker: '工人' };

const hitGeo = new THREE.BoxGeometry(1, 2.2, 1);
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

export class Person {
  constructor(r, role = 'tourist', opts = {}) {
    this.role = role;
    this.name = ROLE_NAME[role] || '鎮民';
    const root = (this.root = new THREE.Group());
    const body = (this.body = new THREE.Group());
    root.add(body);
    const skin = M(r.pick(SKIN));
    const shirt = M(opts.shirt || r.pick(CLOTH));
    const pants = M(r.pick(['#2c3e50', '#34495e', '#5d4037', '#1e272e', '#3d5a80']));
    const legGeo = new THREE.BoxGeometry(0.2, 0.85, 0.22); legGeo.translate(0, -0.42, 0);
    const armGeo = new THREE.BoxGeometry(0.15, 0.62, 0.15); armGeo.translate(0, -0.3, 0);
    this.legL = mesh(legGeo, pants, { x: -0.13, y: 0.9 }); this.legR = mesh(legGeo, pants, { x: 0.13, y: 0.9 });
    this.armL = mesh(armGeo, shirt, { x: -0.34, y: 1.52 }); this.armR = mesh(armGeo, shirt, { x: 0.34, y: 1.52 });
    const torso = box(0.52, 0.66, 0.3, shirt, { y: 0.88 });
    const head = sph(0.23, skin, { y: 1.83 }, 12);
    const hair = sph(0.235, M(r.pick(['#1b1b1b', '#3b2a1a', '#6b4f3a', '#9e9e9e'])), { y: 1.88, s: [1, 0.75, 1] }, 12);
    body.add(this.legL, this.legR, this.armL, this.armR, torso, head, hair);
    // 依角色加配件
    if (role === 'farmer' || role === 'fisher') body.add(cone(0.48, 0.22, M('#d9b26f'), { y: 1.98 }, 14));
    if (role === 'miner') { body.add(sph(0.26, M('#f1c40f'), { y: 1.93, s: [1, 0.7, 1] }, 12)); body.add(sph(0.07, G('#fff6c2', 1.2), { y: 1.98, z: 0.24 })); }
    if (role === 'tourist') { body.add(cyl(0.25, 0.25, 0.08, M(r.pick(CLOTH)), { y: 2.0 })); body.add(box(0.5, 0.36, 0.14, M('#6d4c41'), { y: 1.0, z: -0.22 })); }
    if (role === 'vendor' || role === 'potter') body.add(box(0.5, 0.5, 0.04, M('#ecf0f1'), { y: 0.75, z: 0.17 }));
    if (role === 'staff') body.add(cyl(0.24, 0.24, 0.12, M('#1e3799'), { y: 2.0 }));
    if (role === 'guide') body.add(box(0.05, 0.4, 0.3, M('#e9a23b'), { x: 0.42, y: 1.6, z: 0.1 }));
    if (role === 'elder') body.add(cyl(0.03, 0.03, 1.1, M('#6d4c41'), { x: 0.42, y: 0 }));
    if (role === 'kid') body.scale.setScalar(0.7);
    const hit = new THREE.Mesh(hitGeo, hitMat); hit.position.y = 1.1; hit.userData.person = this;
    root.add(hit);
    this.hit = hit;
    this.speed = opts.speed ?? (0.9 + r() * 0.8);
    this.path = opts.path || null;
    this.u = r();
    this.dir = r() < 0.5 ? 1 : -1;
    this.phase = r() * 10;
    this.wave = 0; this.jump = 0;
    this.headAnchor = new THREE.Object3D(); this.headAnchor.position.y = 2.5; root.add(this.headAnchor);
    if (opts.pos) root.position.copy(opts.pos);
    if (opts.face !== undefined) root.rotation.y = opts.face;
    this.idle = !this.path;
  }

  /** 被點到：揮手跳一下 */
  greet(cameraPos) {
    this.wave = 2.8; this.jump = 0.5;
    if (cameraPos) { const d = cameraPos.clone().sub(this.root.position); this.root.rotation.y = Math.atan2(d.x, d.z); }
  }

  update(dt, t) {
    const walking = !this.idle && this.wave <= 0;
    if (walking && this.path) {
      const len = this.path.getLength();
      this.u += (this.dir * this.speed * dt) / len;
      if (this.path.closed) this.u = (this.u + 1) % 1;
      else if (this.u > 1 || this.u < 0) { this.dir *= -1; this.u = Math.min(1, Math.max(0, this.u)); }
      const p = this.path.getPointAt(this.u);
      const tg = this.path.getTangentAt(this.u).multiplyScalar(this.dir);
      this.root.position.set(p.x, p.y, p.z);
      this.root.rotation.y = Math.atan2(tg.x, tg.z);
    }
    const s = walking ? Math.sin(t * 7 * this.speed + this.phase) : 0;
    this.legL.rotation.x = s * 0.6; this.legR.rotation.x = -s * 0.6;
    this.armL.rotation.x = -s * 0.5; this.armR.rotation.x = s * 0.5;
    this.body.position.y = walking ? Math.abs(Math.cos(t * 7 * this.speed + this.phase)) * 0.06 : Math.sin(t * 1.5 + this.phase) * 0.015;
    if (this.wave > 0) {
      this.wave -= dt;
      this.armR.rotation.z = 2.6 + Math.sin(t * 14) * 0.35;
      this.armR.rotation.x = 0;
    } else this.armR.rotation.z = 0;
    if (this.jump > 0) {
      this.jump -= dt;
      this.body.position.y += Math.sin((1 - this.jump / 0.5) * Math.PI) * 0.6;
    }
  }
}

/** 小動物：貓（猴硐）、螃蟹（濕地） */
export function makeCat(r) {
  const g = new THREE.Group();
  const fur = M(r.pick(['#f0a35e', '#2d2d2d', '#e8e8e8', '#9c7b5b']));
  g.add(box(0.7, 0.35, 0.3, fur, { y: 0.25 }), sph(0.2, fur, { x: 0.42, y: 0.55 }), cone(0.07, 0.14, fur, { x: 0.38, y: 0.72, z: 0.1 }, 4), cone(0.07, 0.14, fur, { x: 0.38, y: 0.72, z: -0.1 }, 4));
  const tail = box(0.06, 0.45, 0.06, fur, { x: -0.38, y: 0.35, rz: 0.5 });
  g.add(tail);
  g.userData.tail = tail;
  return g;
}
export function makeCrab() {
  const g = new THREE.Group();
  const m = M('#e2552c');
  g.add(sph(0.22, m, { y: 0.15, s: [1.3, 0.55, 1] }), box(0.12, 0.12, 0.28, M('#f5e6ca'), { x: 0.25, y: 0.12, z: 0.12 }));
  return g;
}
