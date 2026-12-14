// Network transports. RemoteNet talks to the room's Durable Object over a WebSocket;
// LocalNet runs the same Game class in the page for solo practice. Both deliver the same
// message shapes to onMsg, so the rest of the client does not care which one it has.
import { Game } from '../shared/game.js';
import { TICK_HZ } from '../shared/rules.js';

export class RemoteNet {
  constructor(code, name, onMsg, onStatus) {
    this.code = code;
    this.name = name;
    this.onMsg = onMsg;
    this.onStatus = onStatus;
    this.ws = null;
    this.closed = false;
    this.lastMsg = 0;
    this.backoff = 250;
    this.rtt = 0;
    this.reconnects = 0;
    this.connect();
    this.watchdog = setInterval(() => this.check(), 500);
    this.pinger = setInterval(() => this.send({ t: 'ping', c: performance.now() }), 2000);
  }

  connect() {
    if (this.closed) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/api/room/${this.code}/ws`);
    this.ws = ws;
    this.lastMsg = performance.now();
    ws.onopen = () => {
      this.backoff = 250;
      ws.send(JSON.stringify({
        t: 'join', name: this.name,
        resume: sessionStorage.getItem('tr-resume-' + this.code) || '',
        hostKey: sessionStorage.getItem('tr-host-' + this.code) || '',
      }));
    };
    ws.onmessage = (ev) => {
      if (ws !== this.ws) return;
      this.lastMsg = performance.now();
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'welcome') {
        sessionStorage.setItem('tr-resume-' + this.code, m.resume);
        this.onStatus(true);
      }
      if (m.t === 'pong') { this.rtt = Math.round(performance.now() - m.c); return; }
      if (m.t === 'full') this.closed = true;
      this.onMsg(m);
    };
    ws.onclose = () => {
      if (ws !== this.ws || this.closed) return;
      this.onStatus(false);
      this.reconnects++;
      setTimeout(() => this.connect(), this.backoff);
      this.backoff = Math.min(this.backoff * 2, 2000);
    };
  }

  // A socket that goes quiet for 3 s is treated as dead: reconnect quietly.
  check() {
    if (this.closed || !this.ws) return;
    if (this.ws.readyState === WebSocket.OPEN && performance.now() - this.lastMsg > 3000) {
      const old = this.ws;
      this.ws = null;
      try { old.close(); } catch {}
      this.onStatus(false);
      this.reconnects++;
      this.connect();
    }
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }

  close() {
    this.closed = true;
    clearInterval(this.watchdog);
    clearInterval(this.pinger);
    try { this.ws && this.ws.close(); } catch {}
  }
}

export class LocalNet {
  constructor(name, onMsg) {
    this.onMsg = onMsg;
    this.rtt = 0;
    this.game = new Game();
    this.me = this.game.addPlayer({ name });
    this.game.hostId = this.me.id;
    this.game.addBots(5);
    this.emit({ t: 'welcome', id: this.me.id, resume: '', code: 'SOLO', ...this.game.welcomeState() });
    this.game.startGame();
    let last = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      this.game.tick((now - last) / 1000);
      last = now;
      const { all, to } = this.game.drain();
      all.forEach((m) => this.emit(m));
      to.forEach(([, m]) => this.emit(m));
      if (this.game.wantsSnapshot()) this.emit(JSON.parse(this.game.snapshots()(this.me.id)));
    }, 1000 / TICK_HZ);
  }

  emit(m) { queueMicrotask(() => this.onMsg(m)); }

  send(m) {
    const g = this.game, id = this.me.id;
    if (m.t === 'in') g.input(id, m);
    else if (m.t === 'honk') g.honk(id);
    else if (m.t === 'host') g.hostAction(m.a);
  }

  close() { clearInterval(this.timer); }
}
