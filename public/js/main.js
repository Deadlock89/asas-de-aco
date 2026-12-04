// Asas de Aço — ciclo principal do jogo.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { World, WORLD } from './world.js';
import { Targets } from './targets.js';
import { buildPlane, setFlame, setPlaneEnvironment } from './plane.js';
import { getEnvMap } from './shaderlib.js';
import { FlightModel } from './flight.js';
import { Effects } from './effects.js';
import { Weapons, GUN, MISSILE } from './weapons.js';
import { BotBrain, DIFFICULTY } from './ai.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { UI } from './ui.js';
import { LocalSession, NetSession, lanTransport, teamKills } from './session.js';
import { t as tr, botName, isBotId } from './i18n.js';
import { HostRoom, joinRoom, parseCode } from './p2p.js';

const RESPAWN_DELAY = 4;
const INVULN = 3;
const BOT_SKINS = [3, 2, 1, 5];
const FWD = new THREE.Vector3(0, 0, -1);
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = (x) => Math.round(x * 100) / 100;
const errCode = (e) => (e ? `<br><small>(${esc(e.type || e.message || e)})</small>` : '');
const r4 = (x) => Math.round(x * 10000) / 10000;

class Entity {
  constructor(game, r, owned) {
    this.game = game;
    this.id = r.id; this.name = r.bot || isBotId(r.id) ? botName(r.id) : r.name; this.team = r.team; this.skin = r.skin; this.isBot = !!r.bot;
    this.isEntity = true; this.owned = owned; this.isPlayer = false;
    this.model = buildPlane(r.skin);
    this.model.group.visible = false;
    game.scene.add(this.model.group);
    this.pos = this.model.group.position;
    this.quat = this.model.group.quaternion;
    this.vel = new THREE.Vector3();
    this.flight = owned ? new FlightModel() : null;
    this.maxHp = 100; this.hp = 100; this.alive = false;
    this.respawnAt = 0; this.invuln = 0;
    this.missiles = MISSILE.max; this.missileReload = 0; this.missileCd = 0;
    this.gunHeat = 0; this.overheated = false; this.gunAcc = 1; this.gunSide = 0;
    this.firing = false; this.wantFire = false; this.wantMissile = false;
    this.lockTarget = null; this.lockTime = 0;
    this.lastAttacker = null; this.lastAttackT = -99;
    this.throttle = 0.6; this.boost = false; this.speed = 0; this.g = 1;
    this.prevFwd = new THREE.Vector3(0, 0, -1);
    this.net = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 0, t: 0, firing: false };
    this.trailL = game.effects.ribbon(34, 0.12, 0xffffff, 0.4);
    this.trailR = game.effects.ribbon(34, 0.12, 0xffffff, 0.4);
    this.outside = 0;
  }
  dispose() {
    this.game.scene.remove(this.model.group);
    this.game.effects.removeRibbon(this.trailL);
    this.game.effects.removeRibbon(this.trailR);
  }
}

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 1, 70000);
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    setPlaneEnvironment(getEnvMap(r));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.45, 0.95);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.world = new World(this.scene);
    this.targets = new Targets(this.scene, this.world);
    this.effects = new Effects(this.scene);
    this.audio = new GameAudio();
    this.weapons = new Weapons(this.scene, this.effects, this.world, this.targets, this.audio);
    this.input = new Input(this.canvas);
    this.hud = new HUD();
    this.map = this.world.makeMapCanvas(512);

    this.entities = [];
    this.player = null; this.session = null; this.match = null; this.myId = 'me';
    this.state = 'menu'; this.paused = false;
    this.aimQuat = new THREE.Quaternion();
    this.camDist = 30; this.camFar = false; this.fov = 65; this.shake = 0;
    this.orbit = 0; this.netAcc = 0; this.time = 0;
    this.deathCam = null; this.silentTargets = false;
    this.hitSoundT = 0;

    this.targets.onDestroyed = (t, by, fromNet) => this.onTargetDestroyed(t, by, fromNet);
    this.input.onLockChange = (locked) => this.onLockChange(locked);
    this.weaponCtx = {
      entities: this.entities,
      onEntityHit: (e, dmg, by, p, kind) => this.entityHit(e, dmg, by, kind),
      onTargetHit: (t, dmg, by) => this.targets.damage(t, dmg, by),
      onMissileDetonate: (m) => this.session?.send({ t: 'mx', id: m.id, p: [r2(m.pos.x), r2(m.pos.y), r2(m.pos.z)] }),
    };

    this.ui = new UI(this);
    this.setQuality(this.ui.prefs.quality);
    addEventListener('resize', () => this.resize());
    this.resize();
    this.enterMenu();
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
    document.getElementById('loading')?.remove();
    // link de convite (…#sala=CODIGO): entra logo na sala do amigo
    const code = parseCode((location.hash.match(/(?:sala|room)=[A-Za-z0-9]+/) || [''])[0]);
    if (code) {
      history.replaceState(null, '', location.pathname + location.search);
      this.joinOnline(code);
    }
  }

  // ------------------------------------------------------------------ geral
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updatePointScale();
  }
  updatePointScale() {
    const pr = this.renderer.getPixelRatio();
    this.effects.setScale((innerHeight * pr) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)));
  }
  setQuality(q) {
    const high = q !== 'low';
    this.renderer.setPixelRatio(high ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, 1) * 0.85);
    this.bloom.enabled = high;
    this.world.sun.castShadow = high;
    this.resize();
  }

  byId(id) { return this.entities.find((e) => e.id === id); }
  enemiesOf(e) {
    if (this.match?.ended) return [];
    return this.entities.filter((o) => o !== e && o.alive && o.team !== e.team && o.team !== 'S');
  }

  addEntity(r) {
    const owned = r.id === this.myId || (r.bot && this.session?.isHost);
    const e = new Entity(this, r, owned);
    if (r.bot) {
      const d = DIFFICULTY[this.match?.config?.difficulty] || DIFFICULTY.medium;
      e.maxHp = d.hp; e.hp = d.hp;
      if (owned) e.brain = new BotBrain(e, this.match.config.difficulty, this.world);
    }
    if (r.id === this.myId) { e.isPlayer = true; this.player = e; }
    this.entities.push(e);
    if (owned) {
      if (r.bot) { e.respawnAt = performance.now() / 1000 + 1.5; } else this.spawnEntity(e);
    }
    return e;
  }

  removeEntity(e) {
    e.dispose();
    const i = this.entities.indexOf(e);
    if (i >= 0) this.entities.splice(i, 1);
    if (this.player === e) this.player = null;
  }

  clearEntities() {
    for (const e of [...this.entities]) this.removeEntity(e);
    this.weapons.clear();
    this.showcase = null;
  }

  spawnPoint(e) {
    const m = this.match;
    if (!m || m.mode === 'training') {
      return { pos: new THREE.Vector3(1750 + (Math.random() - 0.5) * 200, 380, -350), dir: new THREE.Vector3(0.05, 0, -1) };
    }
    const roster = m.roster;
    let ang, idx = 0;
    if (m.mode === 'pvp') {
      const humans = roster.filter((r) => !r.bot);
      idx = Math.max(0, humans.findIndex((r) => r.id === e.id));
      ang = 0.6 + (idx * Math.PI * 2) / Math.max(2, humans.length);
    } else {
      const team = roster.filter((r) => r.team === e.team);
      idx = Math.max(0, team.findIndex((r) => r.id === e.id));
      ang = e.team === 'A' ? 0.6 : 0.6 + Math.PI;
    }
    const R = 2700;
    const base = new THREE.Vector3(Math.cos(ang) * R, 650, Math.sin(ang) * R);
    const dir = new THREE.Vector3(-base.x, 0, -base.z).normalize();
    const side = new THREE.Vector3().crossVectors(dir, UP).normalize();
    const off = (idx % 2 === 0 ? 1 : -1) * Math.ceil(idx / 2) * 160 + (Math.random() - 0.5) * 120;
    base.addScaledVector(side, off);
    base.y += (Math.random() - 0.5) * 100;
    return { pos: base, dir };
  }

  spawnEntity(e) {
    const { pos, dir } = this.spawnPoint(e);
    e.flight.reset(pos, dir);
    e.pos.copy(pos); e.quat.copy(e.flight.quat);
    e.hp = e.maxHp; e.alive = true; e.invuln = INVULN;
    e.missiles = MISSILE.max; e.missileReload = 0; e.gunHeat = 0; e.overheated = false;
    e.lastAttacker = null; e.outside = 0; e.lockTarget = null; e.lockTime = 0;
    e.model.group.visible = true;
    e.prevFwd.copy(dir);
    e.trailL.clear(); e.trailR.clear();
    if (e.isPlayer) {
      _m.lookAt(_v.set(0, 0, 0), dir, UP);
      this.aimQuat.setFromRotationMatrix(_m);
      this.deathCam = null;
    }
  }

  // ------------------------------------------------------------------ menus / partidas
  enterMenu() {
    this.state = 'menu'; this.paused = false;
    this.clearEntities();
    this.match = null; this.player = null;
    this.targets.resetAll();
    this.hud.show(false); this.hud.board(false);
    this.input.enabled = false; this.input.exitLock();
    this.makeShowcase();
    this.ui.main();
  }

  makeShowcase(prev) {
    const e = new Entity(this, { id: 'show', name: '', team: 'S', skin: this.ui.prefs.skin }, true);
    e.brain = new BotBrain(e, 'medium', this.world);
    if (prev) {
      e.flight.pos.copy(prev.flight.pos); e.flight.quat.copy(prev.flight.quat); e.flight.speed = prev.flight.speed;
      e.flight.aimDir.copy(prev.flight.aimDir); e.brain.wander.copy(prev.brain.wander); e.brain.wanderT = prev.brain.wanderT;
    } else e.flight.reset(new THREE.Vector3(-900, 320, 1700), new THREE.Vector3(0.3, 0, -1));
    e.pos.copy(e.flight.pos); e.quat.copy(e.flight.quat);
    e.alive = true; e.model.group.visible = true;
    e.missiles = 4;
    this.entities.push(e);
    this.showcase = e;
  }

  setShowcaseSkin() {
    const prev = this.showcase;
    if (!prev) return;
    this.removeEntity(prev);
    this.makeShowcase(prev);
  }

  startLocal(mode, config) {
    this.audio.init();
    this.session?.close();
    this.session = new LocalSession(this);
    this.myId = 'me';
    this.clearEntities();
    this.targets.resetAll();
    const p = this.ui.prefs;
    const roster = [{ id: 'me', name: p.name, skin: p.skin, team: 'A' }];
    if (mode === 'combat') {
      for (let i = 0; i < config.bots; i++) roster.push({ id: 'b' + (i + 1), name: botName('b' + (i + 1)), skin: BOT_SKINS[i], team: 'B', bot: true });
    }
    const scores = {};
    for (const r of roster) scores[r.id] = { name: r.name, team: r.team, kills: 0, deaths: 0 };
    this.match = {
      mode, config, roster, scores,
      endTime: mode === 'combat' ? performance.now() + config.timeLimit * 60000 : 0,
      points: 0, destroyed: 0,
    };
    this.beginMatch();
  }

  beginMatch() {
    this.state = 'playing'; this.paused = false;
    this.ui.show(false);
    this.hud.show(true);
    this.input.enabled = true;
    for (const r of this.match.roster) this.addEntity(r);
    this.input.requestLock();
    this.hud.feed(tr(this.match.mode === 'training' ? 'feedTraining' : 'feedHunt'));
  }

  // multijogador na rede local (servidor Node: npm start)
  connectLan() {
    this.openNet(tr('connectingServer'), lanTransport, () => tr('errServer'));
  }

  // multijogador online: este browser cria a sala e serve de anfitrião
  hostOnline() {
    this.openNet(tr('creatingRoom'), async () => (await HostRoom.create()).localTransport(), (e) => tr('errP2P') + errCode(e), true);
  }

  // multijogador online: entrar na sala de um amigo
  joinOnline(code) {
    this.openNet(tr('connectingRoom', { code }), () => joinRoom(code),
      (e) => (e?.type === 'peer-unavailable' ? tr('errRoomNotFound', { code }) : tr('errP2P') + errCode(e)));
  }

  async openNet(waitText, getLink, errText, ownsRoom = false) {
    this.audio.init();
    this.leaveNet();
    const attempt = this.netAttempt;
    this.ui.connecting(waitText);
    let link;
    try { link = await getLink(); } catch (e) {
      console.warn('[rede]', e);
      if (attempt === this.netAttempt) this.ui.error(errText(e));
      return;
    }
    if (attempt !== this.netAttempt) { link.close(); return; } // o jogador desistiu entretanto
    const s = this.session = new NetSession(this);
    try { await s.start(link, this.ui.prefs.name, this.ui.prefs.skin, ownsRoom); } catch (e) {
      if (this.session === s) { this.session = null; this.ui.error(e?.type === 'full' ? tr('errRoomFull') : errText(e)); }
      return;
    }
    if (this.session !== s) return;
    this.myId = s.id;
    if (s.lobby) this.ui.lobby(s.lobby); else this.ui.connecting(tr('connectedWaiting'));
  }

  leaveNet() {
    this.netAttempt = (this.netAttempt || 0) + 1;
    this.session?.close();
    this.session = null;
  }

  onLobby(m) {
    this.ui.lobby(m);
  }

  onDisconnected(s) {
    if (s && this.session !== s) return;
    this.session = null;
    const msg = s?.kind === 'p2p' && !s.ownsRoom ? tr('errHostLeft') : tr('errLost');
    if (this.state === 'playing' || this.state === 'results' || this.state === 'lobby') { this.enterMenu(); this.ui.error(msg); }
    else if (this.ui.screen === 'lobby' || this.ui.screen === 'connecting') this.ui.error(msg);
  }

  startNetMatch(m) {
    this.clearEntities();
    this.targets.resetAll();
    this.myId = this.session.id;
    this.match = {
      mode: m.config.mode, config: m.config, roster: m.roster, scores: m.scores,
      endTime: performance.now() + m.timeLeft * 1000, points: 0, destroyed: 0, net: true,
    };
    this.silentTargets = true;
    for (const [i, ago] of m.destroyed || []) this.targets.destroyByIndex(i, null, ago);
    this.silentTargets = false;
    this.beginMatch();
  }

  onRoster(m) {
    if (!this.match) return;
    this.match.roster = m.roster; this.match.scores = m.scores;
    for (const r of m.roster) if (!this.byId(r.id)) this.addEntity(r);
    for (const e of [...this.entities]) if (!m.roster.find((r) => r.id === e.id)) this.removeEntity(e);
    // o anfitrião saiu: passo a controlar os bots
    if (this.session?.isHost) {
      for (const e of this.entities) {
        if (e.isBot && !e.owned) {
          e.owned = true;
          e.flight = new FlightModel();
          e.flight.pos.copy(e.pos); e.flight.quat.copy(e.quat); e.flight.speed = Math.max(150, e.net.s || 180);
          e.flight.aimDir.copy(FWD).applyQuaternion(e.quat);
          e.brain = new BotBrain(e, this.match.config.difficulty, this.world);
          if (!e.alive) e.respawnAt = performance.now() / 1000 + 2;
        }
      }
    }
  }

  onLeft(id) {
    const e = this.byId(id);
    if (e && !e.isBot) { this.hud.feed(tr('feedLeft', { name: esc(e.name) })); this.removeEntity(e); }
  }

  endMatch(m) {
    if (!this.match) return;
    this.match.ended = true;
    this.match.scores = m.scores || this.match.scores;
    this.state = 'results';
    this.paused = false;
    this.input.exitLock();
    this.input.enabled = false;
    this.hud.show(false); this.hud.board(false);
    // o avião do jogador passa a voar sozinho como cenário de fundo
    if (this.player && this.player.owned) {
      if (!this.player.alive) this.spawnEntity(this.player);
      this.player.brain = new BotBrain(this.player, 'medium', this.world);
    }
    this.ui.results(this.match, m);
  }

  backToLobby() {
    this.clearEntities();
    this.match = null; this.player = null;
    this.targets.resetAll();
    this.state = 'lobby';
    this.makeShowcase();
    if (this.session?.lobby) this.ui.lobby(this.session.lobby);
    this.ui.screen = 'lobby';
    this.ui.renderLobby();
  }

  quitToMenu() {
    this.leaveNet();
    this.enterMenu();
  }

  onLockChange(locked) {
    if (this.state !== 'playing') return;
    if (!locked) {
      if (!this.session?.isNet) this.paused = true;
      this.ui.pause(!!this.session?.isNet);
    } else {
      this.ui.show(false);
      this.paused = false;
    }
  }

  resume() {
    this.ui.show(false);
    this.paused = false;
    this.input.requestLock();
  }

  // ------------------------------------------------------------------ combate
  entityHit(e, dmg, by, kind) {
    const att = this.byId(by);
    if (att && att.team === e.team) return;
    if (by === this.myId) {
      this.hud.hitMarker();
      if (this.hitSoundT <= 0) { this.audio.hit(); this.hitSoundT = 0.06; }
    }
    if (e.owned) this.applyDamage(e, dmg, by);
    else this.session?.send({ t: 'hit', target: e.id, dmg, by });
  }

  applyDamage(e, dmg, by) {
    if (!e.alive || e.invuln > 0 || this.match?.ended) return;
    e.hp -= dmg;
    e.lastAttacker = by; e.lastAttackT = performance.now() / 1000;
    if (e.isPlayer) { this.hud.damage(); this.audio.hurt(); this.shake = Math.min(1.2, this.shake + (dmg > 20 ? 0.9 : 0.25)); }
    if (e.hp <= 0) this.killEntity(e, by);
  }

  killEntity(e, killerId = null) {
    if (!e.alive) return;
    const now = performance.now() / 1000;
    e.alive = false; e.hp = 0;
    this.explodePlane(e);
    e.respawnAt = now + RESPAWN_DELAY;
    if (killerId == null && e.lastAttacker != null && now - e.lastAttackT < 10) killerId = e.lastAttacker;
    if (e.isPlayer) this.deathCam = { pos: e.pos.clone(), vel: e.vel.clone(), t: 0 };
    if (e.team !== 'S') this.session?.reportDeath(e.id, killerId);
  }

  explodePlane(e) {
    const g = this.world.groundHeight(e.pos.x, e.pos.z);
    const kind = e.pos.y < 8 && g <= 0 ? 'water' : e.pos.y - g < 12 ? 'ground' : 'air';
    this.effects.explosion(e.pos, 2.0, kind);
    const skinCol = e.model.bodyMat ? 0x3a3f45 : 0x333333;
    for (let i = 0; i < 8; i++) {
      const d = this.effects.addDebris(e.pos, 1 + Math.random() * 2.2, 40 + Math.random() * 50, true, skinCol);
      d.vel.addScaledVector(e.vel, 0.45);
    }
    this.audio.explosion(this.audio.distTo(e.pos), true);
    if (e.isPlayer) this.shake = 1.5;
    e.model.group.visible = false;
    e.trailL.clear(); e.trailR.clear();
    if (kind === 'ground') this.effects.addEmitter(_v.set(e.pos.x, Math.max(g, 0), e.pos.z), 14, 1.4, true);
  }

  onKill(m) {
    if (!this.match) return;
    if (m.scores) this.match.scores = m.scores;
    const v = this.byId(m.victim), k = m.killer != null ? this.byId(m.killer) : null;
    if (v && !v.owned && v.alive) { v.alive = false; this.explodePlane(v); }
    const vn = v ? esc(v.name) : '?';
    const cls = (e) => (e && this.player && e.team === this.player.team ? 'ally' : 'enemy');
    if (k && k !== v) this.hud.feed(tr('feedKill', { k: `<b class="${cls(k)}">${esc(k.name)}</b>`, v: `<b class="${cls(v)}">${vn}</b>` }));
    else this.hud.feed(tr('feedCrash', { v: `<b class="${cls(v)}">${vn}</b>` }));
    if (m.killer === this.myId && m.victim !== this.myId) {
      this.audio.kill(); this.hud.hitMarker(true); this.hud.popup(tr('killedPopup', { name: v ? v.name : '' }));
    }
  }

  onTargetDestroyed(t, by, fromNet) {
    const sizes = { barrel: 1.0, car: 0.9, house: 1.5, tank: 2.6 };
    const s = sizes[t.type];
    if (!this.silentTargets) {
      this.effects.explosion(_v.copy(t.pos).add(_v2.set(0, t.radius * 0.5, 0)), s, 'ground');
      this.audio.explosion(this.audio.distTo(t.pos), t.type === 'tank');
    }
    if (t.type !== 'barrel') this.effects.addEmitter(_v.copy(t.pos).add(_v2.set(0, t.radius * 0.3, 0)), t.type === 'tank' ? 40 : 25, t.type === 'tank' ? 2.4 : t.type === 'house' ? 1.4 : 0.8, true);
    if (fromNet) return;
    this.session?.reportTarget(t.idx);
    if (t.def.explosive) {
      const pos = t.pos.clone();
      setTimeout(() => this.targets.areaDamage(pos, t.def.explosive, t.type === 'tank' ? 80 : 40, by), 110 + Math.random() * 160);
    }
    if (by === this.myId && this.match) {
      this.match.points += t.def.points; this.match.destroyed++;
      this.hud.popup(`+${t.def.points}  ${tr('target.' + t.type)}`);
    }
  }

  targetRef(t) { return t ? (t.isEntity ? { e: t.id } : { g: t.idx }) : null; }
  resolveRef(r) { return !r ? null : r.e != null ? this.byId(r.e) : this.targets.list[r.g] || null; }

  shoot(e, visual) {
    const side = (e.gunSide ^= 1);
    const local = side ? e.model.gunL : e.model.gunR;
    const origin = _v.copy(local).applyQuaternion(e.quat).add(e.pos);
    const fwd = _v2.copy(FWD).applyQuaternion(e.quat);
    const conv = _v3.copy(e.pos).addScaledVector(fwd, 700).sub(origin).normalize();
    this.weapons.fireGun(e, origin, conv, e.vel, visual);
    this.effects.fire.spawn(origin.x + fwd.x * 1.5, origin.y + fwd.y * 1.5, origin.z + fwd.z * 1.5, e.vel.x, e.vel.y, e.vel.z, 0.05, 2.2, 1.2, 1, 0.8, 0.4, 1, 0, 0);
    if (e.isPlayer) this.audio.gun(0);
    else if (side) this.audio.gun(this.audio.distTo(e.pos));
  }

  updateGuns(e, dt, firing, visual = false) {
    if (e.overheated && e.gunHeat < 0.3) e.overheated = false;
    const can = firing && !e.overheated && e.alive;
    e.firing = can;
    if (can) {
      e.gunAcc += dt * GUN.rate;
      while (e.gunAcc >= 1) {
        e.gunAcc -= 1;
        this.shoot(e, visual);
        if (!visual) {
          e.gunHeat += GUN.heatPerShot;
          if (e.gunHeat >= 1) { e.gunHeat = 1; e.overheated = true; break; }
        }
      }
      if (!visual) e.gunHeat = Math.max(0, e.gunHeat - GUN.cool * 0.25 * dt);
    } else {
      e.gunAcc = 1;
      e.gunHeat = Math.max(0, e.gunHeat - GUN.cool * dt);
    }
  }

  updateLock(e, dt) {
    const fwd = _v.copy(FWD).applyQuaternion(e.quat);
    let cand = null, best = -1;
    for (const o of this.enemiesOf(e)) {
      _v2.subVectors(o.pos, e.pos);
      const dist = _v2.length();
      if (dist > MISSILE.lockRange || dist < 150) continue;
      const c = fwd.dot(_v2) / dist;
      if (c > MISSILE.lockCone && c > best) { best = c; cand = o; }
    }
    if (!cand) cand = this.targets.findInCone(e.pos, fwd, 0.955, 2300);
    if (cand !== e.lockTarget) { e.lockTarget = cand; e.lockTime = 0; }
    else if (cand) e.lockTime += dt;
  }

  fireMissile(e, target) {
    if (e.missiles <= 0 || e.missileCd > 0 || !e.alive) return;
    const idx = MISSILE.max - e.missiles;
    const pos = e.model.missiles[idx].position.clone().applyQuaternion(e.quat).add(e.pos);
    const dir = _v.copy(FWD).applyQuaternion(e.quat);
    const m = this.weapons.launchMissile({ owner: e, pos, dir, speed: e.speed, target, visual: false });
    e.missiles--; e.missileCd = 0.5;
    this.session?.send({
      t: 'm', id: m.id, o: e.id, tg: this.targetRef(target),
      p: [r2(pos.x), r2(pos.y), r2(pos.z)], d: [r4(dir.x), r4(dir.y), r4(dir.z)], s: Math.round(e.speed),
    });
  }

  // ------------------------------------------------------------------ rede
  onNetMessage(m) {
    if (!this.match) return;
    switch (m.t) {
      case 's': this.remoteState(m.from, m); break;
      case 'bs': for (const b of m.b || []) this.remoteState(b.id, b); break;
      case 'hit': { const e = this.byId(m.target); if (e && e.owned) this.applyDamage(e, m.dmg, m.by); break; }
      case 'm': {
        const owner = this.byId(m.o) || { id: m.o, team: '?' };
        if (owner.owned) break;
        this.weapons.launchMissile({
          id: m.id, owner, pos: new THREE.Vector3().fromArray(m.p), dir: new THREE.Vector3().fromArray(m.d),
          speed: m.s, target: this.resolveRef(m.tg), visual: true,
        });
        break;
      }
      case 'mx': {
        const mm = this.weapons.missiles.find((x) => x.id === m.id);
        if (mm) { mm.pos.fromArray(m.p); this.weapons.detonate(mm, this.weaponCtx); }
        break;
      }
      case 'td': this.targets.destroyByIndex(m.i, m.from); break;
    }
  }

  remoteState(id, s) {
    const e = this.byId(id);
    if (!e || e.owned) return;
    e.net.p.fromArray(s.p); e.net.q.fromArray(s.q); e.net.s = s.s; e.net.t = performance.now() / 1000;
    e.net.firing = !!s.f; e.throttle = s.th; e.boost = !!s.b; e.hp = s.hp; e.missiles = s.mi ?? 4;
    if (s.a && !e.alive) {
      e.alive = true; e.pos.copy(e.net.p); e.quat.copy(e.net.q); e.model.group.visible = true;
      e.trailL.clear(); e.trailR.clear(); e.prevFwd.copy(FWD).applyQuaternion(e.quat);
    } else if (!s.a && e.alive) { e.alive = false; this.explodePlane(e); }
  }

  stateOf(e) {
    return {
      p: [r2(e.pos.x), r2(e.pos.y), r2(e.pos.z)], q: [r4(e.quat.x), r4(e.quat.y), r4(e.quat.z), r4(e.quat.w)],
      s: Math.round(e.speed), th: r2(e.throttle), b: e.boost ? 1 : 0, f: e.firing ? 1 : 0,
      hp: Math.round(e.hp), a: e.alive ? 1 : 0, mi: e.missiles,
    };
  }

  sendNet(dt) {
    const s = this.session;
    if (!s?.isNet || !this.match || this.match.ended) return;
    this.netAcc += dt;
    if (this.netAcc < 0.05) return;
    this.netAcc = 0;
    if (this.player) s.send({ t: 's', ...this.stateOf(this.player) });
    const bots = this.entities.filter((e) => e.isBot && e.owned);
    if (bots.length) s.send({ t: 'bs', b: bots.map((e) => ({ id: e.id, ...this.stateOf(e) })) });
  }

  // ------------------------------------------------------------------ ciclo
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    this.hitSoundT -= dt;
    const sim = !(this.paused && this.state === 'playing');
    if (sim) this.simulate(dt);
    this.updateCamera(dt);
    this.world.update(dt, this.camera, this.player?.alive ? this.player.pos : this.showcase?.pos || this.camera.position);
    if (sim) this.effects.update(dt, this.world);
    this.audio.setListener(this.camera.position);
    this.updateHUD(dt);
    this.composer.render();
    this.input.endFrame();
  }

  handlePlayerInput(dt) {
    const p = this.player, inp = this.input, f = p.flight;
    let { dx, dy } = inp.consumeMouse();
    dx += ((inp.down('ArrowRight') ? 1 : 0) - (inp.down('ArrowLeft') ? 1 : 0)) * 700 * dt;
    dy += ((inp.down('ArrowDown') ? 1 : 0) - (inp.down('ArrowUp') ? 1 : 0)) * 700 * dt;
    const sens = 0.0021;
    this.aimQuat.multiply(_q.setFromAxisAngle(UP, -dx * sens));
    this.aimQuat.multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), -dy * sens));
    this.aimQuat.normalize();
    // nivela a câmara com o horizonte
    const af = _v2.copy(FWD).applyQuaternion(this.aimQuat);
    if (Math.abs(af.y) < 0.95) {
      _m.lookAt(_v.set(0, 0, 0), af, UP);
      _q.setFromRotationMatrix(_m);
      this.aimQuat.slerp(_q, 1 - Math.exp(-dt * 2.2));
    }
    if (p.alive) {
      f.aimDir.copy(FWD).applyQuaternion(this.aimQuat);
      if (inp.down('KeyW')) f.throttle = Math.min(1, f.throttle + dt * 0.7);
      if (inp.down('KeyS')) f.throttle = Math.max(0, f.throttle - dt * 0.7);
      f.boost = (inp.down('ShiftLeft') || inp.down('ShiftRight')) && f.boostFuel > 0.02;
      f.rollInput = (inp.down('KeyD') ? 1 : 0) - (inp.down('KeyA') ? 1 : 0);
      f.yawInput = ((inp.down('KeyE') ? 1 : 0) - (inp.down('KeyQ') ? 1 : 0)) * 0.9;
      if (inp.rmbPressed || inp.wasPressed('KeyF')) this.fireMissile(p, p.lockTime >= MISSILE.lockTime ? p.lockTarget : null);
    }
    if (inp.wasPressed('KeyV')) { this.camFar = !this.camFar; }
    if (inp.wasPressed('KeyM')) { this.audio.setMuted(!this.audio.muted); this.hud.feed(tr(this.audio.muted ? 'soundOff' : 'soundOn')); }
  }

  simulate(dt) {
    const now = performance.now() / 1000;
    const playing = this.state === 'playing';
    if (playing && this.player && this.input.locked) this.handlePlayerInput(dt);
    else this.input.consumeMouse();

    for (const e of this.entities) {
      if (!e.alive) {
        if (e.owned && e.respawnAt && now >= e.respawnAt && this.match && !this.match.ended && e.team !== 'S') this.spawnEntity(e);
        continue;
      }
      if (e.owned) {
        if (e.brain) {
          const enemies = this.enemiesOf(e);
          e.brain.update(dt, enemies, this.weapons.missiles);
        }
        const f = e.flight;
        f.update(dt);
        e.pos.copy(f.pos); e.quat.copy(f.quat);
        e.vel.copy(FWD).applyQuaternion(e.quat).multiplyScalar(f.speed);
        e.speed = f.speed; e.throttle = f.throttle; e.boost = f.boost;
        e.invuln = Math.max(0, e.invuln - dt);
        e.missileCd -= dt;
        if (e.missiles < MISSILE.max) { e.missileReload += dt / MISSILE.reload; if (e.missileReload >= 1) { e.missileReload = 0; e.missiles++; } }
        // colisões
        const hit = this.world.collide(e.pos, 3.5);
        if (hit) {
          if (e.team === 'S') { e.flight.pos.y += 200; e.pos.copy(e.flight.pos); }
          else { this.killEntity(e, null); continue; }
        }
        // limites do mapa
        const rxz = Math.hypot(e.pos.x, e.pos.z);
        if (rxz > WORLD.playRadius) e.outside += dt; else e.outside = 0;
        if (e.team !== 'S' && (rxz > WORLD.killRadius || e.outside > 8) && this.match && !this.match.ended) { this.killEntity(e, null); continue; }
        // armas
        const active = playing && this.match && !this.match.ended && e.team !== 'S';
        if (e.isPlayer) {
          const firing = active && this.input.locked && (this.input.lmb || this.input.down('Space'));
          this.updateGuns(e, dt, firing);
          if (active) this.updateLock(e, dt); else e.lockTarget = null;
        } else if (e.brain) {
          this.updateGuns(e, dt, active && e.wantFire);
          if (active && e.wantMissile) this.fireMissile(e, e.lockTarget);
        }
      } else {
        // entidade remota: previsão + suavização
        if (e.net.t > 0) {
          const age = Math.min(now - e.net.t, 0.4);
          _v.copy(FWD).applyQuaternion(e.net.q);
          _v2.copy(e.net.p).addScaledVector(_v, e.net.s * age);
          if (e.pos.distanceTo(_v2) > 150) e.pos.copy(_v2); else e.pos.lerp(_v2, 1 - Math.exp(-dt * 12));
          e.quat.slerp(e.net.q, 1 - Math.exp(-dt * 12));
          e.vel.copy(_v).multiplyScalar(e.net.s);
          e.speed = e.net.s;
        }
        if (playing) this.updateGuns(e, dt, e.net.firing, true);
      }
      this.updatePlaneVisuals(e, dt);
    }

    this.weapons.update(dt, this.weaponCtx);
    this.targets.update();
    this.session?.tick?.();
    this.sendNet(dt);
  }

  updatePlaneVisuals(e, dt) {
    const m = e.model;
    setFlame(m, e.throttle, e.boost, this.time + (typeof e.id === 'number' ? e.id : 3));
    for (let i = 0; i < 4; i++) m.missiles[i].visible = i >= MISSILE.max - e.missiles;
    if (e.isPlayer) m.group.visible = e.invuln <= 0 || Math.floor(this.time * 12) % 2 === 0;
    // força G aproximada a partir da rotação
    const fwd = _v.copy(FWD).applyQuaternion(e.quat);
    const ang = fwd.angleTo(e.prevFwd);
    e.prevFwd.copy(fwd);
    const g = 1 + (ang / Math.max(dt, 0.001)) * e.speed / 9.81;
    e.g += (g - e.g) * Math.min(1, dt * 6);
    const inten = THREE.MathUtils.clamp((e.g - 3) / 4, 0, 1) + (e.boost ? 0.0 : 0);
    const up = _v3.set(0, 1, 0).applyQuaternion(e.quat);
    e.trailL.push(_v2.copy(m.wingtipL).applyQuaternion(e.quat).add(e.pos), up, inten, dt);
    e.trailR.push(_v2.copy(m.wingtipR).applyQuaternion(e.quat).add(e.pos), up, inten, dt);
    const ex = _v2.copy(m.exhaust).applyQuaternion(e.quat).add(e.pos);
    const hp = e.hp / e.maxHp;
    if (hp < 0.55) this.effects.trailPuff(ex, e.vel, dt, 'smoke', 1.4 - hp);
    if (hp < 0.28) this.effects.trailPuff(ex, e.vel, dt, 'fire', 1);
    if (e.boost) this.effects.trailPuff(_v2.copy(m.exhaust).add(_v3.set(0, 0, 2.5)).applyQuaternion(e.quat).add(e.pos), _v3.copy(e.vel).multiplyScalar(0.0), dt, 'boost');
  }

  updateCamera(dt) {
    const cam = this.camera;
    const p = this.player;
    let targetFov = 65;
    if (this.state === 'playing' && p) {
      if (p.alive) {
        const dist = this.camFar ? 50 : 27;
        this.camDist += (dist - this.camDist) * Math.min(1, dt * 4);
        const fwd = _v.copy(FWD).applyQuaternion(this.aimQuat);
        const up = _v2.set(0, 1, 0).applyQuaternion(this.aimQuat);
        cam.position.copy(p.pos).addScaledVector(fwd, -this.camDist).addScaledVector(up, this.camDist * 0.2);
        cam.quaternion.copy(this.aimQuat);
        if (p.boost) targetFov = 74;
      } else if (this.deathCam) {
        const d = this.deathCam;
        d.t += dt;
        const a = d.t * 0.35 + Math.atan2(-d.vel.z, -d.vel.x);
        cam.position.set(d.pos.x + Math.cos(a) * 110, d.pos.y + 45, d.pos.z + Math.sin(a) * 110);
        const gh = Math.max(this.world.groundHeight(cam.position.x, cam.position.z), 0) + 25;
        if (cam.position.y < gh) cam.position.y = gh;
        cam.lookAt(d.pos);
      }
    } else {
      // órbita cinematográfica (menu, sala, resultados)
      const focus = this.player?.alive ? this.player : this.showcase;
      if (focus) {
        this.orbit += dt * 0.12;
        const fwd = _v.copy(FWD).applyQuaternion(focus.quat);
        const yaw = Math.atan2(fwd.x, fwd.z);
        const a = yaw + Math.PI * 0.75 + Math.sin(this.orbit) * 0.9;
        cam.position.set(focus.pos.x + Math.sin(a) * 34, focus.pos.y + 7 + Math.sin(this.orbit * 0.7) * 4, focus.pos.z + Math.cos(a) * 34);
        cam.lookAt(_v2.copy(focus.pos).addScaledVector(fwd, 6));
      }
    }
    // tremor
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.2);
      const s = this.shake * this.shake * 1.2;
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s; cam.position.z += (Math.random() - 0.5) * s;
    }
    const gh = Math.max(this.world.groundHeight(cam.position.x, cam.position.z), 0) + 3;
    if (cam.position.y < gh) cam.position.y = gh;
    if (Math.abs(this.fov - targetFov) > 0.05) {
      this.fov += (targetFov - this.fov) * Math.min(1, dt * 3);
      cam.fov = this.fov; cam.updateProjectionMatrix(); this.updatePointScale();
    }
  }

  project(p, out = {}) {
    _v.copy(p).project(this.camera);
    const behind = _v.z > 1;
    out.x = (_v.x * 0.5 + 0.5) * innerWidth;
    out.y = (-_v.y * 0.5 + 0.5) * innerHeight;
    out.behind = behind;
    return out;
  }

  scoreTableHTML(scores, mode) {
    const rows = Object.entries(scores).sort((a, b) => b[1].kills - a[1].kills || a[1].deaths - b[1].deaths);
    const teamName = (t) => (mode === 'pvp' ? '' : tr(t === 'A' ? 'ally' : 'foe'));
    return `<table class="scores"><tr><th>${tr('pilot')}</th>${mode === 'pvp' ? '' : `<th>${tr('team')}</th>`}<th>${tr('kills')}</th><th>${tr('deaths')}</th></tr>
      ${rows.map(([id, s]) => `<tr class="${String(id) === String(this.myId) ? 'me' : ''} ${s.team === 'B' ? 'tb' : 'ta'}"><td>${esc(isBotId(id) ? botName(id) : s.name)}</td>${mode === 'pvp' ? '' : `<td>${teamName(s.team)}</td>`}<td>${s.kills}</td><td>${s.deaths}</td></tr>`).join('')}
      </table>`;
  }

  updateHUD(dt) {
    const p = this.player;
    const playing = this.state === 'playing' && p && this.match;
    this.audio.engine(p?.throttle ?? 0, p?.speed ?? 0, p?.boost, !!(playing && p.alive && !this.paused));
    if (!playing) { this.audio.update(dt, 'none', false); return; }
    const m = this.match;
    this.hud.setClickToFly(!this.input.locked && !this.paused && this.ui.screen !== 'pause');

    // miras
    const fwd = _v3.copy(FWD).applyQuaternion(p.quat);
    let nose = null, aim = null, pip = null;
    if (p.alive) {
      nose = this.project(_v2.copy(p.pos).addScaledVector(fwd, 700), {});
      if (nose.behind) nose = null;
      aim = { x: innerWidth / 2, y: innerHeight / 2 };
    }
    // marcadores
    const list = [];
    const enemies = this.enemiesOf(p);
    let pipT = null, pipD = Infinity;
    for (const e of this.entities) {
      if (e === p || !e.alive || e.team === 'S') continue;
      const dist = e.pos.distanceTo(p.pos);
      const isEnemy = e.team !== p.team;
      const sp = this.project(e.pos, {});
      const margin = 40;
      const on = !sp.behind && sp.x > margin && sp.x < innerWidth - margin && sp.y > margin && sp.y < innerHeight - margin;
      let x = sp.x, y = sp.y, ang = 0;
      if (!on) {
        let dx = sp.x - innerWidth / 2, dy = sp.y - innerHeight / 2;
        if (sp.behind) { dx = -dx; dy = -dy; }
        ang = Math.atan2(dy, dx);
        const rx = innerWidth / 2 - 60, ry = innerHeight / 2 - 60;
        const k = 1 / Math.sqrt((Math.cos(ang) / rx) ** 2 + (Math.sin(ang) / ry) ** 2);
        x = innerWidth / 2 + Math.cos(ang) * k; y = innerHeight / 2 + Math.sin(ang) * k;
      }
      const lockP = p.lockTarget === e ? Math.min(1, p.lockTime / MISSILE.lockTime) : 0;
      list.push({ id: e.id, x, y, on, ang, label: e.name, dist, cls: isEnemy ? 'enemy' : 'ally', lockP });
      if (isEnemy && on && dist < 1600 && fwd.dot(_v.subVectors(e.pos, p.pos).normalize()) > 0.8 && dist < pipD) { pipD = dist; pipT = e; }
    }
    if (p.lockTarget && !p.lockTarget.isEntity) {
      const t = p.lockTarget;
      const sp = this.project(_v.copy(t.pos).add(_v2.set(0, t.radius * 0.5, 0)), {});
      if (!sp.behind) list.push({ id: 'g' + t.idx, x: sp.x, y: sp.y, on: true, ang: 0, label: tr('target.' + t.type), dist: t.pos.distanceTo(p.pos), cls: 'ground', lockP: Math.min(1, p.lockTime / MISSILE.lockTime) });
    }
    if (pipT && p.alive) {
      const tti = pipD / (GUN.speed + p.speed * 0.2);
      const lead = _v.copy(pipT.pos).addScaledVector(pipT.vel, tti);
      pip = this.project(lead, {});
      if (pip.behind) pip = null;
    }
    this.hud.crosshairs(nose, aim, pip);
    this.hud.markers(list);

    this.hud.vitals({
      hp: p.hp, maxHp: p.maxHp, speed: p.speed, alt: Math.max(0, p.pos.y), g: p.g, throttle: p.throttle,
      boostFuel: p.flight?.boostFuel ?? 0, boost: p.boost, missiles: p.missiles, reload: p.missileReload,
      heat: p.gunHeat, overheated: p.overheated,
    });

    // pontuação e tempo
    if (m.mode === 'training') {
      this.hud.scoreText(`<span class="lbl">${tr('hudPoints')}</span> <b>${m.points}</b> <span class="sep">·</span> <span class="lbl">${tr('hudTargets')}</span> <b>${m.destroyed}</b>`);
      this.hud.timerText(tr('hudTraining'));
    } else {
      if (m.mode === 'pvp') {
        const mine = m.scores[this.myId]?.kills ?? 0;
        let best = 0; for (const [id, s] of Object.entries(m.scores)) if (String(id) !== String(this.myId)) best = Math.max(best, s.kills);
        this.hud.scoreText(`<span class="a">${tr('hudYou')} ${mine}</span> <span class="sep">|</span> <span class="b">${best} ${tr('hudBestRival')}</span> <span class="lim">/ ${m.config.killLimit}</span>`);
      } else {
        const a = teamKills(m.scores, 'A'), b = teamKills(m.scores, 'B');
        this.hud.scoreText(`<span class="a">${tr(m.net ? 'hudTeam' : 'hudYou')} ${a}</span> <span class="sep">|</span> <span class="b">${b} ${tr('hudEnemies')}</span> <span class="lim">/ ${m.config.killLimit}</span>`);
      }
      const left = Math.max(0, (m.endTime - performance.now()) / 1000);
      this.hud.timerText(`${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`);
    }

    // avisos
    let warnMain = '', warnSub = '';
    let incoming = false;
    for (const mi of this.weapons.missiles) if (mi.target === p && mi.pos.distanceTo(p.pos) < 3000) incoming = true;
    if (p.alive) {
      const clear = p.pos.y - this.world.clearanceAt(p.pos.x + p.vel.x * 1.5, p.pos.z + p.vel.z * 1.5);
      if (incoming) { warnMain = tr('warnMissile'); warnSub = tr('warnMissileSub'); }
      else if (clear < 70 && p.vel.y < -5) { warnMain = tr('warnPull'); warnSub = tr('warnPullSub'); }
      else if (p.outside > 0) { warnMain = tr('warnZone'); warnSub = `${Math.max(0, 8 - p.outside).toFixed(1)} s`; }
      else if (p.flight?.stall) { warnMain = tr('warnStall'); warnSub = tr('warnStallSub'); }
      this.hud.center('');
    } else {
      const left = Math.max(0, p.respawnAt - performance.now() / 1000);
      this.hud.center(m.ended ? '' : `<div class="dead">${tr('shotDown')}</div><div>${tr('respawnIn', { s: left.toFixed(1) })}</div>`);
    }
    this.hud.warn(warnMain, warnSub);
    this.hud.lowHealth(p.alive && p.hp / p.maxHp < 0.28);
    const lockState = !p.alive || !p.lockTarget ? 'none' : p.lockTime >= MISSILE.lockTime ? 'locked' : 'locking';
    this.audio.update(dt, p.missiles > 0 ? lockState : 'none', incoming && p.alive);

    // radar
    const blips = [];
    for (const e of this.entities) {
      if (e === p || !e.alive || e.team === 'S') continue;
      const f = _v.copy(FWD).applyQuaternion(e.quat);
      blips.push({ x: e.pos.x, z: e.pos.z, fx: f.x, fz: f.z, kind: 'plane', color: e.team === p.team ? '#5fb8ff' : '#ff5a4f' });
    }
    for (const mi of this.weapons.missiles) blips.push({ x: mi.pos.x, z: mi.pos.z, kind: 'missile', color: mi.target === p ? '#ff3b30' : '#ffd27a' });
    if (m.mode === 'training' || enemies.length === 0) {
      for (const t of this.targets.list) if (t.alive && t.type !== 'barrel') blips.push({ x: t.pos.x, z: t.pos.z, kind: 'target', color: '#f2c94c' });
    }
    const pf = _v2.copy(FWD).applyQuaternion(this.input.locked && p.alive ? this.aimQuat : p.quat);
    this.hud.drawRadar(p.pos, pf, blips, this.map, WORLD.half);

    const tab = this.input.down('Tab') && m.mode !== 'training';
    this.hud.board(tab, tab ? this.scoreTableHTML(m.scores, m.mode) : '');
  }
}

try {
  window.game = new Game();
} catch (err) {
  console.error(err);
  const l = document.getElementById('loading');
  if (l) l.innerHTML = `<div class="err">${tr('errStart', { msg: esc(err.message) })}</div>`;
}
