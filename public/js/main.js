// Tangled Reins — browser client: screens, input, prediction, interpolation, HUD.
import * as R from '../shared/rules.js';
import { RemoteNet, LocalNet } from './net.js';
import { render, renderMinimap } from './render.js';
import { sfx, unlock, toggleMute, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const INTERP_DELAY = 120; // ms behind the newest snapshot when drawing other players

const S = {
  net: null, mode: null, code: '', myId: 0, hostId: 0,
  roster: new Map(), phase: 'lobby', paused: false, timeLeft: 0, score: 0,
  levelIdx: -1, level: null, delivered: [], carrots: [],
  snaps: [], latest: null,
  me: { x: 0, y: 0, ok: false, heading: -Math.PI / 2 },
  myCn: 0, mySleigh: 0,
  sleighDisp: [], playerDisp: new Map(),
  effects: [], bonkCd: new Map(), cam: { x: 0, y: 0, zoom: 1 },
  result: null, final: null, lastTickSec: -1, introShownFor: -1,
  points: new Map(), // id -> [levelPts, totalPts]
};

// ---------------- screens ----------------
const screens = ['home', 'connecting', 'lobby', 'game'];
function show(name) { for (const s of screens) $(s).classList.toggle('hidden', s !== name); }

const nameInput = $('nameInput');
nameInput.value = localStorage.getItem('tr-name') || '';
const getName = () => {
  const n = R.cleanName(nameInput.value || randomName());
  localStorage.setItem('tr-name', n);
  return n;
};
function randomName() {
  const a = ['Sparkly', 'Grumpy', 'Turbo', 'Sleepy', 'Fancy', 'Wobbly', 'Jolly', 'Sneaky', 'Fluffy', 'Spicy'];
  const b = ['Hooves', 'Antlers', 'Snowpants', 'Tinsel', 'Pudding', 'Mittens', 'Sprout', 'Nugget'];
  return a[Math.floor(Math.random() * a.length)] + ' ' + b[Math.floor(Math.random() * b.length)];
}
const homeErr = (msg) => { $('homeErr').textContent = msg || ''; };

const params = new URLSearchParams(location.search);
const urlRoom = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
if (urlRoom.length === 6) {
  $('joinBox').classList.remove('hidden');
  $('homeBtns').classList.add('hidden');
  $('joinCode').textContent = urlRoom;
  fetch(`/api/room/${urlRoom}/roster`).then((r) => r.json()).then((info) => {
    if (!info.exists) { $('joinInfo').textContent = '· room not found (it may have ended)'; return; }
    const phase = { lobby: 'in the lobby', intro: 'playing', play: 'playing', awards: 'between levels', final: 'finished' }[info.phase] || '';
    $('joinInfo').textContent = `· ${info.taken} reindeer ${phase}`;
  }).catch(() => {});
}

$('joinBtn').onclick = () => { unlock(); enterRoom(urlRoom); };
// A refresh in a tab that was already in this room rejoins straight away as the same reindeer.
if (urlRoom.length === 6 && sessionStorage.getItem('tr-resume-' + urlRoom)) enterRoom(urlRoom);
$('joinCancel').onclick = () => { history.replaceState(null, '', '/'); location.reload(); };
$('codeBtn').onclick = () => {
  unlock();
  const code = $('codeInput').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) return homeErr('Room codes are 6 characters.');
  enterRoom(code);
};
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('codeBtn').click(); });
$('createBtn').onclick = async () => {
  unlock();
  homeErr('');
  $('createBtn').disabled = true;
  try {
    const r = await fetch('/api/create', { method: 'POST' });
    if (!r.ok) throw new Error();
    const { code, hostKey } = await r.json();
    sessionStorage.setItem('tr-host-' + code, hostKey);
    enterRoom(code);
  } catch {
    homeErr('Could not create a room. Try again?');
  } finally { $('createBtn').disabled = false; }
};
$('soloBtn').onclick = () => {
  unlock();
  S.mode = 'solo';
  S.code = 'SOLO';
  S.net = new LocalNet(getName(), onMsg);
};

async function enterRoom(code) {
  homeErr('');
  const info = await fetch(`/api/room/${code}/roster`).then((r) => r.json()).catch(() => null);
  if (!info || !info.exists) return homeErr(`Room ${code} doesn't exist (or has ended).`);
  if (info.taken >= info.max) return homeErr('That room is full.');
  S.mode = 'remote';
  S.code = code;
  history.replaceState(null, '', `/?room=${code}`);
  show('connecting');
  S.net = new RemoteNet(code, getName(), onMsg, (ok) => $('netStatus').classList.toggle('hidden', ok));
}

// ---------------- lobby ----------------
$('copyBtn').onclick = async () => {
  const link = $('inviteLink').value;
  try { await navigator.clipboard.writeText(link); $('copyBtn').textContent = 'Copied! ✅'; }
  catch { $('inviteLink').select(); document.execCommand('copy'); $('copyBtn').textContent = 'Copied! ✅'; }
  setTimeout(() => { $('copyBtn').textContent = 'Copy invite link'; }, 1500);
};
const host = (a) => S.net && S.net.send({ t: 'host', a });
$('startBtn').onclick = () => host('start');
$('botsAdd').onclick = () => host('bots+');
$('botsRemove').onclick = () => host('bots-');

function renderLobby() {
  $('lobbyCode').textContent = S.code;
  $('inviteLink').value = `${location.origin}/?room=${S.code}`;
  const list = [...S.roster.values()];
  const humans = list.filter((p) => !p.bot).length, bots = list.length - humans;
  const ns = R.sleighCount(list.filter((p) => p.connected).length);
  $('lobbyCount').textContent = `${humans} reindeer${bots ? ` + ${bots} bots` : ''} · ${ns} jeepney${ns > 1 ? 's' : ''}`;
  $('playerList').innerHTML = list.map((p) =>
    `<span class="chip ${p.id === S.myId ? 'me' : ''} ${p.connected ? '' : 'off'}"><i style="background:${p.color}"></i>${esc(p.name)}${p.id === S.hostId ? ' 👑' : ''}</span>`).join('');
  const amHost = S.hostId === S.myId;
  $('hostPanel').classList.toggle('hidden', !amHost);
  $('waitHost').classList.toggle('hidden', amHost);
  $('hostMenuBtn').classList.toggle('hidden', !amHost);
  if (!amHost) $('hostMenu').classList.add('hidden');
}

// ---------------- messages ----------------
function onMsg(m) {
  switch (m.t) {
    case 'welcome': {
      S.myId = m.id;
      S.code = m.code;
      applyRoster(m.roster);
      S.phase = m.phase;
      if (m.lv >= 0 && m.seed) loadLevel(m.lv, m.seed);
      if (m.dh) S.delivered = [...m.dh].map((c) => c === '1');
      S.carrots = m.c || [];
      if (m.pt) applyPoints(m.pt);
      S.result = m.res; S.final = m.fin;
      routeScreen();
      if (m.res) showResults(m.res);
      if (m.fin) showFinal(m.fin);
      break;
    }
    case 'ro': applyRoster(m); break;
    case 'pt': applyPoints(m); break;
    case 'lv':
      loadLevel(m.i, m.seed);
      S.phase = 'intro';
      $('results').classList.add('hidden');
      routeScreen();
      break;
    case 'lobby':
      S.phase = 'lobby'; S.level = null;
      $('results').classList.add('hidden');
      routeScreen();
      break;
    case 'res': S.result = m; S.phase = 'awards'; showResults(m); break;
    case 'fin': S.final = m; S.phase = 'final'; showFinal(m); break;
    case 'cor':
      if (m.n > S.myCn) { S.myCn = m.n; S.me.x = m.x; S.me.y = m.y; S.me.ok = true; }
      break;
    case 's': onSnapshot(m); break;
    case 'full': show('home'); homeErr('That room is full.'); break;
  }
}

function applyRoster(m) {
  S.hostId = m.h;
  S.roster = new Map(m.l.map(([id, name, color, bot, connected, sleigh]) => [id, { id, name, color, bot: !!bot, connected: !!connected, sleigh }]));
  renderLobby();
}

function applyPoints(m) {
  S.points = new Map(m.l.map(([id, lvl, total]) => [id, [lvl, total]]));
}
function myRank() {
  const list = [...S.points.entries()].sort((a, b) => b[1][1] - a[1][1] || a[0] - b[0]);
  const i = list.findIndex(([id]) => id === S.myId);
  return { rank: i + 1, of: list.length, pts: i >= 0 ? list[i][1][1] : 0 };
}

function loadLevel(i, seed) {
  if (S.levelIdx === i && S.level && S.level.seed === seed) return;
  S.levelIdx = i;
  S.level = R.buildLevel(i, seed);
  S.level.seed = seed;
  S.delivered = S.level.houses.map(() => false);
  S.snaps = []; S.sleighDisp = []; S.playerDisp.clear(); S.effects = []; S.bonkCd.clear();
  S.introShownFor = -1;
}

function routeScreen() {
  if (S.phase === 'lobby') { show('lobby'); renderLobby(); return; }
  show('game');
}

const PH = R.PHASES;
function onSnapshot(m) {
  const now = performance.now();
  const prevPhase = S.phase;
  S.phase = PH[m.ph] || 'lobby';
  if (S.phase !== prevPhase) routeScreen();
  S.paused = !!m.pa;
  S.timeLeft = m.tl;
  S.score = m.sc;
  if (m.c) S.carrots = m.c;
  if (m.dh) S.delivered = [...m.dh].map((c) => c === '1');
  const players = new Map();
  for (const e of m.p || []) players.set(e[0], { x: e[1], y: e[2], f: e[3], s: e[4] });
  const goblins = new Map(m.g.map((g) => [g[0], g]));
  const snap = { at: now, sl: m.sl, players, goblins };
  S.snaps.push(snap);
  if (S.snaps.length > 12) S.snaps.shift();
  S.latest = snap;
  const mine = players.get(S.myId);
  if (mine) {
    S.mySleigh = mine.s;
    if (!S.me.ok) { S.me.x = mine.x; S.me.y = mine.y; S.me.ok = true; }
    S.me.flags = mine.f;
  }
  if (m.ev) m.ev.forEach(onEvent);
}

// ---------------- events / effects ----------------
function toast(text, cls = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + cls;
  el.textContent = text;
  $('toasts').prepend(el);
  while ($('toasts').children.length > 4) $('toasts').lastChild.remove();
  setTimeout(() => el.remove(), 3200);
}
const pname = (id) => (S.roster.get(id) || {}).name || 'Someone';
const sname = (k) => ((S.latest && S.latest.sl.length > 1) ? `Jeep ${k + 1}` : 'the jeepney');
function popText(x, y, text, color, size) { S.effects.push({ kind: 'text', x, y, text, color, size, age: 0, life: 1.4 }); }
function confetti(x, y) {
  const cs = ['#ff5964', '#ffe74c', '#35a7ff', '#6bf178', '#c77dff', '#fff'];
  S.effects.push({ kind: 'confetti', age: 0, life: 1.6,
    parts: Array.from({ length: 50 }, () => ({ x, y, vx: (Math.random() - 0.5) * 360, vy: -Math.random() * 300 - 60, c: cs[Math.floor(Math.random() * cs.length)] })) });
}
function posOf(id) {
  if (id === S.myId) return S.me;
  return S.playerDisp.get(id) || (S.latest && S.latest.players.get(id)) || null;
}

function onEvent(e) {
  const mineS = e.s === S.mySleigh;
  switch (e.e) {
    case 'd': {
      const h = S.level && S.level.houses[e.h];
      if (h) { confetti(h.cx, h.cy); popText(h.cx, h.cy - 30, '+100 🎁', '#ffc857', 30); }
      const where = h && h.name ? h.name : 'a stop';
      toast(mineS ? `🎁 Gift delivered to ${where}! ${e.n} voted DROP` : `🎁 ${sname(e.s)} delivered to ${where}!`, 'good');
      if (mineS) {
        const voted = (e.v || []).includes(S.myId);
        popText(S.me.x, S.me.y - 40, `+${R.POINTS.deliverTeam + (voted ? R.POINTS.deliverVote : 0)}`, '#6bf178', 26);
      }
      sfx.deliver();
      break;
    }
    case 'st': toast(`🧛 ASWANG! It stole a gift from ${sname(e.s)}! Bonk it!`, 'bad'); sfx.steal(); break;
    case 'lo': toast('🦇 The aswang flew off with a gift… so close!', 'bad'); break;
    case 'rs': {
      toast(`🧄 ${pname(e.p)} bonked an aswang and saved a gift! Legend!`, 'good');
      if (e.p === S.myId && e.g != null) S.bonkCd.set(e.g, performance.now() + R.BONK_COOLDOWN * 1000);
      const p = posOf(e.p); if (p) popText(p.x, p.y - 20, e.p === S.myId ? `RESCUED! +${R.POINTS.bonk + R.POINTS.rescue}` : 'RESCUED!', '#6bf178');
      sfx.bonk();
      break;
    }
    case 'bk': { if (e.p === S.myId && e.g != null) S.bonkCd.set(e.g, performance.now() + R.BONK_COOLDOWN * 1000);
      const p = posOf(e.p); if (p) popText(p.x, p.y - 20, e.p === S.myId ? `BONK! +${R.POINTS.bonk}` : 'BONK!', '#ff5964'); sfx.bonk(); break; }
    case 'cr': if (mineS || S.latest.sl.length === 1) { toast(`💥 CRASH! A gift fell off ${sname(e.s)}`, 'bad'); sfx.crash(); } break;
    case 'ca': {
      const p = posOf(e.p); if (p) popText(p.x, p.y - 20, e.p === S.myId ? `🧄 GARLIC BOOST +${R.POINTS.carrot}` : '🧄 GARLIC!', '#f1e9c9');
      if (e.p === S.myId) sfx.carrot();
      break;
    }
    case 'hk': {
      const p = posOf(e.p);
      const near = p && Math.hypot(p.x - S.me.x, p.y - S.me.y) < 700;
      if (near || e.p === S.myId) sfx.honk(e.p === S.myId);
      break;
    }
    case 'em': if (mineS) toast('😱 Out of gifts! Nothing left on this jeepney.', 'bad'); break;
  }
}

// ---------------- results ----------------
function starsHtml(n) { return [0, 1, 2].map((i) => `<span class="${i < n ? '' : 'off'}">⭐</span>`).join(''); }
function awardsHtml(list) {
  if (!list.length) return '<p class="muted">No awards this time: everyone was suspiciously average.</p>';
  return `<div class="awards">${list.map((a, i) => `<div class="award" style="animation-delay:${i * 0.12}s"><span class="e">${a.emoji}</span><b>${esc(a.title)}</b><div class="who">${esc(a.name)}${a.id === S.myId ? ' (you!)' : ''}</div><div class="what">${esc(a.text)}</div></div>`).join('')}</div>`;
}
const medal = (i) => ['🥇', '🥈', '🥉'][i] || `#${i + 1}`;
function standingsHtml(lb, top, showLevel) {
  if (!lb || !lb.length) return '';
  const meIdx = lb.findIndex((e) => e[0] === S.myId);
  const rows = lb.map((e, i) => ({ e, i })).filter(({ i }) => i < top || i === meIdx);
  let html = `<div class="standings"><div class="r head"><span>#</span><span>Reindeer</span><span class="num">${showLevel ? 'Level' : ''}</span><span class="num">Total</span></div>`;
  rows.forEach(({ e, i }, k) => {
    if (k > 0 && i - rows[k - 1].i > 1) html += '<div class="r gap"><span></span><span>…</span></div>';
    html += `<div class="r ${e[0] === S.myId ? 'me' : ''}"><span>${medal(i)}</span><span>${esc(e[1])}${e[0] === S.myId ? ' (you)' : ''}</span>
      <span class="num plus">${showLevel ? '+' + e[2] : ''}</span><span class="num">${e[3]}</span></div>`;
  });
  return html + `</div>${lb.length > top ? `<p class="muted small">${lb.length} reindeer ranked</p>` : ''}`;
}
function showResults(r) {
  const amHost = S.hostId === S.myId;
  $('results').innerHTML = `<div class="card wide results">
    <h2>${r.allDone ? '🎉 Every stop delivered!' : '⏰ Dawn broke!'} ${esc(r.name)}</h2>
    <div class="stars">${starsHtml(r.stars)}</div>
    <div class="bigscore">${r.got} / ${r.total} stops delivered${r.bonus ? ` · all stops cleared: +${r.bonus} pts each!` : ''}</div>
    ${r.mvp ? `<div class="mvp">🌟 Round MVP: ${esc(r.mvp[1])} with +${r.mvp[2]} pts</div>` : ''}
    ${r.sl ? `<div class="mvp">🚙 ${r.sl.map((g, k) => `Jeep ${k + 1}: ${g}`).join(' · ')}</div>` : ''}
    <h3>Standings after level ${r.i + 1}</h3>
    ${standingsHtml(r.lb, 8, true)}
    ${awardsHtml(r.awards)}
    ${amHost ? `<button class="btn big primary" id="nextBtn">${r.last ? 'See final results 🏁' : 'Next level ▶'}</button>` : ''}
    <p class="muted small" id="nextCount"></p></div>`;
  $('results').classList.remove('hidden');
  const nb = $('nextBtn'); if (nb) nb.onclick = () => host('next');
  sfx.fanfare();
}
function showFinal(f) {
  const amHost = S.hostId === S.myId;
  $('results').innerHTML = `<div class="card wide results">
    <h2>🎄 The ride is over! Merry Christmas!</h2>
    ${f.winner ? `<div class="winner"><div class="crown">👑</div><div class="muted">And the winner is…</div>
      <div class="wname">${esc(f.winner[1])}${f.winner[0] === S.myId ? ' (YOU!)' : ''}</div><div><b>${f.winner[3]} points</b></div></div>` : ''}
    ${f.lb && f.lb.length > 1 ? `<div class="podium">${[1, 0, 2].filter((i) => f.lb[i]).map((i) =>
      `<div class="p${i + 1}"><span>${medal(i)}</span>${esc(f.lb[i][1])}<small>${f.lb[i][3]} pts</small></div>`).join('')}</div>` : ''}
    ${(() => { const r = f.lb ? f.lb.findIndex((e) => e[0] === S.myId) : -1; return r >= 0 ? `<p class="mvp">You finished ${medal(r)} of ${f.lb.length}</p>` : ''; })()}
    <h3>Final standings</h3>
    ${standingsHtml(f.lb, 10, false)}
    <div class="bigscore">Team: ${f.score} (stops + time bonus)</div>
    <div class="levels">${f.levels.map((l) => `<div><span>${esc(l.name)}</span><span>${l.got}/${l.total} ${'⭐'.repeat(l.stars)}</span></div>`).join('')}</div>
    <h3>Hall of fame (and shame)</h3>
    ${awardsHtml(f.awards)}
    ${amHost ? `<div class="row"><button class="btn big primary" id="againBtn">Play again 🔁</button><button class="btn big" id="lobbyBtn">Lobby</button></div>`
      : '<p class="muted">Waiting for the host…</p>'}
    ${S.mode === 'solo' ? '<button class="btn link" id="homeBtn">Back to home</button>' : ''}</div>`;
  $('results').classList.remove('hidden');
  const a = $('againBtn'); if (a) a.onclick = () => { $('results').classList.add('hidden'); host('start'); };
  const l = $('lobbyBtn'); if (l) l.onclick = () => { if (S.mode === 'solo') location.href = '/'; else host('lobby'); };
  const hb = $('homeBtn'); if (hb) hb.onclick = () => { location.href = '/'; };
  sfx.fanfare();
}

// ---------------- input ----------------
const keys = new Set();
const input = { ix: 0, iy: 0, drop: false, mouse: null, stick: null };
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (k === ' ' || k === 'enter') { if (!e.repeat) pressDrop(); return; }
  if (k === 'h' && !e.repeat) { honk(); return; }
  keys.add(k);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

function pressDrop() {
  unlock();
  if (!S.net || S.phase !== 'play') return;
  input.drop = true;
  sendInput(true);
  const sl = S.sleighDisp[S.mySleigh];
  if (sl && sl.vote && sl.vote[2] < 0) popText(S.me.x, S.me.y - 40, `${R.POINTS.misdrop} 🧈`, '#ff5964', 18);
  sfx.drop();
  $('dropBtn').classList.add('on');
  setTimeout(() => $('dropBtn').classList.remove('on'), 120);
}
function honk() { unlock(); if (S.net) S.net.send({ t: 'honk' }); }
$('dropBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pressDrop(); });
$('honkBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); honk(); });
$('muteBtn').onclick = () => { unlock(); $('muteBtn').textContent = toggleMute() ? '🔇' : '🔊'; };
$('muteBtn').textContent = isMuted() ? '🔇' : '🔊';
$('hostMenuBtn').onclick = () => $('hostMenu').classList.toggle('hidden');
$('hostMenu').addEventListener('click', (e) => {
  const a = e.target.dataset && e.target.dataset.host;
  if (!a) return;
  if (a === 'lobby' && S.mode === 'solo') { location.href = '/'; return; }
  host(a);
  $('hostMenu').classList.add('hidden');
});

// Touch: floating joystick on the left part of the screen. Mouse: hold to run toward the cursor.
const view = $('view');
view.addEventListener('pointerdown', (e) => {
  unlock();
  if (e.pointerType === 'touch') {
    input.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
    const st = $('stick');
    st.style.left = e.clientX + 'px'; st.style.top = e.clientY + 'px';
    st.classList.remove('hidden');
  } else input.mouse = { x: e.clientX, y: e.clientY };
  view.setPointerCapture(e.pointerId);
});
view.addEventListener('pointermove', (e) => {
  if (input.stick && e.pointerId === input.stick.id) { input.stick.x = e.clientX; input.stick.y = e.clientY; }
  else if (input.mouse) input.mouse = { x: e.clientX, y: e.clientY };
});
const endPointer = (e) => {
  if (input.stick && e.pointerId === input.stick.id) { input.stick = null; $('stick').classList.add('hidden'); }
  else input.mouse = null;
};
view.addEventListener('pointerup', endPointer);
view.addEventListener('pointercancel', endPointer);

function readInput() {
  let ix = 0, iy = 0;
  if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
  if (keys.has('d') || keys.has('arrowright')) ix += 1;
  if (keys.has('w') || keys.has('arrowup')) iy -= 1;
  if (keys.has('s') || keys.has('arrowdown')) iy += 1;
  if (input.stick) {
    const dx = input.stick.x - input.stick.ox, dy = input.stick.y - input.stick.oy;
    const l = Math.hypot(dx, dy), max = 50;
    if (l > 6) { ix = dx / Math.max(l, max); iy = dy / Math.max(l, max); }
    const knob = $('stick').firstElementChild;
    const k = Math.min(l, max) / (l || 1);
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  } else if (input.mouse && S.me.ok) {
    const W = innerWidth, H = innerHeight;
    const sx = (S.me.x - S.cam.x) * S.cam.zoom + W / 2, sy = (S.me.y - S.cam.y) * S.cam.zoom + H / 2;
    const dx = input.mouse.x - sx, dy = input.mouse.y - sy, l = Math.hypot(dx, dy);
    if (l > 12) { ix = dx / l; iy = dy / l; }
  }
  [input.ix, input.iy] = R.normInput(ix, iy);
}

let lastSend = 0;
function sendInput(force) {
  const now = performance.now();
  if (!force && now - lastSend < 66) return;
  lastSend = now;
  S.net.send({ t: 'in', x: Math.round(S.me.x * 10) / 10, y: Math.round(S.me.y * 10) / 10,
    ix: Math.round(input.ix * 100) / 100, iy: Math.round(input.iy * 100) / 100, cn: S.myCn, dr: input.drop ? 1 : 0 });
  input.drop = false;
}

// ---------------- frame loop ----------------
const ctx = view.getContext('2d');
let lastFrame = performance.now();
let clockT = 0;

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  view.width = Math.round(innerWidth * dpr);
  view.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

function lerp(a, b, k) { return a + (b - a) * k; }
function angLerp(a, b, k) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * k; }

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  const dt = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;
  clockT += dt;
  if (S.phase === 'lobby' || !S.level || !S.latest) { drawBackgroundSnow(dt); return; }

  readInput();
  const latest = S.latest;
  const age = Math.min((now - latest.at) / 1000, 0.25);
  // Sleighs: extrapolate from the newest snapshot, then smooth.
  latest.sl.forEach((s, k) => {
    const tx = s[0] + s[2] * age, ty = s[1] + s[3] * age;
    let d = S.sleighDisp[k];
    if (!d || Math.hypot(d.x - tx, d.y - ty) > 200) d = S.sleighDisp[k] = { x: tx, y: ty, ang: -Math.PI / 2 };
    const kk = Math.min(1, dt * 12);
    d.x = lerp(d.x, tx, kk); d.y = lerp(d.y, ty, kk);
    if (Math.hypot(s[2], s[3]) > 25) d.ang = angLerp(d.ang, Math.atan2(s[3], s[2]), Math.min(1, dt * 6));
    d.presents = s[4]; d.nose = s[5]; d.vote = [s[6], s[7], s[8]]; d.mine = k === S.mySleigh;
  });
  S.sleighDisp.length = latest.sl.length;

  // Own reindeer: client-side prediction against our displayed sleigh.
  const mySl = S.sleighDisp[S.mySleigh];
  const playing = (S.phase === 'intro' || S.phase === 'play') && !S.paused;
  if (playing && S.me.ok && mySl) {
    const px = S.me.x, py = S.me.y;
    R.moveReindeer(S.me, input.ix, input.iy, dt, mySl, S.level, S.me.flags & 1);
    const mv = Math.hypot(S.me.x - px, S.me.y - py);
    S.me.moving = mv > 0.5;
    if (S.me.moving) S.me.heading = angLerp(S.me.heading, Math.atan2(S.me.y - py, S.me.x - px), Math.min(1, dt * 14));
    sendInput(false);
  }

  // Others: interpolate between snapshots.
  const rt = now - INTERP_DELAY;
  let a = null, b = null;
  for (let i = S.snaps.length - 1; i >= 0; i--) {
    if (S.snaps[i].at <= rt) { a = S.snaps[i]; b = S.snaps[i + 1] || null; break; }
  }
  if (!a) a = S.snaps[0];
  const k = b ? Math.min(1, (rt - a.at) / Math.max(1, b.at - a.at)) : 0;
  const players = [];
  const noses = new Set(S.level.dark ? latest.sl.map((s) => s[5]) : []);
  const seen = new Set();
  for (const [id, e] of latest.players) {
    seen.add(id);
    const r = S.roster.get(id) || { name: '…', color: '#999' };
    if (id === S.myId) {
      players.push({ id, x: S.me.x, y: S.me.y, heading: S.me.heading, moving: S.me.moving, color: r.color, name: r.name,
        flags: e.f, sleigh: e.s, me: true, nose: noses.has(id) });
      continue;
    }
    const ea = a && a.players.get(id), eb = b && b.players.get(id);
    let x = e.x, y = e.y;
    if (ea && eb) { x = lerp(ea.x, eb.x, k); y = lerp(ea.y, eb.y, k); }
    else if (ea) { x = ea.x; y = ea.y; }
    let d = S.playerDisp.get(id);
    if (!d) { d = { x, y, heading: -Math.PI / 2 }; S.playerDisp.set(id, d); }
    const mvx = x - d.x, mvy = y - d.y;
    d.moving = Math.hypot(mvx, mvy) > 0.4;
    if (d.moving) d.heading = angLerp(d.heading, Math.atan2(mvy, mvx), Math.min(1, dt * 10));
    d.x = x; d.y = y;
    players.push({ id, x, y, heading: d.heading, moving: d.moving, color: r.color, name: r.name, flags: e.f, sleigh: e.s, me: false, nose: noses.has(id) });
  }
  for (const id of S.playerDisp.keys()) if (!seen.has(id)) S.playerDisp.delete(id);

  const goblins = [];
  for (const [id, g] of latest.goblins) {
    const ga = a && a.goblins.get(id), gb = b && b.goblins.get(id);
    let x = g[1], y = g[2];
    if (ga && gb) { x = lerp(ga[1], gb[1], k); y = lerp(ga[2], gb[2], k); }
    const cdLeft = ((S.bonkCd.get(id) ?? 0) - performance.now()) / 1000;
    goblins.push({ id, x, y, state: g[3], carry: g[4], cd: cdLeft > 0 ? cdLeft : 0 });
  }

  // Camera
  const W = view.width, H = view.height;
  const dpr = W / innerWidth;
  const viewW = innerWidth < 700 ? 760 : 1400, viewH = innerHeight < 500 ? 560 : 860;
  S.cam.zoom = Math.min(innerWidth / viewW, innerHeight / viewH) * dpr;
  const focus = S.me.ok ? S.me : mySl || { x: S.level.w / 2, y: S.level.h / 2 };
  const fx = mySl ? lerp(focus.x, mySl.x, 0.35) : focus.x, fy = mySl ? lerp(focus.y, mySl.y, 0.35) : focus.y;
  if (!S.cam.init) { S.cam.x = fx; S.cam.y = fy; S.cam.init = true; }
  S.cam.x = lerp(S.cam.x, fx, Math.min(1, dt * 5));
  S.cam.y = lerp(S.cam.y, fy, Math.min(1, dt * 5));
  const halfW = W / 2 / S.cam.zoom, halfH = H / 2 / S.cam.zoom, pad = 60;
  S.cam.x = halfW * 2 > S.level.w + pad * 2 ? S.level.w / 2 : R.clamp(S.cam.x, halfW - pad, S.level.w - halfW + pad);
  S.cam.y = halfH * 2 > S.level.h + pad * 2 ? S.level.h / 2 : R.clamp(S.cam.y, halfH - pad, S.level.h - halfH + pad);

  for (const e of S.effects) e.age += dt;
  S.effects = S.effects.filter((e) => e.age < e.life);

  const iAmNose = mySl && mySl.nose === S.myId;
  let arrow = null;
  if (mySl && (!S.level.dark || iAmNose)) {
    let bd = Infinity;
    S.level.houses.forEach((h, i) => {
      if (S.delivered[i]) return;
      const d = Math.hypot(h.cx - mySl.x, h.cy - mySl.y);
      if (d < bd) { bd = d; arrow = { x: h.cx, y: h.cy }; }
    });
  }

  const v = { level: S.level, cam: S.cam, t: clockT, delivered: S.delivered, carrots: S.carrots, sleighs: S.sleighDisp,
    players, goblins, effects: S.effects, multi: S.sleighDisp.length > 1, iAmNose, arrow };
  render(ctx, W, H, v);
  const showMini = !S.level.dark || iAmNose;
  $('minimap').classList.toggle('hidden', !showMini);
  if (showMini) renderMinimap($('minimap'), v);
  updateHud(mySl, iAmNose);
}

function updateHud(mySl, iAmNose) {
  const L = S.level;
  $('hudLevel').textContent = `${S.levelIdx + 1}/3 · ${L.name}`;
  const t = Math.max(0, S.phase === 'play' ? S.timeLeft : S.phase === 'intro' ? L.time : 0);
  $('hudTime').textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  $('hudTime').classList.toggle('warn', S.phase === 'play' && t <= 15);
  if (S.phase === 'play' && t <= 10 && Math.ceil(t) !== S.lastTickSec) { S.lastTickSec = Math.ceil(t); sfx.tick(); }
  $('hudHouses').textContent = `📍 ${S.delivered.filter(Boolean).length}/${L.houses.length}`;
  $('hudSack').textContent = `🎁 ${mySl ? mySl.presents : 0} on board`;
  const live = S.phase === 'intro' || S.phase === 'play' ? S.delivered.filter(Boolean).length * 100 : 0;
  $('hudScore').textContent = `🎄 Team ${S.score + live}`;
  const rk = myRank();
  $('hudPts').textContent = rk.rank ? `🏅 ${rk.pts} pts · #${rk.rank}/${rk.of}` : '🏅 0 pts';
  $('ping').textContent = S.mode === 'remote' && S.net.rtt ? `${S.net.rtt} ms` : '';
  $('pauseBox').classList.toggle('hidden', !S.paused);

  // Vote meter
  const vote = mySl && mySl.vote;
  const over = S.phase === 'play' && vote && vote[2] >= 0;
  $('vote').classList.toggle('hidden', !over);
  $('dropBtn').classList.toggle('ready', !!over);
  if (over) {
    $('voteText').textContent = mySl.presents > 0 ? `DROP at ${(L.houses[vote[2]] || {}).name || 'this stop'}! ${vote[0]} / ${vote[1]}` : 'Out of gifts 😱';
    $('voteFill').style.width = `${Math.min(100, (100 * vote[0]) / Math.max(1, vote[1]))}%`;
  }

  // Intro banner
  const banner = $('banner');
  if (S.phase === 'intro' && !S.paused) {
    const mates = [...S.roster.values()].filter((p) => p.sleigh === S.mySleigh && p.connected && p.id !== S.myId);
    const multi = S.sleighDisp.length > 1;
    const noseId = mySl && mySl.nose;
    let noseLine = '';
    if (L.dark) noseLine = iAmNose ? '<p class="nose">🔴 YOU have the glowing nose! Only you can see in the brownout: shout directions!</p>'
      : `<p class="nose">🔴 Follow ${esc(pname(noseId))}: they have the glowing nose.</p>`;
    banner.innerHTML = `<h2>Level ${S.levelIdx + 1}: ${esc(L.name)}</h2><p>${esc(L.tip)}</p>${noseLine}
      <p class="muted">${multi ? `You're on <b>Jeep ${S.mySleigh + 1}</b> with` : 'Your team:'} ${mates.slice(0, 12).map((p) => esc(p.name)).join(', ')}${mates.length > 12 ? '…' : ''}</p>
      <div class="count">${Math.max(1, Math.ceil(S.timeLeft))}</div>`;
    banner.classList.remove('hidden');
  } else banner.classList.add('hidden');

  if (S.phase === 'awards') {
    const nc = $('nextCount'); if (nc) nc.textContent = `Next stop in ${Math.ceil(S.timeLeft)}s…`;
  }
  if (S.phase === 'play' || S.phase === 'intro') $('results').classList.add('hidden');
}

// Decorative snow behind the menus.
const bg = $('snowbg'), bgc = bg.getContext('2d');
const bgFlakes = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 3, v: 0.02 + Math.random() * 0.05 }));
function drawBackgroundSnow(dt) {
  if (bg.width !== innerWidth || bg.height !== innerHeight) { bg.width = innerWidth; bg.height = innerHeight; }
  bgc.clearRect(0, 0, bg.width, bg.height);
  bgc.fillStyle = 'rgba(255,255,255,.8)';
  for (const f of bgFlakes) {
    f.y += f.v * dt; if (f.y > 1) { f.y = 0; f.x = Math.random(); }
    bgc.beginPath(); bgc.arc(f.x * bg.width + Math.sin(clockT + f.r * 9) * 12, f.y * bg.height, f.r, 0, Math.PI * 2); bgc.fill();
  }
}

show('home');
requestAnimationFrame(frame);
