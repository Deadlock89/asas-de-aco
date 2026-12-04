// Idiomas: português e inglês. t('chave', {param}) devolve o texto no idioma atual.

const STR = {
  pt: {
    title: 'Asas de Aço',
    logo: 'ASAS DE AÇO',
    tagline: 'Combate aéreo arcade · vista na 3ª pessoa',
    loading: 'A gerar as ilhas…',
    pilotName: 'Nome do piloto',
    defaultName: 'Piloto',
    paint: 'Pintura do avião',
    training: 'Treino', trainingSub: 'Destrói casas, carros e bidões',
    combatAI: 'Combate contra IA', combatAISub: '1 ou 2 inimigos',
    multiOnline: 'Multijogador online', multiOnlineSub: 'Cria uma sala e envia o link a um amigo',
    multiLan: 'Multijogador na rede', multiLanSub: 'Joga com alguém na tua rede local',
    controls: 'Controlos', graphics: 'Gráficos', high: 'Alta', low: 'Baixa', language: 'Idioma',
    enemies: 'Inimigos', enemy1: '1 inimigo', enemy2: '2 inimigos',
    difficulty: 'Dificuldade', killsToWin: 'Abates para vencer', timeLimit: 'Tempo limite',
    back: 'Voltar', takeoff: 'Descolar!',
    'diff.easy': 'Fácil', 'diff.medium': 'Médio', 'diff.hard': 'Difícil',
    'skin.0': 'Cinzento Naval', 'skin.1': 'Selva', 'skin.2': 'Deserto', 'skin.3': 'Noite', 'skin.4': 'Ártico', 'skin.5': 'Fénix',
    'bot.0': 'Víbora', 'bot.1': 'Corvo', 'bot.2': 'Lobo', 'bot.3': 'Abutre',
    'target.house': 'Casa', 'target.car': 'Carro', 'target.barrel': 'Bidão', 'target.tank': 'Depósito',
    keys: [
      ['Rato', 'Apontar: o avião segue a mira'],
      ['Botão esquerdo / Espaço', 'Canhão'],
      ['Botão direito / F', 'Disparar míssil (mantém a mira no alvo para bloquear)'],
      ['W / S', 'Acelerar / travar'],
      ['Shift', 'Pós-combustão (turbo)'],
      ['A / D', 'Rodar (manual)'],
      ['Q / E', 'Leme'],
      ['Setas', 'Apontar com o teclado'],
      ['V', 'Câmara perto / longe'],
      ['Tab', 'Pontuações'],
      ['M', 'Som ligado / desligado'],
      ['Esc', 'Pausa / menu'],
    ],
    controlsHint: 'Dica: voa por baixo dos arcos de pedra e pelo desfiladeiro da ilha grande. Os mísseis podem ser evitados com curvas apertadas!',
    // multijogador
    multiplayer: 'Multijogador',
    connectingServer: 'A ligar ao servidor…',
    connectingRoom: 'A ligar à sala {code}…',
    creatingRoom: 'A criar a sala…',
    connectedWaiting: 'Ligado! À espera da sala…',
    room: 'Sala multijogador',
    roomCode: 'Sala {code}',
    lanJoinHint: 'Para alguém na tua rede se juntar, abre no browser dele: {addr}',
    lanAlt: 'Se não funcionar, experimenta: {list}',
    shareHint: 'Envia este link a um amigo para ele entrar na tua sala:',
    copy: 'Copiar link', copied: 'Copiado!',
    onlineNote: 'A sala existe enquanto esta janela estiver aberta.',
    host: 'anfitrião', you: '(tu)',
    mode: 'Modo', pvp: 'Todos contra todos', coop: 'Cooperativo contra IA', aiEnemies: 'Inimigos IA',
    leave: 'Sair', startMatch: 'Começar partida', matchRunning: 'Partida a decorrer…', waitingHost: 'À espera do anfitrião…',
    joinCode: 'Ou entra numa sala com o código:', join: 'Entrar', createRoom: 'Criar sala',
    onlineIntro: 'Cria uma sala e envia o link a um amigo. Funciona pela internet, sem VPN.',
    // pausa / resultados
    menu: 'Menu', pause: 'Pausa', netPauseHint: 'O jogo continua a correr para os outros jogadores.',
    resume: 'Continuar', quitMatch: 'Sair da partida', quitMenu: 'Sair para o menu',
    draw: 'Empate', victory: 'Vitória!', victoryOf: 'Vitória de {name}', defeat: 'Derrota',
    reasonTime: 'O tempo acabou', reasonHost: 'O anfitrião terminou a partida', reasonLimit: 'Limite de abates atingido',
    backLobby: 'Voltar à sala', exit: 'Sair', again: 'Jogar outra vez', mainMenu: 'Menu principal',
    oops: 'Ups',
    errServer: 'Não foi possível ligar ao servidor multijogador.<br>Confirma que o jogo foi aberto através do servidor (<code>npm start</code>) e que estás na mesma rede.',
    errLost: 'A ligação ao servidor foi perdida.',
    errHostLeft: 'O anfitrião fechou a sala.',
    errRoomNotFound: 'A sala {code} não existe ou já fechou.',
    errP2P: 'Não foi possível ligar ao serviço de salas online. Verifica a ligação à internet e tenta outra vez.',
    errRoomFull: 'A sala está cheia.',
    errStart: 'Erro ao iniciar o jogo: {msg}<br>O teu browser precisa de suportar WebGL2.',
    // jogo / HUD
    feedTraining: 'Treino: destrói casas, carros e bidões de petróleo!',
    feedHunt: 'Boa caça, piloto!',
    feedLeft: '{name} saiu da partida',
    feedJoined: '{name} entrou na partida',
    feedKill: '{k} abateu {v}',
    feedCrash: '{v} despenhou-se',
    soundOff: 'Som desligado', soundOn: 'Som ligado',
    killedPopup: 'ABATIDO: {name}',
    pilot: 'Piloto', team: 'Equipa', kills: 'Abates', deaths: 'Mortes', ally: 'Aliado', foe: 'Inimigo',
    hudPoints: 'PONTOS', hudTargets: 'ALVOS', hudTraining: 'TREINO', hudYou: 'TU', hudBestRival: 'MELHOR RIVAL',
    hudTeam: 'EQUIPA', hudEnemies: 'INIMIGOS',
    warnMissile: 'MÍSSIL!', warnMissileSub: 'Faz uma curva apertada',
    warnPull: 'SOBE!', warnPullSub: 'Terreno muito perto',
    warnZone: 'REGRESSA À ZONA DE COMBATE',
    warnStall: 'PERDA DE SUSTENTAÇÃO', warnStallSub: 'Baixa o nariz e acelera',
    shotDown: 'ABATIDO', respawnIn: 'De volta ao ar em {s} s',
    hudHull: 'ESTRUTURA', hudSpeed: 'VEL', hudAlt: 'ALT', hudThrottle: 'MOTOR', hudBoost: 'TURBO',
    hudMissiles: 'MÍSSEIS', hudGun: 'CANHÃO', hudOverheat: 'SOBREAQUECIDO', hudLocked: 'BLOQUEADO',
    clickToFly: 'Clica para controlar o avião',
  },
  en: {
    title: 'Steel Wings',
    logo: 'STEEL WINGS',
    tagline: 'Arcade air combat · third-person view',
    loading: 'Generating the islands…',
    pilotName: 'Pilot name',
    defaultName: 'Pilot',
    paint: 'Aircraft paint',
    training: 'Training', trainingSub: 'Destroy houses, cars and barrels',
    combatAI: 'Combat vs AI', combatAISub: '1 or 2 enemies',
    multiOnline: 'Online multiplayer', multiOnlineSub: 'Create a room and send the link to a friend',
    multiLan: 'LAN multiplayer', multiLanSub: 'Play with someone on your local network',
    controls: 'Controls', graphics: 'Graphics', high: 'High', low: 'Low', language: 'Language',
    enemies: 'Enemies', enemy1: '1 enemy', enemy2: '2 enemies',
    difficulty: 'Difficulty', killsToWin: 'Kills to win', timeLimit: 'Time limit',
    back: 'Back', takeoff: 'Take off!',
    'diff.easy': 'Easy', 'diff.medium': 'Medium', 'diff.hard': 'Hard',
    'skin.0': 'Naval Grey', 'skin.1': 'Jungle', 'skin.2': 'Desert', 'skin.3': 'Night', 'skin.4': 'Arctic', 'skin.5': 'Phoenix',
    'bot.0': 'Viper', 'bot.1': 'Raven', 'bot.2': 'Wolf', 'bot.3': 'Vulture',
    'target.house': 'House', 'target.car': 'Car', 'target.barrel': 'Barrel', 'target.tank': 'Fuel tank',
    keys: [
      ['Mouse', 'Aim: the plane follows the reticle'],
      ['Left button / Space', 'Cannon'],
      ['Right button / F', 'Fire missile (keep the reticle on the target to lock)'],
      ['W / S', 'Throttle up / down'],
      ['Shift', 'Afterburner (boost)'],
      ['A / D', 'Roll (manual)'],
      ['Q / E', 'Rudder'],
      ['Arrows', 'Aim with the keyboard'],
      ['V', 'Camera near / far'],
      ['Tab', 'Scores'],
      ['M', 'Sound on / off'],
      ['Esc', 'Pause / menu'],
    ],
    controlsHint: 'Tip: fly under the stone arches and through the canyon on the big island. Missiles can be dodged with tight turns!',
    multiplayer: 'Multiplayer',
    connectingServer: 'Connecting to the server…',
    connectingRoom: 'Connecting to room {code}…',
    creatingRoom: 'Creating the room…',
    connectedWaiting: 'Connected! Waiting for the room…',
    room: 'Multiplayer room',
    roomCode: 'Room {code}',
    lanJoinHint: 'For someone on your network to join, open this in their browser: {addr}',
    lanAlt: 'If it does not work, try: {list}',
    shareHint: 'Send this link to a friend so they can join your room:',
    copy: 'Copy link', copied: 'Copied!',
    onlineNote: 'The room exists while this window stays open.',
    host: 'host', you: '(you)',
    mode: 'Mode', pvp: 'Free for all', coop: 'Co-op vs AI', aiEnemies: 'AI enemies',
    leave: 'Leave', startMatch: 'Start match', matchRunning: 'Match in progress…', waitingHost: 'Waiting for the host…',
    joinCode: 'Or join a room with its code:', join: 'Join', createRoom: 'Create room',
    onlineIntro: 'Create a room and send the link to a friend. Works over the internet, no VPN needed.',
    menu: 'Menu', pause: 'Paused', netPauseHint: 'The game keeps running for the other players.',
    resume: 'Resume', quitMatch: 'Leave match', quitMenu: 'Quit to menu',
    draw: 'Draw', victory: 'Victory!', victoryOf: '{name} wins', defeat: 'Defeat',
    reasonTime: 'Time is up', reasonHost: 'The host ended the match', reasonLimit: 'Kill limit reached',
    backLobby: 'Back to room', exit: 'Leave', again: 'Play again', mainMenu: 'Main menu',
    oops: 'Oops',
    errServer: 'Could not connect to the multiplayer server.<br>Make sure the game was opened through the server (<code>npm start</code>) and that you are on the same network.',
    errLost: 'The connection to the server was lost.',
    errHostLeft: 'The host closed the room.',
    errRoomNotFound: 'Room {code} does not exist or has already closed.',
    errP2P: 'Could not reach the online room service. Check your internet connection and try again.',
    errRoomFull: 'The room is full.',
    errStart: 'Error starting the game: {msg}<br>Your browser needs WebGL2 support.',
    feedTraining: 'Training: destroy houses, cars and oil barrels!',
    feedHunt: 'Good hunting, pilot!',
    feedLeft: '{name} left the match',
    feedJoined: '{name} joined the match',
    feedKill: '{k} shot down {v}',
    feedCrash: '{v} crashed',
    soundOff: 'Sound off', soundOn: 'Sound on',
    killedPopup: 'SHOT DOWN: {name}',
    pilot: 'Pilot', team: 'Team', kills: 'Kills', deaths: 'Deaths', ally: 'Ally', foe: 'Enemy',
    hudPoints: 'POINTS', hudTargets: 'TARGETS', hudTraining: 'TRAINING', hudYou: 'YOU', hudBestRival: 'BEST RIVAL',
    hudTeam: 'TEAM', hudEnemies: 'ENEMIES',
    warnMissile: 'MISSILE!', warnMissileSub: 'Make a tight turn',
    warnPull: 'PULL UP!', warnPullSub: 'Terrain too close',
    warnZone: 'RETURN TO THE COMBAT ZONE',
    warnStall: 'STALL', warnStallSub: 'Lower the nose and speed up',
    shotDown: 'SHOT DOWN', respawnIn: 'Back in the air in {s} s',
    hudHull: 'HULL', hudSpeed: 'SPD', hudAlt: 'ALT', hudThrottle: 'THROTTLE', hudBoost: 'BOOST',
    hudMissiles: 'MISSILES', hudGun: 'CANNON', hudOverheat: 'OVERHEATED', hudLocked: 'LOCKED',
    clickToFly: 'Click to control the plane',
  },
};

export const LANGS = [['pt', 'PT'], ['en', 'EN']];

function detect() {
  const saved = localStorage.getItem('asas-lang');
  if (saved && STR[saved]) return saved;
  return (navigator.language || '').toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

let lang = detect();
export function getLang() { return lang; }

export function t(key, params) {
  let s = STR[lang][key] ?? STR.pt[key] ?? key;
  if (params && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m));
  return s;
}

// nome a mostrar: os bots usam o nome no idioma local
export function botName(id) {
  const i = Number(String(id).slice(1)) - 1;
  return t('bot.' + (Number.isFinite(i) && i >= 0 ? i % 4 : 0));
}
export function isBotId(id) { return /^b\d+$/.test(String(id)); }

// textos fixos do HTML (data-i18n) e do CSS
export function applyStatic() {
  document.documentElement.lang = lang;
  document.title = t('title');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.documentElement.style.setProperty('--lock-txt', JSON.stringify(t('hudLocked') + '  '));
}

export function setLang(l) {
  if (!STR[l]) return;
  lang = l;
  localStorage.setItem('asas-lang', l);
  applyStatic();
}

applyStatic();
