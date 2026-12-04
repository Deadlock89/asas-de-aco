// Sessões de jogo: local (treino / contra IA) e em rede (LAN via WebSocket).

export function teamKills(scores, team) {
  let k = 0;
  for (const s of Object.values(scores)) if (s.team === team) k += s.kills;
  return k;
}

export class LocalSession {
  constructor(game) { this.game = game; this.isNet = false; this.id = 'me'; this.hostId = 'me'; }
  get isHost() { return true; }
  send() {}
  reportTarget() {}
  reportDeath(victim, killer) {
    const m = this.game.match;
    if (!m || m.ended) return;
    if (m.mode === 'training') { this.game.onKill({ victim, killer, scores: m.scores }); return; }
    const v = m.scores[victim];
    if (v) v.deaths++;
    const k = killer != null ? m.scores[killer] : null;
    if (k && killer !== victim && (!v || k.team !== v.team)) k.kills++;
    this.game.onKill({ victim, killer, scores: m.scores });
    const lim = m.config.killLimit;
    if (teamKills(m.scores, 'A') >= lim || teamKills(m.scores, 'B') >= lim) {
      setTimeout(() => this.game.endMatch({ reason: 'limit', scores: m.scores, config: m.config }), 1200);
      m.ended = true;
    }
  }
  tick() {
    const m = this.game.match;
    if (m && !m.ended && m.endTime && performance.now() >= m.endTime) {
      m.ended = true;
      this.game.endMatch({ reason: 'time', scores: m.scores, config: m.config });
    }
  }
  close() {}
}

// Ligação WebSocket ao servidor LAN (npm start). Devolve um "transporte": {send, close, onmessage, onclose}.
export function lanTransport() {
  return new Promise((resolve, reject) => {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    let ws;
    try { ws = new WebSocket(`${proto}://${location.host}`); } catch (e) { reject(e); return; }
    const tr = { onmessage: null, onclose: null, kind: 'lan' };
    tr.send = (s) => { if (ws.readyState === 1) ws.send(s); };
    tr.close = () => { ws.onclose = null; try { ws.close(); } catch { /* */ } };
    const timer = setTimeout(() => { reject(new Error('timeout')); tr.close(); }, 5000);
    ws.onopen = () => { clearTimeout(timer); resolve(tr); };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('ws')); };
    ws.onmessage = (ev) => tr.onmessage?.(ev.data);
    ws.onclose = () => tr.onclose?.();
  });
}

// Sessão em rede: igual para LAN (WebSocket) e online (WebRTC); só muda o transporte.
export class NetSession {
  constructor(game) {
    this.game = game; this.isNet = true; this.tr = null; this.id = null; this.hostId = null; this.lobby = null;
    this.kind = null; this.code = null; this.ownsRoom = false;
  }
  get isHost() { return this.id != null && this.id === this.hostId; }

  // liga-se através do transporte e faz o "aperto de mão" (welcome -> hello)
  start(tr, name, skin, ownsRoom = false) {
    this.tr = tr; this.kind = tr.kind; this.code = tr.code || null; this.ownsRoom = ownsRoom;
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('timeout')); this.close(); } }, 8000);
      tr.onmessage = (data) => {
        let m; try { m = JSON.parse(data); } catch { return; }
        if (m.t === 'full') { if (!done) { done = true; clearTimeout(timer); const e = new Error('full'); e.type = 'full'; reject(e); this.close(); } return; }
        if (m.t === 'welcome') {
          this.id = m.id;
          this.send({ t: 'hello', name, skin });
          if (!done) { done = true; clearTimeout(timer); resolve(); }
          return;
        }
        this.onMessage(m);
      };
      tr.onclose = () => {
        if (!done) { done = true; clearTimeout(timer); reject(new Error('closed')); return; }
        if (this.tr) { this.tr = null; this.game.onDisconnected(this); }
      };
    });
  }

  send(msg) { this.tr?.send(JSON.stringify(msg)); }
  reportDeath(victim, killer) { this.send({ t: 'died', victim, killer }); }
  reportTarget(i) { this.send({ t: 'td', i }); }
  tick() {}

  onMessage(m) {
    const g = this.game;
    switch (m.t) {
      case 'lobby':
        this.hostId = m.hostId; this.lobby = m;
        g.onLobby(m);
        break;
      case 'start': this.hostId = m.hostId ?? this.hostId; g.startNetMatch(m); break;
      case 'end': g.endMatch(m); break;
      case 'kill': g.onKill(m); break;
      case 'roster': this.hostId = m.hostId; g.onRoster(m); break;
      case 'left': g.onLeft(m.id); break;
      default: g.onNetMessage(m);
    }
  }

  close() {
    const tr = this.tr;
    this.tr = null;
    if (tr) { tr.onclose = null; tr.onmessage = null; try { tr.close(); } catch { /* */ } }
  }
}
