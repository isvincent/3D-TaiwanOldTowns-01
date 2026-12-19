import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildIsland, proj, INSET } from './island.js';
import { buildTown } from './town.js';
import { audio } from './audio.js';
import { CargoPhysics } from './physics.js';
import { drawEra, drawClock, drawMeters, drawMini, drawRegionChart, drawTimeline } from './hud.js';
import { setNight, THEME_LABEL, REGION_COLOR, eraOf, clamp, smooth } from './util.js';

const $ = (id) => document.getElementById(id);
const gsap = window.gsap;
gsap.ticker.lagSmoothing(0); // 分頁切換或掉幀時，鏡頭飛行依實際時間完成
const loaderFill = $('loaderFill'), loaderText = $('loaderText');
const progress = (k, t) => { loaderFill.style.width = `${Math.round(k * 100)}%`; if (t) loaderText.textContent = t; };

/* ───── 渲染器、場景、鏡頭、控制 ───── */
const isMobile = matchMedia('(max-width: 820px)').matches || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.6 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.5, 1500);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
controls.zoomSpeed = 1.1; controls.rotateSpeed = isMobile ? 0.7 : 0.9;

/* 天空（漸層著色器）與星星 */
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { top: { value: new THREE.Color('#4a90d9') }, bot: { value: new THREE.Color('#cfe8f5') } },
  vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform vec3 top,bot; varying vec3 vP; void main(){ gl_FragColor=vec4(mix(bot,top,smoothstep(-.05,.5,vP.y)),1.);
 #include <colorspace_fragment>
 }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), skyMat);
scene.add(sky);
const starGeo = new THREE.BufferGeometry();
const sp = new Float32Array(1500 * 3);
for (let i = 0; i < 1500; i++) { const v = new THREE.Vector3().randomDirection(); v.y = Math.abs(v.y) + 0.05; v.normalize().multiplyScalar(800); v.toArray(sp, i * 3); }
starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0 }));
scene.add(stars);

/* 光源：半球光＋太陽（陰影）＋補光 */
const hemi = new THREE.HemisphereLight(0xdff1ff, 0x5a6b3a, 1.1);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
const moon = new THREE.DirectionalLight(0x8fa8ff, 0);
scene.add(hemi, sun, sun.target, moon);
scene.fog = new THREE.Fog(0xcfe8f5, 200, 700);

function setShadowBox(r) { const c = sun.shadow.camera; c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = r * 5; c.updateProjectionMatrix(); }

const C = (h) => new THREE.Color(h);
const SKY = { day: [C('#3f86d6'), C('#cfe8f5')], dusk: [C('#4b3b72'), C('#f6a96b')], night: [C('#050a1a'), C('#1a2442')] };
let hour = 15;
function setTime(h) {
  hour = h;
  const el = Math.sin(((h - 6) / 12) * Math.PI);         // 太陽高度 -1..1
  const day = smooth(-0.12, 0.35, el), dusk = Math.max(0, 1 - Math.abs(el) / 0.3) * (h > 4 && h < 21 ? 1 : 0);
  const night = 1 - day;
  const az = ((h - 6) / 12) * Math.PI;
  const R = state.mode === 'town' ? 70 : 140;
  sun.position.set(Math.cos(az) * R, Math.max(0.15, el) * R, -R * 0.35);
  sun.target.position.set(0, 0, 0);
  sun.intensity = 2.8 * day;
  sun.color.set(dusk > 0.3 ? 0xffb37a : 0xfff1d6);
  moon.position.set(-60, 90, 40); moon.intensity = 0.55 * night;
  hemi.intensity = 0.25 + 0.95 * day;
  const top = SKY.night[0].clone().lerp(SKY.day[0], day).lerp(SKY.dusk[0], dusk * 0.6);
  const bot = SKY.night[1].clone().lerp(SKY.day[1], day).lerp(SKY.dusk[1], dusk * 0.8);
  skyMat.uniforms.top.value.copy(top); skyMat.uniforms.bot.value.copy(bot);
  scene.fog.color.copy(bot);
  stars.material.opacity = night * 0.9;
  renderer.toneMappingExposure = 0.85 + 0.25 * day;
  setNight(night);
  hud.dirty = true;
}

/* ───── 狀態 ───── */
const state = { mode: 'island', place: null, town: null, lineIdx: -1, talk: 1, tour: false, voice: false, filterThemes: new Set(), search: '', busy: false };
const hud = { dirty: true, fps: 60 };
let places = [], island = null;
const physics = new CargoPhysics();
scene.add(physics.group);

/* ───── 鏡頭飛行（GSAP） ───── */
function fly(pos, target, dur = 1.6, ease = 'power2.inOut') {
  gsap.killTweensOf(camera.position); gsap.killTweensOf(controls.target);
  return new Promise((res) => {
    gsap.to(camera.position, { x: pos.x, y: pos.y, z: pos.z, duration: dur, ease });
    gsap.to(controls.target, { x: target.x, y: target.y, z: target.z, duration: dur, ease, onComplete: res });
  });
}
const portrait = () => innerWidth / innerHeight < 0.9;
function panoramaView() {
  const k = portrait() ? 1.75 : 1;
  return { pos: new THREE.Vector3(18 * k, 128 * k, 112 * k), target: new THREE.Vector3(-4, 0, 6) };
}
function townView() {
  const k = portrait() ? 1.45 : 1;
  return { pos: new THREE.Vector3(6 * k, 46 * k, 60 * k), target: new THREE.Vector3(0, 2, -9) };
}
function setLimits(mode) {
  if (mode === 'island') { controls.minDistance = 14; controls.maxDistance = 420; controls.maxPolarAngle = 1.32; setShadowBox(95); scene.fog.near = 260; scene.fog.far = 900; }
  else { controls.minDistance = 5; controls.maxDistance = 150; controls.maxPolarAngle = 1.47; setShadowBox(62); scene.fog.near = 90; scene.fog.far = 330; }
}

/* ───── 淡入淡出 ───── */
const fade = document.createElement('div');
Object.assign(fade.style, { position: 'fixed', inset: 0, background: '#0d1b2a', opacity: 0, pointerEvents: 'none', zIndex: 40, transition: 'opacity .45s' });
document.body.appendChild(fade);
const fadeTo = (o) => new Promise((r) => { fade.style.opacity = o; setTimeout(r, 470); });

/* ───── 進入城鎮／回全景 ───── */
async function goTown(p, opts = {}) {
  if (state.busy) return;
  if (typeof p === 'number') p = places.find((q) => q.id === p);
  if (!p) return;
  state.busy = true;
  hideTooltip();
  audio.sfx('fly');
  if (state.mode === 'island') {
    const pin = island.pins.find((q) => q.place.id === p.id);
    const tp = pin.group.position;
    await fly(new THREE.Vector3(tp.x + 4, tp.y + 14, tp.z + 16), new THREE.Vector3(tp.x, tp.y, tp.z), 1.3, 'power2.in');
  }
  await fadeTo(1);
  clearBubbles();
  if (state.town) { scene.remove(state.town.group); state.town.dispose(); state.town = null; }
  physics.clear();
  scene.remove(island.group);
  state.place = p; state.mode = 'town'; state.lineIdx = -1; state.talk = 1;
  try { state.town = buildTown(p, places); } catch (e) { console.error(e); toast('場景建立失敗：' + e.message); }
  scene.add(state.town.group);
  setLimits('town'); setTime(hour);
  audio.setEnv(p.env);
  const v = townView();
  camera.position.copy(v.pos).add(new THREE.Vector3(0, 60, 40)); controls.target.copy(v.target);
  fillTownPanel(p);
  setModeUI('town');
  location.hash = `place-${p.id}`;
  await fadeTo(0);
  await fly(v.pos, v.target, 1.8, 'power3.out');
  state.busy = false;
  toast(`${p.title}｜${p.county}・${p.region}　點人物聽故事、點物件看它運轉`);
  if (state.tour || opts.tour) { state.tour = true; $('btnTour').classList.add('on'); runTour(0); }
  hud.dirty = true;
}

async function goIsland() {
  if (state.busy) return;
  stopTour();
  if (state.mode === 'island') { const v = panoramaView(); fly(v.pos, v.target, 1.4); return; }
  state.busy = true;
  await fadeTo(1);
  clearBubbles();
  if (state.town) { scene.remove(state.town.group); state.town.dispose(); state.town = null; }
  physics.clear();
  scene.add(island.group);
  const last = state.place;
  state.mode = 'island'; state.place = null; state.lineIdx = -1;
  setLimits('island'); setTime(hour);
  audio.setEnv('island');
  setModeUI('island');
  history.replaceState(null, '', location.pathname + location.search);
  const v = panoramaView();
  if (last) {
    const pin = island.pins.find((q) => q.place.id === last.id).group.position;
    camera.position.set(pin.x + 4, pin.y + 16, pin.z + 18); controls.target.copy(pin);
  }
  await fadeTo(0);
  await fly(v.pos, v.target, 1.8, 'power2.inOut');
  state.busy = false; hud.dirty = true;
}

function resetTownView() { const v = townView(); fly(v.pos, v.target, 1.2); }

/* ───── 介面：面板 ───── */
function setModeUI(mode) {
  $('overviewPanel').classList.toggle('hidden', mode !== 'overview' && mode !== 'island');
  $('townPanel').classList.toggle('hidden', mode !== 'town');
  $('btnResetView').classList.toggle('hidden', mode !== 'town');
  $('btnTour').classList.toggle('hidden', mode !== 'town');
  $('panel').scrollTop = 0;
}

function fillTownPanel(p) {
  $('townPoster').src = p.poster;
  $('townCounty').textContent = `No.${String(p.id).padStart(3, '0')}・${p.county}・${p.region}・影片 ${p.sec} 秒`;
  $('townTitle').textContent = p.name;
  $('townChips').innerHTML = p.themes.map((t) => `<span class="chip">${THEME_LABEL[t] || t}</span>`).join('');
  const ol = $('lines'); ol.innerHTML = '';
  p.lines.forEach((l, i) => {
    const li = document.createElement('li');
    const yr = p.years.find((y) => y.line === i);
    li.innerHTML = `${l}${yr ? `<span class="yr">${yr.y}</span>` : ''}`;
    li.tabIndex = 0;
    li.addEventListener('click', () => selectLine(i, { focus: true, speak: true }));
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter') selectLine(i, { focus: true, speak: true }); });
    ol.appendChild(li);
  });
  $('btnLantern').classList.toggle('hidden', !state.town?.hasLantern);
}

function yearForLine(p, i) {
  const exact = p.years.find((y) => y.line === i);
  if (exact) return exact.y;
  const before = p.years.filter((y) => y.line < i).pop();
  return before ? before.y : (i === p.lines.length - 1 || i === 0 ? NaN : NaN);
}

/** 選一句旁白：高亮、儀表、看板、鎮民開口、鏡頭聚焦 */
function selectLine(i, { focus = false, speak = false, person = null } = {}) {
  const p = state.place; if (!p || !state.town) return;
  state.lineIdx = i;
  [...$('lines').children].forEach((li, k) => li.classList.toggle('on', k === i));
  $('lines').children[i]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  const who = person || nearestPerson();
  if (who) { who.greet(camera.position); say(who, p.lines[i]); }
  if (focus) {
    const f = state.town.focusFor(i);
    const dir = camera.position.clone().sub(controls.target).setY(0).normalize();
    if (!Number.isFinite(dir.x) || dir.lengthSq() < 0.1) dir.set(0, 0, 1);
    fly(f.pos.clone().addScaledVector(dir, f.dist * 0.8).add(new THREE.Vector3(0, f.dist * 0.6, 0)), f.pos, 1.4);
  }
  if (speak && state.voice) speakText(p.lines[i]);
  hud.dirty = true;
}

function nearestPerson() {
  const ps = state.town?.people; if (!ps?.length) return null;
  const t = controls.target; let best = null, bd = 1e9;
  for (const q of ps) { const d = q.root.position.distanceToSquared(t); if (d < bd) { bd = d; best = q; } }
  return best;
}

/* ───── 導覽模式 ───── */
let tourTimer = null;
function runTour(i) {
  clearTimeout(tourTimer);
  if (!state.tour || state.mode !== 'town') return;
  const p = state.place;
  if (i >= p.lines.length) {
    const idx = places.indexOf(p);
    toast('前往下一座老城…');
    tourTimer = setTimeout(() => goTown(places[(idx + 1) % places.length], { tour: true }), 1500);
    return;
  }
  selectLine(i, { focus: true, speak: true });
  const ms = Math.max(5200, p.lines[i].length * 260);
  tourTimer = setTimeout(() => runTour(i + 1), ms);
}
function stopTour() { state.tour = false; clearTimeout(tourTimer); $('btnTour').classList.remove('on'); speechSynthesis?.cancel?.(); }

/* ───── 語音朗讀（Web Speech API） ───── */
function speakText(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 65248)));
  u.lang = 'zh-TW'; u.rate = 1.05;
  const v = speechSynthesis.getVoices().find((x) => /zh[-_]TW/i.test(x.lang)) || speechSynthesis.getVoices().find((x) => /^zh/i.test(x.lang));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

/* ───── 對話泡泡與標籤 ───── */
const labelsEl = $('labels');
const bubbles = [];
function say(person, text) {
  for (const b of bubbles.filter((b) => b.person === person)) removeBubble(b);
  const el = document.createElement('div'); el.className = 'bubble';
  el.innerHTML = `<b>${person.name}：</b>${text}`;
  labelsEl.appendChild(el);
  bubbles.push({ person, el, until: performance.now() + Math.max(4500, text.length * 220) });
  while (bubbles.length > 3) removeBubble(bubbles[0]);
}
function removeBubble(b) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); }
function clearBubbles() { while (bubbles.length) removeBubble(bubbles[0]); }

const pinLabels = new Map();
const v3 = new THREE.Vector3();
function toScreen(obj, out = v3) { obj.getWorldPosition(out); out.project(camera); return out.z < 1 && out.z > -1 ? { x: (out.x * 0.5 + 0.5) * innerWidth, y: (-out.y * 0.5 + 0.5) * innerHeight } : null; }

function updateLabels() {
  const now = performance.now();
  for (const b of [...bubbles]) {
    if (now > b.until) { removeBubble(b); continue; }
    const s = toScreen(b.person.headAnchor);
    if (!s) { b.el.style.display = 'none'; continue; }
    b.el.style.display = ''; b.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%)`;
  }
  // 全景：鏡頭夠近時顯示城鎮名稱
  const show = new Set();
  if (state.mode === 'island') {
    const dist = camera.position.distanceTo(controls.target);
    if (dist < 150) {
      const max = dist < 60 ? 30 : 16;
      const sorted = island.pins.filter((q) => q.active).map((q) => [q, q.group.position.distanceToSquared(controls.target)]).sort((a, b) => a[1] - b[1]).slice(0, max);
      for (const [q] of sorted) show.add(q);
    }
  }
  for (const [q, el] of pinLabels) if (!show.has(q)) { el.remove(); pinLabels.delete(q); }
  for (const q of show) {
    let el = pinLabels.get(q);
    if (!el) {
      el = document.createElement('div'); el.className = 'lbl'; el.textContent = q.place.name;
      el.style.borderColor = q.color;
      el.addEventListener('click', () => goTown(q.place));
      labelsEl.appendChild(el); pinLabels.set(q, el);
    }
    const s = toScreen(q.head);
    if (!s) { el.style.display = 'none'; continue; }
    el.style.display = ''; el.style.transform = `translate(${s.x}px,${s.y - 12}px) translate(-50%,-100%)`;
  }
}

/* ───── 點擊與滑過（Raycaster） ───── */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downAt = null, hoverPin = null;
function pick(e, list) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(list, false)[0];
}
canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; if (state.tour && e.isPrimary) { /* 使用者接手時暫停導覽 */ } });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  downAt = null;
  if (moved > 7 || state.busy) return;
  if (state.mode === 'island') {
    const hit = pick(e, island.pins.map((q) => q.head));
    if (hit) goTown(hit.object.userData.pin);
    return;
  }
  const t = state.town; if (!t) return;
  const hit = pick(e, [...t.people.map((q) => q.hit), ...t.clickables]);
  if (!hit) return;
  const o = hit.object;
  if (o.userData.person) {
    const person = o.userData.person;
    const i = state.talk % state.place.lines.length; state.talk++;
    audio.sfx('pop');
    selectLine(i, { person, speak: true });
  } else if (o.userData.click) {
    const msg = o.userData.click(api);
    if (msg) toast(msg);
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || downAt) return;
  if (state.mode === 'island') {
    const hit = pick(e, island.pins.map((q) => q.head));
    const pin = hit ? island.pins.find((q) => q.head === hit.object) : null;
    if (hoverPin && hoverPin !== pin) hoverPin.hover = false;
    hoverPin = pin;
    if (pin) { pin.hover = true; showTooltip(pin.place, e.clientX, e.clientY); canvas.style.cursor = 'pointer'; hud.hoverYear = pin.place.years[0]?.y; }
    else { hideTooltip(); canvas.style.cursor = ''; hud.hoverYear = undefined; }
    hud.dirty = true;
  } else if (state.town) {
    const hit = pick(e, [...state.town.people.map((q) => q.hit), ...state.town.clickables]);
    canvas.style.cursor = hit ? 'pointer' : '';
    canvas.title = hit ? (hit.object.userData.person ? `點擊${hit.object.userData.person.name}聽故事` : hit.object.userData.hint || '') : '';
  }
});
const tip = $('tooltip');
function showTooltip(p, x, y) {
  tip.innerHTML = `<img src="${p.poster}" alt=""><b>${p.name}</b>　<small>${p.county}・${p.region}</small><br>${p.lines[1]}`;
  tip.classList.remove('hidden');
  const w = 270; tip.style.left = `${Math.min(innerWidth - w - 10, x + 16)}px`; tip.style.top = `${Math.min(innerHeight - 110, y + 12)}px`;
}
function hideTooltip() { tip.classList.add('hidden'); if (hoverPin) hoverPin.hover = false; hoverPin = null; }

let toastTimer;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 3200); }

const api = { sfx: (n) => audio.sfx(n), soundOn: () => audio.on, toast };

/* ───── 總覽面板：統計、篩選、清單 ───── */
function buildOverview() {
  const secs = places.reduce((a, p) => a + p.sec, 0);
  $('statCount').textContent = places.length;
  $('statTime').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const ys = places.flatMap((p) => p.years.map((y) => y.y));
  $('statYears').textContent = Math.round((Math.max(...ys) - Math.min(...ys)) / 10) * 10;
  const counts = {}; for (const k of Object.keys(REGION_COLOR)) counts[k] = places.filter((p) => p.region === k).length;
  drawRegionChart($('regionChart'), counts);
  const tc = {}; places.forEach((p) => p.themes.forEach((t) => (tc[t] = (tc[t] || 0) + 1)));
  const chips = $('themeChips');
  Object.entries(tc).sort((a, b) => b[1] - a[1]).forEach(([t, n]) => {
    const b = document.createElement('button'); b.className = 'chip'; b.textContent = `${THEME_LABEL[t] || t} ${n}`;
    b.addEventListener('click', () => { state.filterThemes.has(t) ? state.filterThemes.delete(t) : state.filterThemes.add(t); b.classList.toggle('on'); applyFilter(); });
    chips.appendChild(b);
  });
  $('search').addEventListener('input', (e) => { state.search = e.target.value.trim(); applyFilter(); });
  applyFilter();
}
function matches(p) {
  const okT = !state.filterThemes.size || p.themes.some((t) => state.filterThemes.has(t));
  const s = state.search;
  const okS = !s || p.name.includes(s) || p.title.includes(s) || p.county.includes(s) || p.region.includes(s) || p.lines.join('').includes(s);
  return okT && okS;
}
function applyFilter() {
  island?.setFilter(matches);
  const ol = $('placeList'); ol.innerHTML = '';
  for (const p of places.filter(matches)) {
    const li = document.createElement('li'); li.tabIndex = 0;
    li.innerHTML = `<span class="no">${p.id}</span><span class="dot" style="background:${REGION_COLOR[p.region]}"></span><span>${p.name}</span><span class="cty">${p.county}・${p.sec}秒</span>`;
    li.addEventListener('click', () => { if (isMobile) $('panel').classList.remove('expanded'); goTown(p); });
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter') goTown(p); });
    ol.appendChild(li);
  }
  hud.dirty = true;
}

/* ───── 儀表板繪製 ───── */
const tlCanvas = $('tl');
let tlEvents = [], tlCur = null;
function updateHud(now) {
  const p = state.place;
  if (state.mode === 'town' && p) {
    const y = state.lineIdx >= 0 ? yearForLine(p, state.lineIdx) : NaN;
    drawEra($('gEra'), y, Number.isFinite(y) ? `${eraOf(y).name}時期` : `${p.name}・今日`);
    const S = state.town.S, rows = [
      { label: '街上人流', value: S.crowd, max: 400, text: `${S.crowd} 人`, color: '#4fb6a5' },
      { label: '風速', value: S.wind, max: 15, text: `${S.wind.toFixed(1)} m/s`, color: '#74b9ff' },
    ];
    if (p.themes.includes('rail')) rows.push({ label: '列車時速', value: S.train, max: 110, text: `${Math.round(S.train)} km/h`, color: '#e17055' });
    if (S.boat) rows.push({ label: '船隻航速', value: S.boat, max: 40, text: `${S.boat.toFixed(1)} 節`, color: '#0984e3' });
    if (S.rpm) rows.push({ label: '風車轉速', value: S.rpm, max: 60, text: `${S.rpm.toFixed(0)} rpm`, color: '#a29bfe' });
    rows.push({ label: '畫面 FPS', value: hud.fps, max: 60, text: `${Math.round(hud.fps)}`, color: '#fdcb6e' });
    drawMeters($('gMeters'), rows.slice(0, 5));
    tlEvents = p.years.map((q) => ({ y: q.y, line: q.line }));
    tlCur = tlEvents.find((e) => e.line === state.lineIdx) || null;
    drawTimeline(tlCanvas, tlEvents, tlCur, p.name);
  } else {
    const y = hud.hoverYear;
    drawEra($('gEra'), y, Number.isFinite(y) ? undefined : '百城四百年');
    const shown = island.pins.filter((q) => q.active).length;
    drawMeters($('gMeters'), [
      { label: '顯示城鎮', value: shown, max: 100, text: `${shown}/100`, color: '#4fb6a5' },
      { label: '環島船速', value: 14, max: 30, text: '14 節', color: '#0984e3' },
      { label: '航機高度', value: 2400, max: 4000, text: '2400 m', color: '#74b9ff' },
      { label: '畫面 FPS', value: hud.fps, max: 60, text: `${Math.round(hud.fps)}`, color: '#fdcb6e' },
    ]);
    tlEvents = places.filter(matches).flatMap((q) => q.years.map((y) => ({ y: y.y, id: q.id, line: y.line, name: q.name })));
    drawTimeline(tlCanvas, tlEvents, null, '百城年代');
  }
  drawClock($('gClock'), hour);
  drawMini($('gMini'), island.outline, places, proj, state.place?.id, INSET);
}
tlCanvas.addEventListener('click', (e) => {
  const r = tlCanvas.getBoundingClientRect(), x = e.clientX - r.left;
  const hit = (tlCanvas._hits || []).reduce((a, h) => (Math.abs(h.x - x) < Math.abs((a?.x ?? 1e9) - x) ? h : a), null);
  if (!hit || Math.abs(hit.x - x) > 14) return;
  if (state.mode === 'town') selectLine(hit.e.line, { focus: true, speak: true });
  else { toast(`${hit.e.y} 年・${hit.e.name}`); goTown(hit.e.id).then(() => setTimeout(() => selectLine(hit.e.line, { focus: true }), 400)); }
});
tlCanvas.addEventListener('mousemove', (e) => {
  const r = tlCanvas.getBoundingClientRect(), x = e.clientX - r.left;
  const hit = (tlCanvas._hits || []).find((h) => Math.abs(h.x - x) < 6);
  tlCanvas.title = hit ? `${hit.e.y} 年${hit.e.name ? '・' + hit.e.name : ''}` : '';
});

/* ───── 按鈕 ───── */
$('btnHome').onclick = $('btnPanorama').onclick = $('btnBack').onclick = () => goIsland();
$('btnResetView').onclick = resetTownView;
$('btnTour').onclick = () => { if (state.tour) stopTour(); else { state.tour = true; $('btnTour').classList.add('on'); toast('自動導覽開始：依旁白逐句飛行'); runTour(Math.max(0, state.lineIdx)); } };
$('btnSound').onclick = async () => { try { const on = await audio.toggle(); $('btnSound').classList.toggle('on', on); audio.setEnv(state.mode === 'town' ? state.place.env : 'island'); toast(on ? '背景音樂與音效：開' : '已靜音'); } catch (e) { toast('音訊無法啟動：' + e.message); } };
$('btnPanel').onclick = () => { const p = $('panel'); if (isMobile || innerWidth <= 820) { p.classList.remove('closed'); p.classList.toggle('expanded'); } else p.classList.toggle('closed'); setTimeout(onResize, 380); };
$('grip').onclick = () => $('panel').classList.toggle('expanded');
$('btnHud').onclick = () => { $('hud').classList.toggle('closed'); setTimeout(onResize, 380); };
$('btnFull').onclick = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => toast('此瀏覽器不支援全螢幕')); else document.exitFullscreen(); };
$('btnHelp').onclick = () => $('helpDlg').showModal();
$('helpClose').onclick = () => { $('helpDlg').close(); localStorage.setItem('tw3d-help', '1'); };
$('btnPrev').onclick = () => { const i = places.indexOf(state.place); goTown(places[(i - 1 + places.length) % places.length]); };
$('btnNext').onclick = () => { const i = places.indexOf(state.place); goTown(places[(i + 1) % places.length]); };
$('btnVideo').onclick = () => {
  const p = state.place; if (!p) return;
  state.town?.video.pause();
  const v = $('vdVideo'); v.poster = p.poster; v.src = p.video; $('vdTitle').textContent = `${p.title}（${p.sec} 秒）`;
  $('videoDlg').showModal(); v.play().catch(() => {});
};
$('vdClose').onclick = () => $('videoDlg').close();
$('videoDlg').addEventListener('close', () => { const v = $('vdVideo'); v.pause(); });
$('btnDrop').onclick = async () => {
  if (!state.town) return;
  toast('載入物理引擎（Rapier）…');
  try {
    await physics.setColliders(state.town.colliders, state.place.id);
    const n = await physics.drop(controls.target, 10);
    audio.sfx('clank'); toast(`投下 ${n} 件貨物：茶箱、陶甕、米袋掉落在屋頂與街道上`);
  } catch (e) { console.error(e); toast('物理引擎載入失敗'); }
};
$('btnLantern').onclick = () => { if (!state.town) return; for (let i = 0; i < 3; i++) state.town.releaseLantern(); audio.sfx('lantern'); toast('天燈冉冉升空，願望飛上天！'); };
$('btnSpeak').onclick = () => {
  if (!('speechSynthesis' in window)) { toast('此瀏覽器不支援語音朗讀'); return; }
  state.voice = !state.voice; $('btnSpeak').classList.toggle('on', state.voice);
  if (!state.voice) speechSynthesis.cancel(); else if (state.lineIdx >= 0) speakText(state.place.lines[state.lineIdx]);
  toast(state.voice ? '語音朗讀：開（點旁白或人物即朗讀）' : '語音朗讀：關');
};
$('timeSlider').addEventListener('input', (e) => setTime(parseFloat(e.target.value)));
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape' || e.key === 'h') goIsland();
  if (state.mode === 'town' && e.key === 'ArrowRight') $('btnNext').click();
  if (state.mode === 'town' && e.key === 'ArrowLeft') $('btnPrev').click();
});
addEventListener('hashchange', () => { const m = location.hash.match(/place-(\d+)/); if (m && +m[1] !== state.place?.id) goTown(+m[1]); });

/** 桌面版左右有面板：把 3D 畫面中心移到兩面板之間 */
function updateViewOffset() {
  const narrow = innerWidth <= 820;
  const left = !narrow && !$('panel').classList.contains('closed') ? $('panel').offsetWidth + 10 : 0;
  const right = !narrow && !$('hud').classList.contains('closed') ? $('hud').offsetWidth + 10 : 0;
  const shift = (left - right) / 2;
  if (Math.abs(shift) < 2) camera.clearViewOffset();
  else camera.setViewOffset(innerWidth, innerHeight, -shift, 0, innerWidth, innerHeight);
}
function onResize() {
  camera.aspect = innerWidth / innerHeight;
  renderer.setSize(innerWidth, innerHeight);
  updateViewOffset();
  camera.updateProjectionMatrix();
  hud.dirty = true;
}
addEventListener('resize', onResize);
addEventListener('orientationchange', () => setTimeout(onResize, 200));

/* ───── 主迴圈 ───── */
const clock = new THREE.Clock();
let hudAcc = 0, frames = 0, fpsAcc = 0;
function loop() {
  requestAnimationFrame(loop);
  if (document.hidden) return;
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  controls.update();
  if (state.mode === 'island') island.update(t, dt);
  else if (state.town) state.town.update(dt, t, { sfx: api.sfx, lineIdx: Math.max(0, state.lineIdx) });
  physics.step(dt);
  renderer.render(scene, camera);
  updateLabels();
  frames++; fpsAcc += dt;
  if (fpsAcc > 0.5) { hud.fps = frames / fpsAcc; frames = 0; fpsAcc = 0; }
  hudAcc += dt;
  if (hudAcc > 0.25 && (hud.dirty || state.mode === 'town' || hudAcc > 1)) { hudAcc = 0; hud.dirty = false; updateHud(t); }
}

/* ───── 啟動 ───── */
async function start() {
  try {
    progress(0.1, '讀取百座老城資料…');
    places = await (await fetch('data/places.json')).json();
    progress(0.3, '建立臺灣 3D 地形與海洋…');
    await new Promise((r) => setTimeout(r, 30));
    island = buildIsland(places, (k) => progress(0.3 + k * 0.6));
    scene.add(island.group);
    buildOverview();
    setLimits('island');
    onResize();
    const v = panoramaView();
    camera.position.set(v.pos.x * 1.5, v.pos.y * 1.7, v.pos.z * 1.5); controls.target.copy(v.target);
    setTime(hour);
    progress(1, '完成！');
    loop();
    setTimeout(() => $('loader').classList.add('done'), 250);
    await fly(v.pos, v.target, 2.4, 'power3.out');
    if (isMobile) $('panel').classList.remove('expanded');
    const m = location.hash.match(/place-(\d+)/);
    if (m) goTown(+m[1]);
    else if (!localStorage.getItem('tw3d-help')) $('helpDlg').showModal();
  } catch (e) {
    console.error(e);
    loaderText.textContent = '載入失敗：' + e.message + '（請以 http 伺服器開啟，並確認瀏覽器支援 WebGL）';
  }
}
window.TW3D = { state, camera, controls, renderer, scene, goTown, goIsland, setTime };
start();

/* ───── PWA：註冊 Service Worker ───── */
const devHost = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !location.search.includes('sw=1');
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !devHost) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW 註冊失敗', e)));
}
