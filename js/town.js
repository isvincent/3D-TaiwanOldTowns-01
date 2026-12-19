import * as THREE from 'three';
import { rng, M, G, W, mesh, box, cyl, sph, cone, canvasTex, signTex, FONT, featuredItems, setGlowBucket, forgetGlow, getNight, eraOf } from './util.js';
import { Person, makeCat, makeCrab } from './people.js';

/* ───────── 共用小工具 ───────── */
const softDot = (() => {
  let t;
  return () => t || (t = canvasTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  }));
})();

/** 粒子發射器：煙、蒸氣、水霧、火花 */
class Emitter {
  constructor(pos, { count = 40, color = '#dddddd', size = 2.2, rise = 1.6, spread = 0.5, life = 4, drift = 0.4, opacity = 0.55, additive = false } = {}) {
    this.o = { count, rise, spread, life, drift };
    this.origin = pos.clone();
    const geo = new THREE.BufferGeometry();
    this.p = new Float32Array(count * 3); this.age = new Float32Array(count); this.v = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) this.reset(i, Math.random() * life);
    geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, map: softDot(), transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true }));
    this.points.frustumCulled = false;
    this.boost = 0;
  }
  reset(i, age = 0) {
    const s = this.o.spread;
    this.p[i * 3] = this.origin.x + (Math.random() - 0.5) * s;
    this.p[i * 3 + 1] = this.origin.y;
    this.p[i * 3 + 2] = this.origin.z + (Math.random() - 0.5) * s;
    this.v[i * 3] = (Math.random() - 0.5) * this.o.drift; this.v[i * 3 + 1] = this.o.rise * (0.7 + Math.random() * 0.6); this.v[i * 3 + 2] = (Math.random() - 0.5) * this.o.drift;
    this.age[i] = age;
  }
  update(dt, wind = 0) {
    const k = 1 + this.boost * 2;
    this.boost = Math.max(0, this.boost - dt * 0.5);
    for (let i = 0; i < this.o.count; i++) {
      this.age[i] += dt * k;
      if (this.age[i] > this.o.life) { this.reset(i); continue; }
      this.p[i * 3] += (this.v[i * 3] + wind * 0.3) * dt * k;
      this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt * k;
      this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt * k;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

function waterMat(c1 = '#1f6f8f', c2 = '#6cc2d0', alpha = 0.92) {
  return new THREE.ShaderMaterial({
    transparent: alpha < 1,
    uniforms: { uTime: { value: 0 }, uDay: { value: 1 }, c1: { value: new THREE.Color(c1) }, c2: { value: new THREE.Color(c2) } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime,uDay; uniform vec3 c1,c2; varying vec3 vW;
      void main(){ float w=sin(vW.x*.7+uTime*1.3)*sin(vW.z*.9-uTime)+sin((vW.x-vW.z)*1.7+uTime*2.2)*.35;
        vec3 c=mix(c1,c2,.35+.25*w); c+=vec3(1.)*smoothstep(1.,1.3,w)*.25; c*=mix(.22,1.,uDay);
        gl_FragColor=vec4(c,${alpha.toFixed(2)});
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
}

function fallsMat() {
  return new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uDay: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime,uDay; varying vec2 vUv;
      void main(){ float s=fract(vUv.y*6.+uTime*1.8+sin(vUv.x*40.)*.3); float st=smoothstep(.0,.5,s)*smoothstep(1.,.6,s);
        vec3 c=mix(vec3(.55,.75,.85),vec3(1.),st*.8); c*=mix(.3,1.,uDay);
        gl_FragColor=vec4(c,.75+.2*st);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
}

/** 曲線燕尾屋脊（閩南廟宇、街屋屋頂） */
function swallowRoof(w, d, h, color, ridgeColor = '#e67e22') {
  const g = new THREE.Group();
  const shape = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  geo.translate(0, 0, -w / 2); geo.rotateY(Math.PI / 2);
  g.add(mesh(geo, M(color)));
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-w / 2 - 0.9, h + 1.0, 0), new THREE.Vector3(-w / 2 + 0.6, h + 0.12, 0),
    new THREE.Vector3(w / 2 - 0.6, h + 0.12, 0), new THREE.Vector3(w / 2 + 0.9, h + 1.0, 0)]);
  g.add(mesh(new THREE.TubeGeometry(curve, 24, 0.17, 6, false), M(ridgeColor)));
  g.add(sph(0.35, G('#f1c40f', 0.4), { y: h + 0.6 }));
  return g;
}
function gableRoof(w, d, h, color) {
  const shape = new THREE.Shape([new THREE.Vector2(-d / 2 - 0.4, 0), new THREE.Vector2(d / 2 + 0.4, 0), new THREE.Vector2(0, h)]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w + 0.6, bevelEnabled: false });
  geo.translate(0, 0, -(w + 0.6) / 2); geo.rotateY(Math.PI / 2);
  return mesh(geo, M(color));
}
function hipRoof(w, d, h, color) {
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1); geo.rotateY(Math.PI / 4); geo.translate(0, 0.5, 0);
  return mesh(geo, M(color), { s: [w + 0.8, h, d + 0.8] });
}
function tree(r, kind = 'round') {
  const g = new THREE.Group();
  const s = 0.8 + r() * 0.6;
  g.add(cyl(0.18 * s, 0.25 * s, 1.6 * s, M('#6d4c41')));
  if (kind === 'pine') g.add(cone(1.1 * s, 3 * s, M('#2e6b3a'), { y: 1.2 * s }, 7));
  else if (kind === 'palm') { for (let i = 0; i < 6; i++) g.add(box(0.25, 0.05, 1.8, M('#3d8b3d'), { y: 1.7 * s, ry: i, rx: 0.5, base: false })); g.children[0].scale.y = 2; }
  else g.add(sph(1.2 * s, M(r.pick(['#4d8f3a', '#3f7d35', '#5a9e45'])), { y: 2.2 * s }, 7));
  return g;
}

/* ───────── 主函式 ───────── */
export function buildTown(place, places) {
  const r = rng(place.id * 97 + 13);
  const T = new Set(place.themes);
  const env = place.env;
  const group = new THREE.Group(); group.name = 'town';
  const updaters = [];          // (dt, t, S) => void
  const clickables = [];        // meshes with userData.click
  const people = [];
  const colliders = [];         // {x,y,z,w,h,d}
  const emitters = [];
  const waters = [];
  const glowBucket = [];
  const pois = [];              // 導覽鏡頭焦點
  const disposables = [];
  setGlowBucket(glowBucket);
  const S = { train: 0, boat: 0, wind: 4 + r() * 6, crowd: 0, rpm: 0, extra: {} }; // 給儀表板讀
  const items = featuredItems(place);

  const add = (o) => { group.add(o); return o; };
  const click = (obj, fn, hint) => { obj.traverse((m) => { if (m.isMesh) { m.userData.click = fn; m.userData.hint = hint; clickables.push(m); } }); return obj; };
  const collide = (x, y, z, w, h, d) => colliders.push({ x, y, z, w, h, d });
  const emit = (pos, o) => { const e = new Emitter(pos, o); add(e.points); emitters.push(e); return e; };
  const poi = (name, x, y, z, dist = 26) => pois.push({ name, pos: new THREE.Vector3(x, y, z), dist });

  /* ── 地面與環境 ── */
  const grass = { sea: '#86b25f', river: '#7fae5a', lake: '#7cab58', mountain: '#6f9f4f', plain: '#8bb661' }[env];
  if (env === 'sea') {
    add(mesh(new THREE.PlaneGeometry(220, 112), M(grass), { rx: -Math.PI / 2, z: -45, cast: false }));
    add(mesh(new THREE.PlaneGeometry(220, 6), M('#e3d3a4'), { rx: -Math.PI / 2, z: 13.5, y: -0.02, cast: false }));
    const sea = mesh(new THREE.PlaneGeometry(260, 120), waterMat('#1a6a93', '#5fc0d6', 1), { rx: -Math.PI / 2, z: 75, y: -0.12, cast: false });
    add(sea); waters.push(sea.material);
  } else {
    add(mesh(new THREE.CircleGeometry(130, 48), M(grass), { rx: -Math.PI / 2, cast: false }));
  }
  if (env === 'river') {
    const rv = mesh(new THREE.PlaneGeometry(260, 9), waterMat('#2a6f7f', '#79b9c4', 1), { rx: -Math.PI / 2, z: 18, y: 0.05, cast: false });
    add(rv); waters.push(rv.material);
    add(box(260, 0.5, 0.6, M('#9a9488'), { z: 13.3 })); add(box(260, 0.5, 0.6, M('#9a9488'), { z: 22.7 }));
    poi('河岸', 0, 0, 18, 30);
    for (let i = 0; i < 12; i++) { const t = tree(r, r() < 0.3 ? 'pine' : 'round'); t.position.set(-60 + i * 10 + r() * 4, 0, 25 + r() * 4); t.scale.setScalar(0.8); add(t); }
  }
  const hasLake = env === 'lake' || (T.has('lake') && (env === 'mountain' || env === 'plain'));
  if (hasLake) {
    const lk = mesh(new THREE.CircleGeometry(10, 40), waterMat('#2f7d79', '#8fd3c2', 1), { rx: -Math.PI / 2, x: -18, z: 26, y: 0.05, cast: false });
    add(lk); waters.push(lk.material);
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = 3 + r() * 6;
      add(cyl(0.6, 0.6, 0.05, M('#3e8e41'), { x: -18 + Math.cos(a) * d, z: 26 + Math.sin(a) * d, y: 0.06 }, 10));
      if (r() < 0.4) add(cone(0.22, 0.4, M('#f48fb1'), { x: -18 + Math.cos(a) * d, z: 26 + Math.sin(a) * d, y: 0.1 }, 6));
    }
    poi('湖潭', -18, 0, 26, 24);
  }
  // 遠山
  const hillCount = env === 'mountain' ? 9 : 5;
  for (let i = 0; i < hillCount; i++) {
    const x = -90 + (180 / (hillCount - 1)) * i + r.range(-8, 8);
    const h = (env === 'mountain' ? 22 : 12) * (0.7 + r() * 0.6);
    add(cone(16 + r() * 10, h, M(r.pick(['#4f7f3f', '#5c8c47', '#47733a'])), { x, z: -70 - r() * 20 }, 7));
  }
  if (env === 'mountain') for (let i = 0; i < 4; i++) add(cone(12, 14 + r() * 8, M('#56864a'), { x: (i % 2 ? 1 : -1) * (55 + r() * 10), z: -20 + i * 14 }, 7));

  /* ── 街道與街屋 ── */
  const isStreet = T.has('street') || T.has('temple') || T.size < 3;
  add(box(76, 0.06, 5, M('#9b948a'), { z: 0, cast: false }));
  for (let i = -36; i <= 36; i += 2.4) add(box(0.06, 0.07, 5, M('#867f76'), { x: i, cast: false }));
  const facadeColors = ['#e8dcc0', '#c96a4a', '#d9c49a', '#9fc5b0', '#e3b98f', '#b9b2a6', '#d98e73', '#f0e6d2'];
  const shopWords = [...items, ...['茶行', '布莊', '中藥', '南北貨', '糕餅', '雜貨', '米店', '冰果室', '餅舖', '五金', '書局', '照相館']].filter((w) => w.length <= 4);
  function shophouse(x, z, face, wd) {
    const g = new THREE.Group();
    const floors = face ? r.int(1, 2) : r.int(2, 3), d = 7, fc = r.pick(facadeColors), body = M(fc);
    const style = r() < 0.55 ? 'baroque' : 'tile';
    g.add(box(wd, 3, d - 1.6, body, { z: -0.8 }));
    g.add(box(0.45, 3, 0.45, body, { x: -wd / 2 + 0.25, z: d / 2 - 0.25 }), box(0.45, 3, 0.45, body, { x: wd / 2 - 0.25, z: d / 2 - 0.25 }));
    g.add(box(wd, 3.2 * (floors - 1) + 0.3, d, body, { y: 3 }));
    const win = W();
    for (let f = 1; f < floors; f++) for (const wx of [-wd / 4, wd / 4]) g.add(box(wd * 0.28, 1.6, 0.1, win, { x: wx, y: 3.4 + (f - 1) * 3.2 + 0.4, z: d / 2 + 0.02 }));
    g.add(box(wd * 0.5, 2.2, 0.1, win, { y: 0.2, z: d / 2 - 1.6 }));
    // 背面也開窗、後門，從任何角度看都像有人住
    for (let f = 0; f < floors; f++) g.add(box(wd * 0.3, 1.3, 0.1, win, { x: f % 2 ? -wd / 5 : wd / 5, y: 0.9 + f * 3.2, z: -d / 2 - 0.02 }));
    g.add(box(1.1, 2.1, 0.1, M('#5b4636'), { x: -wd / 4, z: -d / 2 - 0.03 }));
    const top = 3 + 3.2 * (floors - 1) + 0.3;
    if (style === 'baroque') {
      const sh = new THREE.Shape(); const hw = wd / 2;
      sh.moveTo(-hw, 0); sh.lineTo(hw, 0); sh.lineTo(hw, 1.1); sh.lineTo(hw * 0.45, 1.1);
      sh.absarc(0, 1.1, hw * 0.45, 0, Math.PI, false); sh.lineTo(-hw, 1.1); sh.lineTo(-hw, 0);
      const pg = new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: false });
      g.add(mesh(pg, M(r.pick(['#f3ead6', '#e9d3b0', '#d7b98e'])), { y: top, z: d / 2 - 0.35 }));
      g.add(sph(0.22, M('#c0392b'), { y: top + 1.1 + wd * 0.22, z: d / 2 - 0.1 }));
    } else g.add(gableRoof(wd, d, 1.6, '#7b3b2a').translateY(top));
    const word = r.pick(shopWords);
    const sign = mesh(new THREE.PlaneGeometry(wd * 0.78, 0.75), new THREE.MeshStandardMaterial({ map: signTex(word, { bg: r.pick(['#8b1e1e', '#1f3a5f', '#2d5a27', '#3b2f2f']) }), roughness: 0.6 }), { y: 3.25, z: d / 2 + 0.06, cast: false });
    g.add(sign);
    if (r() < 0.6) { const lan = sph(0.3, G('#e74c3c', 0.6), { x: wd / 2 - 0.6, y: 2.4, z: d / 2 + 0.1, s: [1, 1.3, 1] }); g.add(lan); }
    g.position.set(x, 0, z); g.rotation.y = face;
    add(g);
    collide(x, (top + 1) / 2, z, wd, top + 1, d);
    return g;
  }
  const nHouses = isStreet ? 12 : 5;
  const span = nHouses * 5.4;
  for (let i = 0; i < nHouses; i++) {
    const x = -span / 2 + 2.7 + i * 5.4;
    if (Math.abs(x + 6) < 4 && T.has('rail')) continue; // 留給平交道小路
    shophouse(x, -6.5, 0, 5);
    if (isStreet && env !== 'sea' && i % 3 !== 1) shophouse(x, 6.5, Math.PI, 5);
  }
  poi('老街', 0, 2, 0, 24);
  // 燈籠串
  if (isStreet) {
    for (let i = 0; i < 6; i++) {
      const x = -15 + i * 6;
      const string = new THREE.Group();
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 5.5, -3), new THREE.Vector3(x, 4.6, 0), new THREE.Vector3(x, 5.5, 3));
      string.add(mesh(new THREE.TubeGeometry(curve, 8, 0.025, 4), M('#333'), { cast: false }));
      for (let k = 1; k < 5; k++) { const p = curve.getPoint(k / 5); string.add(sph(0.25, G(k % 2 ? '#e74c3c' : '#f39c12', 0.7), { x: p.x, y: p.y - 0.35, z: p.z, s: [1, 1.3, 1] }, 8)); }
      add(string);
      updaters.push((dt, t) => { string.rotation.x = Math.sin(t * 1.3 + i) * 0.04 * (S.wind / 6); });
    }
  }
  // 攤販
  const stallCount = isStreet ? 4 : 2;
  for (let i = 0; i < stallCount; i++) {
    const x = -20 + i * (40 / stallCount) + 4, z = env === 'sea' ? 4 : 3.6;
    const st = new THREE.Group();
    st.add(box(2.2, 0.9, 1.1, M('#8d6e63')), cyl(0.04, 0.04, 2.3, M('#555'), { y: 0 }), cone(1.7, 0.7, M(r.pick(['#e74c3c', '#3498db', '#f1c40f', '#27ae60'])), { y: 2.2 }, 8));
    st.add(box(1.8, 0.25, 0.8, M(r.pick(['#f6e58d', '#ffbe76', '#badc58', '#dff9fb'])), { y: 0.9 }));
    const word = items[i % Math.max(1, items.length)] || '小吃';
    st.add(mesh(new THREE.PlaneGeometry(1.6, 0.45), new THREE.MeshBasicMaterial({ map: signTex(word, { bg: '#fff3d6', fg: '#8b1e1e', border: '#c0392b' }) }), { y: 1.25, z: 0.57, cast: false }));
    st.position.set(x, 0, z); st.rotation.y = Math.PI;
    add(st); collide(x, 0.6, z, 2.2, 1.2, 1.1);
    const v = new Person(r, 'vendor', { pos: new THREE.Vector3(x, 0, z + 1.2), face: Math.PI });
    v.root.rotation.y = Math.PI; people.push(v);
  }

  /* ── 大螢幕（播放本地影片）與資訊看板 ── */
  const video = document.createElement('video');
  video.src = place.video; video.crossOrigin = 'anonymous'; video.loop = true; video.playsInline = true; video.preload = 'none'; video.poster = place.poster;
  const posterTex = new THREE.TextureLoader().load(place.poster); posterTex.colorSpace = THREE.SRGBColorSpace;
  const vtex = new THREE.VideoTexture(video); vtex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: posterTex, toneMapped: false });
  const led = new THREE.Group();
  led.add(box(0.5, 3, 0.5, M('#444'), { x: -2 }), box(0.5, 3, 0.5, M('#444'), { x: 2 }), box(6, 10, 0.5, M('#1b1b1b'), { y: 3 }));
  const screen = mesh(new THREE.PlaneGeometry(5.4, 9.6), screenMat, { y: 8, z: 0.27, cast: false });
  led.add(screen);
  const playIcon = mesh(new THREE.CircleGeometry(1, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }), { y: 8, z: 0.32, cast: false });
  led.add(playIcon);
  led.position.set(36, 0, -8); led.rotation.y = -0.55;
  add(led); collide(36, 6.5, -8, 6, 13, 3);
  click(led, (api) => {
    if (video.paused) { screenMat.map = vtex; screenMat.needsUpdate = true; video.muted = !api.soundOn(); video.play().catch(() => {}); playIcon.visible = false; return '大螢幕播放：' + place.name + '小鳥視角影片'; }
    video.pause(); playIcon.visible = true; return '大螢幕暫停';
  }, '點擊播放 / 暫停影片');
  poi('戶外大螢幕', 36, 8, -8, 22);
  disposables.push(() => { video.pause(); video.removeAttribute('src'); video.load(); vtex.dispose(); posterTex.dispose(); });

  const boardTex = canvasTex(512, 288, () => {});
  const board = new THREE.Group();
  board.add(box(0.4, 3.2, 0.4, M('#333'), { x: -2.4 }), box(0.4, 3.2, 0.4, M('#333'), { x: 2.4 }), box(6.4, 3.8, 0.4, M('#222'), { y: 3.1 }));
  board.add(mesh(new THREE.PlaneGeometry(6, 3.4), new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false }), { y: 5, z: 0.21, cast: false }));
  board.position.set(-36, 0, -6); board.rotation.y = 0.55;
  add(board); collide(-36, 3.5, -6, 6.4, 7, 2);
  poi('電子看板', -36, 5, -6, 18);
  let boardLine = 0;
  function drawBoard(t, lineIdx) {
    const { ctx } = boardTex.userData; const w = 512, h = 288;
    ctx.fillStyle = '#050a05'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ff9f1a'; ctx.font = `700 34px ${FONT}`; ctx.textBaseline = 'top';
    ctx.fillText(`${place.name}｜${place.county}`, 18, 14);
    const now = new Date(); ctx.fillStyle = '#4cd137'; ctx.font = `700 28px monospace`;
    ctx.textAlign = 'right'; ctx.fillText(now.toTimeString().slice(0, 8), w - 16, 18); ctx.textAlign = 'left';
    ctx.fillStyle = '#333'; ctx.fillRect(18, 62, w - 36, 2);
    const line = place.lines[lineIdx] || '';
    ctx.fillStyle = '#ffe082'; ctx.font = `500 26px ${FONT}`;
    const chars = [...line]; let row = '', y = 78;
    for (const ch of chars) { if (ctx.measureText(row + ch).width > w - 40) { ctx.fillText(row, 18, y); row = ''; y += 34; } row += ch; }
    ctx.fillText(row, 18, y);
    const yr = place.years.find((q) => q.line === lineIdx);
    ctx.fillStyle = '#00d2d3'; ctx.font = `700 24px ${FONT}`;
    const extra = S.extra.board ? S.extra.board(t) : `影片 ${place.sec} 秒・${place.region}`;
    ctx.fillText((yr ? `${yr.y} 年・${eraOf(yr.y).name}時期　` : '') + extra, 18, h - 44);
    boardTex.needsUpdate = true;
  }

  /* ── 鐵道、車站、列車、平交道 ── */
  if (T.has('rail')) {
    const zR = -13;
    add(box(200, 0.2, 2.6, M('#8a7f73'), { z: zR, cast: false }));
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 0.12, 2.4), M('#5d4037'), 120);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 120; i++) { m4.makeTranslation(-90 + i * 1.5, 0.25, zR); sleepers.setMatrixAt(i, m4); }
    sleepers.receiveShadow = true; add(sleepers);
    add(box(200, 0.15, 0.12, M('#b0b0b0', { metalness: 0.6 }), { z: zR - 0.72, y: 0.3 })); add(box(200, 0.15, 0.12, M('#b0b0b0', { metalness: 0.6 }), { z: zR + 0.72, y: 0.3 }));
    // 車站
    add(box(18, 1, 3, M('#c8c2b6'), { x: 14, z: zR - 3 }));
    const stn = new THREE.Group();
    stn.add(box(10, 3.4, 5, M('#d9c7a3')), box(2, 2.4, 0.1, W(), { x: -2, y: 0.4, z: 2.55 }), box(2, 2.4, 0.1, W(), { x: 2, y: 0.4, z: 2.55 }));
    stn.add(gableRoof(10, 5, 2, '#4a4a4a').translateY(3.4));
    stn.add(mesh(new THREE.PlaneGeometry(4.4, 0.9), new THREE.MeshBasicMaterial({ map: signTex(place.name + '車站', { bg: '#fdfdfd', fg: '#1e3799', border: '#1e3799' }) }), { y: 3, z: 2.62, cast: false }));
    stn.position.set(14, 0, zR - 7.5); add(stn); collide(14, 2.5, zR - 7.5, 10, 5.5, 5);
    // 月台時鐘
    const clockTex = canvasTex(128, 128, () => {});
    const clk = new THREE.Group(); clk.add(cyl(0.08, 0.08, 3, M('#333')), mesh(new THREE.CircleGeometry(0.7, 24), new THREE.MeshBasicMaterial({ map: clockTex }), { y: 3.2, cast: false }));
    clk.position.set(8, 1, zR - 2.6); add(clk);
    updaters.push((dt, t) => {
      if ((t * 2 | 0) === clk.userData.k) return; clk.userData.k = t * 2 | 0;
      const { ctx } = clockTex.userData; const d = new Date();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(64, 64, 62, 0, 7); ctx.fill(); ctx.strokeStyle = '#222'; ctx.lineWidth = 6; ctx.stroke();
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ctx.fillStyle = '#222'; ctx.fillRect(64 + Math.sin(a) * 50 - 2, 64 - Math.cos(a) * 50 - 2, 4, 4); }
      const hand = (a, l, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64 + Math.sin(a) * l, 64 - Math.cos(a) * l); ctx.stroke(); };
      hand(((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, 30, 6); hand(d.getMinutes() / 60 * Math.PI * 2, 44, 4);
      ctx.strokeStyle = '#c0392b'; hand(d.getSeconds() / 60 * Math.PI * 2, 48, 2); clockTex.needsUpdate = true;
    });
    // 列車
    const sugar = T.has('sugar');
    const train = new THREE.Group();
    const bodyC = sugar ? '#f1c40f' : r.pick(['#2e86de', '#1e3799', '#e15f41']);
    const cars = sugar ? 4 : 3, carL = sugar ? 4 : 7;
    for (let c = 0; c < cars; c++) {
      const car = new THREE.Group();
      car.add(box(carL, sugar ? 1.4 : 2.6, 2.2, M(c === 0 ? bodyC : sugar ? '#8d6e63' : '#f5f6fa'), { y: 0.7 }));
      if (!sugar) { car.add(box(carL, 0.5, 2.25, M(bodyC), { y: 1.5 })); for (let k = 0; k < 3; k++) car.add(box(1.2, 0.8, 2.25, W('#2c3e50', '#fff2c7', 1), { x: -carL / 2 + 1.4 + k * 2.1, y: 2.4 })); }
      else if (c > 0) car.add(box(carL - 0.4, 0.8, 1.8, M('#7cb342'), { y: 2.1 }));
      for (const wx of [-carL / 2 + 1, carL / 2 - 1]) for (const wz of [-0.8, 0.8]) car.add(cyl(0.38, 0.38, 0.2, M('#222'), { x: wx, y: 0.38, z: wz, rx: Math.PI / 2, base: false }));
      car.position.x = -c * (carL + 0.4);
      train.add(car);
    }
    const headlight = sph(0.25, G('#fff7c2', 1.2), { x: carL / 2 + 0.05, y: 1.4 }); train.add(headlight);
    train.position.set(-60, 0.3, zR); add(train);
    let tx = -60, v = 8, boost = 0, dwell = 0;
    click(train, (api) => { boost = 4; api.sfx('horn'); return '列車鳴笛加速！'; }, '點擊鳴笛加速');
    // 平交道
    const xing = new THREE.Group();
    const arm = new THREE.Group(); arm.add(box(6, 0.2, 0.2, M('#ffffff'), { x: 3, base: false })); for (let k = 0; k < 3; k++) arm.add(box(0.8, 0.22, 0.22, M('#c0392b'), { x: 1 + k * 2, base: false }));
    arm.position.set(0.3, 1.4, 0);
    const lampA = sph(0.22, G('#ff3b30', 0.2)), lampB = sph(0.22, G('#ff3b30', 0.2));
    lampA.position.set(-0.3, 2.6, 0.25); lampB.position.set(0.3, 2.6, 0.25);
    xing.add(cyl(0.1, 0.1, 3, M('#f5f5f5')), box(1.2, 0.5, 0.1, M('#222'), { y: 2.35, z: 0.2 }), lampA, lampB, arm);
    xing.position.set(-9.5, 0, zR + 2.2); add(xing);
    add(box(4, 0.08, 14, M('#9b948a'), { x: -6, z: -9, cast: false }));
    updaters.push((dt, t, ctx) => {
      const stationX = 14 + carL;
      if (dwell > 0) { dwell -= dt; v = 0; if (dwell <= 0) v = 0.5; }
      else {
        const target = 8 + boost * 3;
        const toStn = stationX - tx;
        if (toStn > 0 && toStn < 14 && !boost) v = Math.max(1.2, Math.min(v, toStn * 0.7));
        else v += (target - v) * Math.min(1, dt * 0.6);
        if (toStn > 0 && toStn < 0.3 && !boost) { dwell = 4; tx = stationX; }
      }
      boost = Math.max(0, boost - dt * 0.4);
      tx += v * dt; if (tx > 110) tx = -100;
      train.position.x = tx;
      S.train = v * 9;
      const near = tx > -32 && tx < 15;
      arm.rotation.z = THREE.MathUtils.lerp(arm.rotation.z, near ? 0 : 1.45, dt * 3);
      const blink = near && (t * 2 % 1) < 0.5;
      lampA.material.emissiveIntensity = blink ? 3 : 0.1; lampB.material.emissiveIntensity = near && !blink ? 3 : 0.1;
      if (near && !xing.userData.dinged) { xing.userData.dinged = true; ctx.sfx('ding'); }
      if (!near) xing.userData.dinged = false;
    });
    S.extra.board = () => (dwell > 0 ? `列車停靠中・${Math.ceil(dwell)} 秒後開車` : `下一班列車 ${Math.max(0, Math.round((14 + carL - (tx > 14 + carL ? tx - 210 : tx)) / 8))} 秒進站`);
    const staff = new Person(r, 'staff', { pos: new THREE.Vector3(18, 1, zR - 3), face: 0 }); people.push(staff);
    poi('車站與列車', 14, 2, zR - 4, 24);
  }

  /* ── 後方地標區（最多三個） ── */
  const slots = [{ x: 0, z: -27 }, { x: -25, z: -27 }, { x: 25, z: -27 }];
  const order = ['fort', 'temple', 'church', 'mine', 'kiln', 'sugar', 'spring', 'falls', 'tea', 'wood'];
  if ([1, 6, 19, 38, 53, 60, 72, 100, 80].includes(place.id)) order.unshift(order.splice(0, 1)[0]);
  const marks = order.filter((k) => T.has(k));
  while (marks.length < 3) marks.push(marks.includes('banyan') ? (marks.includes('dorm') ? 'house3' : 'dorm') : 'banyan');
  const templeName = (() => {
    const txt = place.lines.join('');
    const m = txt.match(/([\u4e00-\u9fa5]{2,5}?(?:宮|寺|廟|殿))/g);
    if (!m) return '福德祠';
    const stop = '年在的是與和到了後前讓座間有被讓從於以及為將成此這';
    let s = m[0]; while (s.length > 2 && stop.includes(s[0])) s = s.slice(1);
    return s;
  })();

  const B = {
    temple(x, z) {
      const g = new THREE.Group();
      g.add(box(14, 0.6, 18, M('#a9a39a'), { z: 1 }));
      const red = M('#b0392b');
      g.add(box(11, 4, 6, red, { y: 0.6, z: -2 }));
      g.add(swallowRoof(11.5, 7.4, 2.4, '#d35400', '#16a085').translateY(4.6).translateZ(-2));
      g.add(box(7, 3.2, 3, red, { y: 0.6, z: 3 }));
      g.add(swallowRoof(7.5, 4.2, 1.6, '#e67e22', '#1abc9c').translateY(3.8).translateZ(3));
      for (const px of [-3, -1.2, 1.2, 3]) g.add(cyl(0.22, 0.22, 3.2, M('#7b241c'), { x: px, y: 0.6, z: 4.6 }));
      g.add(box(2.4, 2.4, 0.1, M('#5b1a12'), { y: 0.6, z: 4.55 }));
      g.add(mesh(new THREE.PlaneGeometry(3.2, 0.9), new THREE.MeshStandardMaterial({ map: signTex(templeName, { bg: '#1c1c1c', fg: '#f1c40f', border: '#c0392b' }) }), { y: 3.5, z: 4.62, cast: false }));
      for (const lx of [-2.6, 2.6]) g.add(sph(0.45, G('#e74c3c', 0.8), { x: lx, y: 3, z: 4.9, s: [1, 1.25, 1] }, 10));
      // 香爐
      const burner = new THREE.Group();
      burner.add(cyl(0.9, 0.7, 1, M('#8d6e63', { metalness: 0.5 })), cyl(0.2, 0.2, 0.8, M('#6d4c41'), { y: 1 }), cone(0.5, 0.6, M('#a1887f'), { y: 1.7 }));
      burner.position.set(0, 0.6, 8);
      g.add(burner);
      g.position.set(x, 0, z); add(g); collide(x, 3, z - 1, 12, 6, 9);
      const smoke = emit(new THREE.Vector3(x, 2.6, z + 8), { count: 45, color: '#e8e8e8', size: 1.6, rise: 1.4, spread: 0.6, life: 5, opacity: 0.45 });
      click(burner, (api) => { smoke.boost = 3; api.sfx('bell'); return `${templeName}：香煙裊裊，鐘聲響起`; }, '點擊上香敲鐘');
      people.push(new Person(r, 'elder', { pos: new THREE.Vector3(x + 2, 0.6, z + 7.5), face: Math.PI }));
      poi(templeName, x, 3, z + 2, 22);
    },
    fort(x, z) {
      const g = new THREE.Group();
      const brick = M('#9c4a32'), brick2 = M('#b35b3e');
      if ([38, 53, 60, 80].includes(place.id)) { // 城門 / 樓閣
        g.add(box(26, 5, 3.4, brick));
        g.add(box(5, 3.4, 3.6, M('#3b2a20'), { y: 0 }));
        for (let i = -12; i <= 12; i += 1.6) g.add(box(0.8, 0.8, 3.4, brick2, { x: i, y: 5 }));
        const tower = new THREE.Group();
        tower.add(box(8, 3, 5, M('#c0392b')), swallowRoof(8.6, 5.6, 1.8, '#5d6d7e', '#c0392b').translateY(3));
        if (place.id === 80) { tower.add(box(6, 2.6, 4, M('#c0392b'), { y: 4.8 })); tower.add(swallowRoof(6.6, 4.6, 1.6, '#5d6d7e', '#c0392b').translateY(7.4)); }
        tower.position.y = 5; g.add(tower);
        g.add(mesh(new THREE.PlaneGeometry(3, 0.8), new THREE.MeshStandardMaterial({ map: signTex(place.id === 80 ? '莒光樓' : place.id === 53 ? '鳳儀門' : '城門', { bg: '#f5f0e1', fg: '#222', border: '#7b241c' }) }), { y: 4, z: 1.75, cast: false }));
        collide(x, 4, z, 26, 8, 3.4);
      } else if (place.id === 100) { // 坑道與據點
        g.add(cone(10, 9, M('#7f8c8d'), {}, 7));
        g.add(box(3.4, 3.2, 2, M('#4d5656'), { z: 7.6 }), box(2.4, 2.6, 0.1, M('#111'), { y: 0.1, z: 8.65 }));
        g.add(mesh(new THREE.PlaneGeometry(3.6, 0.7), new THREE.MeshBasicMaterial({ map: signTex('北海坑道', { bg: '#2d3436', fg: '#fff', border: '#d63031' }) }), { y: 3.4, z: 8.66, cast: false }));
        collide(x, 4, z, 14, 8, 14);
      } else { // 城堡＋瞭望台
        g.add(box(18, 3, 14, brick)); g.add(box(13, 2.4, 10, brick2, { y: 3 }));
        for (const [cx, cz] of [[-9, -7], [9, -7], [-9, 7], [9, 7]]) g.add(box(3, 3.6, 3, brick, { x: cx, z: cz }));
        const towerC = place.id === 6 ? '#b03a2e' : '#f5f5f5';
        g.add(cyl(2, 2.2, 5, M(towerC), { y: 5.4 }));
        g.add(cone(2.8, 3.2, M(place.id === 6 ? '#5d4037' : '#c0392b'), { y: 10.4 }, 12));
        for (const cx of [-5, 0, 5]) g.add(cyl(0.22, 0.3, 2.4, M('#2d3436', { metalness: 0.7 }), { x: cx, y: 5.6, z: 5.2, rx: Math.PI / 2, base: false }));
        collide(x, 3, z, 18, 6, 14);
      }
      g.position.set(x, 0, z); add(g);
      click(g, (api) => { api.sfx('boom'); return '砲臺鳴禮炮・' + place.name; }, '點擊鳴炮');
      poi('城堡古蹟', x, 5, z, 30);
    },
    church(x, z) {
      const g = new THREE.Group();
      const c = place.id === 6 ? '#b5503b' : '#f4f1ea';
      g.add(box(8, 5, 12, M(c)), gableRoof(12, 8, 3, '#5d4037').rotateY(Math.PI / 2).translateY(5));
      g.add(box(3.4, 9, 3.4, M(c), { z: 6.5 }), cone(2.4, 4, M('#455a64'), { y: 9, z: 6.5 }, 4));
      g.add(box(0.25, 1.6, 0.25, M('#f1c40f'), { y: 13.4, z: 6.5 }), box(1, 0.25, 0.25, M('#f1c40f'), { y: 14.6, z: 6.5 }));
      g.add(box(1.8, 3, 0.1, W('#5d4037', '#ffd98a', 1), { z: 8.25 }));
      g.position.set(x, 0, z); add(g); collide(x, 4, z, 8, 9, 15);
      click(g, (api) => { api.sfx('bell'); return '教堂鐘聲響起'; }, '點擊敲鐘');
      poi('教堂', x, 5, z, 26);
    },
    mine(x, z) {
      const g = new THREE.Group();
      g.add(cone(13, 14, M('#6b7d5b'), {}, 8));
      g.add(box(4.4, 4, 1.4, M('#6d4c41'), { z: 10.6 }), box(3.2, 3.2, 0.1, M('#0b0b0b'), { z: 11.32 }));
      g.add(mesh(new THREE.PlaneGeometry(3.6, 0.7), new THREE.MeshBasicMaterial({ map: signTex(place.id === 15 ? '瑞三本坑' : '礦坑', { bg: '#f5f0e1', fg: '#222', border: '#333' }) }), { y: 4.4, z: 11.34, cast: false }));
      add(box(1.4, 0.1, 6, M('#5d4037'), { x, z: z + 13, cast: false }));
      g.position.set(x, 0, z); add(g); collide(x, 5, z, 16, 10, 16);
      const carts = [];
      for (let i = 0; i < 3; i++) {
        const cart = new THREE.Group();
        cart.add(box(1.4, 0.9, 1.1, M('#5d6d7e', { metalness: 0.5 }), { y: 0.3 }), box(1.2, 0.3, 0.9, M('#222'), { y: 1.15 }));
        cart.position.set(x, 0, z + 12 + i * 2); add(cart); carts.push(cart);
      }
      let u = 0, cs = 1;
      click(carts[0], (api) => { cs = 4; api.sfx('clank'); return '礦車出坑！'; }, '點擊推礦車');
      updaters.push((dt) => { u = (u + dt * 0.08 * cs) % 2; cs = Math.max(1, cs - dt); const k = u < 1 ? u : 2 - u; carts.forEach((c, i) => (c.position.z = z + 10.6 + k * 1.6 + i * 1.8)); });
      // 空中索道
      const top = new THREE.Vector3(x + 2, 13, z), low = new THREE.Vector3(x + (x > 0 ? -16 : 16), 5, z + 6);
      add(cyl(0.2, 0.3, 5, M('#555'), { x: low.x, z: low.z }));
      add(mesh(new THREE.TubeGeometry(new THREE.LineCurve3(top, low), 4, 0.05, 4), M('#222'), { cast: false }));
      const buckets = [];
      for (let i = 0; i < 4; i++) { const b = box(0.9, 0.8, 0.9, M('#784212'), { base: false }); add(b); buckets.push(b); }
      updaters.push((dt, t) => buckets.forEach((b, i) => { const k = (t * 0.05 + i / 4) % 1; b.position.lerpVectors(top, low, k); b.position.y -= 0.8; }));
      if (place.id === 17 || place.id === 16) { for (let i = 0; i < 6; i++) add(box(10 - i, 1.4, 3, M('#8d8c84'), { x: x + (x > 0 ? -14 : 14), y: i * 1.4, z: z - 6 + i * 2.2 })); }
      const miner = new Person(r, 'miner', { path: new THREE.LineCurve3(new THREE.Vector3(x + 1.8, 0, z + 11.5), new THREE.Vector3(x + 1.8, 0, z + 15.5)) }); people.push(miner);
      if (place.id === 15) for (let i = 0; i < 6; i++) { const cat = makeCat(r); cat.position.set(-12 + r() * 24, 0, 2 + r() * 3); cat.rotation.y = r() * 6; add(cat); updaters.push((dt, t) => { cat.userData.tail.rotation.z = 0.5 + Math.sin(t * 3 + i) * 0.4; }); click(cat, (api) => { api.sfx('meow'); return '喵～猴硐貓村歡迎你'; }, '點貓咪'); }
      poi('礦坑與索道', x, 6, z + 8, 30);
    },
    kiln(x, z) {
      const g = new THREE.Group();
      const slope = new THREE.Group();
      slope.add(box(4, 0.6, 18, M('#a1887f'), { y: -0.3 }));
      const tube = mesh(new THREE.CylinderGeometry(1.6, 1.6, 17, 14, 1, true, 0, Math.PI), M('#8d5a3b'), { rz: Math.PI / 2, ry: Math.PI / 2, y: 0.1 });
      slope.add(tube);
      const fires = [];
      for (let i = 0; i < 5; i++) { const f = sph(0.32, G('#ff6f00', 1.2), { x: 1.55, y: 0.6, z: -7 + i * 3.4 }); slope.add(f); fires.push(f); }
      slope.rotation.x = -0.32; slope.position.set(0, 3, 0);
      g.add(slope, cyl(0.7, 0.9, 6, M('#795548'), { z: 9, y: 5 }));
      const jar = new THREE.LatheGeometry([[0, 0], [0.5, 0.05], [0.75, 0.5], [0.6, 1.1], [0.35, 1.3], [0.4, 1.45]].map(([a, b]) => new THREE.Vector2(a, b)), 12);
      for (let i = 0; i < 14; i++) g.add(mesh(jar, M(r.pick(['#8d6e63', '#5d4037', '#a1887f', '#3e2723'])), { x: 4 + (i % 4) * 1.6, z: 4 + Math.floor(i / 4) * 1.6 }));
      g.position.set(x, 0, z); add(g); collide(x, 3, z, 5, 6, 18);
      const smoke = emit(new THREE.Vector3(x, 11, z + 9), { count: 40, color: '#bbbbbb', size: 2.4, rise: 1.8, spread: 0.8, life: 5, opacity: 0.5 });
      let flare = 0;
      click(g, (api) => { flare = 3; smoke.boost = 3; api.sfx('fire'); return '蛇窯添柴，窯火正旺！'; }, '點擊添柴');
      updaters.push((dt, t) => { flare = Math.max(0, flare - dt); fires.forEach((f, i) => (f.material.emissiveIntensity = 1 + Math.sin(t * 9 + i * 2) * 0.4 + flare)); });
      people.push(new Person(r, 'potter', { pos: new THREE.Vector3(x + 3, 0, z + 9), face: Math.PI }));
      poi('蛇窯', x, 3, z, 24);
    },
    sugar(x, z) {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) { g.add(box(5, 5, 12, M('#d7ccc8'), { x: -5 + i * 5 })); g.add(gableRoof(12, 5, 1.6, '#8d6e63').rotateY(Math.PI / 2).translateY(5).translateZ(-5 + i * 5)); }
      g.add(cyl(0.9, 1.4, 18, M('#a1887f'), { x: 7, z: -4 }));
      g.add(mesh(new THREE.PlaneGeometry(6, 1), new THREE.MeshStandardMaterial({ map: signTex(place.name + '糖廠', { bg: '#fdfdfd', fg: '#5d4037', border: '#8d6e63' }) }), { y: 4.2, z: 6.05, cast: false }));
      g.position.set(x, 0, z); add(g); collide(x, 3, z, 15, 7, 12);
      const smoke = emit(new THREE.Vector3(x + 7, 18, z - 4), { count: 50, color: '#9e9e9e', size: 3, rise: 2, spread: 1, life: 6, drift: 1.2, opacity: 0.5 });
      click(g, (api) => { smoke.boost = 3; api.sfx('horn'); return '糖廠開工，煙囪冒煙！'; }, '點擊開工');
      poi('糖廠', x, 6, z, 30);
    },
    spring(x, z) {
      const g = new THREE.Group();
      g.add(box(9, 3.4, 6, M('#a1887f'), { z: -5 }), hipRoof(9, 6, 2.4, '#3e4a52').translateY(3.4).translateZ(-5));
      for (let i = 0; i < 3; i++) {
        const px = -4 + i * 4, pz = 2 + (i % 2) * 2;
        g.add(cyl(1.7, 1.7, 0.4, M('#8d8c84'), { x: px, z: pz }, 16));
        const w = mesh(new THREE.CircleGeometry(1.5, 20), waterMat('#4fb3a5', '#bff0e6', 1), { rx: -Math.PI / 2, x: px, y: 0.42, z: pz, cast: false }); g.add(w); waters.push(w.material);
        emit(new THREE.Vector3(x + px, 0.5, z + pz), { count: 24, color: '#ffffff', size: 2, rise: 0.9, spread: 2, life: 3.5, opacity: 0.35 });
      }
      g.position.set(x, 0, z); add(g); collide(x, 2, z - 5, 9, 5, 6);
      g.add(mesh(new THREE.PlaneGeometry(3.4, 0.8), new THREE.MeshBasicMaterial({ map: signTex(place.id === 77 ? '冷泉' : '溫泉', { bg: '#fdfdfd', fg: '#c0392b', border: '#2d3436' }) }), { y: 2.6, z: -1.96, cast: false }));
      poi('溫泉', x, 2, z, 20);
    },
    falls(x, z) {
      const g = new THREE.Group();
      const wide = place.id === 14 ? 14 : 5;
      g.add(box(wide + 12, 13, 5, M('#6e6a5f'), { z: -3 }));
      g.add(cone(9, 10, M('#4f7f3f'), { y: 12, z: -3 }, 7));
      const fm = fallsMat(); waters.push(fm);
      g.add(mesh(new THREE.PlaneGeometry(wide, 13), fm, { y: 6.5, z: -0.45, cast: false }));
      const pool = mesh(new THREE.CircleGeometry(wide * 0.7 + 3, 24), waterMat('#2a7f8f', '#a6e3ea', 1), { rx: -Math.PI / 2, y: 0.06, z: 3, cast: false }); g.add(pool); waters.push(pool.material);
      g.position.set(x, 0, z); add(g); collide(x, 6.5, z - 3, wide + 12, 13, 5);
      emit(new THREE.Vector3(x, 0.4, z + 1), { count: 50, color: '#ffffff', size: 2.2, rise: 1.2, spread: wide, life: 2.5, opacity: 0.4 });
      poi('瀑布', x, 6, z, 28);
    },
    tea(x, z) {
      const g = new THREE.Group();
      const bush = new THREE.SphereGeometry(0.5, 7, 5);
      const bushes = new THREE.InstancedMesh(bush, M('#2f7d32'), 400); let n = 0; const m4 = new THREE.Matrix4();
      for (let i = 0; i < 4; i++) {
        const rad = 11 - i * 2.4, y = i * 1.4;
        g.add(cyl(rad, rad + 0.4, 1.4, M(i % 2 ? '#7a5a3a' : '#86643f'), { y }, 28));
        const cnt = Math.floor(rad * 5);
        for (let k = 0; k < cnt && n < 400; k++) { const a = (k / cnt) * Math.PI * 2; m4.compose(new THREE.Vector3(Math.cos(a) * (rad - 0.6), y + 1.6, Math.sin(a) * (rad - 0.6)), new THREE.Quaternion(), new THREE.Vector3(1.2, 0.7, 1.2)); bushes.setMatrixAt(n++, m4); }
      }
      bushes.count = n; bushes.castShadow = true; g.add(bushes);
      g.add(box(2.6, 1.8, 2.2, M('#d7ccc8'), { y: 5.6 }), gableRoof(2.6, 2.2, 1, '#6d4c41').translateY(7.4));
      g.position.set(x, 0, z); add(g); collide(x, 3, z, 20, 6, 20);
      for (let i = 0; i < 3; i++) { const a = 0.6 + i * 0.9; people.push(new Person(r, 'farmer', { pos: new THREE.Vector3(x + Math.cos(a) * 8.6, 1.4, z + Math.sin(a) * 8.6), face: a + Math.PI / 2 })); }
      poi('茶園', x, 3, z, 28);
    },
    wood(x, z) {
      const g = new THREE.Group();
      g.add(box(10, 4, 7, M('#8d6e63')), gableRoof(10, 7, 2, '#5d4037').translateY(4));
      const saw = new THREE.Group(); saw.add(cyl(1.3, 1.3, 0.1, M('#bdc3c7', { metalness: 0.8 }), { rx: Math.PI / 2, base: false })); saw.position.set(6, 1.6, 2); g.add(saw);
      const logGeo = new THREE.CylinderGeometry(0.4, 0.4, 6, 8); logGeo.rotateZ(Math.PI / 2);
      for (let i = 0; i < 9; i++) g.add(mesh(logGeo, M('#a0784c'), { x: -2 + (i % 3) * 0.1, y: 0.4 + Math.floor(i / 3) * 0.75, z: 5 + (i % 3) * 0.85 }));
      g.position.set(x, 0, z); add(g); collide(x, 2, z, 10, 5, 7);
      let sp = 3; click(saw, (api) => { sp = 30; api.sfx('saw'); return '鋸木廠開工！'; }, '點擊啟動鋸台');
      updaters.push((dt) => { saw.rotation.z += sp * dt; sp = Math.max(3, sp - dt * 6); });
      poi('木材廠', x, 3, z, 24);
    },
    banyan(x, z) {
      const g = new THREE.Group();
      g.add(cyl(0.9, 1.4, 4, M('#6d4c41')));
      for (let i = 0; i < 7; i++) g.add(sph(2.6 + r() * 1.4, M(r.pick(['#3f7d35', '#4d8f3a', '#356b2d'])), { x: Math.cos(i) * 3, y: 5 + r() * 1.5, z: Math.sin(i) * 3 }, 7));
      for (let i = 0; i < 8; i++) g.add(cyl(0.05, 0.05, 3, M('#5d4037'), { x: Math.cos(i * 0.8) * 3.5, y: 1.4, z: Math.sin(i * 0.8) * 3.5 }, 4));
      g.add(box(3, 0.5, 0.8, M('#8d6e63'), { z: 3 }));
      g.position.set(x, 0, z); add(g); collide(x, 2, z, 3, 4, 3);
      people.push(new Person(r, 'elder', { pos: new THREE.Vector3(x + 1, 0, z + 3.6), face: 0 }));
      poi('老榕樹', x, 4, z, 22);
    },
    dorm(x, z) { // 日式宿舍
      const g = new THREE.Group();
      g.add(box(9, 0.6, 7, M('#7f8c8d')), box(8, 3, 6, M('#8d6e63'), { y: 0.6 }), hipRoof(8, 6, 2.4, '#34495e').translateY(3.6));
      for (const wx of [-2.5, 0, 2.5]) g.add(box(1.6, 1.8, 0.1, W('#3d3d3d', '#ffe0a3', 1), { x: wx, y: 1.3, z: 3.02 }));
      for (let i = -5; i <= 5; i++) g.add(box(0.12, 1.2, 0.12, M('#5d4037'), { x: i, z: 5 }));
      g.position.set(x, 0, z); add(g); collide(x, 2.5, z, 9, 5, 7);
      poi('日式宿舍', x, 2, z, 20);
    },
    house3(x, z) { // 三合院
      const g = new THREE.Group(); const red = M('#b5533c');
      g.add(box(12, 3, 4, red, { z: -3 }), gableRoof(12, 4, 1.4, '#7b3b2a').translateY(3).translateZ(-3));
      for (const sx of [-5, 5]) { g.add(box(3, 2.6, 8, red, { x: sx, z: 3 })); g.add(gableRoof(8, 3, 1.2, '#7b3b2a').rotateY(Math.PI / 2).translateY(2.6).translateX(-3).translateZ(sx)); }
      g.add(box(7, 0.05, 7, M('#d6c7a1'), { z: 3, cast: false }));
      g.position.set(x, 0, z); add(g); collide(x, 2, z, 13, 4, 12);
      poi('三合院', x, 2, z, 22);
    },
  };
  marks.slice(0, 3).forEach((k, i) => B[k](slots[i].x, slots[i].z));

  /* ── 前方：港口、燈塔、風車、奇岩、濕地、農田、橋 ── */
  const front = (env === 'sea' || env === 'river') ? 'water' : 'land';
  // 港口與船
  if (T.has('harbor') && front === 'water') {
    const pierZ = env === 'sea' ? 11 : 13.6;
    add(box(3, 0.6, env === 'sea' ? 22 : 4.4, M('#8d8c84'), { x: 10, z: pierZ + (env === 'sea' ? 11 : 2), y: -0.2 }));
    const boats = [];
    const boatColors = ['#1e88e5', '#e53935', '#43a047', '#fdd835', '#ffffff'];
    const nb = env === 'sea' ? 5 : 3;
    for (let i = 0; i < nb; i++) {
      const b = new THREE.Group();
      const hc = r.pick(boatColors);
      b.add(box(4.2, 1, 1.8, M(hc), { y: -0.3 }), cone(0.9, 1.4, M(hc), { x: 2.6, y: 0.2, rz: -Math.PI / 2, base: false }, 4));
      b.add(box(1.4, 1.1, 1.3, M('#f5f5f5'), { x: -0.8, y: 0.7 }), cyl(0.06, 0.06, 2.6, M('#555'), { x: 0.6, y: 0.7 }));
      b.add(box(0.05, 0.6, 0.9, M(r.pick(['#e53935', '#fdd835'])), { x: 0.6, y: 2.6, z: 0.45 }));
      add(b);
      const sailing = i >= 2 || env === 'river';
      const bb = { obj: b, sailing, a: r() * 6, speed: 0.05 + r() * 0.05, boost: 0, home: new THREE.Vector3(env === 'sea' ? 13 : 4 + i * 7, 0, env === 'sea' ? 14 + i * 4 : 16), lane: 15 + i * 1.6 };
      boats.push(bb);
      click(b, (api) => { bb.boost = 3; api.sfx('boathorn'); return '漁船鳴笛出港！'; }, '點擊鳴笛');
    }
    updaters.push((dt, t) => {
      let sp = 0;
      for (const bb of boats) {
        const b = bb.obj;
        bb.boost = Math.max(0, bb.boost - dt * 0.5);
        if (!bb.sailing) { b.position.set(bb.home.x, Math.sin(t * 1.6 + bb.a) * 0.12, bb.home.z); b.rotation.set(Math.sin(t + bb.a) * 0.05, Math.PI / 2, 0); if (bb.boost > 0) bb.sailing = true; continue; }
        bb.a += dt * (bb.speed + bb.boost * 0.15);
        if (env === 'sea') {
          const px = Math.cos(bb.a) * 34, pz = 34 + Math.sin(bb.a) * 12;
          b.position.set(px, Math.sin(t * 1.5 + bb.a) * 0.15, pz);
          b.rotation.y = Math.atan2(-Math.cos(bb.a) * 12, -Math.sin(bb.a) * 34);
        } else {
          const px = Math.sin(bb.a) * 60; b.position.set(px, 0.05 + Math.sin(t * 2 + bb.a) * 0.08, bb.lane);
          b.rotation.y = Math.cos(bb.a) > 0 ? 0 : Math.PI;
        }
        sp += (bb.speed + bb.boost * 0.15) * 160;
      }
      S.boat = sp / boats.length;
    });
    if (env === 'sea') people.push(new Person(r, 'fisher', { pos: new THREE.Vector3(10, 0.1, 19), face: Math.PI / 2 }), new Person(r, 'fisher', { pos: new THREE.Vector3(10.6, 0.1, 25), face: -Math.PI / 2 }));
    if (place.id === 19) { // 貨櫃起重機
      const crane = new THREE.Group();
      crane.add(box(0.6, 12, 0.6, M('#e74c3c'), { x: -3 }), box(0.6, 12, 0.6, M('#e74c3c'), { x: 3 }), box(1, 1, 22, M('#e74c3c'), { y: 12, z: 5 }));
      const trolley = box(1.6, 1, 1.6, M('#f1c40f'), { y: 11 }); crane.add(trolley);
      const cont = box(1.4, 1.2, 3, M('#2980b9'), { y: 6 }); crane.add(cont);
      crane.position.set(-14, 0, 9); add(crane);
      for (let i = 0; i < 8; i++) add(box(2.6, 1.2, 1.2, M(r.pick(['#2980b9', '#c0392b', '#27ae60', '#f39c12'])), { x: -24 + (i % 4) * 2.8, y: Math.floor(i / 4) * 1.2, z: 8 }));
      updaters.push((dt, t) => { const k = (Math.sin(t * 0.4) + 1) / 2; trolley.position.z = k * 14; cont.position.z = k * 14; cont.position.y = 4 + Math.abs(Math.sin(t * 0.8)) * 6; });
    }
    S.extra.tide = true;
    const old = S.extra.board;
    S.extra.board = (t) => (old ? old(t) + '　' : '') + `潮位 ${(1.1 + Math.sin(t * 0.05) * 0.8).toFixed(2)} m`;
    poi('港口', 10, 1, 24, 30);
  }
  // 燈塔
  if (T.has('light')) {
    const g = new THREE.Group();
    const [lx, lz] = env === 'sea' ? [30, 18] : [40, -36];
    if (env === 'sea') g.add(cyl(3, 3.6, 1.2, M('#8d8c84'), { y: -0.4 }));
    const striped = place.id === 22;
    for (let i = 0; i < 5; i++) g.add(cyl(1.4 - i * 0.12, 1.5 - i * 0.12, 2.2, M(striped && i % 2 ? '#222' : '#f5f5f5'), { y: 0.8 + i * 2.2 }));
    const lamp = sph(0.8, G('#fff3b0', 1.4), { y: 12.6 }); g.add(lamp, cone(1.2, 1.4, M('#c0392b'), { y: 13.4 }));
    const beam = new THREE.Group();
    const bm = new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const bgeo = new THREE.ConeGeometry(3, 34, 16, 1, true); bgeo.translate(0, -17, 0); bgeo.rotateZ(Math.PI / 2);
    beam.add(new THREE.Mesh(bgeo, bm)); beam.position.y = 12.6; g.add(beam);
    g.position.set(lx, 0, lz); add(g); collide(lx, 6, lz, 3, 13, 3);
    let on = true;
    click(g, (api) => { on = !on; beam.visible = on; api.sfx('click'); return on ? '燈塔光束開啟' : '燈塔光束關閉'; }, '點擊開關燈塔');
    updaters.push((dt) => { beam.rotation.y += dt * 0.9; bm.opacity = 0.08 + 0.3 * getNight(); });
    poi('燈塔', lx, 8, lz, 26);
  }
  // 風車
  if (T.has('wind')) {
    for (let i = 0; i < 6; i++) {
      const tw = new THREE.Group();
      tw.add(cyl(0.25, 0.45, 16, M('#f5f5f5')), box(1.4, 0.9, 0.9, M('#ecf0f1'), { y: 16, x: 0.3 }));
      const rot = new THREE.Group(); rot.position.set(1.1, 16.4, 0);
      for (let k = 0; k < 3; k++) { const bl = box(0.15, 7, 0.5, M('#ffffff'), { base: false }); bl.geometry = bl.geometry.clone(); bl.geometry.translate(0, 3.5, 0); bl.rotation.x = (k * Math.PI * 2) / 3; rot.add(bl); }
      tw.add(rot);
      tw.position.set(-30 + i * 12, env === 'sea' ? -0.2 : 0, 34 + (i % 2) * 3); tw.rotation.y = -Math.PI / 2;
      add(tw);
      let extra = 0;
      click(tw, (api) => { extra = 4; api.sfx('whoosh'); return '海風增強，風車加速！'; }, '點擊吹風');
      updaters.push((dt) => { extra = Math.max(0, extra - dt); rot.rotation.x += dt * (S.wind * 0.18 + extra); S.rpm = (S.wind * 0.18 + extra) * 9.55; });
    }
    poi('風車', 0, 10, 34, 40);
  }
  // 奇岩
  if (T.has('rock') && env === 'sea') {
    for (let i = 0; i < 9; i++) {
      const x = -34 + i * 2.8 + r() * 1.5, z = 16 + r() * 8;
      add(cyl(0.5, 0.9, 1.6, M('#c2a878'), { x, z, y: -0.1 }));
      add(sph(1.3 + r() * 0.5, M('#b8956a'), { x, z, y: 2, s: [1, 0.75, 1] }, 9));
    }
    if (place.id === 20) {
      const q = new THREE.Group();
      q.add(cyl(1.2, 1.6, 2, M('#c2a878')), cyl(0.35, 0.6, 2.2, M('#b8956a'), { y: 2 }), sph(1.2, M('#c9a77a'), { y: 4.8, s: [1.6, 0.9, 1] }, 10));
      q.position.set(-22, 0, 26); add(q);
      add(mesh(new THREE.PlaneGeometry(3, 0.7), new THREE.MeshBasicMaterial({ map: signTex('女王頭', { bg: '#fdfdfd', fg: '#333', border: '#999' }) }), { x: -22, y: 1.5, z: 24, ry: 0, cast: false }));
    }
    poi('奇岩海岸', -22, 2, 20, 24);
  }
  // 濕地、蚵棚、招潮蟹
  if (T.has('wetland')) {
    if (env === 'sea') {
      add(mesh(new THREE.PlaneGeometry(60, 14), M('#7d7563'), { rx: -Math.PI / 2, x: -15, y: -0.06, z: 22, cast: false }));
      for (let i = 0; i < 4; i++) for (let k = 0; k < 6; k++) add(cyl(0.06, 0.06, 1.6, M('#bfa77a'), { x: -30 + k * 2.2, z: 20 + i * 2.2, y: -0.4 }, 4));
      for (let i = 0; i < 4; i++) add(box(12, 0.12, 0.3, M('#c8b07c'), { x: -24.5, z: 20 + i * 2.2, y: 0.9 }));
      add(box(1.6, 0.15, 24, M('#8d6e63'), { x: -4, z: 24, y: 0.2 }));
      const crabs = [];
      for (let i = 0; i < 14; i++) { const c = makeCrab(); c.position.set(-20 + r() * 20, 0, 16 + r() * 10); add(c); crabs.push([c, r() * 6]); }
      updaters.push((dt, t) => crabs.forEach(([c, ph]) => { c.position.x += Math.sin(t * 0.8 + ph) * dt * 0.8; c.children[1].rotation.x = Math.sin(t * 6 + ph) * 0.6; }));
      poi('潮間帶', -15, 1, 22, 26);
    } else if (!hasLake) {
      for (let i = 0; i < 4; i++) { const p = mesh(new THREE.PlaneGeometry(10, 8), waterMat('#4a7a6a', '#9cc7b4', 1), { rx: -Math.PI / 2, x: -24 + (i % 2) * 12, z: 22 + Math.floor(i / 2) * 10, y: 0.05, cast: false }); add(p); waters.push(p.material); }
      for (let i = 0; i < 3; i++) { const aer = new THREE.Group(); aer.add(cyl(0.1, 0.1, 1, M('#777'))); const pad = box(1.4, 0.1, 0.2, M('#e0e0e0'), { y: 0.6 }); aer.add(pad); aer.position.set(-24 + i * 7, 0, 26); add(aer); updaters.push((dt) => (pad.rotation.y += dt * 6)); }
      poi('魚塭', -18, 1, 26, 26);
    }
  }
  // 橋
  if (T.has('bridge') && env === 'river') {
    const bx = -14;
    const truss = [49, 94, 25, 73].includes(place.id);
    const bridge = new THREE.Group();
    bridge.add(box(3, 0.4, 14, M('#8d6e63'), { y: 1.3 }));
    if (truss) {
      const col = place.id === 49 ? '#c0392b' : '#7f8c8d';
      for (const sx of [-1.5, 1.5]) for (let i = 0; i < 6; i++) bridge.add(box(0.2, 3.4, 0.2, M(col), { x: sx, y: 1.6, z: -6 + i * 2.4, rx: i % 2 ? 0.6 : -0.6 }));
      for (const sx of [-1.5, 1.5]) bridge.add(box(0.25, 0.25, 14, M(col), { x: sx, y: 4.4 }));
    } else {
      for (const sz of [-7, 7]) for (const sx of [-1.6, 1.6]) bridge.add(cyl(0.18, 0.22, 5, M('#5d4037'), { x: sx, z: sz }));
      for (const sx of [-1.6, 1.6]) { const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(sx, 5, -7), new THREE.Vector3(sx, 2.2, 0), new THREE.Vector3(sx, 5, 7)); bridge.add(mesh(new THREE.TubeGeometry(c, 16, 0.05, 4), M('#333'), { cast: false })); }
    }
    bridge.position.set(bx, 0, 18); add(bridge);
    const walker = new Person(r, 'tourist', { path: new THREE.LineCurve3(new THREE.Vector3(bx, 1.5, 11.5), new THREE.Vector3(bx, 1.5, 24.5)), speed: 1 }); people.push(walker);
    click(bridge, (api) => { api.sfx('click'); return truss ? '鐵橋見證百年交通' : '吊橋輕輕搖晃'; }, '橋');
    updaters.push((dt, t) => { if (!truss) bridge.rotation.z = Math.sin(t * 1.7) * 0.01; });
    poi('橋', bx, 2, 18, 22);
  }
  // 塔（左營龍虎塔）
  if (T.has('pagoda')) {
    for (const [px, c] of [[-22, '#e67e22'], [-14, '#27ae60']]) {
      const pg = new THREE.Group();
      for (let i = 0; i < 7; i++) { pg.add(cyl(1.6 - i * 0.15, 1.7 - i * 0.15, 1.3, M('#f5e6c8'), { y: i * 1.6 }, 8)); pg.add(cyl(2.1 - i * 0.15, 2.2 - i * 0.15, 0.3, M('#c0392b'), { y: i * 1.6 + 1.3 }, 8)); }
      pg.add(cone(0.6, 1.4, M('#f1c40f'), { y: 11.2 }, 8));
      pg.add(sph(1.1, M(c), { y: 0.8, z: 2.4, s: [1, 0.8, 1.6] }, 8));
      pg.position.set(px, 0, 26); add(pg);
    }
    add(box(16, 0.3, 1.6, M('#c0392b'), { x: -18, z: 30, y: 0.2 }));
    poi('龍虎塔', -18, 6, 26, 26);
  }
  // 農田／花田
  if (front === 'land') {
    const golden = /稻浪|金色|米/.test(place.lines.join(''));
    const fieldTypes = T.has('flower') ? ['flower', 'flower', 'rice', 'veg'] : ['rice', 'rice', 'veg', golden ? 'gold' : 'rice'];
    const z0 = 14;
    for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) {
      const fx = -27 + i * 13, fz = z0 + 2 + k * 11;
      if (T.has('lake') && fx < -6 && fz > 12) continue;
      if (T.has('pagoda') && fx < -6) continue;
      const ft = fieldTypes[(i + k) % fieldTypes.length];
      const col = { rice: '#6fb543', gold: '#d9b23b', veg: '#4f8f3a', flower: '#5a9e45' }[ft];
      add(box(12, 0.18, 10, M(col), { x: fx, z: fz, cast: false }));
      add(box(12.2, 0.3, 0.3, M('#7a5a3a'), { x: fx, z: fz - 5.1, cast: false }));
      if (ft === 'flower') {
        const fl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 6, 4), new THREE.MeshStandardMaterial({ roughness: 0.7 }), 160);
        const c = new THREE.Color(), m4 = new THREE.Matrix4(), pal = ['#e84393', '#fdcb6e', '#ff7675', '#a29bfe', '#ffffff', '#fd79a8'];
        for (let n = 0; n < 160; n++) { m4.makeTranslation(fx - 5.5 + (n % 16) * 0.73, 0.45, fz - 4.5 + Math.floor(n / 16) * 1); fl.setMatrixAt(n, m4); fl.setColorAt(n, c.set(pal[(n + i) % pal.length])); }
        add(fl);
      } else {
        const rows = new THREE.InstancedMesh(new THREE.BoxGeometry(11, 0.4, 0.35), M(ft === 'gold' ? '#e8c547' : '#8bd14f'), 9); const m4 = new THREE.Matrix4();
        for (let n = 0; n < 9; n++) { m4.makeTranslation(fx, 0.35, fz - 4 + n); rows.setMatrixAt(n, m4); }
        add(rows);
        updaters.push((dt, t) => { rows.rotation.z = Math.sin(t * 1.4 + i) * 0.004 * S.wind; });
      }
    }
    // 水車
    const wheel = new THREE.Group();
    for (let k = 0; k < 8; k++) wheel.add(box(0.3, 3.2, 0.8, M('#8d6e63'), { rz: (k * Math.PI) / 4, base: false }));
    wheel.add(cyl(0.3, 0.3, 1, M('#5d4037'), { rx: Math.PI / 2, base: false }));
    wheel.position.set(25, 1.8, 12); add(wheel);
    let ws = 0.8; click(wheel, (api) => { ws = 5; api.sfx('water'); return '水車轉動，引水灌溉'; }, '點擊轉水車');
    updaters.push((dt) => { wheel.rotation.z -= ws * dt; ws = Math.max(0.8, ws - dt); });
    // 鐵牛（耕耘機）
    const tractor = new THREE.Group();
    tractor.add(box(1.6, 1, 1.2, M('#c0392b'), { y: 0.5 }), cyl(0.55, 0.55, 0.3, M('#222'), { x: 0.5, y: 0.55, z: 0.7, rx: Math.PI / 2, base: false }), cyl(0.55, 0.55, 0.3, M('#222'), { x: 0.5, y: 0.55, z: -0.7, rx: Math.PI / 2, base: false }));
    add(tractor);
    let tu = 0, tsp = 1; click(tractor, (api) => { tsp = 4; api.sfx('engine'); return '鐵牛耕田囉！'; }, '點擊發動');
    updaters.push((dt) => { tu += dt * 0.05 * tsp; tsp = Math.max(1, tsp - dt); const k = (Math.sin(tu * Math.PI * 2) + 1) / 2; tractor.position.set(-30 + k * 50, 0.2, 22.5); tractor.rotation.y = Math.cos(tu * Math.PI * 2) > 0 ? 0 : Math.PI; });
    for (let i = 0; i < 3; i++) people.push(new Person(r, 'farmer', { path: new THREE.LineCurve3(new THREE.Vector3(-26 + i * 18, 0.2, 13.2), new THREE.Vector3(-18 + i * 18, 0.2, 13.2)), speed: 0.6 }));
    // 稻草人
    const sc = new THREE.Group(); sc.add(cyl(0.06, 0.06, 2.6, M('#6d4c41')), box(1.8, 0.1, 0.1, M('#6d4c41'), { y: 1.9 }), sph(0.3, M('#e6c27a'), { y: 2.6 }), cone(0.5, 0.3, M('#d9b26f'), { y: 2.8 }), box(0.7, 0.8, 0.3, M('#2980b9'), { y: 1.5 }));
    sc.position.set(6, 0, 26); add(sc);
    poi('田園', 0, 1, 22, 34);
  }

  /* ── 馬祖藍眼淚：夜晚海面發出藍光 ── */
  if (place.id === 100 && env === 'sea') {
    const n = 500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = r.range(-60, 60); pos[i * 3 + 1] = 0.05; pos[i * 3 + 2] = r.range(15, 40); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pm = new THREE.PointsMaterial({ color: 0x38c8ff, size: 0.7, map: softDot(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    add(new THREE.Points(g, pm));
    updaters.push((dt, t) => { pm.opacity = getNight() * (0.7 + Math.sin(t * 2) * 0.3); });
    poi('藍眼淚海岸', 0, 0, 26, 30);
  }

  /* ── 天燈 ── */
  const lanterns = [];
  const wishes = ['平安', '健康', '幸福', '心想事成', '學業進步', '闔家平安'];
  function releaseLantern(x = r.range(-12, 12), z = r.range(-3, 3)) {
    const word = r.pick(wishes);
    const tex = signTex(word, { bg: '#ffcf70', fg: '#c0392b', vertical: true, w: 96, h: 192, border: '#ffe9a8' });
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ff9a2e', emissiveMap: tex, emissiveIntensity: 1, roughness: 0.6, side: THREE.DoubleSide });
    const l = mesh(new THREE.CylinderGeometry(0.75, 0.55, 1.6, 8, 1, true), mat, { x, y: 1.2, z, cast: false });
    const flame = sph(0.18, G('#ffdd55', 2)); flame.position.y = -0.7; l.add(flame);
    add(l); lanterns.push({ l, vy: 0.9 + Math.random() * 0.5, ph: Math.random() * 6, tex });
    if (lanterns.length > 24) { const o = lanterns.shift(); group.remove(o.l); o.tex.dispose(); }
  }
  if (T.has('lantern')) { for (let i = 0; i < 6; i++) { releaseLantern(); lanterns[lanterns.length - 1].l.position.y = 6 + i * 6; } }
  let lanternTimer = 0;
  updaters.push((dt, t) => {
    if (T.has('lantern') && (lanternTimer += dt) > 5) { lanternTimer = 0; releaseLantern(); }
    for (const o of lanterns) { o.l.position.y += o.vy * dt; o.l.position.x += Math.sin(t * 0.5 + o.ph) * dt * 0.3 + S.wind * 0.02 * dt; o.l.rotation.y += dt * 0.3; }
  });

  /* ── 樹木、路燈與鎮民 ── */
  for (let i = 0; i < 26; i++) {
    const x = r.range(-55, 55), z = r.range(-48, -36);
    const t = tree(r, env === 'mountain' ? 'pine' : env === 'sea' && r() < 0.4 ? 'palm' : 'round'); t.position.set(x, 0, z); add(t);
  }
  for (let i = 0; i < 10; i++) { const side = i % 2 ? 1 : -1; const t = tree(r, env === 'sea' ? 'palm' : 'round'); t.position.set(side * (40 + r() * 14), 0, -30 + r() * 40); add(t); }
  const lampLights = [];
  for (let i = 0; i < 8; i++) {
    const x = -28 + i * 8, z = i % 2 ? 2.8 : -2.8;
    const lp = new THREE.Group(); lp.add(cyl(0.08, 0.1, 4.4, M('#2d3436')), sph(0.3, G('#fff1c1', 0.6), { y: 4.5 }));
    lp.position.set(x, 0, z); add(lp);
    if (i % 2 === 0) { const pl = new THREE.PointLight(0xffd08a, 0, 16, 1.6); pl.position.set(x, 4.3, z); add(pl); lampLights.push(pl); }
  }
  // 行走路徑
  const paths = [
    new THREE.LineCurve3(new THREE.Vector3(-30, 0, -1.6), new THREE.Vector3(30, 0, -1.6)),
    new THREE.LineCurve3(new THREE.Vector3(-30, 0, 1.4), new THREE.Vector3(30, 0, 1.4)),
    new THREE.LineCurve3(new THREE.Vector3(-26, 0, -2.4), new THREE.Vector3(24, 0, -2.4)),
  ];
  if (T.has('rail')) paths.push(new THREE.CatmullRomCurve3([new THREE.Vector3(-6, 0, -1.6), new THREE.Vector3(-6, 0, -9), new THREE.Vector3(-6, 0, -17)]));
  const roles = ['tourist', 'tourist', 'tourist', 'guide', 'kid', 'elder', 'tourist', 'worker'];
  const walkers = isStreet ? 12 : 7;
  for (let i = 0; i < walkers; i++) people.push(new Person(r, roles[i % roles.length], { path: paths[i % paths.length] }));
  people.forEach((p) => add(p.root));

  /* ── 物理碰撞用地面 ── */
  colliders.push({ x: 0, y: -0.5, z: 0, w: 260, h: 1, d: 260, ground: true });
  setGlowBucket(null);

  // 導覽焦點：第一句與最後一句為鳥瞰
  const overview = { name: '鳥瞰', pos: new THREE.Vector3(0, 0, -4), dist: 62 };
  function focusFor(i) { if (i === 0 || i === place.lines.length - 1) return overview; return pois[(i - 1) % pois.length] || overview; }

  let boardAcc = 0;
  function update(dt, t, ctx) {
    for (const u of updaters) u(dt, t, ctx);
    for (const p of people) p.update(dt, t);
    for (const e of emitters) e.update(dt, S.wind * 0.1);
    for (const w of waters) { w.uniforms.uTime.value = t; w.uniforms.uDay.value = 1 - getNight() * 0.75; }
    for (const pl of lampLights) pl.intensity = getNight() * 30;
    S.crowd = Math.round(people.length * 13 + Math.sin(t * 0.3) * 18 + Math.sin(t * 1.7) * 6);
    S.wind = Math.max(1, S.wind + Math.sin(t * 0.21) * dt * 0.8);
    if ((boardAcc += dt) > 0.5) { boardAcc = 0; drawBoard(t, ctx.lineIdx ?? boardLine); }
  }
  drawBoard(0, 0);

  function dispose() {
    for (const d of disposables) d();
    for (const m of glowBucket) forgetGlow(m);
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) if (m.map && m.map !== softDot()) m.map.dispose();
    });
    for (const o of lanterns) o.tex.dispose();
  }

  return { group, update, clickables, people, colliders, pois, focusFor, S, releaseLantern, hasLantern: T.has('lantern'), video, dispose, overview };
}
