// Menus: principal, combate contra IA, multijogador (online e LAN), controlos, pausa e resultados.
import { SKINS } from './plane.js';
import { DIFFICULTY } from './ai.js';
import { teamKills } from './session.js';
import { t, LANGS, getLang, setLang, botName, isBotId } from './i18n.js';
import { parseCode, shareLink } from './p2p.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function seg(name, options, value, disabled = false) {
  return `<div class="seg" data-name="${name}">${options.map(([v, l]) =>
    `<button class="${String(v) === String(value) ? 'sel' : ''}" data-v="${v}" ${disabled ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
}
const diffOptions = () => Object.keys(DIFFICULTY).map((k) => [k, t('diff.' + k)]);
const killOptions = [[5, '5'], [10, '10'], [15, '15'], [20, '20']];
const timeOptions = [[3, '3 min'], [5, '5 min'], [10, '10 min'], [15, '15 min']];

export class UI {
  constructor(game) {
    this.game = game;
    this.root = $('menu');
    this.prefs = Object.assign({ name: t('defaultName'), skin: 0, quality: 'high', combat: { bots: 1, difficulty: 'medium', killLimit: 10, timeLimit: 5 } },
      JSON.parse(localStorage.getItem('asas-prefs') || '{}'));
    // servidor LAN (npm start) disponível? Num site estático (GitHub Pages) isto falha e o botão LAN fica escondido.
    this.lanInfo = null;
    fetch('info', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j || !Array.isArray(j.ips)) return;
      this.lanInfo = j;
      const b = $('bLan'); if (b) b.classList.remove('hidden');
      if (this.screen === 'lobby') this.renderLobby();
    }).catch(() => {});
  }
  save() { localStorage.setItem('asas-prefs', JSON.stringify(this.prefs)); }
  show(b) { this.root.classList.toggle('hidden', !b); }
  click() { this.game.audio.init(); this.game.audio.click(); }

  bindSegs(onChange) {
    this.root.querySelectorAll('.seg').forEach((s) => {
      s.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        this.click();
        s.querySelectorAll('button').forEach((x) => x.classList.remove('sel'));
        b.classList.add('sel');
        onChange(s.dataset.name, b.dataset.v);
      }));
    });
  }

  // ------------------------------------------------------------- principal
  main() {
    this.screen = 'main'; this.show(true);
    const p = this.prefs;
    this.root.innerHTML = `
      <div class="panel main">
        <div class="logo"><span class="wing">✈</span> ${t('logo')}</div>
        <div class="tag">${t('tagline')}</div>
        <label class="field">${t('pilotName')}<input id="pname" maxlength="16" value="${esc(p.name)}"></label>
        <div class="field">${t('paint')}
          <div class="skinpick"><button id="skPrev">◀</button><span id="skName">${t('skin.' + p.skin)}</span><button id="skNext">▶</button></div>
        </div>
        <div class="buttons">
          <button class="big" id="bTrain">${t('training')}<small>${t('trainingSub')}</small></button>
          <button class="big" id="bCombat">${t('combatAI')}<small>${t('combatAISub')}</small></button>
          <button class="big" id="bOnline">${t('multiOnline')}<small>${t('multiOnlineSub')}</small></button>
          <button class="big ${this.lanInfo ? '' : 'hidden'}" id="bLan">${t('multiLan')}<small>${t('multiLanSub')}</small></button>
        </div>
        <div class="row">
          <button id="bCtrl">${t('controls')}</button>
          <div class="field inline">${t('graphics')} ${seg('quality', [['high', t('high')], ['low', t('low')]], p.quality)}</div>
          <div class="field inline">${t('language')} ${seg('lang', LANGS, getLang())}</div>
        </div>
      </div>`;
    const name = $('pname');
    name.addEventListener('input', () => { p.name = name.value.trim() || t('defaultName'); this.save(); });
    const setSkin = (d) => { this.click(); p.skin = (p.skin + d + SKINS.length) % SKINS.length; $('skName').textContent = t('skin.' + p.skin); this.save(); this.game.setShowcaseSkin(p.skin); };
    $('skPrev').onclick = () => setSkin(-1);
    $('skNext').onclick = () => setSkin(1);
    $('bTrain').onclick = () => { this.click(); this.game.startLocal('training', {}); };
    $('bCombat').onclick = () => { this.click(); this.combat(); };
    $('bOnline').onclick = () => { this.click(); this.online(); };
    $('bLan').onclick = () => { this.click(); this.game.connectLan(); };
    $('bCtrl').onclick = () => { this.click(); this.controls(); };
    this.bindSegs((n, v) => {
      if (n === 'quality') { p.quality = v; this.save(); this.game.setQuality(v); }
      if (n === 'lang') { setLang(v); this.main(); }
    });
  }

  combat() {
    this.screen = 'combat';
    const c = this.prefs.combat;
    this.root.innerHTML = `
      <div class="panel">
        <h2>${t('combatAI')}</h2>
        <div class="field">${t('enemies')} ${seg('bots', [[1, t('enemy1')], [2, t('enemy2')]], c.bots)}</div>
        <div class="field">${t('difficulty')} ${seg('difficulty', diffOptions(), c.difficulty)}</div>
        <div class="field">${t('killsToWin')} ${seg('killLimit', killOptions, c.killLimit)}</div>
        <div class="field">${t('timeLimit')} ${seg('timeLimit', timeOptions, c.timeLimit)}</div>
        <div class="row"><button id="bBack">${t('back')}</button><button class="primary" id="bGo">${t('takeoff')}</button></div>
      </div>`;
    this.bindSegs((n, v) => { c[n] = n === 'difficulty' ? v : Number(v); this.save(); });
    $('bBack').onclick = () => { this.click(); this.main(); };
    $('bGo').onclick = () => { this.click(); this.game.startLocal('combat', { ...c }); };
  }

  controls() {
    this.screen = 'controls';
    this.root.innerHTML = `
      <div class="panel">
        <h2>${t('controls')}</h2>
        <table class="keys">
          ${t('keys').map(([k, d]) => `<tr><td>${k}</td><td>${d}</td></tr>`).join('')}
        </table>
        <p class="hint">${t('controlsHint')}</p>
        <div class="row"><button id="bBack">${t('back')}</button></div>
      </div>`;
    $('bBack').onclick = () => { this.click(); this.main(); };
  }

  // ------------------------------------------------------------- multijogador
  online(prefill = '') {
    this.screen = 'online'; this.show(true);
    this.root.innerHTML = `
      <div class="panel">
        <h2>${t('multiOnline')}</h2>
        <p class="hint">${t('onlineIntro')}</p>
        <div class="buttons"><button class="big primary" id="bCreate">${t('createRoom')}</button></div>
        <label class="field">${t('joinCode')}
          <div class="joinrow"><input id="roomCode" maxlength="80" placeholder="ABC12" value="${esc(prefill)}" autocomplete="off" spellcheck="false"><button id="bJoin">${t('join')}</button></div>
        </label>
        <div class="row"><button id="bBack">${t('back')}</button></div>
      </div>`;
    const input = $('roomCode');
    const go = () => {
      const code = parseCode(input.value);
      if (!code) { input.classList.add('bad'); input.focus(); return; }
      this.click(); this.game.joinOnline(code);
    };
    input.addEventListener('input', () => input.classList.remove('bad'));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    $('bJoin').onclick = go;
    $('bCreate').onclick = () => { this.click(); this.game.hostOnline(); };
    $('bBack').onclick = () => { this.click(); this.main(); };
  }

  connecting(text = t('connectingServer')) {
    this.screen = 'connecting'; this.show(true);
    this.root.innerHTML = `<div class="panel"><h2>${t('multiplayer')}</h2><p>${text}</p><div class="row"><button id="bBack">${t('back')}</button></div></div>`;
    $('bBack').onclick = () => { this.click(); this.game.leaveNet(); this.main(); };
  }

  lobby(state) { this.lobbyState = state; if (this.screen === 'lobby' || this.screen === 'connecting') this.renderLobby(); }

  joinInfoHTML(net) {
    if (net?.kind === 'p2p' && net.code) {
      const link = shareLink(net.code);
      return `<div class="share">
          <p class="hint">${t('shareHint')}</p>
          <div class="joinrow"><input id="shareLink" readonly value="${esc(link)}"><button id="bCopy">${t('copy')}</button></div>
          <p class="hint small">${t('roomCode', { code: `<b class="code">${net.code}</b>` })} · ${t('onlineNote')}</p>
        </div>`;
    }
    const ips = this.lanInfo?.ips || [];
    const port = this.lanInfo?.port || location.port || 80;
    let addr = `<code>${ips.length ? `http://${ips[0]}:${port}` : location.origin}</code>`;
    if (ips.length > 1) addr += `<br><small>${t('lanAlt', { list: ips.slice(1).map((ip) => `http://${ip}:${port}`).join(' · ') })}</small>`;
    return `<p class="hint">${t('lanJoinHint', { addr })}</p>`;
  }

  renderLobby() {
    const st = this.lobbyState; if (!st) return;
    this.screen = 'lobby'; this.show(true);
    const net = this.game.session;
    const host = net && net.isHost;
    const s = st.settings;
    this.root.innerHTML = `
      <div class="panel lobby">
        <h2>${t('room')}</h2>
        ${this.joinInfoHTML(net)}
        <div class="players">${st.players.map((p) => `
          <div class="pl ${p.id === net?.id ? 'me' : ''}"><span class="sw" style="background:#${SKINS[p.skin].camo[0].toString(16).padStart(6, '0')}"></span>
          ${esc(p.name)} ${p.id === st.hostId ? `<span class="crown">${t('host')}</span>` : ''}${p.id === net?.id ? ` <em>${t('you')}</em>` : ''}</div>`).join('')}
        </div>
        <div class="field">${t('mode')} ${seg('mode', [['pvp', t('pvp')], ['coop', t('coop')]], s.mode, !host)}</div>
        ${s.mode === 'coop' ? `<div class="field">${t('aiEnemies')} ${seg('bots', [[1, '1'], [2, '2']], s.bots, !host)}</div>
        <div class="field">${t('difficulty')} ${seg('difficulty', diffOptions(), s.difficulty, !host)}</div>` : ''}
        <div class="field">${t('killsToWin')} ${seg('killLimit', killOptions, s.killLimit, !host)}</div>
        <div class="field">${t('timeLimit')} ${seg('timeLimit', timeOptions, s.timeLimit, !host)}</div>
        <div class="row">
          <button id="bLeave">${t('leave')}</button>
          ${st.inMatch ? `<span class="wait">${t('matchRunning')}</span>` : host ? `<button class="primary" id="bStart">${t('startMatch')}</button>` : `<span class="wait">${t('waitingHost')}</span>`}
        </div>
      </div>`;
    this.bindSegs((n, v) => {
      const ns = { ...s, [n]: ['mode', 'difficulty'].includes(n) ? v : Number(v) };
      net.send({ t: 'settings', settings: ns });
    });
    $('bLeave').onclick = () => { this.click(); this.game.leaveNet(); this.main(); };
    const bs = $('bStart'); if (bs) bs.onclick = () => { this.click(); net.send({ t: 'start' }); };
    const bc = $('bCopy');
    if (bc) {
      bc.onclick = () => {
        this.click();
        const inp = $('shareLink');
        const ok = () => { bc.textContent = t('copied'); setTimeout(() => { if (bc.isConnected) bc.textContent = t('copy'); }, 1600); };
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(inp.value).then(ok, () => { inp.select(); document.execCommand('copy'); ok(); });
        else { inp.select(); document.execCommand('copy'); ok(); }
      };
      $('shareLink').onclick = (e) => e.target.select();
    }
  }

  // ------------------------------------------------------------- pausa e resultados
  pause(isNet) {
    this.screen = 'pause'; this.show(true);
    this.root.innerHTML = `
      <div class="panel small">
        <h2>${isNet ? t('menu') : t('pause')}</h2>
        ${isNet ? `<p class="hint">${t('netPauseHint')}</p>` : ''}
        <div class="buttons">
          <button class="big" id="bResume">${t('resume')}</button>
          <button class="big" id="bQuit">${isNet ? t('quitMatch') : t('quitMenu')}</button>
        </div>
      </div>`;
    $('bResume').onclick = () => { this.click(); this.game.resume(); };
    $('bQuit').onclick = () => { this.click(); this.game.quitToMenu(); };
  }

  results(match, m) {
    this.screen = 'results'; this.show(true);
    const g = this.game;
    const scores = m.scores || {};
    const me = g.myId;
    const mode = match.mode;
    let title, cls;
    if (mode === 'pvp') {
      const arr = Object.entries(scores).sort((a, b) => b[1].kills - a[1].kills);
      const top = arr[0]?.[1].kills ?? 0;
      const winners = arr.filter(([, s]) => s.kills === top);
      if (winners.length > 1) { title = t('draw'); cls = 'draw'; }
      else if (String(winners[0]?.[0]) === String(me)) { title = t('victory'); cls = 'win'; }
      else {
        const [wid, ws] = winners[0] || [];
        title = t('victoryOf', { name: esc(isBotId(wid) ? botName(wid) : ws?.name || '?') }); cls = 'lose';
      }
    } else {
      const a = teamKills(scores, 'A'), b = teamKills(scores, 'B');
      if (a > b) { title = t('victory'); cls = 'win'; } else if (b > a) { title = t('defeat'); cls = 'lose'; } else { title = t('draw'); cls = 'draw'; }
    }
    const reason = m.reason === 'time' ? t('reasonTime') : m.reason === 'host' ? t('reasonHost') : t('reasonLimit');
    this.root.innerHTML = `
      <div class="panel">
        <h1 class="result ${cls}">${title}</h1>
        <p class="hint">${reason}</p>
        ${g.scoreTableHTML(scores, mode)}
        <div class="row">
          ${g.session?.isNet ? `<button class="primary" id="bLobby">${t('backLobby')}</button><button id="bMenu">${t('exit')}</button>`
            : `<button class="primary" id="bAgain">${t('again')}</button><button id="bMenu">${t('mainMenu')}</button>`}
        </div>
      </div>`;
    const ba = $('bAgain'); if (ba) ba.onclick = () => { this.click(); g.startLocal(match.mode === 'training' ? 'training' : 'combat', match.config); };
    const bl = $('bLobby'); if (bl) bl.onclick = () => { this.click(); g.backToLobby(); };
    $('bMenu').onclick = () => { this.click(); g.quitToMenu(); };
  }

  error(text) {
    this.screen = 'error'; this.show(true);
    this.root.innerHTML = `<div class="panel small"><h2>${t('oops')}</h2><p>${text}</p><div class="row"><button id="bBack">${t('back')}</button></div></div>`;
    $('bBack').onclick = () => { this.click(); this.main(); };
  }
}
