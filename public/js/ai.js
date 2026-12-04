// IA dos aviões inimigos.
import * as THREE from 'three';
import { GUN, MISSILE } from './weapons.js';
import { WORLD } from './world.js';

export const DIFFICULTY = {
  easy: { label: 'Fácil', turn: 0.7, aimErr: 0.05, react: 0.9, fireCos: 0.982, fireRange: 600, missileChance: 0.12, evade: 0.25, lead: 0.5, hp: 70, throttle: 0.55 },
  medium: { label: 'Médio', turn: 0.86, aimErr: 0.025, react: 0.5, fireCos: 0.99, fireRange: 780, missileChance: 0.4, evade: 0.6, lead: 0.85, hp: 100, throttle: 0.72 },
  hard: { label: 'Difícil', turn: 1.0, aimErr: 0.01, react: 0.22, fireCos: 0.994, fireRange: 950, missileChance: 0.85, evade: 0.92, lead: 1.0, hp: 100, throttle: 0.88 },
};

const _f = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0), _t = new THREE.Vector3();

export class BotBrain {
  constructor(entity, difficulty, world) {
    this.e = entity; this.world = world;
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.medium;
    entity.flight.turnFactor = this.diff.turn;
    this.target = null; this.retarget = 0;
    this.state = 'attack'; this.stateT = 0;
    this.onTarget = 0; this.lock = 0; this.missileDecided = false;
    this.evadeDir = new THREE.Vector3();
    this.seenMissiles = new Set();
    this.wander = new THREE.Vector3(); this.wanderT = 0;
    this.time = Math.random() * 100;
    this.desired = new THREE.Vector3(0, 0, -1);
  }

  pickTarget(enemies) {
    let best = null, bd = Infinity;
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = e.pos.distanceTo(this.e.pos) * (e === this.target ? 0.7 : 1);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  update(dt, enemies, missiles) {
    const e = this.e, f = e.flight, D = this.diff;
    this.time += dt; this.stateT -= dt; this.retarget -= dt;
    e.wantFire = false; e.wantMissile = false; e.lockTarget = null;
    const fwd = f.forward(_f);
    const desired = this.desired;
    let throttle = D.throttle, boost = false;

    if (this.retarget <= 0 || !this.target || !this.target.alive) { this.target = this.pickTarget(enemies); this.retarget = 2; }
    const tgt = this.target;

    // mísseis a chegar
    for (const m of missiles) {
      if (m.target !== e || this.seenMissiles.has(m.id)) continue;
      if (m.pos.distanceTo(e.pos) < 1500) {
        this.seenMissiles.add(m.id);
        if (Math.random() < D.evade) {
          this.state = 'evade'; this.stateT = 2.2 + Math.random() * 1.5;
          _d.subVectors(e.pos, m.pos).normalize();
          this.evadeDir.crossVectors(_d, _u).normalize().multiplyScalar(Math.random() < 0.5 ? 1 : -1);
          this.evadeDir.y = -0.15;
        }
      }
    }

    if (this.state === 'evade' && this.stateT > 0) {
      desired.copy(this.evadeDir).normalize();
      boost = e.flight.boostFuel > 0.2; throttle = 1;
    } else if (tgt) {
      this.state = 'attack';
      _p.copy(tgt.pos);
      const dist = _p.distanceTo(e.pos);
      const tti = dist / (GUN.speed + f.speed);
      if (tgt.vel) _p.addScaledVector(tgt.vel, tti * D.lead);
      // erro de pontaria oscilante
      const err = D.aimErr * dist;
      _p.x += Math.sin(this.time * 1.3) * err; _p.y += Math.sin(this.time * 1.7 + 1) * err * 0.6; _p.z += Math.cos(this.time * 1.1) * err;
      desired.subVectors(_p, e.pos).normalize();
      const cos = fwd.dot(desired);
      if (dist > 1400) { throttle = 1; boost = f.boostFuel > 0.6 && cos > 0.9; }
      else if (dist < 260 && cos > 0.6) throttle = 0.25;
      // canhão
      if (cos > D.fireCos && dist < D.fireRange) this.onTarget += dt; else this.onTarget = Math.max(0, this.onTarget - dt * 2);
      e.wantFire = this.onTarget > D.react && e.gunHeat < 0.9;
      // míssil
      _t.subVectors(tgt.pos, e.pos);
      const tc = fwd.dot(_t.normalize());
      if (tc > MISSILE.lockCone && dist < MISSILE.lockRange && dist > 250) {
        this.lock += dt; e.lockTarget = tgt;
        if (this.lock > MISSILE.lockTime * 1.2 && !this.missileDecided) {
          this.missileDecided = true;
          if (Math.random() < D.missileChance && e.missiles > 0) e.wantMissile = true;
        }
      } else { this.lock = 0; this.missileDecided = false; }
    } else {
      // passear entre ilhas (menu / sem inimigos)
      this.wanderT -= dt;
      if (this.wanderT <= 0 || this.wander.distanceTo(e.pos) < 300) {
        const a = Math.random() * 6.28, r = 600 + Math.random() * 2200;
        this.wander.set(Math.cos(a) * r, 320 + Math.random() * 300, Math.sin(a) * r);
        this.wanderT = 25;
      }
      desired.subVectors(this.wander, e.pos).normalize();
    }

    // limites do mapa
    const rxz = Math.hypot(e.pos.x, e.pos.z);
    if (rxz > WORLD.playRadius - 600) {
      _d.set(-e.pos.x, 0, -e.pos.z).normalize();
      desired.lerp(_d, Math.min(1, (rxz - WORLD.playRadius + 600) / 400)).normalize();
    }
    if (e.pos.y > 2200) desired.y = Math.min(desired.y, -0.2);

    // evitar terreno e rochas (prioridade máxima)
    let danger = 0;
    for (const t of [0.8, 1.6, 2.8]) {
      _p.copy(e.pos).addScaledVector(fwd, f.speed * t);
      const clear = this.world.clearanceAt(_p.x, _p.z);
      const margin = _p.y - clear;
      if (margin < 70) danger = Math.max(danger, 1 - margin / 70 + (3 - t) * 0.2);
      if (this.world.rockHit(_p, 30)) danger = Math.max(danger, 1.3);
    }
    const below = e.pos.y - this.world.clearanceAt(e.pos.x, e.pos.z);
    if (below < 90) danger = Math.max(danger, (90 - below) / 90);
    if (danger > 0) {
      _d.set(fwd.x, 0, fwd.z).normalize();
      _d.y = 1.2 + danger;
      desired.lerp(_d.normalize(), Math.min(1, danger)).normalize();
      if (danger > 0.6) { e.wantFire = false; throttle = Math.max(throttle, 0.8); }
    }

    f.aimDir.lerp(desired, 1 - Math.exp(-dt * 5)).normalize();
    f.throttle += (throttle - f.throttle) * Math.min(1, dt * 2);
    f.boost = boost;
  }
}
