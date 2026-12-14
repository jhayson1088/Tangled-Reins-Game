import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../public/shared/rules.js';
import { Game } from '../public/shared/game.js';

test('levels are deterministic from seed and well-formed', () => {
  for (let i = 0; i < R.LEVELS.length; i++) {
    const a = R.buildLevel(i, 1234), b = R.buildLevel(i, 1234);
    assert.deepEqual(a, b);
    assert.equal(a.houses.length, R.LEVELS[i].houses, `level ${i} houses`);
    for (const h of a.houses) {
      assert.ok(h.cx > 0 && h.cx < a.w && h.cy > 0 && h.cy < a.h);
      assert.ok(Math.hypot(h.x - a.start.x, h.y - a.start.y) >= 360);
    }
    for (const o of a.obstacles) assert.ok(Math.hypot(o.x - a.start.x, o.y - a.start.y) >= 250);
  }
  assert.notDeepEqual(R.buildLevel(0, 1).houses, R.buildLevel(0, 2).houses);
});

test('frozen lake has ice-fishing huts on the ice', () => {
  const L = R.buildLevel(1, 99);
  const huts = L.houses.filter((h) => h.hut);
  assert.equal(huts.length, 3);
  for (const h of huts) assert.ok(R.inLake(L, h.x, h.y));
});

test('normInput clamps length and rejects junk', () => {
  assert.deepEqual(R.normInput(3, 4), [0.6, 0.8]);
  assert.deepEqual(R.normInput(NaN, 1), [0, 0]);
  assert.deepEqual(R.normInput('x', {}), [0, 0]);
  assert.deepEqual(R.normInput(0.01, 0), [0, 0]);
});

test('rope keeps a reindeer within reach of the sleigh', () => {
  const s = { x: 500, y: 500 };
  const p = { x: 500, y: 500 };
  const L = R.buildLevel(0, 1);
  for (let i = 0; i < 100; i++) R.moveReindeer(p, 1, 0, 0.05, s, L, false);
  assert.ok(Math.abs(Math.hypot(p.x - s.x, p.y - s.y) - R.ROPE) < 1e-6);
});

test('only an outward push on a taut rope pulls', () => {
  const s = { x: 0, y: 0 };
  const far = { x: R.ROPE, y: 0 };
  assert.ok(R.reindeerPull(far, 1, 0, s)[0] > 0.99);
  assert.deepEqual(R.reindeerPull(far, -1, 0, s), [0, 0]);         // pushing inward
  assert.deepEqual(R.reindeerPull({ x: 20, y: 0 }, 1, 0, s), [0, 0]); // slack rope
  assert.equal(R.reindeerPull(far, 1, 0, s, 2.5)[0], 2.5);          // carrot boost
});

test('a united team moves the sleigh; a tug-of-war does not', () => {
  const L = { ...R.buildLevel(0, 1), obstacles: [], traffic: false };
  const go = (pulls) => {
    const s = { x: 1200, y: 800, vx: 0, vy: 0 };
    for (let i = 0; i < 40; i++) {
      let fx = 0, fy = 0;
      for (const [px, py, ix, iy] of pulls) {
        const [a, b] = R.reindeerPull({ x: s.x + px, y: s.y + py }, ix, iy, s);
        fx += a; fy += b;
      }
      R.stepSleigh(s, fx / pulls.length, fy / pulls.length, 0.05, L, 0);
    }
    return s;
  };
  const united = go([[R.ROPE, 0, 1, 0], [R.ROPE, 0, 1, 0], [R.ROPE, 0, 1, 0], [R.ROPE, 0, 1, 0]]);
  const tug = go([[R.ROPE, 0, 1, 0], [R.ROPE, 0, 1, 0], [-R.ROPE, 0, -1, 0], [-R.ROPE, 0, -1, 0]]);
  assert.ok(united.x - 1200 > 250, `united moved ${united.x - 1200}`);
  assert.ok(Math.abs(tug.x - 1200) < 1, `tug moved ${tug.x - 1200}`);
  assert.ok(Math.hypot(united.vx, united.vy) <= R.SLEIGH_MAX + 1e-9);
});

test('floodwater keeps the jeepney drifting longer than land', () => {
  const L = R.buildLevel(1, 5);
  const L2 = { ...L, obstacles: [] };
  const coast = (x, y) => {
    const s = { x, y, vx: 200, vy: 0 };
    for (let i = 0; i < 20; i++) R.stepSleigh(s, 0, 0, 0.05, L2, 0);
    return Math.hypot(s.vx, s.vy);
  };
  const iceSpeed = coast(L.lake.x - 200, L.lake.y);
  const snowSpeed = coast(200, 150);
  assert.ok(iceSpeed > snowSpeed * 1.2, `water ${iceSpeed} vs land ${snowSpeed}`);
});

test('sleigh bounces off obstacles and reports the impact', () => {
  const L = { ...R.buildLevel(0, 1), obstacles: [{ kind: 'tree', x: 600, y: 500, r: 30 }] };
  const s = { x: 520, y: 500, vx: 300, vy: 0 };
  let impact = 0;
  for (let i = 0; i < 10; i++) impact = Math.max(impact, R.stepSleigh(s, 0, 0, 0.05, L, 0));
  assert.ok(impact > 100);
  assert.ok(Math.hypot(s.x - 600, s.y - 500) >= 30 + R.SLEIGH_R - 1e-6);
  assert.ok(s.vx < 0);
});

test('vote threshold is strictly more than half', () => {
  assert.equal(R.votesNeeded(1), 1);
  assert.equal(R.votesNeeded(2), 2);
  assert.equal(R.votesNeeded(3), 2);
  assert.equal(R.votesNeeded(10), 6);
  assert.equal(R.sleighCount(10), 1);
  assert.equal(R.sleighCount(11), 2);
  assert.equal(R.sleighCount(25), 3);
});

test('awards prefer humans and respect minimums', () => {
  const st = (o) => ({ ...R.newStats(), ...o });
  const awards = R.computeAwards([
    { id: 1, name: 'Ana', bot: false, stats: st({ judged: 100, aligned: 80, against: 5, carrots: 1 }) },
    { id: 2, name: 'Ben', bot: false, stats: st({ judged: 100, aligned: 30, against: 41, misdrops: 4 }) },
    { id: 3, name: 'Bot', bot: true, stats: st({ judged: 100, aligned: 99, carrots: 9 }) },
  ]);
  const by = Object.fromEntries(awards.map((a) => [a.key, a]));
  assert.equal(by.team.name, 'Ana');
  assert.equal(by.wrong.name, 'Ben');
  assert.equal(by.wrong.value, 41);
  assert.equal(by.butter.name, 'Ben');
  assert.equal(by.carrot.name, 'Bot'); // no human reached the minimum of 2
});

test('cleanName strips markup and control characters', () => {
  assert.equal(R.cleanName('<b>Rudy</b>\u0007'), 'bRudy/b');
  assert.equal(R.cleanName('   '), 'Reindeer');
  assert.equal(R.cleanName('x'.repeat(40)).length, 16);
});

// ---------------- Game (authoritative room) ----------------
function playGame(n, bots = 0) {
  const g = new Game({ seed: 42 });
  const ps = [];
  for (let i = 0; i < n; i++) ps.push(g.addPlayer({ name: 'P' + i }));
  g.addBots(bots);
  g.startGame();
  return { g, ps };
}

test('big rooms are split across sleighs of at most 10', () => {
  const { g } = playGame(25);
  assert.equal(g.sleighs.length, 3);
  const counts = g.sleighs.map((_, k) => g.members(k).length);
  assert.ok(Math.max(...counts) <= 10);
  assert.equal(counts.reduce((a, b) => a + b, 0), 25);
  for (const s of g.sleighs) assert.ok(s.nose > 0);
});

test('server rejects teleports and issues a correction', () => {
  const { g, ps } = playGame(2);
  const p = ps[0];
  g.drain();
  const cn = p.cn;
  g.input(p.id, { x: p.x + 2000, y: p.y, ix: 1, iy: 0, cn });
  assert.ok(Math.hypot(p.x - g.sleighs[p.sleigh].x, p.y - g.sleighs[p.sleigh].y) <= R.ROPE + 1e-6);
  assert.equal(p.cn, cn + 1);
  const { to } = g.drain();
  assert.ok(to.some(([id, m]) => id === p.id && m.t === 'cor' && m.n === cn + 1));
  // A stale message from before the correction is ignored.
  const before = { x: p.x, y: p.y };
  g.input(p.id, { x: p.x + 5, y: p.y, ix: 0, iy: 0, cn });
  assert.deepEqual({ x: p.x, y: p.y }, before);
});

test('small honest moves are accepted without correction', () => {
  const { g, ps } = playGame(1);
  const p = ps[0];
  g.drain();
  const cn = p.cn;
  const s = g.sleighs[0];
  const tx = s.x + 40, ty = s.y - 60;
  g.input(p.id, { x: tx, y: ty, ix: 0, iy: 0, cn });
  assert.equal(p.cn, cn);
  assert.ok(Math.abs(p.x - tx) < 1e-9 && Math.abs(p.y - ty) < 1e-9);
});

test('delivery needs a majority DROP while over a chimney', () => {
  const { g, ps } = playGame(4);
  g.tick(0.05);
  g.phase = 'play'; g.phaseT = 100;
  const s = g.sleighs[0];
  const h = g.level.houses[0];
  s.x = h.cx; s.y = h.cy;
  const presents = s.presents;
  g.input(ps[0].id, { dr: 1 });
  g.input(ps[1].id, { dr: 1 });
  g.tick(0.05);
  assert.equal(g.delivered[0], false, '2 of 4 is not a majority');
  g.input(ps[2].id, { dr: 1 });
  g.tick(0.05);
  assert.equal(g.delivered[0], true);
  assert.equal(s.presents, presents - 1);
  assert.ok(g.events.some((e) => e.e === 'd' && e.h === 0));
  assert.equal(ps[0].stats.clutch, 1);
});

test('goblins steal presents and a bonk rescues them', () => {
  const { g, ps } = playGame(1);
  g.phase = 'play'; g.phaseT = 100;
  const s = g.sleighs[0];
  const p = ps[0];
  p.x = s.x + 500; p.y = s.y; // keep the reindeer out of the way
  g.goblins.push({ id: 99, x: s.x + 10, y: s.y, vx: 0, vy: 0, state: 'hunt', carry: -1, t: 0, fx: 0, fy: 0, wa: 0 });
  const before = s.presents;
  g.stepGoblins(0.05);
  assert.equal(s.presents, before - 1);
  const gob = g.goblins[0];
  assert.equal(gob.state, 'flee');
  p.x = gob.x; p.y = gob.y;
  g.stepGoblins(0.05);
  assert.equal(gob.state, 'stun');
  assert.equal(s.presents, before);
  assert.equal(p.stats.rescues, 1);
});

test('a full game with bots runs through all three levels to the final', () => {
  const { g } = playGame(2, 8);
  let guard = 0;
  while (g.phase !== 'final' && guard++ < 20000) {
    g.tick(0.05);
    if (g.phase === 'awards') g.hostAction('next');
  }
  assert.equal(g.phase, 'final');
  assert.equal(g.results.length, 3);
  assert.ok(g.final && Array.isArray(g.final.awards));
  assert.ok(g.results.some((r) => r.got > 0), 'bots should deliver something');
});

test('snapshots are compact', () => {
  const { g } = playGame(40);
  g.tick(0.05);
  const snap = g.snapshots();
  const id = [...g.players.keys()][0];
  const json = snap(id);
  const m = JSON.parse(json);
  assert.equal(m.t, 's');
  assert.ok(json.length < 4000, `snapshot is ${json.length} bytes`);
});

// ---------------- points & winner ----------------
test('delivery pays the whole team and more to DROP voters', () => {
  const { g, ps } = playGame(4);
  g.tick(0.05);
  g.phase = 'play'; g.phaseT = 100;
  const s = g.sleighs[0], h = g.level.houses[0];
  s.x = h.cx; s.y = h.cy; s.vx = 0; s.vy = 0;
  for (const p of ps.slice(0, 3)) g.input(p.id, { dr: 1 });
  g.stepVotes();
  assert.equal(ps[0].stats.pts, R.POINTS.deliverTeam + R.POINTS.deliverVote);
  assert.equal(ps[3].stats.pts, R.POINTS.deliverTeam, 'non-voter still gets the team share');
  const ev = g.events.find((e) => e.e === 'd');
  assert.deepEqual(ev.v.sort(), ps.slice(0, 3).map((p) => p.id).sort());
});

test('pulling with the sleigh earns points, against it costs, never below zero', () => {
  const { g, ps } = playGame(2);
  g.phase = 'play'; g.phaseT = 100;
  const s = g.sleighs[0];
  s.vx = 200; s.vy = 0;
  const [a, b] = ps;
  a.x = s.x + R.ROPE; a.y = s.y; a.ix = 1; a.iy = 0;   // with the motion
  b.x = s.x - R.ROPE; b.y = s.y; b.ix = -1; b.iy = 0;  // against it
  b.stats.pts = 0.5;
  g.stepSleighs(0.5);
  assert.ok(Math.abs(a.stats.pts - R.POINTS.pullPerSec * 0.5) < 1e-9, `with: ${a.stats.pts}`);
  assert.equal(b.stats.pts, 0, 'floored at zero');
});

test('misdrop, carrot and bonk adjust points', () => {
  const { g, ps } = playGame(1);
  g.phase = 'play'; g.phaseT = 100; g.time = 5;
  const p = ps[0];
  p.stats.pts = 20;
  g.sleighs[0].x = 10; g.sleighs[0].y = 10; // nowhere near a chimney
  g.pressDrop(p);
  assert.equal(p.stats.pts, 20 + R.POINTS.misdrop);
  g.carrots = [{ id: 1, x: p.x, y: p.y }];
  g.stepCarrots();
  assert.equal(p.stats.pts, 20 + R.POINTS.misdrop + R.POINTS.carrot);
});

test('clearing the village pays a bonus and the leaderboard ranks humans only', () => {
  const { g, ps } = playGame(3, 2);
  g.tick(0.05);
  g.phase = 'play'; g.phaseT = 50;
  ps[0].stats.pts = 10; ps[1].stats.pts = 300; ps[2].stats.pts = 300; ps[2].stats.clutch = 2;
  g.delivered.fill(true);
  g.endLevel();
  const res = g.drain().all.find((m) => m.t === 'res');
  const bonus = R.POINTS.clearBonus + 50 * R.POINTS.clearPerSecLeft;
  assert.equal(res.bonus, bonus);
  assert.equal(res.lb.length, 3, 'bots are not ranked');
  assert.equal(res.lb[0][0], ps[2].id, 'tie broken by deliveries voted');
  assert.equal(res.lb[0][3], 300 + bonus, 'no double counting of the level');
  assert.equal(res.mvp[0], ps[2].id);
});

test('points carry across levels and the final crowns the top reindeer', () => {
  const { g, ps } = playGame(2, 6);
  let guard = 0;
  while (g.phase !== 'final' && guard++ < 20000) {
    g.tick(0.05);
    if (g.phase === 'play' && g.time > 1) ps[1].stats.pts += 0.5; // ps[1] keeps scoring
    if (g.phase === 'awards') g.hostAction('next');
  }
  const fin = g.final;
  assert.equal(fin.winner[0], ps[1].id);
  assert.equal(fin.lb[0][3], Math.round(ps[1].total.pts));
  assert.ok(fin.lb[0][3] >= fin.lb[1][3]);
  g.hostAction('start');
  assert.equal(g.leaderboard()[0][3], 0, 'a new game resets points');
});

// ---------------- difficulty ----------------
test('levels get harder: shorter clock, smaller stops, tighter DROP, faster aswang', () => {
  const L = [0, 1, 2].map((i) => R.buildLevel(i, 3));
  for (let i = 1; i < 3; i++) {
    assert.ok(L[i].chimneyR < L[i - 1].chimneyR);
    assert.ok(L[i].dropWindow < L[i - 1].dropWindow);
    assert.ok(L[i].aswangSpeed > L[i - 1].aswangSpeed);
    assert.ok(L[i].houses.length >= L[i - 1].houses.length);
  }
  for (const l of L) assert.ok(l.time <= 150);
});

test('EDSA traffic slows the jeepney on main roads', () => {
  const L = { ...R.buildLevel(0, 1), obstacles: [] };
  const run = (x, y) => {
    const s = { x, y, vx: 0, vy: 0 };
    for (let i = 0; i < 20; i++) R.stepSleigh(s, 1, 0, 0.05, L, 0);
    return Math.hypot(s.vx, s.vy);
  };
  const road = L.roads[0];
  const jam = run(300, (road.y0 + road.y1) / 2);
  const free = run(300, 200);
  assert.ok(jam < free * 0.85, `jam ${jam} vs free ${free}`);
  assert.ok(jam > free * 0.4, 'traffic slows but does not stop the jeepney');
  const L2 = R.buildLevel(0, 1);
  assert.ok(!R.onRoad(L2, L2.start.x, L2.start.y), 'the jeepney does not start in traffic');
});

test('flood current pushes a jeepney that nobody pulls', () => {
  const L = { ...R.buildLevel(1, 1), obstacles: [] };
  const s = { x: L.lake.x + L.lake.rx * 0.5, y: L.lake.y, vx: 0, vy: 0 };
  for (let i = 0; i < 20; i++) R.stepSleigh(s, 0, 0, 0.05, L, 0);
  assert.ok(Math.hypot(s.vx, s.vy) > 20, `current speed ${Math.hypot(s.vx, s.vy)}`);
});

test('the DROP window shrinks per level', () => {
  const { g, ps } = playGame(2);
  g.beginLevel(2);
  g.phase = 'play'; g.phaseT = 100;
  const s = g.sleighs[0], h = g.level.houses[0];
  s.x = h.cx; s.y = h.cy;
  g.time = 10;
  g.input(ps[0].id, { dr: 1 });
  g.time = 10 + g.level.dropWindow + 0.05; // too late for the first vote
  g.input(ps[1].id, { dr: 1 });
  g.stepVotes();
  assert.equal(g.delivered[0], false);
  g.input(ps[0].id, { dr: 1 });
  g.stepVotes();
  assert.equal(g.delivered[0], true);
});

test('a player must wait 5 s before bonking the same aswang again; teammates can bonk it meanwhile', () => {
  const g = new Game({ seed: 3 });
  const a = g.addPlayer('Ana'), b = g.addPlayer('Ben');
  g.startGame(); while (g.phase !== 'play') g.tick(0.05);
  g.goblinQueue = [];
  g.spawnGoblin();
  const gob = g.goblins[0];
  const pa = g.players.get(a.id), pb = g.players.get(b.id);
  pb.x = -9999; pb.y = -9999;
  const bonksOf = (p) => p.stats.bonks;
  const park = (p) => { p.x = gob.x; p.y = gob.y; };
  // Ana bonks it.
  park(pa); g.stepGoblins(0.05);
  assert.equal(bonksOf(pa), 1);
  // Wait until the stun wears off, still inside Ana's 5 s cooldown: Ana sitting on it does nothing.
  for (let t = 0; t < R.GOBLIN_STUN + 0.5; t += 0.05) { g.time += 0.05; g.stepGoblins(0.05); park(pa); }
  assert.notEqual(gob.state, 'stun');
  g.time += 0.05; g.stepGoblins(0.05);
  assert.equal(bonksOf(pa), 1, 'Ana is on cooldown for this aswang');
  // Ben can bonk it during Ana's cooldown.
  pa.x = -9999; pa.y = -9999; park(pb); g.stepGoblins(0.05);
  assert.equal(bonksOf(pb), 1, 'a teammate can bonk it');
  // After 5 s from her bonk, Ana can bonk it again.
  pb.x = -9999; pb.y = -9999;
  for (let t = 0; t < R.BONK_COOLDOWN; t += 0.05) { g.time += 0.05; g.stepGoblins(0.05); }
  park(pa); g.stepGoblins(0.05);
  assert.equal(bonksOf(pa), 2, 'Ana can bonk again after the cooldown');
});
