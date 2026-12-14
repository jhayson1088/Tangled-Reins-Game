// Canvas renderer, Pasko sa Pinas edition. Pure drawing: main.js builds a `view` each frame.
import { ROPE, SLEIGH_R, CHIMNEY_R, BONK_COOLDOWN } from '../shared/rules.js';

let darkCanvas = null;
const drops = Array.from({ length: 220 }, () => ({ x: Math.random(), y: Math.random(), s: 1 + Math.random() * 2.5, v: 0.4 + Math.random() * 0.8, c: Math.floor(Math.random() * 5) }));
const SPARK = ['#ffd166', '#ef476f', '#06d6a0', '#118ab2', '#ffffff'];
const JEEP = ['#d62828', '#f77f00', '#003049', '#2a9d8f', '#7b2cbf'];

const GROUND = {
  city: { base: '#ece3d3', blob: 'rgba(150,130,100,.16)', edge: '#a39477' },
  province: { base: '#cfe3a8', blob: 'rgba(80,130,50,.22)', edge: '#6d8f45' },
};

export function render(ctx, W, H, v) {
  const { level, cam, t } = v;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = level && level.ground === 'province' ? '#557a35' : '#7d6f58';
  ctx.fillRect(0, 0, W, H);
  if (!level) return;
  const z = cam.zoom;
  ctx.setTransform(z, 0, 0, z, W / 2 - cam.x * z, H / 2 - cam.y * z);
  const vx0 = cam.x - W / 2 / z, vy0 = cam.y - H / 2 / z, vx1 = cam.x + W / 2 / z, vy1 = cam.y + H / 2 / z;
  const visible = (x, y, r = 100) => x > vx0 - r && x < vx1 + r && y > vy0 - r && y < vy1 + r;
  const G = GROUND[level.ground] || GROUND.city;

  // Ground with a few roads
  ctx.fillStyle = G.base;
  ctx.fillRect(0, 0, level.w, level.h);
  ctx.fillStyle = G.blob;
  const gs = 90;
  for (let gx = Math.max(0, Math.floor(vx0 / gs) * gs); gx < Math.min(level.w, vx1); gx += gs) {
    for (let gy = Math.max(0, Math.floor(vy0 / gs) * gs); gy < Math.min(level.h, vy1); gy += gs) {
      const h = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;
      const r = h - Math.floor(h);
      ctx.beginPath();
      ctx.ellipse(gx + r * 60, gy + ((r * 7) % 1) * 60, 8 + r * 16, 4 + r * 5, r * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const r of level.roads || []) {
    ctx.fillStyle = level.ground === 'province' ? '#b99a6b' : r.jam ? '#6f6f6f' : '#8a8a8a';
    ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    if (level.ground !== 'province' && !r.jam) {
      const horiz = r.x1 - r.x0 > r.y1 - r.y0;
      ctx.strokeStyle = '#f5d742'; ctx.lineWidth = 4; ctx.setLineDash([30, 24]);
      ctx.beginPath();
      if (horiz) { ctx.moveTo(r.x0, (r.y0 + r.y1) / 2); ctx.lineTo(r.x1, (r.y0 + r.y1) / 2); }
      else { ctx.moveTo((r.x0 + r.x1) / 2, r.y0); ctx.lineTo((r.x0 + r.x1) / 2, r.y1); }
      ctx.stroke(); ctx.setLineDash([]);
    }
  }
  if (level.traffic) drawTraffic(ctx, level, t, visible);
  ctx.strokeStyle = G.edge; ctx.lineWidth = 8;
  ctx.strokeRect(0, 0, level.w, level.h);

  // Floodwater (bahâ)
  if (level.lake) {
    const L = level.lake;
    const g = ctx.createRadialGradient(L.x, L.y, 10, L.x, L.y, L.rx);
    g.addColorStop(0, '#6f9fb0'); g.addColorStop(1, '#8a9f86');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, r = 0.2 + ((i * 37) % 7) / 10;
      const cx = L.x + Math.cos(a) * L.rx * r * 0.85, cy = L.y + Math.sin(a) * L.ry * r * 0.85;
      const w = Math.sin(t * 2 + i) * 6;
      ctx.beginPath(); ctx.moveTo(cx - 24, cy + w * 0.3);
      ctx.quadraticCurveTo(cx - 12, cy - 6 + w * 0.3, cx, cy + w * 0.3);
      ctx.quadraticCurveTo(cx + 12, cy + 6 + w * 0.3, cx + 24, cy + w * 0.3); ctx.stroke();
    }
    if (level.current) { // swirling current markers
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 3;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + t * 0.35, rr = 0.35 + (i % 3) * 0.2;
        const px = L.x + Math.cos(a) * L.rx * rr, py = L.y + Math.sin(a) * L.ry * rr;
        const tx = -Math.sin(a), ty = Math.cos(a);
        ctx.beginPath(); ctx.moveTo(px - tx * 14, py - ty * 14); ctx.lineTo(px + tx * 14, py + ty * 14);
        ctx.lineTo(px + tx * 6 - ty * 6, py + ty * 6 + tx * 6); ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(80,60,40,.45)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, Math.PI * 2); ctx.stroke();
  }

  // Landmarks
  level.houses.forEach((h, i) => {
    if (!visible(h.x, h.y, 200)) return;
    drawLandmark(ctx, h, i, t, v.delivered[i], level.chimneyR);
  });

  // Bawang (garlic power-ups)
  for (const c of v.carrots) {
    if (!visible(c[1], c[2])) continue;
    const bob = Math.sin(t * 4 + c[0]) * 3;
    drawGarlic(ctx, c[1], c[2] + bob);
  }

  // Ropes
  const sl = v.sleighs;
  for (const p of v.players) {
    const s = sl[p.sleigh];
    if (!s || !visible(p.x, p.y, 200)) continue;
    const d = Math.hypot(p.x - s.x, p.y - s.y);
    const slack = Math.max(0, 1 - d / ROPE) * 40;
    const mx = (p.x + s.x) / 2, my = (p.y + s.y) / 2 + slack;
    ctx.strokeStyle = p.me ? '#5a3311' : 'rgba(110,70,35,.75)';
    ctx.lineWidth = p.me ? 3.5 : 2.2;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.quadraticCurveTo(mx, my, p.x, p.y); ctx.stroke();
  }

  // Obstacles
  for (const o of level.obstacles) {
    if (!visible(o.x, o.y)) continue;
    if (o.kind === 'palm') drawPalm(ctx, o, t);
    else if (o.kind === 'carabao') drawCarabao(ctx, o);
    else drawTricycle(ctx, o, level.lake && Math.hypot((o.x - level.lake.x) / level.lake.rx, (o.y - level.lake.y) / level.lake.ry) < 1 ? t : 0);
  }

  // Jeepneys (the "sleighs")
  sl.forEach((s, k) => {
    if (!visible(s.x, s.y)) return;
    drawJeepney(ctx, s, k, t);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.strokeText('🎁' + s.presents, s.x, s.y); ctx.fillText('🎁' + s.presents, s.x, s.y);
    if (v.multi) {
      ctx.font = 'bold 13px system-ui';
      label(ctx, `Jeep ${k + 1}`, s.x, s.y + SLEIGH_R + 16, s.mine ? '#ffc857' : 'rgba(11,29,58,.7)', s.mine ? '#10213f' : '#fff');
    }
  });

  // Aswang
  for (const g of v.goblins) {
    if (!visible(g.x, g.y)) continue;
    drawAswang(ctx, g, t);
    if (g.cd > 0) drawBonkCooldown(ctx, g);
  }

  // Reindeer
  for (const p of v.players) {
    if (!visible(p.x, p.y)) continue;
    drawReindeer(ctx, p, t);
  }

  // Effects
  for (const e of v.effects) {
    const a = 1 - e.age / e.life;
    if (e.kind === 'text') {
      ctx.globalAlpha = Math.max(0, a);
      ctx.font = `900 ${e.size || 22}px system-ui`; ctx.textAlign = 'center';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(11,29,58,.8)';
      ctx.strokeText(e.text, e.x, e.y - e.age * 40);
      ctx.fillStyle = e.color || '#ffc857';
      ctx.fillText(e.text, e.x, e.y - e.age * 40);
      ctx.globalAlpha = 1;
    } else if (e.kind === 'confetti') {
      for (const q of e.parts) {
        ctx.fillStyle = q.c;
        ctx.globalAlpha = Math.max(0, a);
        ctx.fillRect(q.x + q.vx * e.age, q.y + q.vy * e.age + 120 * e.age * e.age, 7, 7);
      }
      ctx.globalAlpha = 1;
    }
  }

  // Brownout darkness
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (level.dark) {
    if (!darkCanvas) darkCanvas = document.createElement('canvas');
    if (darkCanvas.width !== W || darkCanvas.height !== H) { darkCanvas.width = W; darkCanvas.height = H; }
    const d = darkCanvas.getContext('2d');
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, W, H);
    d.fillStyle = v.iAmNose ? 'rgba(4,8,20,.45)' : 'rgba(4,8,20,.94)';
    d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = 'destination-out';
    const hole = (wx, wy, r) => {
      const sx = (wx - cam.x) * z + W / 2, sy = (wy - cam.y) * z + H / 2, sr = r * z;
      const g = d.createRadialGradient(sx, sy, sr * 0.3, sx, sy, sr);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = g;
      d.beginPath(); d.arc(sx, sy, sr, 0, Math.PI * 2); d.fill();
    };
    for (const p of v.players) {
      if (p.me) hole(p.x, p.y, level.lightR || 190);
      if (p.nose) hole(p.x, p.y, 300);
    }
    for (const s of sl) hole(s.x, s.y, 100);
    ctx.drawImage(darkCanvas, 0, 0);
  }

  // Weather: gentle Christmas sparkles in the city, rain for bahâ and bagyo
  if (level.ground === 'city' && !level.lake) {
    for (let i = 0; i < 60; i++) {
      const f = drops[i];
      const x = ((f.x * W + Math.sin(t * 0.8 + i) * 30) % W + W) % W;
      const y = ((f.y * H + t * 40 * f.v) % H + H) % H;
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 4 + i);
      ctx.fillStyle = SPARK[f.c];
      ctx.fillRect(x, y, f.s * 1.6, f.s * 1.6);
    }
    ctx.globalAlpha = 1;
  } else {
    const storm = level.wind;
    const n = storm ? drops.length : 110;
    const slant = storm ? 0.55 : 0.15;
    ctx.strokeStyle = 'rgba(200,220,255,.55)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const f = drops[i];
      const x = ((f.x * W + t * (storm ? 320 : 60) * f.v) % W + W) % W;
      const y = ((f.y * H + t * 700 * f.v) % H + H) % H;
      const len = 10 + f.s * 6;
      ctx.moveTo(x, y); ctx.lineTo(x - len * slant, y - len);
    }
    ctx.stroke();
  }

  // Arrow to the nearest undelivered stop
  if (v.arrow) {
    const sx = (v.arrow.x - cam.x) * z + W / 2, sy = (v.arrow.y - cam.y) * z + H / 2;
    const m = 60;
    if (sx < m || sx > W - m || sy < m || sy > H - m) {
      const a = Math.atan2(sy - H / 2, sx - W / 2);
      const k = Math.min((W / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
      ctx.save(); ctx.translate(W / 2 + Math.cos(a) * k, H / 2 + Math.sin(a) * k); ctx.rotate(a);
      ctx.fillStyle = '#ffc857'; ctx.strokeStyle = '#10213f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-10, -16); ctx.lineTo(-4, 0); ctx.lineTo(-10, 16); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }
}

// ---------- pieces ----------
// Bumper-to-bumper cars on the gridlocked main roads (deterministic, gently inching along).
function drawTraffic(ctx, level, t, visible) {
  const cols = ['#e63946', '#f1faee', '#457b9d', '#ffb703', '#2a9d8f', '#8d99ae', '#fb8500'];
  let n = 0;
  for (const r of level.roads) {
    if (!r.jam) continue;
    const horiz = r.x1 - r.x0 > r.y1 - r.y0;
    const len = horiz ? r.x1 - r.x0 : r.y1 - r.y0;
    for (let lane = 0; lane < 2; lane++) {
      const dir = lane ? 1 : -1;
      for (let k = 0; k < len / 150; k++) {
        n++;
        if ((n * 7) % 3 === 0) continue; // gaps
        const along = ((k * 150 + lane * 60 + dir * t * 6) % len + len) % len;
        const across = (lane ? 0.72 : 0.28);
        const x = horiz ? r.x0 + along : r.x0 + (r.x1 - r.x0) * across;
        const y = horiz ? r.y0 + (r.y1 - r.y0) * across : r.y0 + along;
        if (!visible(x, y, 40)) continue;
        ctx.save(); ctx.translate(x, y); if (!horiz) ctx.rotate(Math.PI / 2);
        ctx.fillStyle = 'rgba(0,0,0,.25)'; roundRect(ctx, -23, -11, 50, 26, 6); ctx.fill();
        ctx.fillStyle = cols[n % cols.length]; roundRect(ctx, -25, -13, 50, 26, 6); ctx.fill();
        ctx.fillStyle = 'rgba(30,40,60,.55)'; roundRect(ctx, -10, -10, 18, 20, 4); ctx.fill();
        ctx.fillStyle = '#ff3b30'; ctx.fillRect(dir > 0 ? -25 : 21, -11, 4, 5); ctx.fillRect(dir > 0 ? -25 : 21, 6, 4, 5);
        ctx.restore();
      }
    }
  }
  // EDSA signs along the jammed road
  ctx.font = '900 15px system-ui';
  const jam = level.roads.find((r) => r.jam);
  for (const fx of [0.2, 0.8]) {
    const sx = level.w * fx, sy = jam.y0 - 14;
    if (visible(sx, sy)) label(ctx, '🚦 EDSA: SLOW TRAFFIC', sx, sy, '#ffb703', '#10213f');
  }
}


function drawLandmark(ctx, h, i, t, done, cr = CHIMNEY_R) {
  const x = h.x - h.w / 2, y = h.y - h.h / 2;
  ctx.fillStyle = 'rgba(40,40,30,.2)';
  roundRect(ctx, x + 8, y + 10, h.w, h.h, 8); ctx.fill();
  if (h.hut) { // floating stop: little bangka-style platform
    ctx.fillStyle = '#8d5a2b';
    roundRect(ctx, x - 6, y + h.h - 18, h.w + 12, 22, 11); ctx.fill();
  }
  ctx.fillStyle = h.roof;
  roundRect(ctx, x, y, h.w, h.h, 8); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.14)';
  ctx.fillRect(x, h.y, h.w, h.h / 2);
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x + 6, h.y); ctx.lineTo(x + h.w - 6, h.y); ctx.stroke();
  // Christmas lights along the front
  for (let k = 0; k < 7; k++) {
    ctx.fillStyle = ['#ff5964', '#ffe74c', '#35a7ff', '#6bf178'][(k + i + Math.floor(t * 2)) % 4];
    ctx.beginPath(); ctx.arc(x + 8 + (k * (h.w - 16)) / 6, y + h.h + 4, 3.5, 0, Math.PI * 2); ctx.fill();
  }
  // Landmark icon
  ctx.font = `${h.hut ? 28 : 38}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(h.icon || '🏠', h.x + h.w * 0.15, h.y + 8);
  // Drop target: a glowing parol
  if (!done) {
    const p = 0.5 + 0.5 * Math.sin(t * 5 + i);
    ctx.fillStyle = `rgba(255,200,87,${0.16 + p * 0.18})`;
    ctx.beginPath(); ctx.arc(h.cx, h.cy, cr * (0.85 + p * 0.15), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,170,0,${0.6 + p * 0.4})`; ctx.lineWidth = 4;
    ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 30;
    ctx.beginPath(); ctx.arc(h.cx, h.cy, cr, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    drawParol(ctx, h.cx, h.cy, 15, t + i, true);
  } else {
    drawParol(ctx, h.cx, h.cy, 12, t + i, false);
    for (let k = 0; k < 6; k++) { // little fireworks
      const ph = (t * 0.7 + k / 6) % 1;
      const a = (k / 6) * Math.PI * 2;
      ctx.fillStyle = SPARK[k % 5];
      ctx.globalAlpha = 1 - ph;
      ctx.beginPath(); ctx.arc(h.cx + Math.cos(a) * ph * 40, h.cy - 30 + Math.sin(a) * ph * 40, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = '20px system-ui'; ctx.fillText('✅', h.x + h.w * 0.38, h.y + h.h * 0.32);
  }
  // Name sign
  ctx.font = '800 13px system-ui';
  label(ctx, h.name || 'House', h.x, y - 16, done ? 'rgba(42,157,143,.92)' : 'rgba(11,29,58,.82)', '#fff');
}

function drawParol(ctx, x, y, r, t, glow) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 1.5) * 0.12);
  if (glow) {
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 2.4);
    g.addColorStop(0, 'rgba(255,220,120,.9)'); g.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = glow ? '#ffd23f' : '#ef476f';
  ctx.fill();
  ctx.strokeStyle = '#b5179e'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; // tails
  ctx.beginPath(); ctx.moveTo(-3, r * 0.5); ctx.lineTo(-6, r * 1.6); ctx.moveTo(3, r * 0.5); ctx.lineTo(6, r * 1.6); ctx.stroke();
  ctx.restore();
}

function drawGarlic(ctx, x, y) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,.15)';
  ctx.beginPath(); ctx.ellipse(3, 10, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fbf6ea'; ctx.strokeStyle = '#c9b99a'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -14); ctx.quadraticCurveTo(14, -6, 12, 4); ctx.quadraticCurveTo(10, 12, 0, 12);
  ctx.quadraticCurveTo(-10, 12, -12, 4); ctx.quadraticCurveTo(-14, -6, 0, -14); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(-5, 0, 0, 11); ctx.moveTo(0, -12); ctx.quadraticCurveTo(6, 0, 4, 11); ctx.stroke();
  ctx.strokeStyle = '#8fae5a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, -20); ctx.stroke();
  ctx.restore();
}

function drawPalm(ctx, o, t) {
  ctx.fillStyle = 'rgba(30,40,20,.22)';
  ctx.beginPath(); ctx.ellipse(o.x + 10, o.y + 12, o.r, o.r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8b5a2b';
  ctx.beginPath(); ctx.arc(o.x, o.y, 7, 0, Math.PI * 2); ctx.fill();
  const sway = Math.sin(t * 1.2 + o.x) * 0.08;
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + sway;
    ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(a);
    ctx.fillStyle = k % 2 ? '#2d8a3e' : '#3fae4f';
    ctx.beginPath(); ctx.ellipse(o.r * 0.6, 0, o.r * 0.65, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#6b4423';
  for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(o.x + Math.cos(k * 2.1) * 6, o.y + Math.sin(k * 2.1) * 6, 4, 0, Math.PI * 2); ctx.fill(); }
}

function drawTricycle(ctx, o, bobT) {
  ctx.save(); ctx.translate(o.x, o.y + (bobT ? Math.sin(bobT * 2 + o.x) * 3 : 0));
  ctx.rotate((o.x * 7) % 6.28);
  ctx.fillStyle = 'rgba(20,20,20,.25)';
  roundRect(ctx, -20, -12, 44, 30, 8); ctx.fill();
  ctx.fillStyle = '#1d3557'; // sidecar
  roundRect(ctx, -18, -14, 26, 28, 7); ctx.fill();
  ctx.fillStyle = '#e63946';
  roundRect(ctx, -15, -11, 20, 22, 5); ctx.fill();
  ctx.fillStyle = '#333'; // motorbike
  roundRect(ctx, 8, -5, 18, 10, 4); ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(27, 0, 3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawCarabao(ctx, o) {
  ctx.save(); ctx.translate(o.x, o.y); ctx.rotate((o.y * 3) % 6.28);
  ctx.fillStyle = 'rgba(20,20,20,.22)';
  ctx.beginPath(); ctx.ellipse(4, 8, 24, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a4e57';
  ctx.beginPath(); ctx.ellipse(0, 0, 22, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(22, 0, 9, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#d9d2c0'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(22, -10, 10, Math.PI * 0.9, Math.PI * 1.9); ctx.stroke();
  ctx.beginPath(); ctx.arc(22, 10, 10, Math.PI * 0.1, Math.PI * -0.9, true); ctx.stroke();
  ctx.restore();
}

function drawJeepney(ctx, s, k, t) {
  ctx.save();
  ctx.translate(s.x, s.y);
  if (s.mine) {
    ctx.fillStyle = 'rgba(255,200,87,.25)';
    ctx.beginPath(); ctx.arc(0, 0, SLEIGH_R + 16 + Math.sin(t * 4) * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.rotate(s.ang);
  const c = JEEP[k % JEEP.length];
  ctx.fillStyle = 'rgba(20,20,20,.28)';
  roundRect(ctx, -42, -18, 90, 44, 10); ctx.fill();
  // hood + chrome horse ornaments
  ctx.fillStyle = '#c9d1d9';
  roundRect(ctx, 22, -15, 24, 30, 6); ctx.fill();
  ctx.fillStyle = '#f1f3f5';
  ctx.beginPath(); ctx.arc(38, -8, 4, 0, Math.PI * 2); ctx.arc(38, 8, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(46, -10, 3.5, 0, Math.PI * 2); ctx.arc(46, 10, 3.5, 0, Math.PI * 2); ctx.fill();
  // body
  ctx.fillStyle = '#e9ecef';
  roundRect(ctx, -46, -21, 72, 42, 8); ctx.fill();
  ctx.fillStyle = c;
  ctx.fillRect(-46, -21, 72, 7); ctx.fillRect(-46, 14, 72, 7);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(-46, -14, 72, 3); ctx.fillRect(-46, 11, 72, 3);
  // roof with stripes
  ctx.fillStyle = c;
  roundRect(ctx, -40, -11, 60, 22, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2;
  for (let i = -34; i < 18; i += 10) { ctx.beginPath(); ctx.moveTo(i, -9); ctx.lineTo(i + 6, 9); ctx.stroke(); }
  // tiny parol on the roof
  ctx.restore();
}

// Only you see this: you bonked this aswang and must wait before bonking it again.
function drawBonkCooldown(ctx, g) {
  const frac = Math.min(1, g.cd / BONK_COOLDOWN);
  ctx.save();
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.arc(g.x, g.y, 34, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#9ecbff';
  ctx.beginPath(); ctx.arc(g.x, g.y, 34, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); ctx.stroke();
  ctx.font = '900 13px system-ui';
  label(ctx, `⏳ ${Math.ceil(g.cd)}s`, g.x, g.y - 46, '#9ecbff', '#10213f');
  ctx.restore();
}

function drawAswang(ctx, g, t) {
  ctx.save(); ctx.translate(g.x, g.y);
  const flap = g.state === 2 ? 0.2 : Math.sin(t * 16 + g.id) * 0.6;
  ctx.fillStyle = 'rgba(10,10,20,.28)';
  ctx.beginPath(); ctx.ellipse(6, 14, 18, 7, 0, 0, Math.PI * 2); ctx.fill();
  // bat wings
  ctx.fillStyle = '#2b1d3a';
  for (const side of [-1, 1]) {
    ctx.save(); ctx.scale(side, 1); ctx.rotate(flap * 0.6);
    ctx.beginPath();
    ctx.moveTo(8, -4); ctx.quadraticCurveTo(28, -26, 40, -10);
    ctx.quadraticCurveTo(32, -6, 34, 2); ctx.quadraticCurveTo(24, -2, 22, 6); ctx.quadraticCurveTo(14, 2, 8, 6);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // body + long hair
  ctx.fillStyle = '#1a1423';
  ctx.beginPath(); ctx.ellipse(0, 2, 13, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c9b8a6';
  ctx.beginPath(); ctx.ellipse(0, -6, 8, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1a1423';
  ctx.beginPath(); ctx.ellipse(0, -11, 10, 6, 0, Math.PI, 0); ctx.fill();
  // red eyes
  ctx.fillStyle = g.state === 2 ? '#777' : '#ff1e1e';
  ctx.beginPath(); ctx.arc(-3.5, -6, 2.2, 0, Math.PI * 2); ctx.arc(3.5, -6, 2.2, 0, Math.PI * 2); ctx.fill();
  // long tongue when hunting
  if (g.state === 0) {
    ctx.strokeStyle = '#e0457b'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    const wig = Math.sin(t * 10 + g.id) * 4;
    ctx.beginPath(); ctx.moveTo(0, -1); ctx.quadraticCurveTo(wig, 10, -wig, 20); ctx.stroke();
  }
  ctx.restore();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (g.carry) { ctx.font = '22px system-ui'; ctx.fillText('🎁', g.x, g.y - 32); }
  if (g.state === 2) {
    ctx.font = '16px system-ui';
    for (let k = 0; k < 3; k++) {
      const a = t * 5 + (k * Math.PI * 2) / 3;
      ctx.fillText('🧄', g.x + Math.cos(a) * 22, g.y - 26 + Math.sin(a) * 7);
    }
  }
}

function drawReindeer(ctx, p, t) {
  ctx.save();
  ctx.translate(p.x, p.y);
  const run = p.moving ? Math.sin(t * 18 + p.id) * 0.12 : 0;
  ctx.rotate(p.heading + run);
  ctx.fillStyle = 'rgba(20,30,50,.22)';
  ctx.beginPath(); ctx.ellipse(4, 8, 18, 10, 0, 0, Math.PI * 2); ctx.fill();
  if (p.flags & 1) { // bawang boost: garlic-breath trail
    ctx.fillStyle = `rgba(230,240,200,${0.5 + 0.5 * Math.sin(t * 20)})`;
    ctx.beginPath(); ctx.arc(-22, 0, 7, 0, Math.PI * 2); ctx.arc(-32, 4, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  const l = p.moving ? Math.sin(t * 18 + p.id) * 5 : 0;
  ctx.beginPath();
  ctx.moveTo(8, -7); ctx.lineTo(10 + l, -13); ctx.moveTo(8, 7); ctx.lineTo(10 - l, 13);
  ctx.moveTo(-9, -7); ctx.lineTo(-11 - l, -13); ctx.moveTo(-9, 7); ctx.lineTo(-11 + l, 13);
  ctx.stroke();
  ctx.fillStyle = '#9c6b43';
  ctx.beginPath(); ctx.ellipse(0, 0, 18, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f3e3cf';
  ctx.beginPath(); ctx.ellipse(-15, 0, 5, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = p.color;
  ctx.fillRect(9, -9, 6, 18);
  ctx.fillStyle = '#a8764d';
  ctx.beginPath(); ctx.ellipse(21, 0, 9, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(18, -5); ctx.lineTo(12, -16); ctx.lineTo(6, -20); ctx.moveTo(13, -14); ctx.lineTo(17, -21);
  ctx.moveTo(18, 5); ctx.lineTo(12, 16); ctx.lineTo(6, 20); ctx.moveTo(13, 14); ctx.lineTo(17, 21);
  ctx.stroke();
  // salakot hat
  ctx.fillStyle = '#d9b36c'; ctx.strokeStyle = '#a07a3a'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(19, 0, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(19, 0, 3, 0, Math.PI * 2); ctx.stroke();
  if (p.nose) {
    const g = ctx.createRadialGradient(30, 0, 1, 30, 0, 22);
    g.addColorStop(0, 'rgba(255,60,60,.9)'); g.addColorStop(1, 'rgba(255,60,60,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(30, 0, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff2b2b';
  } else ctx.fillStyle = '#2b1b12';
  ctx.beginPath(); ctx.arc(29, 0, p.nose ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = p.me ? '900 14px system-ui' : '700 12px system-ui';
  label(ctx, p.me ? `${p.name} (you)` : p.name, p.x, p.y - 34, p.me ? '#ffc857' : 'rgba(11,29,58,.72)', p.me ? '#10213f' : '#fff');
  if (p.flags & 2) { ctx.font = '20px system-ui'; ctx.fillText('🎁', p.x + 26, p.y - 22); }
  if (p.flags & 4) {
    ctx.font = '900 15px system-ui';
    label(ctx, 'BEEP BEEP!', p.x, p.y - 56, '#fff', '#d62839');
  }
}

function label(ctx, text, x, y, bg, fg) {
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = bg;
  roundRect(ctx, x - w / 2, y - 10, w, 20, 10); ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 1);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderMinimap(c, v) {
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  const L = v.level;
  if (!L) return;
  const k = Math.min((W - 10) / L.w, (H - 10) / L.h);
  const ox = (W - L.w * k) / 2, oy = (H - L.h * k) / 2;
  ctx.fillStyle = L.ground === 'province' ? 'rgba(207,227,168,.92)' : 'rgba(236,227,211,.92)';
  ctx.fillRect(ox, oy, L.w * k, L.h * k);
  if (L.lake) {
    ctx.fillStyle = '#6f9fb0';
    ctx.beginPath(); ctx.ellipse(ox + L.lake.x * k, oy + L.lake.y * k, L.lake.rx * k, L.lake.ry * k, 0, 0, Math.PI * 2); ctx.fill();
  }
  L.houses.forEach((h, i) => {
    ctx.fillStyle = v.delivered[i] ? '#2a9d8f' : '#ffb000';
    ctx.fillRect(ox + h.cx * k - 3.5, oy + h.cy * k - 3.5, 7, 7);
  });
  ctx.fillStyle = '#5a189a';
  for (const g of v.goblins) { ctx.beginPath(); ctx.arc(ox + g.x * k, oy + g.y * k, 2.5, 0, Math.PI * 2); ctx.fill(); }
  v.sleighs.forEach((s) => {
    ctx.fillStyle = s.mine ? '#d62839' : '#3d5a80';
    ctx.beginPath(); ctx.arc(ox + s.x * k, oy + s.y * k, s.mine ? 5 : 4, 0, Math.PI * 2); ctx.fill();
    if (s.mine) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
  });
}
