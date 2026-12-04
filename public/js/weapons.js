// Armas: canhão (balas tracejantes) e mísseis teleguiados.
import * as THREE from 'three';
import { getMissileGeo } from './plane.js';

export const GUN = { rate: 16, speed: 950, life: 1.35, damage: 7, heatPerShot: 0.018, cool: 0.35 };
export const MISSILE = { max: 4, reload: 9, speed: 520, turn: 2.35, life: 9, damage: 80, splash: 26, lockTime: 1.1, lockRange: 2600, lockCone: 0.93 };

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);
let missileSeq = 0;

export class Weapons {
  constructor(scene, effects, world, targets, audio) {
    Object.assign(this, { scene, effects, world, targets, audio });
    this.maxBullets = 700;
    this.bullets = [];
    this.bulletMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.22, 0.22, 1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 0.9), toneMapped: false }),
      this.maxBullets
    );
    this.bulletMesh.frustumCulled = false;
    this.bulletMesh.count = 0;
    scene.add(this.bulletMesh);
    this.missiles = [];
    this.missileMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5 });
    this.glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.4, 1), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glowGeo = new THREE.SphereGeometry(0.6, 8, 6);
  }

  fireGun(owner, origin, dir, baseVel, visual) {
    if (this.bullets.length >= this.maxBullets) this.bullets.shift();
    const spread = 0.0045;
    _d.copy(dir).add(_a.set((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)).normalize();
    this.bullets.push({
      pos: origin.clone(),
      vel: _d.clone().multiplyScalar(GUN.speed).add(baseVel),
      life: GUN.life, owner: owner.id, team: owner.team, visual,
    });
  }

  launchMissile({ id, owner, pos, dir, speed, target, visual }) {
    const mesh = new THREE.Mesh(getMissileGeo(), this.missileMat);
    const glow = new THREE.Mesh(this.glowGeo, this.glowMat);
    glow.position.z = 1.6; glow.scale.set(1, 1, 2.2);
    mesh.add(glow);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const m = {
      id: id || `${owner.id}-${++missileSeq}`, owner: owner.id, team: owner.team, ownerEnt: owner,
      pos: pos.clone(), dir: dir.clone().normalize(), speed: Math.max(speed, 150), target, visual,
      life: MISSILE.life, mesh, armed: 0.25, dead: false,
    };
    this.missiles.push(m);
    this.audio?.missileLaunch(this.audio.distTo(pos));
    return m;
  }

  targetPos(t, out) {
    if (t.isEntity) return out.copy(t.pos);
    return out.copy(t.pos).add(_s.set(0, t.radius * 0.5, 0));
  }

  removeMissile(m) {
    m.dead = true;
    this.scene.remove(m.mesh);
    const i = this.missiles.indexOf(m);
    if (i >= 0) this.missiles.splice(i, 1);
  }

  detonate(m, ctx, hitEntity = null) {
    if (m.dead) return;
    const p = m.pos;
    const g = this.world.groundHeight(p.x, p.z);
    const kind = p.y < 3 && g < 0 ? 'water' : p.y - g < 6 ? 'ground' : 'air';
    this.effects.explosion(p, 1.1, kind);
    this.audio?.explosion(this.audio.distTo(p), false);
    if (!m.visual) {
      for (const e of ctx.entities) {
        if (!e.alive || e.team === m.team) continue;
        const d = e.pos.distanceTo(p);
        if (e === hitEntity || d < MISSILE.splash) {
          const dmg = e === hitEntity ? MISSILE.damage : MISSILE.damage * (1 - d / MISSILE.splash) * 0.8;
          ctx.onEntityHit(e, dmg, m.owner, p, 'missile');
        }
      }
      this.targets.areaDamage(p, 18, 70, m.owner);
      ctx.onMissileDetonate?.(m);
    }
    this.removeMissile(m);
  }

  update(dt, ctx) {
    // ----- balas
    let n = 0;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      _a.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.vel.y -= 4 * dt;
      let dead = b.life <= 0;
      if (!dead) {
        // aviões
        for (const e of ctx.entities) {
          if (!e.alive || e.team === b.team || e.id === b.owner) continue;
          if (segSphere(_a, b.pos, e.pos, 7.5)) {
            dead = true;
            this.effects.hitSparks(e.pos.clone().lerp(_a, 0.1));
            if (!b.visual) ctx.onEntityHit(e, GUN.damage, b.owner, e.pos, 'gun');
            break;
          }
        }
      }
      if (!dead) {
        const hit = this.targets.segmentHit(_a, b.pos);
        if (hit) {
          dead = true;
          const p = _b.copy(_a).lerp(b.pos, hit.t);
          this.effects.hitSparks(p);
          if (!b.visual) ctx.onTargetHit(hit.target, GUN.damage, b.owner);
        }
      }
      if (!dead) {
        const g = this.world.groundHeight(b.pos.x, b.pos.z);
        if (b.pos.y < g && g > 0) { dead = true; this.effects.dust(b.pos.set(b.pos.x, g, b.pos.z)); }
        else if (b.pos.y < 0) { dead = true; this.effects.splash(b.pos, true); }
        else if (this.world.rockHit(b.pos, 0)) { dead = true; this.effects.dust(b.pos); }
      }
      if (dead) { this.bullets.splice(i, 1); continue; }
      _d.copy(b.vel).normalize();
      _q.setFromUnitVectors(Z, _d);
      _s.set(1, 1, 14);
      this.bulletMesh.setMatrixAt(n++, _m.compose(b.pos, _q, _s));
    }
    this.bulletMesh.count = n;
    this.bulletMesh.instanceMatrix.needsUpdate = true;

    // ----- mísseis
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt; m.armed -= dt;
      if (m.target && (!m.target.alive)) m.target = null;
      if (m.target && m.armed < 0.1) {
        const tp = this.targetPos(m.target, _b);
        const dist = tp.distanceTo(m.pos);
        const tti = Math.min(3, dist / m.speed);
        if (m.target.vel) tp.addScaledVector(m.target.vel, tti * 0.85);
        _d.subVectors(tp, m.pos).normalize();
        const ang = m.dir.angleTo(_d);
        if (ang > 1.35) m.target = null; // ultrapassou o alvo: perde bloqueio
        else {
          const step = MISSILE.turn * dt;
          if (ang <= step) m.dir.copy(_d);
          else { _a.crossVectors(m.dir, _d).normalize(); m.dir.applyAxisAngle(_a, step); }
        }
      }
      m.speed = Math.min(MISSILE.speed, m.speed + 260 * dt);
      m.pos.addScaledVector(m.dir, m.speed * dt);
      m.mesh.position.copy(m.pos);
      m.mesh.quaternion.setFromUnitVectors(_a.set(0, 0, -1), m.dir);
      this.effects.trailPuff(_b.copy(m.dir).multiplyScalar(-1.8).add(m.pos), _d.copy(m.dir).multiplyScalar(-m.speed * 0.1), dt, 'missile');

      if (m.life <= 0) { this.detonate(m, ctx); continue; }
      if (m.armed > 0) continue;
      // proximidade
      let hitE = null;
      for (const e of ctx.entities) {
        if (!e.alive || e.team === m.team) continue;
        if (e.pos.distanceTo(m.pos) < (e === m.target ? 14 : 9)) { hitE = e; break; }
      }
      if (hitE) { this.detonate(m, ctx, hitE); continue; }
      if (m.target && !m.target.isEntity && this.targetPos(m.target, _b).distanceTo(m.pos) < 8) { this.detonate(m, ctx); continue; }
      if (this.world.collide(m.pos, 1)) { this.detonate(m, ctx); continue; }
    }
  }

  clear() {
    this.bullets.length = 0;
    for (const m of [...this.missiles]) this.removeMissile(m);
  }
}

function segSphere(a, b, c, r) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const fx = a.x - c.x, fy = a.y - c.y, fz = a.z - c.z;
  const l2 = dx * dx + dy * dy + dz * dz;
  let t = l2 > 0 ? -(fx * dx + fy * dy + fz * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = fx + dx * t, py = fy + dy * t, pz = fz + dz * t;
  return px * px + py * py + pz * pz < r * r;
}
