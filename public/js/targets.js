// Alvos terrestres destrutíveis: casas, carros, bidões de petróleo e depósitos de combustível.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './noise.js';

export const TARGET_TYPES = {
  house: { hp: 45, radius: 8, points: 30, explosive: 0, label: 'Casa' },
  car: { hp: 14, radius: 3.4, points: 20, explosive: 0, label: 'Carro' },
  barrel: { hp: 6, radius: 2.4, points: 10, explosive: 22, label: 'Bidão' },
  tank: { hp: 50, radius: 9, points: 50, explosive: 55, label: 'Depósito' },
};
const RESPAWN_TIME = 75;

function paint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

function houseWalls() {
  const parts = [paint(new THREE.BoxGeometry(10, 6, 8).translate(0, 3, 0), 0xffffff)];
  // janelas e porta
  const win = 0x2b3a4a;
  for (const x of [-2.8, 2.8]) {
    parts.push(paint(new THREE.BoxGeometry(1.6, 1.5, 0.2).translate(x, 3.6, 4.05), win));
    parts.push(paint(new THREE.BoxGeometry(1.6, 1.5, 0.2).translate(x, 3.6, -4.05), win));
  }
  parts.push(paint(new THREE.BoxGeometry(1.5, 2.8, 0.2).translate(0, 1.4, 4.05), 0x5a3b26));
  parts.push(paint(new THREE.BoxGeometry(0.2, 1.5, 1.6).translate(5.05, 3.6, 0), win));
  parts.push(paint(new THREE.BoxGeometry(0.2, 1.5, 1.6).translate(-5.05, 3.6, 0), win));
  parts.push(paint(new THREE.BoxGeometry(1, 2.6, 1).translate(3, 9, -1.5), 0x8a8580)); // chaminé
  return mergeGeometries(parts);
}
function houseRoof() {
  const g = new THREE.CylinderGeometry(6.3, 6.3, 9, 3, 1).rotateX(-Math.PI / 2);
  g.scale(1, 0.5, 1);
  g.translate(0, 6 + 6.3 * 0.25, 0);
  return paint(g, 0xffffff);
}
function carGeo() {
  const parts = [
    paint(new THREE.BoxGeometry(2, 1.0, 4.4).translate(0, 0.95, 0), 0xffffff),
    paint(new THREE.BoxGeometry(1.8, 0.85, 2.3).translate(0, 1.85, -0.2), 0x9fb4c4),
    paint(new THREE.BoxGeometry(1.9, 0.15, 2.4).translate(0, 2.3, -0.2), 0xffffff),
  ];
  for (const [x, z] of [[-1, 1.4], [1, 1.4], [-1, -1.4], [1, -1.4]]) {
    parts.push(paint(new THREE.CylinderGeometry(0.45, 0.45, 0.4, 8).rotateZ(Math.PI / 2).translate(x, 0.45, z), 0x161616));
  }
  parts.push(paint(new THREE.BoxGeometry(1.6, 0.25, 0.1).translate(0, 1.0, 2.22), 0xffe9a8));
  return mergeGeometries(parts);
}
function barrelGeo() {
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(1.1, 1.1, 3, 10).translate(0, 1.5, 0), 0xffffff),
    paint(new THREE.CylinderGeometry(1.15, 1.15, 0.3, 10).translate(0, 0.9, 0), 0x2a2a2a),
    paint(new THREE.CylinderGeometry(1.15, 1.15, 0.3, 10).translate(0, 2.1, 0), 0x2a2a2a),
  ]);
}
function tankGeo() {
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(7, 7, 8, 16).translate(0, 4, 0), 0xf2f2f2),
    paint(new THREE.SphereGeometry(7, 16, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1).translate(0, 8, 0), 0xdddddd),
    paint(new THREE.CylinderGeometry(7.05, 7.05, 1.4, 16).translate(0, 5.5, 0), 0xc0392b),
    paint(new THREE.BoxGeometry(0.4, 8, 0.4).translate(7.1, 4, 0), 0x555555),
  ]);
}
function scorchGeo() {
  return new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
}

export class Targets {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.list = [];
    this.onDestroyed = null; // callback(target, byId, fromNet)
    this.place();
    this.buildMeshes();
  }

  place() {
    const rand = mulberry32(2024);
    const w = this.world;
    const ok = (x, z, maxSlope = 0.16) => {
      const h = w.groundHeight(x, z);
      return h > 4 && h < 120 && w.slopeAt(x, z) < maxSlope && !w.inCanyon(x, z, 1.1);
    };
    const villages = [];
    for (let tries = 0; tries < 8000 && villages.length < 14; tries++) {
      const x = (rand() * 2 - 1) * 4000, z = (rand() * 2 - 1) * 4000;
      if (Math.hypot(x, z) > 3900 || !ok(x, z, 0.12)) continue;
      if (villages.some((v) => Math.hypot(v.x - x, v.z - z) < 520)) continue;
      villages.push({ x, z });
    }
    this.villages = villages;
    const tooClose = (x, z, r, barrel = false) => this.list.some((t) =>
      Math.hypot(t.pos.x - x, t.pos.z - z) < (barrel && t.type === 'barrel' ? 2.3 : r + t.radius + 2));
    const add = (type, x, z, rot, scale = 1, tint = 0xffffff, tint2 = 0xffffff) => {
      const def = TARGET_TYPES[type];
      const h = w.groundHeight(x, z);
      this.list.push({
        idx: this.list.length, type, def,
        pos: new THREE.Vector3(x, h, z), rot, scale,
        radius: def.radius * scale, hp: def.hp, alive: true, respawnAt: 0,
        tint: new THREE.Color(tint), tint2: new THREE.Color(tint2), slot: -1,
      });
    };
    const houseTints = [0xf4efe6, 0xefe2c8, 0xe8d6b5, 0xffffff, 0xdfe7ea, 0xf2d0b0];
    const roofTints = [0xb5462f, 0xa0402c, 0x7b3a2a, 0x5b6470, 0xc0603a];
    const carTints = [0xd93a2f, 0x2a6fd6, 0xf1c232, 0xeeeeee, 0x2e8b57, 0x333333, 0xff7f27];
    const barrelTints = [0xc0392b, 0xd35400, 0x2471a3, 0xf1c40f];
    for (const v of villages) {
      const nh = 4 + Math.floor(rand() * 4);
      for (let i = 0; i < nh * 4 && i < 40; i++) {
        if (this.list.filter((t) => t.v === v && t.type === 'house').length >= nh) break;
        const a = rand() * 6.28, d = 20 + rand() * 90;
        const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
        if (!ok(x, z) || tooClose(x, z, 9)) continue;
        add('house', x, z, Math.round(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.3, 0.9 + rand() * 0.4,
          houseTints[Math.floor(rand() * houseTints.length)], roofTints[Math.floor(rand() * roofTints.length)]);
        this.list[this.list.length - 1].v = v;
      }
      const nc = 3 + Math.floor(rand() * 4);
      for (let i = 0, n = 0; i < 30 && n < nc; i++) {
        const a = rand() * 6.28, d = 15 + rand() * 90;
        const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
        if (!ok(x, z) || tooClose(x, z, 4)) continue;
        add('car', x, z, rand() * 6.28, 1, carTints[Math.floor(rand() * carTints.length)]); n++;
      }
      // grupos de bidões
      const groups = 2 + Math.floor(rand() * 3);
      for (let g = 0; g < groups; g++) {
        const a = rand() * 6.28, d = 30 + rand() * 80;
        const gx = v.x + Math.cos(a) * d, gz = v.z + Math.sin(a) * d;
        if (!ok(gx, gz)) continue;
        const tint = barrelTints[Math.floor(rand() * barrelTints.length)];
        const nb = 4 + Math.floor(rand() * 6);
        for (let b = 0; b < nb; b++) {
          const x = gx + (b % 3) * 2.6 + (rand() - 0.5) * 0.6, z = gz + Math.floor(b / 3) * 2.6 + (rand() - 0.5) * 0.6;
          if (!ok(x, z, 0.25) || tooClose(x, z, 1.1, true)) continue;
          add('barrel', x, z, rand() * 6.28, 1, tint);
        }
      }
      // depósito de combustível
      if (rand() < 0.75) {
        for (let i = 0; i < 20; i++) {
          const a = rand() * 6.28, d = 60 + rand() * 70;
          const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
          if (!ok(x, z, 0.12) || tooClose(x, z, 10)) continue;
          add('tank', x, z, rand() * 6.28, 1); break;
        }
      }
    }
  }

  buildMeshes() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 });
    const count = (type) => this.list.filter((t) => t.type === type).length;
    const make = (geo, n) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
      m.castShadow = true; m.receiveShadow = true;
      m.count = n;
      this.scene.add(m);
      return m;
    };
    this.meshes = {
      house: make(houseWalls(), count('house')),
      roof: make(houseRoof(), count('house')),
      car: make(carGeo(), count('car')),
      barrel: make(barrelGeo(), count('barrel')),
      tank: make(tankGeo(), count('tank')),
    };
    const slots = { house: 0, car: 0, barrel: 0, tank: 0 };
    for (const t of this.list) { t.slot = slots[t.type]++; this.writeInstance(t); }
    for (const m of Object.values(this.meshes)) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }

    // marcas de queimado no chão
    const sm = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.scorch = new THREE.InstancedMesh(scorchGeo(), sm, this.list.length);
    this.scorch.count = this.list.length;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.list.length; i++) this.scorch.setMatrixAt(i, zero);
    this.scorch.frustumCulled = false;
    this.scene.add(this.scorch);
  }

  writeInstance(t) {
    const m = _m, q = _q, s = _s;
    const dead = !t.alive;
    if (t.type === 'barrel' && dead) {
      m.makeScale(0, 0, 0);
      this.meshes.barrel.setMatrixAt(t.slot, m);
    } else {
      const tilt = dead ? 0.25 : 0;
      _e.set(dead ? tilt * Math.sin(t.idx) : 0, t.rot, dead ? tilt * Math.cos(t.idx) : 0);
      q.setFromEuler(_e);
      s.set(t.scale, t.scale * (dead ? (t.type === 'car' ? 0.55 : 0.3) : 1), t.scale);
      m.compose(t.pos, q, s);
      const burnt = dead ? _c.setRGB(0.12, 0.1, 0.09) : null;
      if (t.type === 'house') {
        this.meshes.house.setMatrixAt(t.slot, m); this.meshes.house.setColorAt(t.slot, burnt || t.tint);
        if (dead) { _p.copy(t.pos); _p.y -= 3; m.compose(_p, q, s); }
        this.meshes.roof.setMatrixAt(t.slot, m); this.meshes.roof.setColorAt(t.slot, burnt || t.tint2);
      } else {
        this.meshes[t.type].setMatrixAt(t.slot, m); this.meshes[t.type].setColorAt(t.slot, burnt || t.tint);
      }
    }
    // marca no chão
    if (this.scorch) {
      if (dead) { const r = t.radius * 2.2; _p.copy(t.pos); _p.y += 0.35; m.compose(_p, _q.identity(), _s.set(r, 1, r)); }
      else m.makeScale(0, 0, 0);
      this.scorch.setMatrixAt(t.idx, m);
      this.scorch.instanceMatrix.needsUpdate = true;
    }
  }

  markDirty(t) {
    if (t.type === 'house') {
      this.meshes.house.instanceMatrix.needsUpdate = true; this.meshes.house.instanceColor.needsUpdate = true;
      this.meshes.roof.instanceMatrix.needsUpdate = true; this.meshes.roof.instanceColor.needsUpdate = true;
    } else {
      const m = this.meshes[t.type];
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  // segmento a->b contra alvos vivos; devolve {target, t}
  segmentHit(a, b) {
    let best = null, bestT = 2;
    _d.subVectors(b, a);
    const len2 = _d.lengthSq();
    const minX = Math.min(a.x, b.x) - 12, maxX = Math.max(a.x, b.x) + 12;
    const minZ = Math.min(a.z, b.z) - 12, maxZ = Math.max(a.z, b.z) + 12;
    for (const t of this.list) {
      if (!t.alive) continue;
      const c = t.pos;
      if (c.x < minX || c.x > maxX || c.z < minZ || c.z > maxZ) continue;
      const cy = c.y + t.radius * 0.6;
      const fx = a.x - c.x, fy = a.y - cy, fz = a.z - c.z;
      let u = -(fx * _d.x + fy * _d.y + fz * _d.z) / len2;
      u = Math.max(0, Math.min(1, u));
      const px = fx + _d.x * u, py = fy + _d.y * u, pz = fz + _d.z * u;
      if (px * px + py * py + pz * pz < t.radius * t.radius && u < bestT) { bestT = u; best = t; }
    }
    return best ? { target: best, t: bestT } : null;
  }

  // dano por explosão em área
  areaDamage(p, radius, dmg, byId) {
    for (const t of this.list) {
      if (!t.alive) continue;
      const d = t.pos.distanceTo(p);
      if (d < radius + t.radius) this.damage(t, dmg * (1 - Math.min(1, d / (radius + t.radius)) * 0.6), byId);
    }
  }

  damage(t, dmg, byId) {
    if (!t.alive) return false;
    t.hp -= dmg;
    if (t.hp <= 0) { this.destroy(t, byId, false); return true; }
    return false;
  }

  destroy(t, byId, fromNet) {
    if (!t.alive) return;
    t.alive = false;
    t.respawnAt = performance.now() / 1000 + RESPAWN_TIME;
    this.writeInstance(t); this.markDirty(t);
    if (this.onDestroyed) this.onDestroyed(t, byId, fromNet);
  }

  destroyByIndex(i, byId, agoSeconds = 0) {
    const t = this.list[i];
    if (!t || !t.alive) return;
    this.destroy(t, byId, true);
    t.respawnAt -= agoSeconds;
  }

  update() {
    const now = performance.now() / 1000;
    for (const t of this.list) {
      if (!t.alive && now >= t.respawnAt) {
        t.alive = true; t.hp = t.def.hp;
        this.writeInstance(t); this.markDirty(t);
      }
    }
  }

  // alvo mais próximo dentro de um cone (para bloqueio de míssil)
  findInCone(origin, dir, cosMax, maxDist) {
    let best = null, bestScore = -1;
    for (const t of this.list) {
      if (!t.alive) continue;
      _d.subVectors(t.pos, origin);
      const dist = _d.length();
      if (dist > maxDist || dist < 60) continue;
      const c = _d.dot(dir) / dist;
      if (c < cosMax) continue;
      const score = c - dist / maxDist * 0.05 + (t.type === 'tank' ? 0.01 : 0);
      if (score > bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  resetAll() {
    for (const t of this.list) { if (!t.alive) { t.alive = true; t.hp = t.def.hp; this.writeInstance(t); this.markDirty(t); } }
  }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _e = new THREE.Euler(), _c = new THREE.Color(), _d = new THREE.Vector3();
