// Asas de Aço — servidor LAN
// Serve os ficheiros do jogo e gere as partidas multijogador por WebSocket.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const THREE_DIR = path.join(__dirname, 'node_modules', 'three');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  // a rede doméstica típica primeiro; adaptadores virtuais (VirtualBox, WSL, Hyper-V) no fim
  const rank = (ip) => (/^192\.168\.(56|99)\./.test(ip) ? 3 : ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); res.end(); return; }
  if (url === '/info') {
    res.writeHead(200, { 'Content-Type': MIME['.json'] });
    res.end(JSON.stringify({ ips: lanAddresses(), port: PORT }));
    return;
  }
  let base = PUBLIC_DIR;
  let rel = url;
  if (url.startsWith('/lib/three/')) { base = THREE_DIR; rel = url.slice('/lib/three'.length); }
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------------------------------------------------------------- multijogador
const wss = new WebSocketServer({ server });
const clients = new Map(); // id -> { ws, name, skin }
let nextId = 1;
let hostId = null;
let settings = { mode: 'pvp', bots: 1, difficulty: 'medium', killLimit: 10, timeLimit: 5 };
let match = null;
const BOT_NAMES = ['Víbora', 'Corvo', 'Lobo', 'Abutre'];

function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function broadcast(msg, exceptId = null) {
  const data = JSON.stringify(msg);
  for (const [id, c] of clients) if (id !== exceptId && c.ws.readyState === 1) c.ws.send(data);
}
function lobbyState() {
  return {
    t: 'lobby',
    hostId,
    settings,
    inMatch: !!match,
    players: [...clients.entries()].map(([id, c]) => ({ id, name: c.name, skin: c.skin })),
  };
}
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
function teamFor(id) { return match.config.mode === 'coop' ? 'A' : 'P' + id; }

function rosterEntry(id) {
  const c = clients.get(id);
  return { id, name: c.name, skin: c.skin, team: teamFor(id), bot: false };
}

function matchPayload() {
  return {
    t: 'start',
    config: match.config,
    roster: match.roster,
    scores: match.scores,
    timeLeft: Math.max(0, (match.endTime - Date.now()) / 1000),
    destroyed: [...match.destroyed.entries()].filter(([, t]) => Date.now() - t < 75000).map(([i, t]) => [i, (Date.now() - t) / 1000]),
    hostId,
  };
}

function startMatch() {
  const config = { ...settings };
  match = { config, roster: [], scores: {}, destroyed: new Map(), endTime: Date.now() + config.timeLimit * 60000 };
  for (const id of clients.keys()) {
    const r = rosterEntry(id);
    match.roster.push(r);
    match.scores[id] = { name: r.name, team: r.team, kills: 0, deaths: 0 };
  }
  if (config.mode === 'coop') {
    for (let i = 0; i < config.bots; i++) {
      const id = 'b' + (i + 1);
      const r = { id, name: BOT_NAMES[i], skin: 3, team: 'B', bot: true };
      match.roster.push(r);
      match.scores[id] = { name: r.name, team: 'B', kills: 0, deaths: 0 };
    }
  }
  broadcast(matchPayload());
}

function teamKills(team) {
  let k = 0;
  for (const s of Object.values(match.scores)) if (s.team === team) k += s.kills;
  return k;
}

function endMatch(reason) {
  if (!match) return;
  broadcast({ t: 'end', reason, scores: match.scores, config: match.config });
  match = null;
  broadcast(lobbyState());
}

function onDied(victim, killer) {
  if (!match) return;
  const v = match.scores[victim];
  if (v) v.deaths++;
  const k = killer != null ? match.scores[killer] : null;
  if (k && killer !== victim && (!v || k.team !== v.team)) k.kills++;
  broadcast({ t: 'kill', victim, killer, scores: match.scores });
  const lim = match.config.killLimit;
  if (match.config.mode === 'coop') {
    if (teamKills('A') >= lim || teamKills('B') >= lim) endMatch('limit');
  } else if (k && k.kills >= lim) endMatch('limit');
}

wss.on('connection', (ws) => {
  const id = nextId++;
  clients.set(id, { ws, name: 'Piloto ' + id, skin: 0 });
  if (hostId == null) hostId = id;
  send(ws, { t: 'welcome', id });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const c = clients.get(id);
    if (!c || typeof msg !== 'object' || !msg) return;
    switch (msg.t) {
      case 'hello':
        c.name = String(msg.name || c.name).slice(0, 16) || c.name;
        c.skin = clampInt(msg.skin, 0, 5, 0);
        broadcast(lobbyState());
        if (match && !match.roster.find((r) => r.id === id)) {
          const r = rosterEntry(id);
          match.roster.push(r);
          match.scores[id] = { name: r.name, team: r.team, kills: 0, deaths: 0 };
          broadcast({ t: 'roster', roster: match.roster, scores: match.scores, hostId }, id);
          send(ws, matchPayload());
        }
        break;
      case 'settings':
        if (id === hostId && !match) { settings = sanitizeSettings(msg.settings || {}); broadcast(lobbyState()); }
        break;
      case 'start':
        if (id === hostId && !match) startMatch();
        break;
      case 'died':
        onDied(msg.victim, msg.killer);
        break;
      case 'td':
        if (match) match.destroyed.set(msg.i, Date.now());
        msg.from = id; broadcast(msg, id);
        break;
      case 'quit':
        if (id === hostId && match) endMatch('host');
        break;
      default:
        // estados, disparos, mísseis, impactos: reencaminhar para os outros
        msg.from = id;
        broadcast(msg, id);
    }
  });

  ws.on('close', () => {
    clients.delete(id);
    if (hostId === id) hostId = clients.size ? clients.keys().next().value : null;
    if (match) {
      match.roster = match.roster.filter((r) => r.id !== id);
      delete match.scores[id];
      if (!clients.size) match = null;
      else broadcast({ t: 'roster', roster: match.roster, scores: match.scores, hostId });
    }
    broadcast({ t: 'left', id });
    broadcast(lobbyState());
  });

  broadcast(lobbyState());
});

setInterval(() => { if (match && Date.now() >= match.endTime) endMatch('time'); }, 250);

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ✈  ASAS DE AÇO — servidor a correr\n');
  console.log(`  Neste PC:        http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  Na rede local:   http://${ip}:${PORT}`);
  console.log('\n  (Ctrl+C para parar)\n');
});
