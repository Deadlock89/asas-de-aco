// Lógica da sala multijogador (lobby, partida, pontuações, tempo).
// Partilhada pelo servidor LAN (Node + WebSocket) e pelo anfitrião online (browser + WebRTC).
// Não depende do browser nem do Node: cada ligação é só uma função send(string).

const BOT_NAMES = ['Víbora', 'Corvo', 'Lobo', 'Abutre'];
export const MAX_PLAYERS = 8;

function clampInt(v, lo, hi, d) { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
function sanitizeSettings(s) {
  return {
    mode: s.mode === 'coop' ? 'coop' : 'pvp',
    bots: clampInt(s.bots, 1, 2, 1),
    difficulty: ['easy', 'medium', 'hard'].includes(s.difficulty) ? s.difficulty : 'medium',
    killLimit: clampInt(s.killLimit, 1, 50, 10),
    timeLimit: clampInt(s.timeLimit, 1, 30, 5),
  };
}

export class Room {
  constructor() {
    this.clients = new Map(); // id -> { send, name, skin }
    this.nextId = 1;
    this.hostId = null;
    this.settings = { mode: 'pvp', bots: 1, difficulty: 'medium', killLimit: 10, timeLimit: 5 };
    this.match = null;
  }

  get size() { return this.clients.size; }

  sendTo(id, msg) { const c = this.clients.get(id); if (c) c.send(JSON.stringify(msg)); }
  broadcast(msg, exceptId = null) {
    const data = JSON.stringify(msg);
    for (const [id, c] of this.clients) if (id !== exceptId) c.send(data);
  }

  lobbyState() {
    return {
      t: 'lobby',
      hostId: this.hostId,
      settings: this.settings,
      inMatch: !!this.match,
      players: [...this.clients.entries()].map(([id, c]) => ({ id, name: c.name, skin: c.skin })),
    };
  }

  teamFor(id) { return this.match.config.mode === 'coop' ? 'A' : 'P' + id; }
  rosterEntry(id) {
    const c = this.clients.get(id);
    return { id, name: c.name, skin: c.skin, team: this.teamFor(id), bot: false };
  }

  matchPayload() {
    const m = this.match, now = Date.now();
    return {
      t: 'start',
      config: m.config,
      roster: m.roster,
      scores: m.scores,
      timeLeft: Math.max(0, (m.endTime - now) / 1000),
      destroyed: [...m.destroyed.entries()].filter(([, t]) => now - t < 75000).map(([i, t]) => [i, (now - t) / 1000]),
      hostId: this.hostId,
    };
  }

  startMatch() {
    const config = { ...this.settings };
    const m = this.match = { config, roster: [], scores: {}, destroyed: new Map(), endTime: Date.now() + config.timeLimit * 60000 };
    for (const id of this.clients.keys()) {
      const r = this.rosterEntry(id);
      m.roster.push(r);
      m.scores[id] = { name: r.name, team: r.team, kills: 0, deaths: 0 };
    }
    if (config.mode === 'coop') {
      for (let i = 0; i < config.bots; i++) {
        const id = 'b' + (i + 1);
        const r = { id, name: BOT_NAMES[i], skin: 3, team: 'B', bot: true };
        m.roster.push(r);
        m.scores[id] = { name: r.name, team: 'B', kills: 0, deaths: 0 };
      }
    }
    this.broadcast(this.matchPayload());
  }

  teamKills(team) {
    let k = 0;
    for (const s of Object.values(this.match.scores)) if (s.team === team) k += s.kills;
    return k;
  }

  endMatch(reason) {
    if (!this.match) return;
    this.broadcast({ t: 'end', reason, scores: this.match.scores, config: this.match.config });
    this.match = null;
    this.broadcast(this.lobbyState());
  }

  onDied(victim, killer) {
    const m = this.match;
    if (!m) return;
    const v = m.scores[victim];
    if (v) v.deaths++;
    const k = killer != null ? m.scores[killer] : null;
    if (k && killer !== victim && (!v || k.team !== v.team)) k.kills++;
    this.broadcast({ t: 'kill', victim, killer, scores: m.scores });
    const lim = m.config.killLimit;
    if (m.config.mode === 'coop') {
      if (this.teamKills('A') >= lim || this.teamKills('B') >= lim) this.endMatch('limit');
    } else if (k && k.kills >= lim) this.endMatch('limit');
  }

  // nova ligação: devolve o id do jogador (ou null se a sala estiver cheia)
  join(send) {
    if (this.clients.size >= MAX_PLAYERS) { send(JSON.stringify({ t: 'full' })); return null; }
    const id = this.nextId++;
    this.clients.set(id, { send, name: 'Piloto ' + id, skin: 0 });
    if (this.hostId == null) this.hostId = id;
    this.sendTo(id, { t: 'welcome', id });
    this.broadcast(this.lobbyState());
    return id;
  }

  receive(id, msg) {
    const c = this.clients.get(id);
    if (!c || typeof msg !== 'object' || !msg) return;
    const m = this.match;
    switch (msg.t) {
      case 'hello':
        c.name = String(msg.name || c.name).slice(0, 16) || c.name;
        c.skin = clampInt(msg.skin, 0, 5, 0);
        this.broadcast(this.lobbyState());
        if (m && !m.roster.find((r) => r.id === id)) {
          const r = this.rosterEntry(id);
          m.roster.push(r);
          m.scores[id] = { name: r.name, team: r.team, kills: 0, deaths: 0 };
          this.broadcast({ t: 'roster', roster: m.roster, scores: m.scores, hostId: this.hostId }, id);
          this.sendTo(id, this.matchPayload());
        }
        break;
      case 'settings':
        if (id === this.hostId && !m) { this.settings = sanitizeSettings(msg.settings || {}); this.broadcast(this.lobbyState()); }
        break;
      case 'start':
        if (id === this.hostId && !m) this.startMatch();
        break;
      case 'died':
        this.onDied(msg.victim, msg.killer);
        break;
      case 'td':
        if (m) m.destroyed.set(msg.i, Date.now());
        msg.from = id; this.broadcast(msg, id);
        break;
      case 'quit':
        if (id === this.hostId && m) this.endMatch('host');
        break;
      case 'welcome': case 'lobby': case 'roster': case 'kill': case 'end': case 'left': case 'full':
        break; // mensagens que só a sala pode enviar
      default:
        // estados, disparos, mísseis, impactos: reencaminhar para os outros
        msg.from = id;
        this.broadcast(msg, id);
    }
  }

  leave(id) {
    if (!this.clients.delete(id)) return;
    if (this.hostId === id) this.hostId = this.clients.size ? this.clients.keys().next().value : null;
    const m = this.match;
    if (m) {
      m.roster = m.roster.filter((r) => r.id !== id);
      delete m.scores[id];
      if (!this.clients.size) this.match = null;
      else this.broadcast({ t: 'roster', roster: m.roster, scores: m.scores, hostId: this.hostId });
    }
    this.broadcast({ t: 'left', id });
    this.broadcast(this.lobbyState());
  }

  tick() { if (this.match && Date.now() >= this.match.endTime) this.endMatch('time'); }
}
