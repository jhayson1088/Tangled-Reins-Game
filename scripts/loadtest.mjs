#!/usr/bin/env node
// Load test: opens N real WebSocket clients against a running game (local or live) and
// reports snapshot rate, size, ping, reconnects and host handover.
//
//   node scripts/loadtest.mjs http://localhost:8787 --clients 30 --seconds 30
//   node scripts/loadtest.mjs https://tangled-reins.<you>.workers.dev --clients 25
//
// Needs Node 22+ (built-in WebSocket).
const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith('--')) || 'http://localhost:8787').replace(/\/$/, '');
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? Number(args[i + 1]) : def; };
const N = opt('clients', 25);
const SECONDS = opt('seconds', 30);
const wsBase = base.replace(/^http/, 'ws');

const create = await fetch(base + '/api/create', { method: 'POST' });
if (!create.ok) { console.error('create failed', create.status, await create.text()); process.exit(1); }
const { code, hostKey } = await create.json();
console.log(`room ${code} · ${N} clients · ${SECONDS}s · ${base}/?room=${code}`);

const clients = [];
const stats = { snaps: 0, bytes: 0, maxBytes: 0, pings: [], reconnects: 0, corrections: 0, errors: 0, welcomes: 0 };

function makeClient(i) {
  const c = { i, id: 0, resume: '', x: 0, y: 0, cn: 0, ang: Math.random() * 6.28, ws: null, open: false, hostSeen: 0, lastSnap: 0 };
  c.connect = () => {
    const ws = new WebSocket(`${wsBase}/api/room/${code}/ws`);
    c.ws = ws;
    ws.onopen = () => {
      c.open = true;
      ws.send(JSON.stringify({ t: 'join', name: `Load ${i}`, resume: c.resume, hostKey: i === 0 ? hostKey : '' }));
    };
    ws.onmessage = (ev) => {
      const s = typeof ev.data === 'string' ? ev.data : '';
      const m = JSON.parse(s);
      if (m.t === 'welcome') { c.id = m.id; c.resume = m.resume; stats.welcomes++; }
      else if (m.t === 'pong') stats.pings.push(performance.now() - m.c);
      else if (m.t === 'ro') c.hostSeen = m.h;
      else if (m.t === 'cor') { if (m.n > c.cn) { c.cn = m.n; c.x = m.x; c.y = m.y; } stats.corrections++; }
      else if (m.t === 's') {
        stats.snaps++; stats.bytes += s.length; stats.maxBytes = Math.max(stats.maxBytes, s.length);
        c.lastSnap = performance.now();
        const me = (m.p || []).find((p) => p[0] === c.id);
        if (me && !c.x) { c.x = me[1]; c.y = me[2]; }
        if (me && m.sl[me[4]]) c.sleigh = { x: m.sl[me[4]][0], y: m.sl[me[4]][1] };
      }
    };
    ws.onerror = () => { stats.errors++; };
    ws.onclose = () => { c.open = false; };
  };
  c.connect();
  return c;
}

for (let i = 0; i < N; i++) { clients.push(makeClient(i)); await new Promise((r) => setTimeout(r, 30)); }
await new Promise((r) => setTimeout(r, 1500));
console.log(`joined: ${stats.welcomes}/${N}`);
clients[0].ws.send(JSON.stringify({ t: 'host', a: 'start' }));

// Each client wanders like a confused reindeer and sometimes presses DROP / HONK.
const inputTimer = setInterval(() => {
  for (const c of clients) {
    if (!c.open) continue;
    c.ang += (Math.random() - 0.5) * 0.6;
    const ix = Math.cos(c.ang), iy = Math.sin(c.ang);
    c.x += ix * 300 * 0.066; c.y += iy * 300 * 0.066;
    if (c.sleigh) { // stay on the rope like a real client does
      const dx = c.x - c.sleigh.x, dy = c.y - c.sleigh.y, d = Math.hypot(dx, dy);
      if (d > 150) { c.x = c.sleigh.x + (dx / d) * 150; c.y = c.sleigh.y + (dy / d) * 150; }
    }
    c.ws.send(JSON.stringify({ t: 'in', x: c.x, y: c.y, ix, iy, cn: c.cn, dr: Math.random() < 0.02 ? 1 : 0 }));
    if (Math.random() < 0.005) c.ws.send(JSON.stringify({ t: 'honk' }));
  }
}, 66);
const pingTimer = setInterval(() => {
  for (const c of clients) if (c.open) c.ws.send(JSON.stringify({ t: 'ping', c: performance.now() }));
}, 1000);

const t0 = performance.now();
const snapsAt = () => stats.snaps;
await new Promise((r) => setTimeout(r, 2000));
const s0 = snapsAt(), m0 = performance.now();

// Halfway through: drop 3 clients and resume them (reconnect test).
await new Promise((r) => setTimeout(r, (SECONDS * 1000) / 2));
for (const c of clients.slice(1, 4)) { c.ws.close(); stats.reconnects++; setTimeout(() => c.connect(), 300); }
await new Promise((r) => setTimeout(r, 1500));
const resumed = clients.slice(1, 4).filter((c) => c.open).length;

// Host handover: close the host for good, watch who becomes host.
const oldHost = clients[0].id;
clients[0].ws.close();
clients[0].open = false;
await new Promise((r) => setTimeout(r, 1500));
const newHost = clients[1].hostSeen;

await new Promise((r) => setTimeout(r, Math.max(0, SECONDS * 1000 - (performance.now() - t0))));
const rate = (snapsAt() - s0) / ((performance.now() - m0) / 1000) / (N - 1);
clearInterval(inputTimer); clearInterval(pingTimer);
for (const c of clients) try { c.ws.close(); } catch {}

const pings = stats.pings.sort((a, b) => a - b);
const pct = (q) => (pings.length ? pings[Math.min(pings.length - 1, Math.floor(q * pings.length))].toFixed(0) : 'n/a');
const silent = clients.slice(1).filter((c) => performance.now() - c.lastSnap > 3000 && c !== clients[0]).length;
console.log(`
snapshots/client/s : ${rate.toFixed(1)}   (target ~10 while playing)
snapshot size      : avg ${(stats.bytes / Math.max(1, stats.snaps)).toFixed(0)} B, max ${stats.maxBytes} B
ping (ms)          : p50 ${pct(0.5)}, p95 ${pct(0.95)}, max ${pct(1)}
corrections        : ${stats.corrections} (includes 1 per player per level start)
reconnects         : ${stats.reconnects} forced, ${resumed}/3 resumed
host handover      : ${oldHost} -> ${newHost} ${newHost && newHost !== oldHost ? 'OK' : 'FAILED'}
socket errors      : ${stats.errors}
silent clients     : ${silent}
`);
process.exit(newHost && newHost !== oldHost && resumed === 3 ? 0 : 1);
