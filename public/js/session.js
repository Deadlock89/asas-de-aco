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

export class NetSession {
  constructor(game) {
    this.game = game; this.isNet = true; this.ws = null; this.id = null; this.hostId = null; this.lobby = null;
  }
  get isHost() { return this.id != null && this.id === this.hostId; }

  connect(name, skin) {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      let ws;
      try { ws = new WebSocket(`${proto}://${location.host}`); } catch (e) { reject(e); return; }
      this.ws = ws;
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('timeout')); try { ws.close(); } catch { /* */ } } }, 5000);
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'welcome') {
          this.id = m.id;
          this.send({ t: 'hello', name, skin });
          if (!done) { done = true; clearTimeout(timer); resolve(); }
          return;
        }
        this.onMessage(m);
      };
      ws.onerror = () => { if (!done) { done = true; clearTimeout(timer); reject(new Error('ws')); } };
      ws.onclose = () => { if (done) this.game.onDisconnected(); };
    });
  }

  send(msg) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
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
    if (this.ws) { this.ws.onclose = null; try { this.ws.close(); } catch { /* */ } }
    this.ws = null;
  }
}
