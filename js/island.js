import * as THREE from 'three';
import { M, G, mesh, box, cyl, cone, sph, smooth, REGION_COLOR, FONT, canvasTex } from './util.js';

/* 臺灣本島海岸線（緯度, 經度），示意精度 */
export const TAIWAN = [[25.30,121.54],[25.30,121.57],[25.25,121.62],[25.22,121.69],[25.16,121.74],[25.15,121.80],[25.13,121.92],[25.07,121.95],[25.01,122.00],[24.95,121.90],[24.86,121.84],[24.75,121.83],[24.68,121.84],[24.60,121.87],[24.50,121.83],[24.40,121.78],[24.27,121.74],[24.15,121.66],[24.02,121.63],[23.90,121.60],[23.75,121.55],[23.55,121.50],[23.35,121.44],[23.10,121.40],[22.98,121.30],[22.80,121.20],[22.65,121.06],[22.50,120.98],[22.35,120.90],[22.20,120.88],[22.05,120.86],[21.90,120.85],[21.93,120.78],[21.95,120.72],[22.03,120.69],[22.07,120.69],[22.12,120.68],[22.25,120.63],[22.36,120.58],[22.46,120.43],[22.53,120.36],[22.60,120.26],[22.70,120.24],[22.85,120.19],[23.00,120.12],[23.12,120.07],[23.25,120.10],[23.38,120.13],[23.50,120.13],[23.62,120.15],[23.75,120.20],[23.88,120.26],[24.00,120.31],[24.10,120.40],[24.20,120.47],[24.30,120.52],[24.42,120.60],[24.55,120.69],[24.68,120.82],[24.80,120.90],[24.90,121.00],[25.00,121.06],[25.06,121.16],[25.11,121.28],[25.17,121.40],[25.22,121.45],[25.28,121.51]];
/* 離島：澎湖、小琉球、綠島、蘭嶼；金門與馬祖以「位置示意」放在近處 */
const ISLETS = [
  { name: '澎湖', poly: [[23.66,119.55],[23.64,119.62],[23.58,119.69],[23.52,119.66],[23.55,119.58],[23.61,119.52]] },
  { name: '小琉球', c: [22.34, 120.37], r: 0.025 },
  { name: '綠島', c: [22.66, 121.49], r: 0.03 },
  { name: '蘭嶼', c: [22.05, 121.55], r: 0.05 },
  { name: '金門（位置示意）', c: [24.45, 119.25], r: 0.09, inset: true },
  { name: '馬祖（位置示意）', c: [25.78, 120.45], r: 0.06, inset: true },
];
export const INSET = { 80: [24.45, 119.25], 100: [25.78, 120.45] };

const K = 40, LAT0 = 23.65, LON0 = 120.95, COS = Math.cos(LAT0 * Math.PI / 180);
export const proj = (lat, lon) => new THREE.Vector2((lon - LON0) * K * COS, -(lat - LAT0) * K);

const SPINE = [[25.0,121.55],[24.6,121.38],[24.2,121.2],[23.6,120.98],[23.0,120.85],[22.4,120.76],[22.0,120.8]].map(([a, b]) => proj(a, b));
const COAST_RANGE = [[23.95,121.52],[23.3,121.36],[22.8,121.17]].map(([a, b]) => proj(a, b));
const OUT = TAIWAN.map(([a, b]) => proj(a, b));

function segDist(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / (abx * abx + aby * aby)));
  const dx = p.x - (a.x + abx * t), dy = p.y - (a.y + aby * t);
  return { d: Math.hypot(dx, dy), t };
}
function polyDist(p, pts, closed) {
  let best = 1e9, bi = 0, bt = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const r = segDist(p, pts[i], pts[(i + 1) % pts.length]);
    if (r.d < best) { best = r.d; bi = i; bt = r.t; }
  }
  return { d: best, u: (bi + bt) / n };
}
export function inside(p, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
const noise = (x, z) => Math.sin(x * 0.9 + Math.sin(z * 0.37) * 2) * Math.cos(z * 0.71 + Math.sin(x * 0.53)) * 0.5
  + Math.sin(x * 2.3 + z * 1.7) * 0.18 + Math.cos(x * 4.1 - z * 3.3) * 0.08;

/** 島嶼高度（單位：場景單位） */
export function heightAt(x, z) {
  const p = new THREE.Vector2(x, z);
  if (!inside(p, OUT)) return -1.2;
  const coast = polyDist(p, OUT, true).d;
  const s = polyDist(p, SPINE, false);
  const peak = 3.5 + 6.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, (s.u - 0.05) / 0.85)));
  let h = peak * Math.exp(-((s.d / 11) ** 2)) * (0.75 + 0.45 * noise(x * 0.35, z * 0.35));
  const c = polyDist(p, COAST_RANGE, false);
  h += 2.4 * Math.exp(-((c.d / 3.2) ** 2)) * (0.8 + 0.3 * noise(x, z));
  const yms = proj(25.17, 121.55);
  h += 2.6 * Math.exp(-(((x - yms.x) ** 2 + (z - yms.y) ** 2) / 14));
  h = Math.max(0, h) + 0.25 + 0.15 * noise(x * 1.3, z * 1.3);
  return h * smooth(0, 3.5, coast) + 0.08;
}

function colorFor(h, c) {
  if (h < 0.4) c.setRGB(0.86, 0.80, 0.58);
  else if (h < 1.5) c.setRGB(0.43, 0.66, 0.33);
  else if (h < 4) c.setRGB(0.27, 0.52, 0.27);
  else if (h < 7) c.setRGB(0.36, 0.42, 0.27);
  else if (h < 8.6) c.setRGB(0.52, 0.47, 0.40);
  else c.setRGB(0.62, 0.60, 0.56);
  return c;
}

export function buildIsland(places, onProgress = () => {}) {
  const group = new THREE.Group();
  group.name = 'island';

  // ── 地形網格 ──
  const minX = proj(23, 119.95).x, maxX = proj(23, 122.08).x;
  const minZ = proj(25.38, 121).y, maxZ = proj(21.85, 121).y;
  const W = maxX - minX, D = maxZ - minZ, SX = 120, SZ = 220;
  const geo = new THREE.PlaneGeometry(W, D, SX, SZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(minX + W / 2, 0, minZ + D / 2);
  const pos = geo.attributes.position, colors = new Float32Array(pos.count * 3), col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = heightAt(pos.getX(i), pos.getZ(i));
    pos.setY(i, h);
    colorFor(h, col).toArray(colors, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const land = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  land.receiveShadow = true; land.castShadow = true;
  group.add(land);
  onProgress(0.5);

  // ── 離島 ──
  for (const isl of ISLETS) {
    const pts = isl.poly ? isl.poly.map(([a, b]) => proj(a, b))
      : Array.from({ length: 14 }, (_, i) => { const t = (i / 14) * Math.PI * 2; return proj(isl.c[0] + Math.sin(t) * isl.r * 0.8, isl.c[1] + Math.cos(t) * isl.r * 1.3); });
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.4, bevelSegments: 2 });
    g.rotateX(-Math.PI / 2);
    const m = mesh(g, M('#8fb46a'), { y: -0.6 });
    group.add(m);
    if (isl.inset) {
      const c = pts.reduce((a, p) => a.add(p), new THREE.Vector2()).multiplyScalar(1 / pts.length);
      const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(9, 0.01, 7)), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.6, gapSize: 0.4, transparent: true, opacity: 0.6 }));
      frame.position.set(c.x, 0.3, c.y); frame.computeLineDistances();
      group.add(frame);
    }
  }

  // ── 海洋（自訂著色器：波光） ──
  const seaMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: { value: 0 }, uDay: { value: 1 } },
    vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform float uDay; varying vec2 vUv; varying vec3 vW;
      void main(){ float r=length(vW.xz)/260.;
        vec3 deep=mix(vec3(.02,.05,.12),vec3(.05,.28,.48),uDay), shallow=mix(vec3(.05,.12,.22),vec3(.18,.55,.68),uDay);
        vec3 c=mix(shallow,deep,smoothstep(.05,.6,r));
        float w=sin(vW.x*.35+uTime*1.2)*sin(vW.z*.31-uTime*.9)+sin((vW.x+vW.z)*.9+uTime*2.)*.4;
        c+=vec3(.9,.95,1.)*smoothstep(1.15,1.4,w)*.18*(.4+uDay);
        gl_FragColor=vec4(c,.93-smoothstep(.7,1.,r)*.6);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const sea = new THREE.Mesh(new THREE.CircleGeometry(320, 64), seaMat);
  sea.rotation.x = -Math.PI / 2; sea.position.y = 0.02;
  group.add(sea);

  // ── 城鎮光點 ──
  const pins = [];
  const pinGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 6);
  const headGeo = new THREE.SphereGeometry(0.55, 14, 10);
  const ringGeo = new THREE.RingGeometry(0.7, 0.95, 24);
  for (const p of places) {
    const ll = INSET[p.id] || [p.lat, p.lon];
    const v = proj(ll[0], ll[1]);
    const h = INSET[p.id] ? 0.5 : heightAt(v.x, v.y);
    const color = REGION_COLOR[p.region];
    const g = new THREE.Group();
    g.position.set(v.x, h, v.y);
    const stick = mesh(pinGeo, M('#ffffff', { flatShading: false }), { y: 1.1, s: [1, 2.2, 1] });
    const head = mesh(headGeo, G(color, 0.7), { y: 2.6, cast: false });
    const ring = mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }), { y: 0.12, rx: -Math.PI / 2, cast: false });
    g.add(stick, head, ring);
    head.userData.pin = p.id;
    group.add(g);
    pins.push({ place: p, group: g, head, ring, base: h, phase: p.id * 0.7, color, active: true });
  }
  onProgress(0.7);

  // ── 會動的物件：船隻環島、飛機、雲 ──
  const movers = [];
  const shipPath = new THREE.CatmullRomCurve3(OUT.filter((_, i) => i % 3 === 0).map((p) => {
    const c = new THREE.Vector2(p.x, p.y), dir = c.clone().sub(new THREE.Vector2(3, -3)).normalize();
    return new THREE.Vector3(p.x + dir.x * 9, 0.2, p.y + dir.y * 9);
  }), true);
  for (let i = 0; i < 6; i++) {
    const ship = new THREE.Group();
    ship.add(box(2.4, 0.6, 0.9, M(i % 2 ? '#c0392b' : '#2c3e50')), box(1, 0.6, 0.7, M('#ecf0f1'), { y: 0.6, x: -0.3 }), cyl(0.12, 0.12, 0.6, M('#333'), { y: 1.2, x: -0.4 }));
    ship.scale.setScalar(0.9);
    group.add(ship);
    movers.push({ obj: ship, path: shipPath, u: i / 6, speed: (i % 2 ? 1 : -1) * 0.006 });
  }
  const plane = new THREE.Group();
  plane.add(cyl(0.3, 0.2, 3.2, M('#f5f5f5'), { rz: Math.PI / 2, base: false }), box(0.6, 0.08, 4, M('#d0d6df'), { base: false }), box(0.4, 0.06, 1.4, M('#c0392b'), { x: -1.4, y: 0.2, base: false }), box(0.4, 0.8, 0.06, M('#c0392b'), { x: -1.4, y: 0.45, base: false }));
  group.add(plane);
  const clouds = [];
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 4; k++) c.add(mesh(new THREE.IcosahedronGeometry(1.6 + Math.random() * 1.6, 0), cloudMat, { x: k * 1.8, y: Math.random() * 0.8, z: Math.random() * 1.2, cast: true, receive: false }));
    c.position.set(-60 + Math.random() * 120, 16 + Math.random() * 6, -75 + Math.random() * 150);
    c.userData.v = 0.6 + Math.random() * 0.8;
    group.add(c); clouds.push(c);
  }

  // ── 指北針與比例尺 ──
  const north = new THREE.Group();
  north.add(cone(1.4, 3.6, G('#e74c3c', 0.4), { rx: -Math.PI / 2, base: false }));
  const nTex = canvasTex(64, 64, (ctx) => { ctx.fillStyle = '#fff'; ctx.font = `800 48px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('北', 32, 34); });
  const nSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nTex })); nSprite.scale.set(3, 3, 1); nSprite.position.set(0, 2.5, 0);
  north.add(nSprite);
  north.position.set(26, 1, -62);
  group.add(north);

  const tmp = new THREE.Vector3();
  function update(t, dt) {
    seaMat.uniforms.uTime.value = t;
    for (const pn of pins) {
      const k = pn.active ? 1 : 0.35;
      pn.head.position.y = 2.6 + Math.sin(t * 2 + pn.phase) * 0.18;
      pn.head.scale.setScalar(k * (pn.hover ? 1.45 : 1));
      const r = ((t * 0.6 + pn.phase) % 1);
      pn.ring.scale.setScalar(0.6 + r * 1.6);
      pn.ring.material.opacity = (1 - r) * 0.7 * k;
    }
    for (const m of movers) {
      m.u = (m.u + m.speed * dt + 1) % 1;
      m.path.getPointAt(m.u, m.obj.position);
      m.path.getTangentAt(m.u, tmp);
      m.obj.rotation.y = Math.atan2(-tmp.z, tmp.x) + (m.speed < 0 ? Math.PI : 0);
      m.obj.position.y = 0.15 + Math.sin(t * 2 + m.u * 40) * 0.08;
    }
    const a = t * 0.08;
    plane.position.set(Math.cos(a) * 55, 24, Math.sin(a) * 75);
    const vx = -Math.sin(a) * 55, vz = Math.cos(a) * 75;
    plane.rotation.set(0, Math.atan2(-vz, vx), 0);
    plane.rotateX(-0.25);
    for (const c of clouds) { c.position.x += c.userData.v * dt; if (c.position.x > 70) c.position.x = -70; }
  }

  function setFilter(fn) { for (const pn of pins) pn.active = fn(pn.place); }

  return { group, pins, update, setFilter, outline: OUT };
}
