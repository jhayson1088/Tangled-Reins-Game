// Tangled Reins — shared rules. Imported by the Worker (authority) and the browser
// (prediction + offline practice). Pure functions and constants only: no DOM, no I/O.

export const TICK_HZ = 20;
export const SNAP_EVERY = 2;            // 10 Hz snapshots while playing
export const IDLE_SNAP_EVERY = 10;      // 2 Hz in lobby / results

export const ROPE = 150;                // rope length (world px)
export const ROPE_SLACK = 70;           // server tolerance before an explicit correction
export const REINDEER_SPEED = 300;
export const BOOST_SPEED = 390;
export const SLEIGH_MAX = 320;
export const PULL_ACCEL = 430;
export const SNOW_DRAG = 1.7;
export const ICE_DRAG = 0.2;
export const ICE_ACCEL_MULT = 0.45;
export const CRASH_SPEED = 160;

export const SLEIGH_R = 38;
export const REINDEER_R = 16;
export const GOBLIN_R = 18;
export const CARROT_R = 14;
export const CHIMNEY_R = 62;

export const BOOST_TIME = 4;
export const BOOST_STRENGTH = 2.5;
export const DROP_WINDOW = 1.0;
export const GOBLIN_SPEED = 115;
export const GOBLIN_FLEE_SPEED = 150;
export const GOBLIN_STUN = 2.2;
// After bonking an aswang, that player can't bonk the SAME aswang again for this long,
// so one defender can't farm it and teammates get a turn.
export const BONK_COOLDOWN = 5;

export const INTRO_TIME = 6;
export const AWARDS_TIME = 25;
export const PLAYERS_PER_SLEIGH = 10;
export const MAX_PLAYERS = 60;
export const VIEW_R = 1400;            // snapshot interest radius in big rooms

// Movement budget: a client may move at most this far per second (own run + rope drag).
export const BUDGET_RATE = 560;
export const BUDGET_CAP = 200;

export const COLORS = [
  '#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#9b5de5', '#f15bb5', '#00bbf9', '#00f5d4',
  '#fee440', '#8ac926', '#ff7f11', '#6a4c93', '#1982c4', '#ff595e', '#c77dff', '#43aa8b',
  '#f9844a', '#577590', '#ffca3a', '#90be6d', '#ef476f', '#118ab2', '#06d6a0', '#bc6c25',
];

// Pasko sa Pinas edition. `places` name the delivery stops in order; `floatPlaces`
// are the stops out on the floodwater (level 2 only).
export const LEVELS = [
  {
    name: 'Noche Buena in Manila', short: 'Manila', w: 2400, h: 1600, houses: 10, trees: 24, snowmen: 10, goblins: 3,
    time: 150, ice: false, dark: false, wind: false, ground: 'city', traffic: true,
    chimneyR: 58, dropWindow: 0.9, aswangSpeed: 130, aswangFirst: 10, aswangEvery: 7,
    tip: 'Pull together! Park the jeepney on a glowing parol, then MORE THAN HALF of your team must press DROP at the same time. Watch out for EDSA traffic: the jeepney slows down on the jammed main road.',
    places: [
      ['SM Megamall', '🛍️'], ['Luneta Park', '🌳'], ['Intramuros', '🏰'], ['Quiapo Church', '⛪'], ['Binondo', '🏮'],
      ['SM Mall of Asia', '🎡'], ['BGC High Street', '🏙️'], ['Araneta Coliseum', '🏟️'], ['Divisoria', '🛒'],
      ['Manila Cathedral', '⛪'], ['Ayala Triangle', '🌃'], ['EDSA Shrine', '🕊️'],
    ],
  },
  {
    name: 'Manila Flood', short: 'Flood', w: 2600, h: 1800, houses: 10, trees: 20, snowmen: 8, goblins: 3,
    time: 150, ice: true, dark: false, wind: false, ground: 'city', current: true, currentPower: 55, iceDrag: 1.2, iceAccel: 0.9,
    chimneyR: 56, dropWindow: 0.85, aswangSpeed: 135, aswangFirst: 10, aswangEvery: 7,
    tip: 'FLOOD! The streets are under water: the jeepney floats, barely stops, and a gentle current swirls it around. Easy does it… the floating stops want gifts too.',
    floatPlaces: [['Floating Sari-sari', '🏪'], ['Stranded Jeepney', '🚙'], ['Bangka ni Kuya', '🛶']],
    places: [
      ['Manila Ocean Park', '🐠'], ['CCP Complex', '🎭'], ['Manila Baywalk', '🌅'], ['Rizal Monument', '🗿'],
      ['Manila Zoo', '🐘'], ['Paco Park', '🌺'], ['Malate Church', '⛪'], ['Pasig River Ferry', '🚤'],
      ['Robinsons Manila', '🛍️'], ['Quiapo Underpass', '🚇'],
    ],
  },
  {
    name: 'Province Brownout', short: 'Brownout', w: 2600, h: 1800, houses: 10, trees: 30, snowmen: 6, goblins: 3,
    time: 150, ice: false, dark: true, wind: true, windPower: 1.0, ground: 'province',
    chimneyR: 54, dropWindow: 0.8, aswangSpeed: 140, aswangFirst: 10, aswangEvery: 7, lightR: 185,
    tip: 'BROWNOUT + typhoon! It is dark and the wind is pushing. Only the GLOWING NOSE can see the way. Follow them!',
    places: [
      ['Simbang Gabi Church', '⛪'], ['Bahay ni Lola', '🏠'], ['Sari-sari Store', '🏪'], ['Barangay Hall', '🏛️'],
      ['Videoke ni Tito', '🎤'], ['Bibingka Stall', '🥮'], ['Basketball Court', '🏀'], ['Bahay Kubo', '🛖'],
      ['Carinderia', '🍲'], ['Tricycle Terminal', '🛺'], ['Puto Bumbong Stall', '🍡'],
    ],
  },
];

export const BOT_NAMES = [
  'Juan Tamad', 'Tita Baby', 'Kuya Jun', 'Ate Girl', 'Lolo Pepe', 'Tito Bong', 'Inday', 'Dodong',
  'Neneng B', 'Bunso', 'Pare Ko', 'Mare Ko', 'Marites', 'Chismosa 3000', 'Kuya Driver', 'Barker',
  'Lodi', 'Petmalu',
];

export const PHASES = ['lobby', 'intro', 'play', 'awards', 'final'];

// ---------- random ----------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- small math ----------
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function normInput(ix, iy) {
  ix = Number(ix); iy = Number(iy);
  if (!Number.isFinite(ix) || !Number.isFinite(iy)) return [0, 0];
  const l = Math.hypot(ix, iy);
  if (l < 0.05) return [0, 0];
  if (l > 1) return [ix / l, iy / l];
  return [ix, iy];
}

export function inLake(level, x, y) {
  const L = level.lake;
  if (!L) return false;
  const dx = (x - L.x) / L.rx, dy = (y - L.y) / L.ry;
  return dx * dx + dy * dy <= 1;
}

// ---------- level builder (deterministic from idx + seed) ----------
export function buildLevel(idx, seed) {
  const def = LEVELS[idx];
  const rng = mulberry32((seed ^ Math.imul(idx + 1, 0x9e3779b1)) >>> 0);
  const { w, h } = def;
  const start = { x: w / 2, y: h - 190 };
  const lake = def.ice ? { x: w / 2, y: h * 0.46, rx: w * 0.3, ry: h * 0.26 } : null;
  const roadW = 90;
  const level = { idx, name: def.name, tip: def.tip, ground: def.ground,
    chimneyR: def.chimneyR ?? CHIMNEY_R, dropWindow: def.dropWindow ?? DROP_WINDOW,
    aswangSpeed: def.aswangSpeed ?? GOBLIN_SPEED, aswangFirst: def.aswangFirst ?? 12, aswangEvery: def.aswangEvery ?? 7,
    traffic: !!def.traffic, current: !!def.current, currentPower: def.currentPower ?? 110, iceDrag: def.iceDrag ?? ICE_DRAG, iceAccel: def.iceAccel ?? ICE_ACCEL_MULT, windPower: def.windPower ?? 1, lightR: def.lightR ?? 190,
    // Only the horizontal main road (EDSA) is jammed; the start point is never on it.
    roads: [{ x0: 0, x1: w, y0: h * 0.5 - roadW / 2, y1: h * 0.5 + roadW / 2, jam: !!def.traffic },
      { x0: w * 0.5 - roadW / 2, x1: w * 0.5 + roadW / 2, y0: 0, y1: h, jam: false }], w, h, time: def.time, dark: def.dark, wind: def.wind,
    goblins: def.goblins, start, lake, houses: [], obstacles: [] };

  const roofColors = ['#b23a48', '#3d5a80', '#6a994e', '#8d6e63', '#7b2cbf', '#bc4749', '#386641'];
  const okHouse = (x, y, hut) => {
    if (Math.hypot(x - start.x, y - start.y) < 360) return false;
    for (const o of level.houses) if (Math.hypot(o.x - x, o.y - y) < 270) return false;
    if (lake) {
      const inside = inLake({ lake: { ...lake, rx: lake.rx + (hut ? -90 : 110), ry: lake.ry + (hut ? -90 : 110) } }, x, y);
      if (hut ? !inside : inside) return false;
    }
    return true;
  };
  const regular = [...(def.places || [])], floats = [...(def.floatPlaces || [])];
  const addHouse = (hut) => {
    const [pname, icon] = (hut ? floats.shift() : regular.shift()) || ['Bahay', '🏠'];
    for (let t = 0; t < 4000; t++) {
      const x = 140 + rng() * (w - 280), y = 140 + rng() * (h - 380);
      if (!okHouse(x, y, hut)) continue;
      const hw = hut ? 80 : 120, hh = hut ? 64 : 90;
      level.houses.push({ x, y, w: hw, h: hh, hut: !!hut, name: pname, icon,
        roof: hut ? '#9c6644' : roofColors[Math.floor(rng() * roofColors.length)],
        cx: x + hw * 0.22, cy: y - hh * 0.12 });
      return;
    }
  };
  const huts = lake ? 3 : 0;
  for (let i = 0; i < huts; i++) addHouse(true);
  while (level.houses.length < def.houses) {
    const before = level.houses.length;
    addHouse(false);
    if (level.houses.length === before) break; // map full
  }

  const okObstacle = (x, y, r) => {
    if (Math.hypot(x - start.x, y - start.y) < 300) return false;
    for (const o of level.houses) if (Math.hypot(o.x - x, o.y - y) < 120 + r) return false;
    for (const o of level.obstacles) if (Math.hypot(o.x - x, o.y - y) < o.r + r + 50) return false;
    if (lake && inLake({ lake: { ...lake, rx: lake.rx + 40, ry: lake.ry + 40 } }, x, y)) return false;
    return true;
  };
  const addObstacle = (kind, r) => {
    for (let t = 0; t < 2000; t++) {
      const x = 60 + rng() * (w - 120), y = 60 + rng() * (h - 120);
      if (!okObstacle(x, y, r)) continue;
      level.obstacles.push({ kind, x, y, r });
      return;
    }
  };
  for (let i = 0; i < def.trees; i++) addObstacle('palm', 26 + Math.floor(rng() * 10));
  for (let i = 0; i < def.snowmen; i++) addObstacle(def.ground === 'province' ? 'carabao' : 'tricycle', 22);
  if (lake) { // a few drifting tricycles out in the flood
    for (let i = 0; i < 3; i++) {
      const a = rng() * Math.PI * 2, k = 0.35 + rng() * 0.3;
      level.obstacles.push({ kind: 'tricycle', x: lake.x + Math.cos(a) * lake.rx * k, y: lake.y + Math.sin(a) * lake.ry * k, r: 22 });
    }
  }
  return level;
}

// ---------- physics ----------
export function clampToRope(p, s, len = ROPE) {
  const dx = p.x - s.x, dy = p.y - s.y;
  const d = Math.hypot(dx, dy);
  if (d > len) {
    p.x = s.x + (dx / d) * len;
    p.y = s.y + (dy / d) * len;
    return true;
  }
  return false;
}

export function clampToWorld(p, level, r = REINDEER_R) {
  p.x = clamp(p.x, r, level.w - r);
  p.y = clamp(p.y, r, level.h - r);
}

// Own-reindeer movement: used by client prediction, by bots, and by tests.
export function moveReindeer(p, ix, iy, dt, sleigh, level, boosted) {
  const sp = boosted ? BOOST_SPEED : REINDEER_SPEED;
  p.x += ix * sp * dt;
  p.y += iy * sp * dt;
  clampToWorld(p, level);
  if (sleigh) clampToRope(p, sleigh);
}

// A reindeer only pulls when it pushes outward on a nearly taut rope.
export function reindeerPull(p, ix, iy, s, strength = 1) {
  const dx = p.x - s.x, dy = p.y - s.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return [0, 0];
  const ux = dx / d, uy = dy / d;
  const out = ix * ux + iy * uy;
  if (out <= 0) return [0, 0];
  const taut = clamp((d - ROPE * 0.55) / (ROPE * 0.4), 0, 1);
  const f = out * taut * strength;
  return [ux * f, uy * f];
}

export function windAt(level, t) {
  if (!level.wind) return [0, 0];
  const k = level.windPower || 1;
  return [Math.cos(t * 0.23) * 95 * k, Math.sin(t * 0.17 + 1.3) * 75 * k];
}

export function onRoad(level, x, y) {
  if (!level.roads) return false;
  return level.roads.some((r) => r.jam && x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
}

// Floodwater swirls around the middle of the lake.
export function currentAt(level, x, y) {
  if (!level.current || !inLake(level, x, y)) return [0, 0];
  const dx = x - level.lake.x, dy = y - level.lake.y, d = Math.hypot(dx, dy) || 1;
  const k = level.currentPower ?? 110;
  return [(-dy / d) * k, (dx / d) * k];
}

// Advance one sleigh. (fx, fy) is the averaged team pull. Returns the impact speed of
// the hardest obstacle hit this step (0 if none).
export function stepSleigh(s, fx, fy, dt, level, t) {
  const ice = inLake(level, s.x, s.y);
  const jam = level.traffic && onRoad(level, s.x, s.y);
  const acc = PULL_ACCEL * (ice ? level.iceAccel ?? ICE_ACCEL_MULT : 1) * (jam ? 0.7 : 1);
  const [wx, wy] = windAt(level, t);
  const [cx, cy] = currentAt(level, s.x, s.y);
  s.vx += (fx * acc + wx + cx) * dt;
  s.vy += (fy * acc + wy + cy) * dt;
  const k = Math.max(0, 1 - (ice ? level.iceDrag ?? ICE_DRAG : SNOW_DRAG) * (jam ? 1.4 : 1) * dt);
  s.vx *= k; s.vy *= k;
  const sp = Math.hypot(s.vx, s.vy);
  if (sp > SLEIGH_MAX) { s.vx *= SLEIGH_MAX / sp; s.vy *= SLEIGH_MAX / sp; }
  s.x += s.vx * dt;
  s.y += s.vy * dt;

  let impact = 0;
  if (s.x < SLEIGH_R) { s.x = SLEIGH_R; s.vx = Math.abs(s.vx) * 0.3; }
  if (s.x > level.w - SLEIGH_R) { s.x = level.w - SLEIGH_R; s.vx = -Math.abs(s.vx) * 0.3; }
  if (s.y < SLEIGH_R) { s.y = SLEIGH_R; s.vy = Math.abs(s.vy) * 0.3; }
  if (s.y > level.h - SLEIGH_R) { s.y = level.h - SLEIGH_R; s.vy = -Math.abs(s.vy) * 0.3; }
  for (const o of level.obstacles) {
    const dx = s.x - o.x, dy = s.y - o.y;
    const d = Math.hypot(dx, dy), min = o.r + SLEIGH_R;
    if (d < min && d > 0.001) {
      const nx = dx / d, ny = dy / d;
      s.x = o.x + nx * min; s.y = o.y + ny * min;
      const vn = s.vx * nx + s.vy * ny;
      if (vn < 0) {
        impact = Math.max(impact, -vn);
        s.vx -= 1.4 * vn * nx; s.vy -= 1.4 * vn * ny;
      }
    }
  }
  return impact;
}

export function collideSleighs(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy), min = SLEIGH_R * 2;
  if (d >= min || d < 0.001) return false;
  const nx = dx / d, ny = dy / d, push = (min - d) / 2;
  a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
  const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rv < 0) {
    a.vx += rv * nx * 0.9; a.vy += rv * ny * 0.9;
    b.vx -= rv * nx * 0.9; b.vy -= rv * ny * 0.9;
  }
  return true;
}

export function findChimney(s, level, delivered) {
  let best = -1, bd = level.chimneyR ?? CHIMNEY_R;
  level.houses.forEach((h, i) => {
    if (delivered[i]) return;
    const d = Math.hypot(s.x - h.cx, s.y - h.cy);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

export const votesNeeded = (n) => Math.floor(Math.max(n, 1) / 2) + 1;
export const sleighCount = (n) => Math.max(1, Math.ceil(n / PLAYERS_PER_SLEIGH));
export const presentsFor = (houses, ns) => Math.ceil((houses * 1.3) / ns) + 2;

// ---------- points ----------
// Individual points decide the winner. Everything that helps the team pays; working
// against the herd costs a little. Level points never go below zero.
export const POINTS = {
  deliverTeam: 25,     // every reindeer on the sleigh that delivers
  deliverVote: 50,     // extra for each reindeer who pressed DROP in the winning vote
  pullPerSec: 2,       // pulling on a taut rope in the direction the sleigh is moving
  againstPerSec: -1,   // pulling on a taut rope against the sleigh's motion
  bonk: 30,            // bonking a goblin
  rescue: 60,          // extra when the goblin was carrying a stolen present
  carrot: 10,
  misdrop: -5,         // DROP pressed over nothing
  clearBonus: 100,     // everyone, when the whole village is delivered
  clearPerSecLeft: 1,  // everyone, per second left on the clock when the village is cleared
};

// Ranking: total points, then deliveries voted in, then bonks. Bots are never ranked.
export function rankPlayers(list) {
  return list.filter((p) => !p.bot).sort((a, b) =>
    b.total - a.total || b.clutch - a.clutch || b.bonks - a.bonks || a.id - b.id);
}

// ---------- stats & awards ----------
export function newStats() {
  return { judged: 0, aligned: 0, against: 0, carrots: 0, idleCur: 0, idleMax: 0,
    clutch: 0, bonks: 0, misdrops: 0, honks: 0, rescues: 0, pts: 0 };
}

export function addStats(total, s) {
  for (const k of Object.keys(total)) {
    if (k === 'idleMax') total.idleMax = Math.max(total.idleMax, s.idleMax);
    else if (k !== 'idleCur') total[k] += s[k];
  }
}

export const AWARD_DEFS = [
  { key: 'team', emoji: '🏆', title: 'Team Spirit Award', unit: '% pulling with the team', min: 50,
    metric: (s) => (s.judged >= 60 ? Math.round((100 * s.aligned) / s.judged) : -1) },
  { key: 'wrong', emoji: '🙃', title: 'Rebel Award', unit: '% of the time pulling AGAINST everyone', min: 10,
    metric: (s) => (s.judged >= 60 ? Math.round((100 * s.against) / s.judged) : -1) },
  { key: 'clutch', emoji: '🎯', title: 'Drop Master', unit: ' deliveries voted in', min: 1, metric: (s) => s.clutch },
  { key: 'bonk', emoji: '💥', title: 'Aswang Slayer', unit: ' aswang bonked', min: 1, metric: (s) => s.bonks },
  { key: 'carrot', emoji: '🧄', title: 'Garlic Lover', unit: ' garlic cloves devoured', min: 2, metric: (s) => s.carrots },
  { key: 'nap', emoji: '😴', title: 'Deep Sleeper Award', unit: 's without moving a hoof (asleep?)', min: 8, metric: (s) => Math.round(s.idleMax) },
  { key: 'butter', emoji: '🤦', title: 'Epic Fail Award', unit: ' DROPs over absolutely nothing', min: 3, metric: (s) => s.misdrops },
  { key: 'honk', emoji: '📣', title: 'Horn King/Queen', unit: ' beep-beeps', min: 5, metric: (s) => s.honks },
];

// list: [{ id, name, bot, stats }]. Humans win awards first; bots only if no human qualifies.
export function computeAwards(list) {
  const out = [];
  for (const def of AWARD_DEFS) {
    let pick = null;
    for (const pool of [list.filter((p) => !p.bot), list.filter((p) => p.bot)]) {
      for (const p of pool) {
        const v = def.metric(p.stats);
        if (v >= def.min && (!pick || v > pick.value)) pick = { id: p.id, name: p.name, value: v };
      }
      if (pick) break;
    }
    if (pick) out.push({ key: def.key, emoji: def.emoji, title: def.title, text: `${pick.value}${def.unit}`, ...pick });
  }
  return out;
}

export function cleanName(s) {
  const n = String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return n || 'Reindeer';
}
