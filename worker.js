// Tangled Reins — one Worker serves the static client and the /api/* routes.
// One Durable Object (GameRoom) per room code runs the authoritative simulation.
import { DurableObject } from 'cloudflare:workers';
import { Game } from './public/shared/game.js';
import { TICK_HZ, MAX_PLAYERS } from './public/shared/rules.js';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_MSG_BYTES = 600;
const RATE_PER_SEC = 40;      // sustained messages per socket
const RATE_BURST = 80;
const RATE_KICK_DROPS = 400;  // close sockets that keep flooding
const SLOT_KEEP_MS = 60_000;  // keep a disconnected player's slot this long
const EMPTY_CLEAR_MS = 60_000;
const UNUSED_ROOM_MS = 30 * 60_000;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function randomString(alphabet, n) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  let s = '';
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return s;
}

function roomStub(env, code) {
  const id = env.ROOMS.idFromName(code);
  return env.LOCATION_HINT ? env.ROOMS.get(id, { locationHint: env.LOCATION_HINT }) : env.ROOMS.get(id);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    if (url.pathname === '/api/create' && request.method === 'POST') {
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = randomString(CODE_ALPHABET, 6);
        const hostKey = randomString(CODE_ALPHABET, 24);
        const res = await roomStub(env, code).fetch('https://room/init', {
          method: 'POST', body: JSON.stringify({ code, hostKey }),
        });
        if (res.ok) return json({ code, hostKey });
      }
      return json({ error: 'could not allocate a room' }, 503);
    }

    const m = url.pathname.match(/^\/api\/room\/([A-Za-z0-9]{6})\/(roster|ws)$/);
    if (!m) return json({ error: 'not found' }, 404);
    const code = m[1].toUpperCase();

    if (m[2] === 'roster') return roomStub(env, code).fetch('https://room/roster');

    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'expected websocket' }, 426);
    const origin = request.headers.get('Origin');
    if (origin) {
      let ok = false;
      try { ok = new URL(origin).host === url.host; } catch {}
      if (!ok) return json({ error: 'bad origin' }, 403);
    }
    return roomStub(env, code).fetch(new Request('https://room/ws', request));
  },
};

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.meta = null;
    this.game = null;
    this.conns = new Set();
    this.byPlayer = new Map();   // player id -> conn
    this.tokens = new Map();     // resume token -> player id
    this.discAt = new Map();     // player id -> ms when it disconnected
    this.timer = null;
    this.last = 0;
    ctx.blockConcurrencyWhile(async () => { this.meta = (await ctx.storage.get('meta')) || null; });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/init') {
      if (this.meta) return json({ error: 'taken' }, 409);
      const { code, hostKey } = await request.json();
      this.meta = { code, hostKey, created: Date.now() };
      await this.ctx.storage.put('meta', this.meta);
      await this.ctx.storage.setAlarm(Date.now() + UNUSED_ROOM_MS);
      return json({ ok: true });
    }
    if (url.pathname === '/roster') {
      if (!this.meta) return json({ exists: false });
      const g = this.game;
      const taken = g ? [...g.players.values()].filter((p) => !p.bot && p.connected).length : 0;
      return json({ exists: true, phase: g ? g.phase : 'lobby', taken, max: MAX_PLAYERS,
        level: g && g.level ? g.level.name : null });
    }
    if (url.pathname === '/ws') {
      if (!this.meta) return json({ error: 'no such room' }, 404);
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      this.attach(server);
      return new Response(null, { status: 101, webSocket: client });
    }
    return json({ error: 'not found' }, 404);
  }

  async alarm() {
    const connected = [...this.conns].some((c) => c.pid);
    if (connected) return;
    this.stopLoop();
    this.game = null;
    this.tokens.clear();
    this.byPlayer.clear();
    this.discAt.clear();
    this.meta = null;
    await this.ctx.storage.deleteAll();
  }

  attach(ws) {
    const conn = { ws, pid: 0, tokens: RATE_BURST, refill: Date.now(), drops: 0 };
    this.conns.add(conn);
    ws.addEventListener('message', (ev) => this.onMessage(conn, ev.data));
    ws.addEventListener('close', () => this.onClose(conn));
    ws.addEventListener('error', () => this.onClose(conn));
  }

  send(conn, obj) {
    try { conn.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); } catch {}
  }

  onMessage(conn, data) {
    // Size limit and per-socket token bucket.
    if (typeof data !== 'string' || data.length > MAX_MSG_BYTES) return;
    const now = Date.now();
    conn.tokens = Math.min(RATE_BURST, conn.tokens + ((now - conn.refill) / 1000) * RATE_PER_SEC);
    conn.refill = now;
    if (conn.tokens < 1) {
      if (++conn.drops > RATE_KICK_DROPS) { try { conn.ws.close(1008, 'rate limit'); } catch {} }
      return;
    }
    conn.tokens -= 1;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;

    if (m.t === 'ping') { this.send(conn, { t: 'pong', c: Number(m.c) || 0 }); return; }
    if (m.t === 'join') { this.onJoin(conn, m); return; }
    if (!conn.pid || !this.game) return;
    if (m.t === 'in') this.game.input(conn.pid, m);
    else if (m.t === 'honk') this.game.honk(conn.pid);
    else if (m.t === 'host' && conn.pid === this.game.hostId && typeof m.a === 'string') this.game.hostAction(m.a);
  }

  onJoin(conn, m) {
    if (conn.pid || !this.meta) return;
    if (!this.game) this.game = new Game();
    const g = this.game;
    let p = null;
    const token = typeof m.resume === 'string' ? m.resume : '';
    if (token && this.tokens.has(token)) {
      p = g.players.get(this.tokens.get(token)) || null;
      if (p) {
        const old = this.byPlayer.get(p.id);
        if (old && old !== conn) { old.pid = 0; try { old.ws.close(4000, 'replaced'); } catch {} }
        this.discAt.delete(p.id);
        g.setConnected(p.id, true);
      }
    }
    let resume = token;
    if (!p) {
      if (g.humanCount >= MAX_PLAYERS) { this.send(conn, { t: 'full' }); try { conn.ws.close(4001, 'full'); } catch {} return; }
      p = g.addPlayer({ name: m.name });
      if (!p) { // room full of bots: make space
        const bot = [...g.players.values()].find((q) => q.bot);
        if (bot) g.removePlayer(bot.id);
        p = g.addPlayer({ name: m.name });
      }
      if (!p) { this.send(conn, { t: 'full' }); try { conn.ws.close(4001, 'full'); } catch {} return; }
      resume = randomString(CODE_ALPHABET, 24);
      this.tokens.set(resume, p.id);
    }
    conn.pid = p.id;
    this.byPlayer.set(p.id, conn);
    const hostConnected = g.hostId && this.byPlayer.has(g.hostId);
    if (m.hostKey && m.hostKey === this.meta.hostKey) g.hostId = p.id;
    else if (!hostConnected) g.hostId = p.id;
    g.rosterDirty = true;
    this.send(conn, { t: 'welcome', id: p.id, resume, code: this.meta.code, ...g.welcomeState() });
    this.ctx.storage.deleteAlarm();
    this.startLoop();
  }

  onClose(conn) {
    if (!this.conns.delete(conn)) return;
    const pid = conn.pid;
    conn.pid = 0;
    if (!pid || this.byPlayer.get(pid) !== conn || !this.game) return;
    this.byPlayer.delete(pid);
    this.discAt.set(pid, Date.now());
    this.game.setConnected(pid, false);
    if (this.game.hostId === pid) this.handOverHost();
    if (this.byPlayer.size === 0) {
      this.stopLoop();
      this.ctx.storage.setAlarm(Date.now() + EMPTY_CLEAR_MS);
    }
  }

  handOverHost() {
    const next = [...this.byPlayer.keys()][0] || 0;
    this.game.hostId = next;
    this.game.rosterDirty = true;
  }

  startLoop() {
    if (this.timer) return;
    this.last = Date.now();
    this.timer = setInterval(() => this.loop(), 1000 / TICK_HZ);
  }

  stopLoop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  loop() {
    const g = this.game;
    if (!g) return;
    const now = Date.now();
    const dt = (now - this.last) / 1000;
    this.last = now;
    for (const [pid, t] of this.discAt) {
      if (now - t > SLOT_KEEP_MS) {
        this.discAt.delete(pid);
        g.removePlayer(pid);
        for (const [tok, id] of this.tokens) if (id === pid) this.tokens.delete(tok);
      }
    }
    if (g.hostId && !this.byPlayer.has(g.hostId)) this.handOverHost();
    g.tick(dt);
    const { all, to } = g.drain();
    for (const msg of all) {
      const s = JSON.stringify(msg);
      for (const c of this.byPlayer.values()) this.send(c, s);
    }
    for (const [pid, msg] of to) { const c = this.byPlayer.get(pid); if (c) this.send(c, msg); }
    if (g.wantsSnapshot()) {
      const snapFor = g.snapshots();
      for (const [pid, c] of this.byPlayer) this.send(c, snapFor(pid));
    }
  }
}
