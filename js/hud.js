import { ERAS, eraOf, FONT, REGION_COLOR } from './util.js';

const Y0 = 1600, Y1 = 2030;
const ink = '#f4efe6', muted = '#b9c3cf', accent = '#e9a23b';

function ctxOf(c) { const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); return x; }

/** 年代儀表：半圓錶盤，指針指向年份 */
export function drawEra(c, year, sub) {
  const x = ctxOf(c), cx = c.width / 2, cy = c.height - 46, R = 112;
  x.lineWidth = 16;
  for (const e of ERAS) {
    const a0 = Math.PI + ((e.from - Y0) / (Y1 - Y0)) * Math.PI, a1 = Math.PI + ((Math.min(e.to, Y1) - Y0) / (Y1 - Y0)) * Math.PI;
    x.strokeStyle = e.color; x.beginPath(); x.arc(cx, cy, R, a0, a1); x.stroke();
    const am = (a0 + a1) / 2; x.fillStyle = ink; x.font = `600 13px ${FONT}`; x.textAlign = 'center';
    x.fillText(e.name, cx + Math.cos(am) * (R - 26), cy + Math.sin(am) * (R - 26) + 4);
  }
  x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 2;
  for (let y = 1600; y <= 2025; y += 50) { const a = Math.PI + ((y - Y0) / (Y1 - Y0)) * Math.PI; x.beginPath(); x.moveTo(cx + Math.cos(a) * (R + 9), cy + Math.sin(a) * (R + 9)); x.lineTo(cx + Math.cos(a) * (R + 15), cy + Math.sin(a) * (R + 15)); x.stroke(); }
  const has = Number.isFinite(year);
  const a = Math.PI + ((has ? year : 2026) - Y0) / (Y1 - Y0) * Math.PI;
  x.strokeStyle = accent; x.lineWidth = 4; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6)); x.stroke();
  x.fillStyle = accent; x.beginPath(); x.arc(cx, cy, 8, 0, 7); x.fill();
  x.fillStyle = ink; x.font = `800 30px ${FONT}`; x.fillText(has ? `${year}` : '今日', cx, cy + 36);
  x.font = `500 13px ${FONT}`; x.fillStyle = muted; x.textAlign = 'left'; x.fillText('年代儀表', 8, 18);
  x.textAlign = 'right'; x.fillText(sub || (has ? eraOf(year).name + '時期' : ''), c.width - 8, 18);
}

/** 時刻錶：一天中的時間與日夜 */
export function drawClock(c, h) {
  const x = ctxOf(c), cx = 74, cy = 100, R = 64;
  const g = x.createLinearGradient(0, 0, 0, c.height);
  const night = h < 6 || h > 18.5;
  x.fillStyle = 'rgba(255,255,255,.06)'; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2; x.stroke();
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2 - Math.PI / 2; const l = i % 6 ? 6 : 12; x.beginPath(); x.moveTo(cx + Math.cos(a) * (R - l), cy + Math.sin(a) * (R - l)); x.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); x.stroke(); }
  const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
  x.strokeStyle = accent; x.lineWidth = 4; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * (R - 12), cy + Math.sin(a) * (R - 12)); x.stroke();
  x.fillStyle = night ? '#dfe6ff' : '#ffd34d'; x.beginPath(); x.arc(cx + Math.cos(a) * (R - 12), cy + Math.sin(a) * (R - 12), 9, 0, 7); x.fill();
  x.fillStyle = ink; x.font = `800 30px ${FONT}`; x.textAlign = 'left';
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  x.fillText(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, 156, 96);
  x.font = `500 15px ${FONT}`; x.fillStyle = muted;
  x.fillText(h < 5 ? '深夜' : h < 7 ? '清晨' : h < 11 ? '上午' : h < 14 ? '正午' : h < 17 ? '午後' : h < 19 ? '黃昏' : '夜晚', 158, 124);
  x.font = `500 13px ${FONT}`; x.fillText('光源・時刻', 8, 18);
  void g;
}

/** 多項儀表：條狀 */
export function drawMeters(c, rows) {
  const x = ctxOf(c);
  x.font = `500 13px ${FONT}`; x.fillStyle = muted; x.textAlign = 'left'; x.fillText('即時儀表', 8, 18);
  rows.forEach((r, i) => {
    const y = 34 + i * 27;
    x.fillStyle = ink; x.font = `500 13px ${FONT}`; x.textAlign = 'left'; x.fillText(r.label, 8, y + 12);
    x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(76, y + 2, 150, 12);
    const k = Math.max(0, Math.min(1, r.value / r.max));
    x.fillStyle = r.color || accent; x.fillRect(76, y + 2, 150 * k, 12);
    x.textAlign = 'right'; x.fillStyle = ink; x.font = `700 13px monospace`; x.fillText(r.text ?? Math.round(r.value), c.width - 6, y + 13);
  });
}

/** 小地圖 */
export function drawMini(c, outline, places, proj, currentId, insets) {
  const x = ctxOf(c);
  const xs = outline.map((p) => p.x), zs = outline.map((p) => p.y);
  const minX = Math.min(...xs) - 26, maxX = Math.max(...xs) + 4, minZ = Math.min(...zs) - 14, maxZ = Math.max(...zs) + 4;
  const s = Math.min((c.width - 16) / (maxX - minX), (c.height - 26) / (maxZ - minZ));
  const ox = (c.width - (maxX - minX) * s) / 2, oz = 22;
  const tx = (v) => ox + (v.x - minX) * s, tz = (v) => oz + (v.y - minZ) * s;
  x.fillStyle = 'rgba(79,182,165,.12)'; x.fillRect(0, 0, c.width, c.height);
  x.beginPath(); outline.forEach((p, i) => (i ? x.lineTo(tx(p), tz(p)) : x.moveTo(tx(p), tz(p)))); x.closePath();
  x.fillStyle = '#5f8f4e'; x.fill(); x.strokeStyle = '#cfe8c0'; x.lineWidth = 1; x.stroke();
  for (const p of places) {
    const ll = insets[p.id] || [p.lat, p.lon]; const v = proj(ll[0], ll[1]);
    const cur = p.id === currentId;
    x.fillStyle = cur ? '#fff' : REGION_COLOR[p.region]; x.beginPath(); x.arc(tx(v), tz(v), cur ? 5 : 2.2, 0, 7); x.fill();
    if (cur) { x.strokeStyle = accent; x.lineWidth = 2; x.beginPath(); x.arc(tx(v), tz(v), 9, 0, 7); x.stroke(); }
  }
  x.font = `500 13px ${FONT}`; x.fillStyle = muted; x.textAlign = 'left'; x.fillText('位置小地圖', 8, 16);
}

export function drawRegionChart(c, counts) {
  const x = ctxOf(c), keys = Object.keys(counts), max = Math.max(...Object.values(counts));
  const bw = (c.width - 20) / keys.length;
  keys.forEach((k, i) => {
    const h = (counts[k] / max) * (c.height - 50), bx = 10 + i * bw + 10;
    x.fillStyle = REGION_COLOR[k]; x.fillRect(bx, c.height - 28 - h, bw - 20, h);
    x.fillStyle = ink; x.font = `700 22px ${FONT}`; x.textAlign = 'center'; x.fillText(counts[k], bx + (bw - 20) / 2, c.height - 34 - h);
    x.font = `500 20px ${FONT}`; x.fillStyle = muted; x.fillText(k, bx + (bw - 20) / 2, c.height - 6);
  });
}

/** 年代軸：events = [{y, id?, line?, label}] */
export function drawTimeline(c, events, cur, title) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = c.clientWidth, H = c.clientHeight;
  if (c.width !== W * dpr || c.height !== H * dpr) { c.width = W * dpr; c.height = H * dpr; }
  const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
  const L = 66, R = W - 14, mid = H * 0.56;
  const px = (y) => L + ((y - Y0) / (Y1 - Y0)) * (R - L);
  for (const e of ERAS) { x.fillStyle = e.color; x.globalAlpha = 0.55; x.fillRect(px(e.from), mid - 3, px(Math.min(e.to, Y1)) - px(e.from), 6); }
  x.globalAlpha = 1; x.font = `500 11px ${FONT}`; x.fillStyle = muted; x.textAlign = 'center';
  const step = W < 500 ? 100 : 50;
  for (let y = 1600; y <= 2000; y += step) x.fillText(y, px(y), H - 4);
  if (W > 560) for (const e of ERAS) x.fillText(e.name, (px(e.from) + px(Math.min(e.to, Y1))) / 2, mid - 10);
  x.textAlign = 'left'; x.fillStyle = ink; x.font = `700 12px ${FONT}`; x.fillText(title, 8, mid + 4);
  c._hits = [];
  for (const e of events) {
    const ex = px(e.y), on = cur === e;
    x.fillStyle = on ? '#fff' : accent; x.beginPath(); x.arc(ex, mid, on ? 6 : 3.6, 0, 7); x.fill();
    if (on) { x.strokeStyle = accent; x.lineWidth = 2; x.stroke(); }
    c._hits.push({ x: ex, e });
  }
}
