// HUD: miras, marcadores de inimigos, radar, vida, munições, avisos e quadro de pontuação.
import { t } from './i18n.js';
const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() {
    this.root = $('hud');
    this.el = {
      nose: $('noseRing'), aim: $('aimDot'), pipper: $('pipper'), markers: $('markers'),
      hit: $('hitMarker'), score: $('score'), timer: $('timer'), feed: $('killfeed'),
      warnMain: $('warnMain'), warnSub: $('warnSub'), vignette: $('vignette'), center: $('centerMsg'),
      board: $('scoreboard'), hp: $('hpFill'), hpText: $('hpText'), speed: $('spdVal'), alt: $('altVal'),
      thr: $('thrFill'), boost: $('boostFill'), missiles: $('missileIcons'), reload: $('reloadFill'),
      heat: $('heatFill'), heatLbl: $('heatLbl'), popups: $('popups'), gforce: $('gVal'), clickFly: $('clickToFly'),
    };
    this.radar = $('radar');
    this.rctx = this.radar.getContext('2d');
    this.markerPool = new Map();
    this.hitT = 0; this.vigT = 0;
  }

  show(b) { this.root.classList.toggle('hidden', !b); }
  setClickToFly(b) { this.el.clickFly.classList.toggle('hidden', !b); }

  place(el, p) {
    if (!p) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    el.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }

  crosshairs(nose, aim, pipper) { this.place(this.el.nose, nose); this.place(this.el.aim, aim); this.place(this.el.pipper, pipper); }

  vitals(v) {
    const hp = Math.max(0, v.hp) / v.maxHp;
    this.el.hp.style.width = (hp * 100).toFixed(1) + '%';
    this.el.hp.style.background = hp > 0.5 ? '#5fe08a' : hp > 0.25 ? '#f2c94c' : '#ff5a4f';
    this.el.hpText.textContent = Math.ceil(Math.max(0, v.hp));
    this.el.speed.textContent = Math.round(v.speed * 3.6);
    this.el.alt.textContent = Math.round(v.alt);
    this.el.gforce.textContent = v.g.toFixed(1);
    this.el.thr.style.height = (v.throttle * 100) + '%';
    this.el.boost.style.width = (v.boostFuel * 100) + '%';
    this.el.boost.classList.toggle('active', v.boost);
    let icons = '';
    for (let i = 0; i < 4; i++) icons += `<span class="mi ${i < v.missiles ? 'on' : ''}"></span>`;
    if (this.el.missiles._last !== icons) { this.el.missiles.innerHTML = icons; this.el.missiles._last = icons; }
    this.el.reload.style.width = (v.missiles >= 4 ? 0 : v.reload * 100) + '%';
    this.el.heat.style.width = (v.heat * 100) + '%';
    this.el.heat.classList.toggle('over', v.overheated);
    this.el.heatLbl.textContent = t(v.overheated ? 'hudOverheat' : 'hudGun');
  }

  // lista: {id, x, y, on, ang, label, dist, cls, lockP}
  markers(list) {
    const seen = new Set();
    for (const m of list) {
      seen.add(m.id);
      let el = this.markerPool.get(m.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'marker';
        el.innerHTML = '<div class="box"></div><div class="lock"></div><div class="lbl"></div><div class="arrow"></div>';
        this.el.markers.appendChild(el);
        this.markerPool.set(m.id, el);
      }
      el.className = 'marker ' + m.cls + (m.on ? '' : ' off') + (m.lockP >= 1 ? ' locked' : m.lockP > 0 ? ' locking' : '');
      el.style.transform = `translate(${m.x}px, ${m.y}px)`;
      el.querySelector('.lbl').textContent = m.on ? `${m.label} ${m.dist < 1000 ? Math.round(m.dist) + 'm' : (m.dist / 1000).toFixed(1) + 'km'}` : '';
      el.querySelector('.arrow').style.transform = `rotate(${m.ang}rad)`;
      const lk = el.querySelector('.lock');
      lk.style.transform = `rotate(45deg) scale(${m.lockP > 0 && m.lockP < 1 ? 2.4 - m.lockP * 1.4 : 1})`;
    }
    for (const [id, el] of this.markerPool) if (!seen.has(id)) { el.remove(); this.markerPool.delete(id); }
  }

  scoreText(html) { if (this.el.score._last !== html) { this.el.score.innerHTML = html; this.el.score._last = html; } }
  timerText(t) { this.el.timer.textContent = t; }

  warn(main, sub = '') {
    this.el.warnMain.textContent = main || ''; this.el.warnSub.textContent = sub || '';
    this.el.warnMain.classList.toggle('blink', !!main);
  }
  center(text) { this.el.center.innerHTML = text || ''; this.el.center.style.display = text ? 'block' : 'none'; }

  feed(html) {
    const d = document.createElement('div');
    d.className = 'feedItem'; d.innerHTML = html;
    this.el.feed.prepend(d);
    while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
    setTimeout(() => d.classList.add('fade'), 5000);
    setTimeout(() => d.remove(), 6000);
  }

  popup(text) {
    const d = document.createElement('div');
    d.className = 'popup'; d.textContent = text;
    this.el.popups.appendChild(d);
    setTimeout(() => d.remove(), 1400);
  }

  hitMarker(kill = false) {
    this.el.hit.classList.remove('show', 'kill'); void this.el.hit.offsetWidth;
    this.el.hit.classList.add('show'); if (kill) this.el.hit.classList.add('kill');
  }
  damage() {
    this.el.vignette.classList.remove('flash'); void this.el.vignette.offsetWidth; this.el.vignette.classList.add('flash');
  }
  lowHealth(b) { this.el.vignette.classList.toggle('low', b); }

  board(show, html) {
    this.el.board.classList.toggle('hidden', !show);
    if (show && this.el.board._last !== html) { this.el.board.innerHTML = html; this.el.board._last = html; }
  }

  // radar rotativo com mapa das ilhas
  drawRadar(player, fwd, blips, map, worldHalf) {
    const c = this.rctx, W = this.radar.width, R = W / 2 - 6, range = 2600;
    c.clearRect(0, 0, W, W);
    c.save();
    c.translate(W / 2, W / 2);
    c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fillStyle = 'rgba(6,20,30,0.72)'; c.fill(); c.clip();
    const rot = -Math.PI / 2 - Math.atan2(fwd.z, fwd.x);
    const k = R / range;
    c.save();
    c.rotate(rot);
    const mapScale = map.width / (worldHalf * 2);
    c.scale(k / mapScale, k / mapScale);
    c.translate(-(player.x + worldHalf) * mapScale, -(player.z + worldHalf) * mapScale);
    c.globalAlpha = 0.85;
    c.drawImage(map, 0, 0);
    c.restore();
    // anéis
    c.strokeStyle = 'rgba(140,220,255,0.25)'; c.lineWidth = 1;
    for (const r of [R / 3, (R * 2) / 3]) { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); }
    c.beginPath(); c.moveTo(0, -R); c.lineTo(0, R); c.moveTo(-R, 0); c.lineTo(R, 0); c.stroke();
    const cs = Math.cos(rot), sn = Math.sin(rot);
    for (const b of blips) {
      const dx = b.x - player.x, dz = b.z - player.z;
      let x = (dx * cs - dz * sn) * k, y = (dx * sn + dz * cs) * k;
      const d = Math.hypot(x, y);
      if (d > R - 4) { if (b.kind === 'target') continue; x *= (R - 4) / d; y *= (R - 4) / d; }
      c.fillStyle = b.color;
      if (b.kind === 'target') { c.fillRect(x - 1.5, y - 1.5, 3, 3); continue; }
      if (b.kind === 'missile') { c.beginPath(); c.arc(x, y, 2, 0, 7); c.fill(); continue; }
      c.save(); c.translate(x, y);
      const h = Math.atan2(b.fz, b.fx);
      c.rotate(h + rot + Math.PI / 2);
      c.beginPath(); c.moveTo(0, -6); c.lineTo(4.5, 5); c.lineTo(-4.5, 5); c.closePath(); c.fill();
      c.restore();
    }
    // jogador
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(0, -7); c.lineTo(5, 6); c.lineTo(0, 3); c.lineTo(-5, 6); c.closePath(); c.fill();
    c.restore();
    c.strokeStyle = 'rgba(140,220,255,0.6)'; c.lineWidth = 2;
    c.beginPath(); c.arc(W / 2, W / 2, R, 0, Math.PI * 2); c.stroke();
  }
}
