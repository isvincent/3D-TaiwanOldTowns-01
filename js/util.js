import * as THREE from 'three';

export const FONT = '"Noto Sans TC","Microsoft JhengHei","PingFang TC","Heiti TC",sans-serif';

/** 可重現的亂數（同一城鎮每次長得一樣） */
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  r.range = (a, b) => a + (b - a) * r();
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.int = (a, b) => Math.floor(a + (b - a + 1) * r());
  return r;
}

const matCache = new Map();
/** 共用的 low-poly 材質 */
export function M(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, flatShading: true, ...opts }));
  }
  return matCache.get(key);
}
/** 會發光的材質（夜間更亮） */
let nightNow = 0;
export const glowMats = new Set();
let bucket = null;
/** 建城鎮時收集發光材質，離開時一併釋放 */
export function setGlowBucket(arr) { bucket = arr; }
export function G(color, base = 0.6) {
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: base, roughness: 0.5 });
  m.userData.day = base * 0.35; m.userData.night = base * 1.9;
  glowMats.add(m);
  if (bucket) bucket.push(m);
  m.emissiveIntensity = m.userData.day + (m.userData.night - m.userData.day) * nightNow;
  return m;
}
/** 窗戶：白天暗、夜晚亮 */
export function W(color = '#33414f', glow = '#ffc56b', night = 1.3) {
  const m = new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: 0, roughness: 0.3, metalness: 0.2 });
  m.userData.day = 0; m.userData.night = night;
  glowMats.add(m);
  if (bucket) bucket.push(m);
  m.emissiveIntensity = m.userData.day + (m.userData.night - m.userData.day) * nightNow;
  return m;
}
export function setNight(n) {
  nightNow = n;
  for (const m of glowMats) m.emissiveIntensity = m.userData.day + (m.userData.night - m.userData.day) * n;
}
export const getNight = () => nightNow;
export function forgetGlow(m) { glowMats.delete(m); }

export function mesh(geo, mat, p = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(p.x || 0, p.y || 0, p.z || 0);
  m.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
  if (p.s !== undefined) Array.isArray(p.s) ? m.scale.set(...p.s) : m.scale.setScalar(p.s);
  m.castShadow = p.cast !== false;
  m.receiveShadow = p.receive !== false;
  return m;
}
export const box = (w, h, d, mat, p = {}) => mesh(new THREE.BoxGeometry(w, h, d), mat, { ...p, y: (p.y || 0) + (p.base === false ? 0 : h / 2) });
export const cyl = (rt, rb, h, mat, p = {}, seg = 12) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, { ...p, y: (p.y || 0) + (p.base === false ? 0 : h / 2) });
export const sph = (r, mat, p = {}, seg = 10) => mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), mat, p);
export const cone = (r, h, mat, p = {}, seg = 10) => mesh(new THREE.ConeGeometry(r, h, seg), mat, { ...p, y: (p.y || 0) + (p.base === false ? 0 : h / 2) });

/** 畫布貼圖 */
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData = { canvas: c, ctx };
  return t;
}

/** 招牌貼圖：直式或橫式中文字 */
export function signTex(text, { bg = '#8b1e1e', fg = '#ffe9a8', vertical = false, w = 256, h = 96, border = '#e6b84a' } = {}) {
  return canvasTex(w, h, (ctx) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = border; ctx.lineWidth = 6; ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const chars = [...text];
    if (vertical) {
      const fs = Math.min(w * 0.7, (h - 20) / chars.length);
      ctx.font = `700 ${fs}px ${FONT}`;
      chars.forEach((ch, i) => ctx.fillText(ch, w / 2, 10 + fs * (i + 0.5)));
    } else {
      const fs = Math.min(h * 0.62, (w - 24) / chars.length);
      ctx.font = `700 ${fs}px ${FONT}`;
      ctx.fillText(text, w / 2, h / 2 + 2);
    }
  });
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const THEME_LABEL = {
  harbor: '港口', temple: '廟宇', street: '老街', rail: '鐵道', mine: '礦業', tea: '茶鄉', farm: '農田',
  sugar: '糖業', kiln: '窯業', spring: '溫泉', lantern: '天燈', falls: '瀑布', fort: '城堡砲臺', wind: '風車',
  rock: '奇岩', bridge: '橋樑', wetland: '濕地漁塭', light: '燈塔', wood: '林業木藝', tribe: '原民文化',
  church: '教堂', flower: '花卉', lake: '湖潭', pagoda: '塔',
};
export const REGION_COLOR = { 北部: '#4fb6e8', 中部: '#7ccf6a', 南部: '#f2a541', 東部: '#c77dff', 離島: '#ff6b6b' };

/** 年代分期 */
export const ERAS = [
  { from: 1600, to: 1662, name: '荷西', color: '#5b8bd6' },
  { from: 1662, to: 1683, name: '明鄭', color: '#2fa58a' },
  { from: 1683, to: 1895, name: '清領', color: '#c9772e' },
  { from: 1895, to: 1945, name: '日治', color: '#c94a4a' },
  { from: 1945, to: 2030, name: '戰後', color: '#8a6cd1' },
];
export const eraOf = (y) => ERAS.find((e) => y >= e.from && y < e.to) || ERAS[ERAS.length - 1];

/** 從最後一句「掠過X，A、B與夕陽」取出代表物 */
export function featuredItems(place) {
  const last = place.lines[place.lines.length - 1] || '';
  const m = last.match(/掠過[^，]*，(.+?)與夕陽/);
  return m ? m[1].split('、').map((s) => s.trim()).filter(Boolean) : [];
}
