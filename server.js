// Asas de Aço — servidor LAN
// Serve os ficheiros do jogo e gere as partidas multijogador por WebSocket.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './public/js/netcore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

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
  const base = PUBLIC_DIR;
  let rel = url;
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
// A lógica da sala é a mesma do modo online (public/js/netcore.js); aqui só ligamos os WebSockets.
const room = new Room();
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  const id = room.join((s) => { if (ws.readyState === 1) ws.send(s); });
  if (id == null) { setTimeout(() => ws.close(), 500); return; }
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    room.receive(id, msg);
  });
  ws.on('close', () => room.leave(id));
});

setInterval(() => room.tick(), 250);
server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ✈  ASAS DE AÇO — servidor a correr\n');
  console.log(`  Neste PC:        http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  Na rede local:   http://${ip}:${PORT}`);
  console.log('\n  (Ctrl+C para parar)\n');
});
