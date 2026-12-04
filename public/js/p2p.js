// Multijogador online sem servidor próprio: WebRTC peer-to-peer com PeerJS.
// O browser de quem cria a sala é o "servidor" (corre a Room de netcore.js);
// os amigos ligam-se a ele com o código da sala. O serviço gratuito do PeerJS só
// serve para os browsers se encontrarem; o jogo em si passa diretamente entre eles.
import { Room } from './netcore.js';

const PREFIX = 'asasdeaco-v1-';
const ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679'; // sem caracteres que se confundem (0/O, 1/I/L, 2/Z, 5/S, 8/B)
const CODE_LEN = 5;

export function makeCode() {
  let s = '';
  const r = crypto.getRandomValues(new Uint32Array(CODE_LEN));
  for (let i = 0; i < CODE_LEN; i++) s += ALPHABET[r[i] % ALPHABET.length];
  return s;
}

// aceita "ab12c", "AB12C" ou um link inteiro com #sala=AB12C
export function parseCode(text) {
  const s = String(text || '').trim();
  const m = s.match(/(?:sala|room)=([A-Za-z0-9]+)/);
  const code = (m ? m[1] : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length >= 4 && code.length <= 8 ? code : null;
}

export function shareLink(code) {
  return `${location.origin}${location.pathname}#sala=${code}`;
}

let peerLib = null;
function loadPeerLib() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (!peerLib) {
    peerLib = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'lib/peerjs/peerjs.min.js';
      s.onload = () => (window.Peer ? resolve(window.Peer) : reject(new Error('peerjs')));
      s.onerror = () => { peerLib = null; reject(new Error('peerjs')); };
      document.head.appendChild(s);
    });
  }
  return peerLib;
}

function p2pError(type, msg) { const e = new Error(msg || type); e.type = type; return e; }

function openPeer(Peer, id) {
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id, { debug: 1 }) : new Peer({ debug: 1 });
    const timer = setTimeout(() => { peer.destroy(); reject(p2pError('timeout')); }, 15000);
    peer.once('open', () => { clearTimeout(timer); resolve(peer); });
    peer.once('error', (e) => { clearTimeout(timer); peer.destroy(); reject(e); });
  });
}

// mantém a ligação ao serviço de sinalização (para novos jogadores conseguirem entrar)
function keepSignaling(peer, isClosed) {
  peer.on('disconnected', () => {
    setTimeout(() => { if (!isClosed() && peer.disconnected && !peer.destroyed) { try { peer.reconnect(); } catch { /* */ } } }, 2000);
  });
}

// ------------------------------------------------------------------ anfitrião
export class HostRoom {
  constructor(peer, code) {
    this.peer = peer; this.code = code;
    this.room = new Room();
    this.conns = new Set();
    this.closed = false;
    peer.on('connection', (conn) => this.accept(conn));
    peer.on('error', (e) => console.warn('[p2p] anfitrião:', e.type || e));
    keepSignaling(peer, () => this.closed);
    this.iv = setInterval(() => this.room.tick(), 250);
  }

  static async create() {
    const Peer = await loadPeerLib();
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = makeCode();
      try {
        const peer = await openPeer(Peer, PREFIX + code);
        return new HostRoom(peer, code);
      } catch (e) {
        if (e.type !== 'unavailable-id') throw e; // código já usado: tenta outro
      }
    }
    throw p2pError('unavailable-id');
  }

  accept(conn) {
    let id = null;
    conn.on('open', () => {
      if (this.closed) { conn.close(); return; }
      this.conns.add(conn);
      id = this.room.join((s) => { if (conn.open) { try { conn.send(s); } catch { /* */ } } });
      if (id == null) setTimeout(() => conn.close(), 500);
    });
    conn.on('data', (d) => {
      if (id == null || typeof d !== 'string' || d.length > 20000) return;
      let m; try { m = JSON.parse(d); } catch { return; }
      this.room.receive(id, m);
    });
    const bye = () => { this.conns.delete(conn); if (id != null) { const i = id; id = null; this.room.leave(i); } };
    conn.on('close', bye);
    conn.on('error', bye);
  }

  // ligação "local" do próprio anfitrião à sala (sem rede)
  localTransport() {
    // as mensagens ficam guardadas até o jogo começar a ouvir (onmessage), e chegam sempre de forma assíncrona
    let handler = null;
    const pending = [];
    const flush = () => { while (handler && pending.length) handler(pending.shift()); };
    const tr = {
      onclose: null, kind: 'p2p', code: this.code,
      get onmessage() { return handler; },
      set onmessage(fn) { handler = fn; if (fn && pending.length) queueMicrotask(flush); },
    };
    const id = this.room.join((s) => { pending.push(s); if (pending.length === 1) queueMicrotask(flush); });
    tr.send = (s) => { if (this.closed) return; let m; try { m = JSON.parse(s); } catch { return; } this.room.receive(id, m); };
    tr.close = () => this.close();
    return tr;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.iv);
    for (const c of this.conns) { try { c.close(); } catch { /* */ } }
    this.conns.clear();
    try { this.peer.destroy(); } catch { /* */ }
  }
}

// ------------------------------------------------------------------ convidado
export async function joinRoom(code) {
  const Peer = await loadPeerLib();
  const peer = await openPeer(Peer, null);
  return new Promise((resolve, reject) => {
    let done = false;
    const fail = (e) => { if (done) return; done = true; clearTimeout(timer); try { peer.destroy(); } catch { /* */ } reject(e); };
    const timer = setTimeout(() => fail(p2pError('timeout')), 20000);
    peer.on('error', (e) => {
      if (!done) fail(e);
      else console.warn('[p2p] convidado:', e.type || e);
    });
    const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'raw' });
    const tr = { onmessage: null, onclose: null, kind: 'p2p', code };
    conn.on('data', (d) => { if (typeof d === 'string') tr.onmessage?.(d); });
    let closed = false;
    const lost = () => { if (closed) return; closed = true; if (done) tr.onclose?.(); else fail(p2pError('peer-unavailable')); };
    conn.on('close', lost);
    conn.on('error', lost);
    conn.on('open', () => {
      if (done) return;
      done = true; clearTimeout(timer);
      tr.send = (s) => { if (conn.open) { try { conn.send(s); } catch { /* */ } } };
      tr.close = () => { closed = true; try { conn.close(); } catch { /* */ } try { peer.destroy(); } catch { /* */ } };
      resolve(tr);
    });
  });
}
