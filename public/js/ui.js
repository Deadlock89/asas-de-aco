// Menus: principal, combate contra IA, multijogador (sala LAN), controlos, pausa e resultados.
import { SKINS } from './plane.js';
import { DIFFICULTY } from './ai.js';
import { teamKills } from './session.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function seg(name, options, value, disabled = false) {
  return `<div class="seg" data-name="${name}">${options.map(([v, l]) =>
    `<button class="${String(v) === String(value) ? 'sel' : ''}" data-v="${v}" ${disabled ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
}

export class UI {
  constructor(game) {
    this.game = game;
    this.root = $('menu');
    this.prefs = Object.assign({ name: 'Piloto', skin: 0, quality: 'high', combat: { bots: 1, difficulty: 'medium', killLimit: 10, timeLimit: 5 } },
      JSON.parse(localStorage.getItem('asas-prefs') || '{}'));
    this.lanInfo = null;
    fetch('/info').then((r) => r.json()).then((j) => { this.lanInfo = j; if (this.screen === 'lobby') this.renderLobby(); }).catch(() => {});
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
        <div class="logo"><span class="wing">✈</span> ASAS DE AÇO</div>
        <div class="tag">Combate aéreo arcade · vista na 3ª pessoa</div>
        <label class="field">Nome do piloto<input id="pname" maxlength="16" value="${esc(p.name)}"></label>
        <div class="field">Pintura do avião
          <div class="skinpick"><button id="skPrev">◀</button><span id="skName">${SKINS[p.skin].name}</span><button id="skNext">▶</button></div>
        </div>
        <div class="buttons">
          <button class="big" id="bTrain">Treino<small>Destrói casas, carros e bidões</small></button>
          <button class="big" id="bCombat">Combate contra IA<small>1 ou 2 inimigos</small></button>
          <button class="big" id="bMulti">Multijogador na rede<small>Joga com alguém na tua rede local</small></button>
        </div>
        <div class="row">
          <button id="bCtrl">Controlos</button>
          <div class="field inline">Gráficos ${seg('quality', [['high', 'Alta'], ['low', 'Baixa']], p.quality)}</div>
        </div>
      </div>`;
    const name = $('pname');
    name.addEventListener('input', () => { p.name = name.value.trim() || 'Piloto'; this.save(); });
    const setSkin = (d) => { this.click(); p.skin = (p.skin + d + SKINS.length) % SKINS.length; $('skName').textContent = SKINS[p.skin].name; this.save(); this.game.setShowcaseSkin(p.skin); };
    $('skPrev').onclick = () => setSkin(-1);
    $('skNext').onclick = () => setSkin(1);
    $('bTrain').onclick = () => { this.click(); this.game.startLocal('training', {}); };
    $('bCombat').onclick = () => { this.click(); this.combat(); };
    $('bMulti').onclick = () => { this.click(); this.game.connectNet(); };
    $('bCtrl').onclick = () => { this.click(); this.controls(); };
    this.bindSegs((n, v) => { if (n === 'quality') { p.quality = v; this.save(); this.game.setQuality(v); } });
  }

  combat() {
    this.screen = 'combat';
    const c = this.prefs.combat;
    this.root.innerHTML = `
      <div class="panel">
        <h2>Combate contra IA</h2>
        <div class="field">Inimigos ${seg('bots', [[1, '1 inimigo'], [2, '2 inimigos']], c.bots)}</div>
        <div class="field">Dificuldade ${seg('difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.label]), c.difficulty)}</div>
        <div class="field">Abates para vencer ${seg('killLimit', [[5, '5'], [10, '10'], [15, '15'], [20, '20']], c.killLimit)}</div>
        <div class="field">Tempo limite ${seg('timeLimit', [[3, '3 min'], [5, '5 min'], [10, '10 min'], [15, '15 min']], c.timeLimit)}</div>
        <div class="row"><button id="bBack">Voltar</button><button class="primary" id="bGo">Descolar!</button></div>
      </div>`;
    this.bindSegs((n, v) => { c[n] = n === 'difficulty' ? v : Number(v); this.save(); });
    $('bBack').onclick = () => { this.click(); this.main(); };
    $('bGo').onclick = () => { this.click(); this.game.startLocal('combat', { ...c }); };
  }

  controls() {
    this.screen = 'controls';
    this.root.innerHTML = `
      <div class="panel">
        <h2>Controlos</h2>
        <table class="keys">
          <tr><td>Rato</td><td>Apontar: o avião segue a mira</td></tr>
          <tr><td>Botão esquerdo / Espaço</td><td>Canhão</td></tr>
          <tr><td>Botão direito / F</td><td>Disparar míssil (mantém a mira no alvo para bloquear)</td></tr>
          <tr><td>W / S</td><td>Acelerar / travar</td></tr>
          <tr><td>Shift</td><td>Pós-combustão (turbo)</td></tr>
          <tr><td>A / D</td><td>Rodar (manual)</td></tr>
          <tr><td>Q / E</td><td>Leme</td></tr>
          <tr><td>Setas</td><td>Apontar com o teclado</td></tr>
          <tr><td>V</td><td>Câmara perto / longe</td></tr>
          <tr><td>Tab</td><td>Pontuações</td></tr>
          <tr><td>M</td><td>Som ligado / desligado</td></tr>
          <tr><td>Esc</td><td>Pausa / menu</td></tr>
        </table>
        <p class="hint">Dica: voa por baixo dos arcos de pedra e pelo desfiladeiro da ilha grande. Os mísseis podem ser evitados com curvas apertadas!</p>
        <div class="row"><button id="bBack">Voltar</button></div>
      </div>`;
    $('bBack').onclick = () => { this.click(); this.main(); };
  }

  // ------------------------------------------------------------- multijogador
  connecting(text = 'A ligar ao servidor…') {
    this.screen = 'connecting'; this.show(true);
    this.root.innerHTML = `<div class="panel"><h2>Multijogador</h2><p>${text}</p><div class="row"><button id="bBack">Voltar</button></div></div>`;
    $('bBack').onclick = () => { this.click(); this.game.leaveNet(); this.main(); };
  }

  lobby(state) { this.lobbyState = state; if (this.screen === 'lobby' || this.screen === 'connecting') this.renderLobby(); }

  renderLobby() {
    const st = this.lobbyState; if (!st) return;
    this.screen = 'lobby'; this.show(true);
    const net = this.game.session;
    const host = net && net.isHost;
    const s = st.settings;
    const ips = this.lanInfo?.ips || [];
    const port = this.lanInfo?.port || location.port || 80;
    let addr = `<code>${ips.length ? `http://${ips[0]}:${port}` : location.origin}</code>`;
    if (ips.length > 1) addr += `<br><small>Se não funcionar, experimenta: ${ips.slice(1).map((ip) => `http://${ip}:${port}`).join(' · ')}</small>`;
    this.root.innerHTML = `
      <div class="panel lobby">
        <h2>Sala multijogador</h2>
        <p class="hint">Para alguém na tua rede se juntar, abre no browser dele: ${addr}</p>
        <div class="players">${st.players.map((p) => `
          <div class="pl ${p.id === net?.id ? 'me' : ''}"><span class="sw" style="background:#${SKINS[p.skin].camo[0].toString(16).padStart(6, '0')}"></span>
          ${esc(p.name)} ${p.id === st.hostId ? '<span class="crown">anfitrião</span>' : ''}${p.id === net?.id ? ' <em>(tu)</em>' : ''}</div>`).join('')}
        </div>
        <div class="field">Modo ${seg('mode', [['pvp', 'Todos contra todos'], ['coop', 'Cooperativo contra IA']], s.mode, !host)}</div>
        ${s.mode === 'coop' ? `<div class="field">Inimigos IA ${seg('bots', [[1, '1'], [2, '2']], s.bots, !host)}</div>
        <div class="field">Dificuldade ${seg('difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.label]), s.difficulty, !host)}</div>` : ''}
        <div class="field">Abates para vencer ${seg('killLimit', [[5, '5'], [10, '10'], [15, '15'], [20, '20']], s.killLimit, !host)}</div>
        <div class="field">Tempo limite ${seg('timeLimit', [[3, '3 min'], [5, '5 min'], [10, '10 min'], [15, '15 min']], s.timeLimit, !host)}</div>
        <div class="row">
          <button id="bLeave">Sair</button>
          ${st.inMatch ? '<span class="wait">Partida a decorrer…</span>' : host ? '<button class="primary" id="bStart">Começar partida</button>' : '<span class="wait">À espera do anfitrião…</span>'}
        </div>
      </div>`;
    this.bindSegs((n, v) => {
      const ns = { ...s, [n]: ['mode', 'difficulty'].includes(n) ? v : Number(v) };
      net.send({ t: 'settings', settings: ns });
    });
    $('bLeave').onclick = () => { this.click(); this.game.leaveNet(); this.main(); };
    const bs = $('bStart'); if (bs) bs.onclick = () => { this.click(); net.send({ t: 'start' }); };
  }

  // ------------------------------------------------------------- pausa e resultados
  pause(isNet) {
    this.screen = 'pause'; this.show(true);
    this.root.innerHTML = `
      <div class="panel small">
        <h2>${isNet ? 'Menu' : 'Pausa'}</h2>
        ${isNet ? '<p class="hint">O jogo continua a correr para os outros jogadores.</p>' : ''}
        <div class="buttons">
          <button class="big" id="bResume">Continuar</button>
          <button class="big" id="bQuit">${isNet ? 'Sair da partida' : 'Sair para o menu'}</button>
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
      if (winners.length > 1) { title = 'Empate'; cls = 'draw'; }
      else if (String(winners[0]?.[0]) === String(me)) { title = 'Vitória!'; cls = 'win'; }
      else { title = `Vitória de ${esc(winners[0]?.[1].name || '?')}`; cls = 'lose'; }
    } else {
      const a = teamKills(scores, 'A'), b = teamKills(scores, 'B');
      if (a > b) { title = 'Vitória!'; cls = 'win'; } else if (b > a) { title = 'Derrota'; cls = 'lose'; } else { title = 'Empate'; cls = 'draw'; }
    }
    const reason = m.reason === 'time' ? 'O tempo acabou' : m.reason === 'host' ? 'O anfitrião terminou a partida' : 'Limite de abates atingido';
    this.root.innerHTML = `
      <div class="panel">
        <h1 class="result ${cls}">${title}</h1>
        <p class="hint">${reason}</p>
        ${g.scoreTableHTML(scores, mode)}
        <div class="row">
          ${g.session?.isNet ? '<button class="primary" id="bLobby">Voltar à sala</button><button id="bMenu">Sair</button>'
            : '<button class="primary" id="bAgain">Jogar outra vez</button><button id="bMenu">Menu principal</button>'}
        </div>
      </div>`;
    const ba = $('bAgain'); if (ba) ba.onclick = () => { this.click(); g.startLocal(match.mode === 'training' ? 'training' : 'combat', match.config); };
    const bl = $('bLobby'); if (bl) bl.onclick = () => { this.click(); g.backToLobby(); };
    $('bMenu').onclick = () => { this.click(); g.quitToMenu(); };
  }

  error(text) {
    this.screen = 'error'; this.show(true);
    this.root.innerHTML = `<div class="panel small"><h2>Ups</h2><p>${text}</p><div class="row"><button id="bBack">Voltar</button></div></div>`;
    $('bBack').onclick = () => { this.click(); this.main(); };
  }
}
