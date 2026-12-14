// Tangled Reins — authoritative room simulation. Transport-agnostic: the Durable Object
// wraps it with WebSockets, the browser wraps it with a local loop for practice mode.
import * as R from './rules.js';

const r1 = (v) => Math.round(v * 10) / 10;

export class Game {
  constructor(opts = {}) {
    this.seed = (opts.seed ?? Math.floor(Math.random() * 1e9)) >>> 0;
    this.rng = R.mulberry32(this.seed ^ 0x5eed);
    this.players = new Map();
    this.nextId = 1;
    this.colorIdx = 0;
    this.botIdx = 0;
    this.hostId = 0;
    this.phase = 'lobby';
    this.paused = false;
    this.phaseT = 0;
    this.time = 0;      // seconds of play in the current level
    this.clock = 0;     // always-running clock (honk cooldowns)
    this.tickNo = 0;
    this.levelIdx = -1;
    this.levelSeed = 0;
    this.level = null;
    this.delivered = [];
    this.sleighs = [];
    this.goblins = [];
    this.goblinQueue = [];
    this.carrots = [];
    this.carrotQueue = [];
    this.score = 0;
    this.results = [];
    this.final = null;
    this.events = [];
    this.outAll = [];
    this.carrotsDirty = false;
    this.deliveredDirty = false;
    this.rosterDirty = true;
    this.nextGoblinId = 1;
    this.nextCarrotId = 1;
  }

  // ---------------- players ----------------
  get humanCount() { let n = 0; for (const p of this.players.values()) if (!p.bot) n++; return n; }

  addPlayer({ name, bot = false, personality = null } = {}) {
    if (this.players.size >= R.MAX_PLAYERS) return null;
    const id = this.nextId++;
    const p = {
      id, name: bot ? String(name) : R.cleanName(name), bot, personality,
      color: R.COLORS[this.colorIdx++ % R.COLORS.length],
      connected: true, x: 0, y: 0, cx: 0, cy: 0, ix: 0, iy: 0, sleigh: 0,
      boostT: 0, dropT: -99, honkT: -99, budget: R.BUDGET_CAP, cn: 0, corr: false,
      stats: R.newStats(), total: R.newStats(), think: 0, bdir: [0, 0], bdrop: 0,
    };
    this.players.set(id, p);
    if (this.level && (this.phase === 'intro' || this.phase === 'play' || this.phase === 'awards')) {
      this.placeInGame(p, this.smallestSleigh());
    }
    this.rosterDirty = true;
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    for (const s of this.sleighs) if (s.nose === id) s.nose = this.pickNose(this.sleighs.indexOf(s));
    this.rosterDirty = true;
  }

  setConnected(id, c) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = c;
    if (!c) { p.ix = 0; p.iy = 0; }
    else {
      p.corr = true; p.cn++; p.cx = p.x; p.cy = p.y; // resync position on resume
      for (const s of this.sleighs) if (!s.nose) s.nose = this.pickNose(this.sleighs.indexOf(s));
    }
    this.rosterDirty = true;
  }

  members(k) {
    const out = [];
    for (const p of this.players.values()) if (p.connected && p.sleigh === k) out.push(p);
    return out;
  }

  smallestSleigh() {
    let best = 0, bn = Infinity;
    this.sleighs.forEach((_, k) => { const n = this.members(k).length; if (n < bn) { bn = n; best = k; } });
    return best;
  }

  placeInGame(p, k, j = 0, n = 1) {
    p.sleigh = k;
    const s = this.sleighs[k];
    if (!s) return;
    const a = -Math.PI / 2 + ((j - (n - 1) / 2) / Math.max(n, 1)) * Math.PI * 1.4;
    p.x = s.x + Math.cos(a) * R.ROPE * 0.75;
    p.y = s.y + Math.sin(a) * R.ROPE * 0.75;
    R.clampToWorld(p, this.level);
    p.cx = p.x; p.cy = p.y; p.cn++; p.corr = true; p.budget = R.BUDGET_CAP;
    if (!s.nose) s.nose = this.pickNose(k);
  }

  pickNose(k) {
    const ms = this.members(k);
    const humans = ms.filter((p) => !p.bot);
    const pool = humans.length ? humans : ms;
    if (!pool.length) return 0;
    return pool[Math.floor(this.rng() * pool.length)].id;
  }

  addBots(n) {
    const kinds = ['eager', 'eager', 'chaos', 'lazy'];
    for (let i = 0; i < n; i++) {
      const name = '🤖 ' + R.BOT_NAMES[this.botIdx++ % R.BOT_NAMES.length];
      if (!this.addPlayer({ name, bot: true, personality: kinds[Math.floor(this.rng() * kinds.length)] })) break;
    }
  }

  removeBots() {
    for (const p of [...this.players.values()]) if (p.bot) this.removePlayer(p.id);
  }

  // ---------------- host actions ----------------
  hostAction(a) {
    switch (a) {
      case 'start':
        if (this.phase === 'lobby' || this.phase === 'final') this.startGame();
        break;
      case 'pause':
        if (this.phase === 'intro' || this.phase === 'play') this.paused = !this.paused;
        break;
      case 'skip':
        if (this.phase === 'intro' || this.phase === 'play') this.endLevel();
        else if (this.phase === 'awards') this.advance();
        break;
      case 'next':
        if (this.phase === 'awards') this.advance();
        break;
      case 'lobby':
        this.toLobby();
        break;
      case 'bots+': this.addBots(5); break;
      case 'bots-': this.removeBots(); break;
    }
  }

  toLobby() {
    this.phase = 'lobby'; this.paused = false; this.level = null; this.levelIdx = -1;
    this.sleighs = []; this.goblins = []; this.carrots = [];
    this.outAll.push({ t: 'lobby' });
    this.rosterDirty = true;
  }

  startGame() {
    this.score = 0;
    this.results = [];
    this.final = null;
    for (const p of this.players.values()) { p.total = R.newStats(); p.stats = R.newStats(); }
    this.ptsDirty = true;
    this.beginLevel(0);
  }

  beginLevel(i) {
    this.levelIdx = i;
    this.levelSeed = (this.seed + i * 1013) >>> 0;
    this.level = R.buildLevel(i, this.levelSeed);
    const L = this.level;
    this.delivered = new Array(L.houses.length).fill(false);
    const ps = [...this.players.values()].filter((p) => p.connected);
    for (let j = ps.length - 1; j > 0; j--) { const q = Math.floor(this.rng() * (j + 1)); [ps[j], ps[q]] = [ps[q], ps[j]]; }
    const ns = R.sleighCount(ps.length);
    this.sleighs = [];
    for (let k = 0; k < ns; k++) {
      this.sleighs.push({ x: L.start.x + (k - (ns - 1) / 2) * 280, y: L.start.y, vx: 0, vy: 0,
        presents: R.presentsFor(L.houses.length, ns), got: 0, nose: 0, vote: [0, 0, -1], crashT: -99, emptyT: -99 });
    }
    for (const p of this.players.values()) {
      p.stats = R.newStats(); p.boostT = 0; p.dropT = -99; p.ix = 0; p.iy = 0; p.sleigh = 0;
    }
    const groups = this.sleighs.map(() => []);
    ps.forEach((p, j) => groups[j % ns].push(p));
    groups.forEach((g, k) => g.forEach((p, j) => this.placeInGame(p, k, j, g.length)));
    for (const p of this.players.values()) if (!p.connected) { p.sleigh = 0; p.x = L.start.x; p.y = L.start.y; }
    this.sleighs.forEach((s, k) => { s.nose = this.pickNose(k); });

    this.goblins = [];
    this.goblinQueue = [];
    for (let g = 0; g < L.goblins * ns; g++) this.goblinQueue.push(L.aswangFirst + g * L.aswangEvery);
    this.carrots = [];
    this.carrotQueue = [];
    for (let c = 0; c < 6 + 2 * ns; c++) this.spawnCarrot();

    this.time = 0;
    this.phase = 'intro';
    this.phaseT = R.INTRO_TIME;
    this.paused = false;
    this.outAll.push({ t: 'lv', i, seed: this.levelSeed });
    this.carrotsDirty = this.deliveredDirty = this.rosterDirty = true;
  }

  endLevel() {
    const L = this.level;
    const total = L.houses.length;
    const got = this.delivered.filter(Boolean).length;
    const allDone = got === total;
    const timeLeft = this.phase === 'play' ? Math.max(0, Math.round(this.phaseT)) : 0;
    const levelScore = got * 100 + (allDone ? timeLeft * 5 : 0);
    const stars = got >= total ? 3 : got / total >= 0.7 ? 2 : got / total >= 0.4 ? 1 : 0;
    this.score += levelScore;
    if (allDone) {
      const bonus = R.POINTS.clearBonus + timeLeft * R.POINTS.clearPerSecLeft;
      for (const p of this.players.values()) if (p.connected) this.addPts(p, bonus);
    }
    const list = [];
    for (const p of this.players.values()) {
      R.addStats(p.total, p.stats);
      list.push({ id: p.id, name: p.name, bot: p.bot, stats: p.stats });
    }
    this.phase = 'awards'; // level points are now folded into totals
    const lb = this.leaderboard();
    const mvp = [...lb].sort((a, b) => b[2] - a[2])[0] || null;
    const res = { t: 'res', i: this.levelIdx, name: L.name, got, total, score: levelScore, totalScore: this.score,
      stars, allDone, timeLeft, bonus: allDone ? R.POINTS.clearBonus + timeLeft * R.POINTS.clearPerSecLeft : 0,
      awards: R.computeAwards(list), last: this.levelIdx >= R.LEVELS.length - 1,
      lb, mvp, sl: this.sleighs.length > 1 ? this.sleighs.map((x) => x.got) : null };
    this.ptsDirty = true;
    this.results.push(res);
    this.outAll.push(res);
    this.phase = 'awards';
    this.phaseT = R.AWARDS_TIME;
    this.paused = false;
  }

  advance() {
    if (this.levelIdx < R.LEVELS.length - 1) { this.beginLevel(this.levelIdx + 1); return; }
    const list = [...this.players.values()].map((p) => ({ id: p.id, name: p.name, bot: p.bot, stats: p.total }));
    const lb = this.leaderboard();
    this.final = { t: 'fin', score: this.score,
      levels: this.results.map((r) => ({ name: r.name, got: r.got, total: r.total, stars: r.stars, score: r.score })),
      awards: R.computeAwards(list), lb, winner: lb[0] || null };
    this.outAll.push(this.final);
    this.phase = 'final';
    this.phaseT = 0;
  }

  // ---------------- input ----------------
  input(id, m) {
    const p = this.players.get(id);
    if (!p || p.bot || !m) return;
    const [ix, iy] = R.normInput(m.ix, m.iy);
    p.ix = ix; p.iy = iy;
    if (m.dr) this.pressDrop(p);
    if ((this.phase !== 'intro' && this.phase !== 'play') || this.paused || !this.level) return;
    if (m.cn !== p.cn) return; // position from before our last correction: ignore it
    let x = Number(m.x), y = Number(m.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    let corr = false;
    const dx = x - p.cx, dy = y - p.cy, d = Math.hypot(dx, dy);
    if (d > p.budget + 1) {
      const k = p.budget / d;
      if (d - p.budget > 30) corr = true;
      x = p.cx + dx * k; y = p.cy + dy * k;
      p.budget = 0;
    } else p.budget -= d;
    x = R.clamp(x, R.REINDEER_R, this.level.w - R.REINDEER_R);
    y = R.clamp(y, R.REINDEER_R, this.level.h - R.REINDEER_R);
    p.cx = x; p.cy = y;
    const s = this.sleighs[p.sleigh];
    if (s && Math.hypot(x - s.x, y - s.y) > R.ROPE + R.ROPE_SLACK) corr = true;
    p.x = x; p.y = y;
    if (s) R.clampToRope(p, s);
    if (corr) { p.cn++; p.corr = true; p.cx = p.x; p.cy = p.y; }
  }

  pressDrop(p) {
    if (this.phase !== 'play' || this.paused || this.time - p.dropT < 0.12) return;
    p.dropT = this.time;
    const s = this.sleighs[p.sleigh];
    if (s && R.findChimney(s, this.level, this.delivered) < 0) { p.stats.misdrops++; this.addPts(p, R.POINTS.misdrop); }
  }

  honk(id) {
    const p = this.players.get(id);
    if (!p || this.clock - p.honkT < 0.8) return;
    p.honkT = this.clock;
    if (this.phase === 'play') p.stats.honks++;
    this.events.push({ e: 'hk', p: id });
  }

  // ---------------- simulation ----------------
  tick(dt) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.tickNo++;
    this.clock += dt;
    if (this.phase === 'lobby' || this.phase === 'final' || this.paused) return;
    if (this.phase === 'awards') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) this.advance();
      return;
    }
    this.phaseT -= dt;
    this.updateBots(dt);
    for (const p of this.players.values()) {
      p.budget = Math.min(p.budget + R.BUDGET_RATE * dt, R.BUDGET_CAP);
      if (p.boostT > 0) p.boostT -= dt;
    }
    if (this.phase === 'intro') {
      this.sleighs.forEach((s, k) => this.members(k).forEach((p) => R.clampToRope(p, s)));
      if (this.phaseT <= 0) { this.phase = 'play'; this.phaseT = this.level.time; }
      return;
    }
    this.time += dt;
    this.stepSleighs(dt);
    this.stepCarrots();
    this.stepGoblins(dt);
    this.stepVotes();
    if (this.phaseT <= 0 || this.delivered.every(Boolean)) this.endLevel();
  }

  stepSleighs(dt) {
    const L = this.level;
    this.sleighs.forEach((s, k) => {
      const ms = this.members(k);
      let fx = 0, fy = 0, gx = 0, gy = 0;
      for (const p of ms) {
        const [px, py] = R.reindeerPull(p, p.ix, p.iy, s, p.boostT > 0 ? R.BOOST_STRENGTH : 1);
        fx += px; fy += py; gx += p.ix; gy += p.iy;
      }
      for (const p of ms) {
        const st = p.stats, mag = Math.hypot(p.ix, p.iy);
        if (mag < 0.1) { st.idleCur += dt; st.idleMax = Math.max(st.idleMax, st.idleCur); }
        else st.idleCur = 0;
        const ox = gx - p.ix, oy = gy - p.iy, ol = Math.hypot(ox, oy);
        if (mag > 0.3 && ol > 0.5) {
          st.judged++;
          const dot = (p.ix * ox + p.iy * oy) / (mag * ol);
          if (dot > 0.5) st.aligned++;
          else if (dot < -0.3) st.against++;
        }
      }
      // Points for pulling with (or against) where the sleigh is actually going.
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > 40) {
        for (const p of ms) {
          const [px, py] = R.reindeerPull(p, p.ix, p.iy, s, 1);
          const pl = Math.hypot(px, py);
          if (pl < 0.3) continue;
          const dot = (px * s.vx + py * s.vy) / (pl * sp);
          if (dot > 0.5) this.addPts(p, R.POINTS.pullPerSec * dt);
          else if (dot < -0.3) this.addPts(p, R.POINTS.againstPerSec * dt);
        }
      }
      const n = Math.max(ms.length, 1);
      const impact = R.stepSleigh(s, fx / n, fy / n, dt, L, this.time);
      if (impact > R.CRASH_SPEED && this.time - s.crashT > 2) {
        s.crashT = this.time;
        if (s.presents > 0) s.presents--;
        this.events.push({ e: 'cr', s: k });
      }
    });
    for (let a = 0; a < this.sleighs.length; a++)
      for (let b = a + 1; b < this.sleighs.length; b++) R.collideSleighs(this.sleighs[a], this.sleighs[b]);
    this.sleighs.forEach((s, k) => this.members(k).forEach((p) => R.clampToRope(p, s)));
  }

  spawnCarrot() {
    const L = this.level;
    for (let t = 0; t < 50; t++) {
      const x = 80 + this.rng() * (L.w - 160), y = 80 + this.rng() * (L.h - 160);
      if (L.obstacles.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + 24)) continue;
      this.carrots.push({ id: this.nextCarrotId++, x: Math.round(x), y: Math.round(y) });
      this.carrotsDirty = true;
      return;
    }
  }

  stepCarrots() {
    while (this.carrotQueue.length && this.carrotQueue[0] <= this.time) { this.carrotQueue.shift(); this.spawnCarrot(); }
    for (const p of this.players.values()) {
      if (!p.connected) continue;
      for (let i = this.carrots.length - 1; i >= 0; i--) {
        const c = this.carrots[i];
        if (Math.hypot(c.x - p.x, c.y - p.y) < R.REINDEER_R + R.CARROT_R) {
          this.carrots.splice(i, 1);
          p.boostT = R.BOOST_TIME;
          p.stats.carrots++;
          this.addPts(p, R.POINTS.carrot);
          this.carrotQueue.push(this.time + 6);
          this.carrotQueue.sort((a, b) => a - b);
          this.carrotsDirty = true;
          this.events.push({ e: 'ca', p: p.id });
        }
      }
    }
  }

  spawnGoblin() {
    const L = this.level, side = Math.floor(this.rng() * 4), u = this.rng();
    const x = side === 0 ? 0 : side === 1 ? L.w : u * L.w;
    const y = side === 2 ? 0 : side === 3 ? L.h : u * L.h;
    this.goblins.push({ id: this.nextGoblinId++, x, y, vx: 0, vy: 0, state: 'hunt', carry: -1, t: 0, fx: 0, fy: 0, wa: this.rng() * 6.28, cd: new Map() });
  }

  stepGoblins(dt) {
    const L = this.level;
    while (this.goblinQueue.length && this.goblinQueue[0] <= this.time) { this.goblinQueue.shift(); this.spawnGoblin(); }
    for (let i = this.goblins.length - 1; i >= 0; i--) {
      const g = this.goblins[i];
      if (g.state === 'stun') {
        g.t -= dt;
        g.x += g.vx * dt; g.y += g.vy * dt;
        const k = Math.pow(0.05, dt); g.vx *= k; g.vy *= k;
        if (g.t <= 0) g.state = g.carry >= 0 ? 'flee' : 'hunt';
      } else if (g.state === 'hunt') {
        let tgt = null, td = Infinity;
        this.sleighs.forEach((s, k) => {
          if (s.presents <= 0) return;
          const d = Math.hypot(s.x - g.x, s.y - g.y);
          if (d < td) { td = d; tgt = k; }
        });
        if (tgt === null) {
          g.wa += (this.rng() - 0.5) * dt * 3;
          g.x += Math.cos(g.wa) * 50 * dt; g.y += Math.sin(g.wa) * 50 * dt;
        } else {
          const s = this.sleighs[tgt];
          g.x += ((s.x - g.x) / td) * L.aswangSpeed * dt;
          g.y += ((s.y - g.y) / td) * L.aswangSpeed * dt;
          if (td < R.SLEIGH_R + R.GOBLIN_R) {
            s.presents--;
            g.carry = tgt;
            g.state = 'flee';
            const edges = [[0, g.y, g.x], [L.w, g.y, L.w - g.x], [g.x, 0, g.y], [g.x, L.h, L.h - g.y]];
            edges.sort((a, b) => a[2] - b[2]);
            g.fx = edges[0][0]; g.fy = edges[0][1];
            this.events.push({ e: 'st', s: tgt });
          }
        }
      } else if (g.state === 'flee') {
        const d = Math.hypot(g.fx - g.x, g.fy - g.y);
        if (d < 12) {
          this.goblins.splice(i, 1);
          this.goblinQueue.push(this.time + L.aswangEvery * 2);
          this.goblinQueue.sort((a, b) => a - b);
          if (g.carry >= 0) this.events.push({ e: 'lo', s: g.carry });
          continue;
        }
        g.x += ((g.fx - g.x) / d) * L.aswangSpeed * 1.25 * dt;
        g.y += ((g.fy - g.y) / d) * L.aswangSpeed * 1.25 * dt;
      }
      g.x = R.clamp(g.x, 0, L.w); g.y = R.clamp(g.y, 0, L.h);
      if (g.state === 'stun') continue;
      // Bonks are checked here against server positions; clients never report hits.
      for (const p of this.players.values()) {
        if (!p.connected) continue;
        if ((g.cd?.get(p.id) ?? -1) > this.time) continue; // this player is on cooldown for this aswang
        const dx = g.x - p.x, dy = g.y - p.y, d = Math.hypot(dx, dy);
        if (d < R.REINDEER_R + R.GOBLIN_R + 4) {
          g.state = 'stun'; g.t = R.GOBLIN_STUN;
          (g.cd ??= new Map()).set(p.id, this.time + R.BONK_COOLDOWN);
          g.vx = (dx / (d || 1)) * 280; g.vy = (dy / (d || 1)) * 280;
          p.stats.bonks++;
          this.addPts(p, R.POINTS.bonk);
          if (g.carry >= 0 && this.sleighs[g.carry]) {
            this.sleighs[g.carry].presents++;
            p.stats.rescues++;
            this.addPts(p, R.POINTS.rescue);
            this.events.push({ e: 'rs', p: p.id, s: g.carry, g: g.id });
            g.carry = -1;
          } else this.events.push({ e: 'bk', p: p.id, g: g.id });
          break;
        }
      }
    }
  }

  stepVotes() {
    this.sleighs.forEach((s, k) => {
      const h = R.findChimney(s, this.level, this.delivered);
      s.vote = [0, 0, h];
      if (h < 0) return;
      const ms = this.members(k);
      const need = R.votesNeeded(ms.length);
      const voters = ms.filter((p) => this.time - p.dropT <= this.level.dropWindow);
      s.vote = [voters.length, need, h];
      if (voters.length < need) return;
      if (s.presents <= 0) {
        if (this.time - s.emptyT > 3) { s.emptyT = this.time; this.events.push({ e: 'em', s: k }); }
        return;
      }
      this.delivered[h] = true;
      s.presents--;
      s.got++;
      for (const m of ms) this.addPts(m, R.POINTS.deliverTeam);
      for (const v of voters) { v.stats.clutch++; this.addPts(v, R.POINTS.deliverVote); }
      for (const m of ms) m.dropT = -99;
      s.vote = [0, 0, -1];
      this.deliveredDirty = true;
      this.events.push({ e: 'd', s: k, h, n: voters.length, v: voters.map((v) => v.id) });
    });
  }

  updateBots(dt) {
    if (!this.level) return;
    for (const p of this.players.values()) {
      if (!p.bot || !p.connected) continue;
      const s = this.sleighs[p.sleigh];
      if (!s) continue;
      p.think -= dt;
      const target = this.botTarget(s);
      const near = target && Math.hypot(target.cx - s.x, target.cy - s.y) < this.level.chimneyR * 0.8;
      if (p.think <= 0) {
        p.think = 0.4 + this.rng() * 0.9;
        const roll = this.rng();
        let dir = [0, 0];
        if (target) {
          const dx = target.cx - s.x, dy = target.cy - s.y, d = Math.hypot(dx, dy) || 1;
          const a = Math.atan2(dy, dx) + (this.rng() - 0.5) * 0.6;
          const k = Math.min(1, d / 140);
          dir = [Math.cos(a) * k, Math.sin(a) * k];
        }
        if (p.personality === 'chaos' && roll < 0.4) {
          const a = this.rng() * Math.PI * 2; dir = [Math.cos(a), Math.sin(a)];
        } else if (p.personality === 'lazy' && roll < 0.5) dir = [0, 0];
        p.bdir = dir;
        p.bdrop = near ? ({ eager: 0.6, chaos: 0.25, lazy: 0.2 }[p.personality] ?? 0.4) : 0.01;
      }
      p.ix = p.bdir[0]; p.iy = p.bdir[1];
      // Run toward the end of the rope in the pull direction.
      const l = Math.hypot(p.ix, p.iy);
      if (l > 0.05) {
        const tx = s.x + (p.ix / l) * R.ROPE, ty = s.y + (p.iy / l) * R.ROPE;
        const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
        const step = Math.min(d, R.REINDEER_SPEED * dt);
        if (d > 0.5) { p.x += (dx / d) * step; p.y += (dy / d) * step; }
        R.clampToWorld(p, this.level);
        R.clampToRope(p, s);
      }
      if (this.phase === 'play' && this.rng() < p.bdrop * dt * 4) this.pressDrop(p);
    }
  }

  botTarget(s) {
    let best = null, bd = Infinity;
    this.level.houses.forEach((h, i) => {
      if (this.delivered[i]) return;
      const d = Math.hypot(h.cx - s.x, h.cy - s.y);
      if (d < bd) { bd = d; best = h; }
    });
    return best;
  }

  // ---------------- points ----------------
  addPts(p, n) {
    p.stats.pts = Math.max(0, p.stats.pts + n);
    this.ptsDirty = true;
  }

  // Live total = finished levels + the level in progress (not yet folded into p.total).
  livePts(p) {
    return this.phase === 'intro' || this.phase === 'play' ? p.total.pts + p.stats.pts : p.total.pts;
  }

  // Sorted human leaderboard: [id, name, levelPts, totalPts]
  leaderboard() {
    const list = [...this.players.values()].map((p) => ({ id: p.id, name: p.name, bot: p.bot,
      level: p.stats.pts, total: this.livePts(p), clutch: p.total.clutch + (this.phase === 'play' ? p.stats.clutch : 0),
      bonks: p.total.bonks + (this.phase === 'play' ? p.stats.bonks : 0) }));
    return R.rankPlayers(list).map((e) => [e.id, e.name, Math.round(e.level), Math.round(e.total)]);
  }

  pointsMsg() {
    return { t: 'pt', l: [...this.players.values()].filter((p) => !p.bot)
      .map((p) => [p.id, Math.round(p.stats.pts), Math.round(this.livePts(p))]) };
  }

  // ---------------- outgoing messages ----------------
  rosterMsg() {
    return { t: 'ro', h: this.hostId,
      l: [...this.players.values()].map((p) => [p.id, p.name, p.color, p.bot ? 1 : 0, p.connected ? 1 : 0, p.sleigh]) };
  }

  // Broadcast messages and per-player corrections produced since the last drain.
  drain() {
    const all = this.outAll;
    this.outAll = [];
    if (this.rosterDirty) { all.push(this.rosterMsg()); this.rosterDirty = false; }
    if (this.ptsDirty && (this.tickNo % R.TICK_HZ === 0 || this.phase === 'awards' || this.phase === 'final')) {
      all.push(this.pointsMsg()); this.ptsDirty = false;
    }
    const to = [];
    for (const p of this.players.values()) {
      if (p.corr) {
        p.corr = false;
        if (!p.bot) to.push([p.id, { t: 'cor', n: p.cn, x: Math.round(p.x), y: Math.round(p.y) }]);
      }
    }
    return { all, to };
  }

  wantsSnapshot() {
    const busy = this.phase === 'intro' || this.phase === 'play';
    return this.tickNo % (busy && !this.paused ? R.SNAP_EVERY : R.IDLE_SNAP_EVERY) === 0;
  }

  // Build per-viewer snapshot serialisers. Shared parts are stringified once.
  snapshots() {
    const ev = this.events;
    this.events = [];
    const base = {
      t: 's', k: this.tickNo, ph: R.PHASES.indexOf(this.phase), pa: this.paused ? 1 : 0,
      tl: r1(Math.max(0, this.phaseT)), sc: this.score, lv: this.levelIdx,
      sl: this.sleighs.map((s) => [Math.round(s.x), Math.round(s.y), Math.round(s.vx), Math.round(s.vy),
        s.presents, s.nose, s.vote[0], s.vote[1], s.vote[2]]),
      g: this.goblins.map((g) => [g.id, Math.round(g.x), Math.round(g.y), g.state === 'stun' ? 2 : g.state === 'flee' ? 1 : 0, g.carry >= 0 ? 1 : 0]),
    };
    if (ev.length) base.ev = ev;
    if (this.carrotsDirty) { base.c = this.carrots.map((c) => [c.id, c.x, c.y]); this.carrotsDirty = false; }
    if (this.deliveredDirty) { base.dh = this.delivered.map((d) => (d ? 1 : 0)).join(''); this.deliveredDirty = false; }
    const head = JSON.stringify(base).slice(0, -1);
    const inGame = this.phase === 'intro' || this.phase === 'play';
    const entries = [];
    if (inGame) {
      for (const p of this.players.values()) {
        if (!p.connected) continue;
        const f = (p.boostT > 0 ? 1 : 0) | (this.time - p.dropT < 0.5 ? 2 : 0) | (this.clock - p.honkT < 1 ? 4 : 0) | (p.bot ? 8 : 0);
        entries.push({ p, s: `[${p.id},${Math.round(p.x)},${Math.round(p.y)},${f},${p.sleigh}]` });
      }
    }
    const small = entries.length <= 24;
    const all = small ? `${head},"p":[${entries.map((e) => e.s).join(',')}]}` : null;
    return (viewerId) => {
      if (all) return all;
      const v = this.players.get(viewerId);
      const list = entries.filter((e) => !v || e.p.sleigh === v.sleigh || e.p.id === viewerId ||
        Math.hypot(e.p.x - v.x, e.p.y - v.y) < R.VIEW_R);
      return `${head},"p":[${list.map((e) => e.s).join(',')}]}`;
    };
  }

  // Full state for a (re)joining player.
  welcomeState() {
    return {
      phase: this.phase, lv: this.levelIdx, seed: this.levelSeed,
      dh: this.delivered.map((d) => (d ? 1 : 0)).join(''),
      c: this.carrots.map((c) => [c.id, c.x, c.y]),
      res: this.phase === 'awards' ? this.results[this.results.length - 1] : null,
      fin: this.phase === 'final' ? this.final : null,
      roster: this.rosterMsg(),
      pt: this.pointsMsg(),
    };
  }
}
