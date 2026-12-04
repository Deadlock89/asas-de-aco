// Efeitos: partículas (fogo, fumo, faíscas, água), bolas de fogo, destroços, rastos nas asas.
import * as THREE from 'three';
import { FOG } from './world.js';

const PVERT = /* glsl */`
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
  varying float vAlpha; varying vec3 vColor; varying float vFog;
  uniform float uScale; uniform float uFogNear; uniform float uFogFar;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(aSize * uScale / max(-mv.z, 0.5), 900.0);
    vAlpha = aAlpha; vColor = aColor;
    vFog = smoothstep(uFogNear, uFogFar, -mv.z);
  }`;
const PFRAG = /* glsl */`
  varying float vAlpha; varying vec3 vColor; varying float vFog;
  uniform vec3 uFogColor; uniform float uAdditive;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.12, d) * vAlpha;
    if (uAdditive > 0.5) gl_FragColor = vec4(vColor, a * (1.0 - vFog));
    else gl_FragColor = vec4(mix(vColor * (0.82 + 0.25 * (0.5 - c.y)), uFogColor, vFog), a);
  }`;

class ParticlePool {
  constructor(scene, max, additive) {
    this.max = max; this.count = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.a0 = new Float32Array(max);
    this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aColor', this.aCol);
    g.setAttribute('aSize', this.aSize); g.setAttribute('aAlpha', this.aAlpha);
    g.setDrawRange(0, 0);
    this.uniforms = {
      uScale: { value: 600 }, uFogNear: { value: FOG.near }, uFogFar: { value: FOG.far },
      uFogColor: { value: FOG.color.clone() }, uAdditive: { value: additive ? 1 : 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: PVERT, fragmentShader: PFRAG,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag = 0.5, grav = 0) {
    let i = this.count < this.max ? this.count++ : Math.floor(Math.random() * this.max);
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = r; this.col[i3 + 1] = g; this.col[i3 + 2] = b;
    this.life[i] = 0; this.maxLife[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a;
    this.drag[i] = drag; this.grav[i] = grav; this.size[i] = s0; this.alpha[i] = a;
  }

  kill(i) {
    const l = --this.count;
    if (i === l) return;
    const i3 = i * 3, l3 = l * 3;
    for (let k = 0; k < 3; k++) { this.pos[i3 + k] = this.pos[l3 + k]; this.vel[i3 + k] = this.vel[l3 + k]; this.col[i3 + k] = this.col[l3 + k]; }
    this.size[i] = this.size[l]; this.alpha[i] = this.alpha[l]; this.life[i] = this.life[l]; this.maxLife[i] = this.maxLife[l];
    this.s0[i] = this.s0[l]; this.s1[i] = this.s1[l]; this.a0[i] = this.a0[l]; this.drag[i] = this.drag[l]; this.grav[i] = this.grav[l];
  }

  update(dt) {
    for (let i = 0; i < this.count; i++) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) { this.kill(i); i--; continue; }
      const t = this.life[i] / this.maxLife[i];
      const i3 = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
      this.alpha[i] = this.a0[i] * Math.min(1, t * 10) * (1 - t);
    }
    this.points.geometry.setDrawRange(0, this.count);
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true; this.aAlpha.needsUpdate = true;
  }
}

// rasto em fita (vórtices nas pontas das asas, fumo de mísseis rápido)
class Ribbon {
  constructor(scene, n, width, color, maxAlpha) {
    this.n = n; this.width = width; this.maxAlpha = maxAlpha;
    this.pts = []; this.ints = [];
    const g = new THREE.BufferGeometry();
    this.posArr = new Float32Array(n * 2 * 3);
    this.alphaArr = new Float32Array(n * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphaArr, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) } },
      vertexShader: `attribute float aAlpha; varying float vA; void main(){ vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, vA); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.acc = 0;
  }
  push(p, side, intensity, dt) {
    this.acc += dt;
    if (this.acc > 0.025 || this.pts.length < 2) {
      this.acc = 0;
      this.pts.unshift({ p: p.clone(), s: side.clone() });
      this.ints.unshift(intensity);
      if (this.pts.length > this.n) { this.pts.pop(); this.ints.pop(); }
    } else { this.pts[0].p.copy(p); this.pts[0].s.copy(side); this.ints[0] = intensity; }
    this.write();
  }
  clear() { this.pts.length = 0; this.ints.length = 0; this.write(); }
  write() {
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const e = this.pts[Math.min(i, this.pts.length - 1)];
      const a = i < this.pts.length ? this.ints[i] * (1 - i / n) * this.maxAlpha : 0;
      const w = this.width * (1 + i * 0.04);
      if (!e) { this.alphaArr[i * 2] = this.alphaArr[i * 2 + 1] = 0; continue; }
      this.posArr[i * 6] = e.p.x - e.s.x * w; this.posArr[i * 6 + 1] = e.p.y - e.s.y * w; this.posArr[i * 6 + 2] = e.p.z - e.s.z * w;
      this.posArr[i * 6 + 3] = e.p.x + e.s.x * w; this.posArr[i * 6 + 4] = e.p.y + e.s.y * w; this.posArr[i * 6 + 5] = e.p.z + e.s.z * w;
      this.alphaArr[i * 2] = this.alphaArr[i * 2 + 1] = a;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }
  dispose(scene) { scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.smoke = new ParticlePool(scene, 5000, false);
    this.fire = new ParticlePool(scene, 4000, true);
    this.emitters = []; // fumo/fogo contínuo em destroços
    // bolas de fogo
    this.fireballs = [];
    const fbGeo = new THREE.IcosahedronGeometry(1, 2);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(fbGeo, new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.visible = false; scene.add(m);
      this.fireballs.push({ mesh: m, t: 0, life: 0, size: 1 });
    }
    // destroços
    this.debrisMax = 300;
    this.debris = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 }), this.debrisMax);
    this.debris.frustumCulled = false;
    this.debris.castShadow = true;
    this.debrisList = [];
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.debrisMax; i++) { this.debris.setMatrixAt(i, zero); this.debris.setColorAt(i, new THREE.Color(0x333333)); }
    scene.add(this.debris);
    // clarão
    this.flash = new THREE.PointLight(0xffaa55, 0, 380, 0);
    scene.add(this.flash);
    this.flashT = 0;
    this.ribbons = new Set();
  }

  setScale(px) { this.smoke.uniforms.uScale.value = px; this.fire.uniforms.uScale.value = px; }

  ribbon(n = 40, width = 0.35, color = 0xffffff, maxAlpha = 0.5) { const r = new Ribbon(this.scene, n, width, color, maxAlpha); this.ribbons.add(r); return r; }
  removeRibbon(r) { r.dispose(this.scene); this.ribbons.delete(r); }

  fireball(p, size, life = 0.7) {
    const f = this.fireballs.find((x) => !x.mesh.visible) || this.fireballs[0];
    f.mesh.position.copy(p); f.t = 0; f.life = life; f.size = size; f.mesh.visible = true;
  }

  explosion(p, size = 1, kind = 'air') {
    const s = size;
    this.fireball(p, 9 * s, 0.55 + 0.25 * s);
    if (s > 1.2) this.fireball(_v.copy(p).add(_v2.set(rnd(4 * s), rnd(3 * s) + 3 * s, rnd(4 * s))), 6 * s, 0.8);
    for (let i = 0; i < 40 * s; i++) {
      const sp = 20 + Math.random() * 60 * s;
      dir(_v2); this.fire.spawn(p.x, p.y, p.z, _v2.x * sp, _v2.y * sp + (kind === 'ground' ? 20 : 0), _v2.z * sp,
        0.4 + Math.random() * 0.6, 3 * s, 10 * s, 1.0, 0.55 + Math.random() * 0.3, 0.2, 0.9, 2.5, 0);
    }
    for (let i = 0; i < 30 * s; i++) {
      const sp = 50 + Math.random() * 150;
      dir(_v2); this.fire.spawn(p.x, p.y, p.z, _v2.x * sp, _v2.y * sp, _v2.z * sp, 0.3 + Math.random() * 0.5, 0.8, 0.4, 1.0, 0.85, 0.5, 1, 1.5, 30);
    }
    for (let i = 0; i < 26 * s; i++) {
      const sp = 8 + Math.random() * 25 * s;
      dir(_v2); const g = 0.12 + Math.random() * 0.1;
      this.smoke.spawn(p.x + _v2.x * 4 * s, p.y + _v2.y * 4 * s, p.z + _v2.z * 4 * s, _v2.x * sp, _v2.y * sp + 6, _v2.z * sp,
        2.5 + Math.random() * 2.5 * s, 8 * s, 30 * s, g, g, g, 0.75, 0.9, -3);
    }
    if (kind === 'water') {
      for (let i = 0; i < 50 * s; i++) {
        const a = Math.random() * 6.28, r = Math.random() * 12 * s;
        this.smoke.spawn(p.x + Math.cos(a) * r, 0.5, p.z + Math.sin(a) * r, Math.cos(a) * 10, 40 + Math.random() * 60 * s, Math.sin(a) * 10,
          1.5 + Math.random(), 4 * s, 14 * s, 0.92, 0.96, 1.0, 0.85, 0.3, 50);
      }
    }
    const nd = Math.floor(10 * s);
    for (let i = 0; i < nd; i++) this.addDebris(p, 0.5 + Math.random() * 1.2 * s, 40 + Math.random() * 60, i % 2 === 0);
    this.flash.position.copy(p); this.flash.intensity = 8 * Math.min(2, s); this.flashT = 0.25;
  }

  addDebris(p, scale, speed, smoking, color = 0x2a2a2a) {
    let idx = this.debrisList.length < this.debrisMax ? this.debrisList.length : -1;
    if (idx < 0) { const old = this.debrisList.shift(); idx = old.idx; this.debrisList.forEach((d, k) => d); }
    dir(_v2);
    const d = {
      idx, pos: p.clone(), vel: new THREE.Vector3(_v2.x * speed, Math.abs(_v2.y) * speed + 20, _v2.z * speed),
      rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), spin: new THREE.Vector3(rnd(8), rnd(8), rnd(8)),
      scale, life: 0, maxLife: 5 + Math.random() * 3, smoking, landed: false,
    };
    this.debris.setColorAt(idx, _c.set(color));
    this.debris.instanceColor.needsUpdate = true;
    this.debrisList.push(d);
    return d;
  }

  // emissor contínuo (destroço a arder, avião danificado)
  addEmitter(pos, duration, size = 1, fire = true) {
    const e = { pos: pos.clone(), t: 0, duration, size, fire, acc: 0 };
    this.emitters.push(e);
    return e;
  }

  // fumo/fogo ao longo de uma posição móvel (chamar a cada frame)
  trailPuff(p, vel, dt, type, intensity = 1) {
    if (type === 'smoke') {
      if (Math.random() < dt * 40 * intensity) {
        const g = 0.18 + Math.random() * 0.1;
        this.smoke.spawn(p.x, p.y, p.z, vel.x * 0.1 + rnd(2), vel.y * 0.1 + rnd(2) + 2, vel.z * 0.1 + rnd(2), 2.5, 2, 12, g, g, g, 0.6, 0.5, -2);
      }
    } else if (type === 'fire') {
      if (Math.random() < dt * 60 * intensity) {
        this.fire.spawn(p.x, p.y, p.z, vel.x * 0.2 + rnd(3), vel.y * 0.2 + rnd(3), vel.z * 0.2 + rnd(3), 0.35, 2.5, 5, 1, 0.5, 0.15, 0.9, 1, 0);
        const g = 0.1;
        this.smoke.spawn(p.x, p.y, p.z, vel.x * 0.05, vel.y * 0.05 + 3, vel.z * 0.05, 3, 3, 16, g, g, g, 0.7, 0.5, -2);
      }
    } else if (type === 'missile') {
      const g = 0.82;
      this.smoke.spawn(p.x, p.y, p.z, rnd(1.5), rnd(1.5) + 0.5, rnd(1.5), 2.2, 1.2, 7, g, g, g * 1.02, 0.55, 0.8, -0.5);
      this.fire.spawn(p.x, p.y, p.z, vel.x * 0.1, vel.y * 0.1, vel.z * 0.1, 0.06, 2.2, 1.0, 1, 0.75, 0.35, 1, 0, 0);
    } else if (type === 'boost') {
      this.fire.spawn(p.x, p.y, p.z, vel.x * 0.85, vel.y * 0.85, vel.z * 0.85, 0.12, 1.6, 0.5, 1, 0.55, 0.25, 0.6, 0, 0);
    }
  }

  splash(p, small = true) {
    const n = small ? 4 : 20;
    for (let i = 0; i < n; i++) {
      this.smoke.spawn(p.x + rnd(1), 0.4, p.z + rnd(1), rnd(4), 12 + Math.random() * (small ? 18 : 40), rnd(4),
        0.8 + Math.random() * 0.5, small ? 1.2 : 3, small ? 3.5 : 9, 0.95, 0.97, 1.0, 0.8, 0.2, 40);
    }
  }

  dust(p) {
    for (let i = 0; i < 3; i++) {
      this.smoke.spawn(p.x, p.y + 0.5, p.z, rnd(5), 6 + Math.random() * 10, rnd(5), 1 + Math.random(), 1.5, 5, 0.55, 0.47, 0.36, 0.7, 1.2, 6);
    }
    this.fire.spawn(p.x, p.y + 0.5, p.z, rnd(10), 10 + Math.random() * 10, rnd(10), 0.15, 1.2, 0.4, 1, 0.8, 0.4, 1, 0, 30);
  }

  hitSparks(p) {
    for (let i = 0; i < 6; i++) {
      dir(_v2); const sp = 20 + Math.random() * 40;
      this.fire.spawn(p.x, p.y, p.z, _v2.x * sp, _v2.y * sp, _v2.z * sp, 0.2 + Math.random() * 0.2, 0.9, 0.3, 1, 0.8, 0.4, 1, 2, 20);
    }
    this.fire.spawn(p.x, p.y, p.z, 0, 0, 0, 0.12, 4, 7, 1, 0.7, 0.3, 0.9, 0, 0);
  }

  update(dt, world) {
    this.smoke.update(dt); this.fire.update(dt);
    // bolas de fogo
    for (const f of this.fireballs) {
      if (!f.mesh.visible) continue;
      f.t += dt;
      const t = f.t / f.life;
      if (t >= 1) { f.mesh.visible = false; continue; }
      const s = f.size * (0.4 + Math.sqrt(t) * 0.9);
      f.mesh.scale.setScalar(s);
      f.mesh.material.opacity = (1 - t) * (1 - t);
      f.mesh.material.color.setRGB(1, 0.75 - t * 0.45, 0.35 - t * 0.3);
    }
    // clarão
    if (this.flashT > 0) { this.flashT -= dt; this.flash.intensity *= Math.max(0, 1 - dt * 9); if (this.flashT <= 0) this.flash.intensity = 0; }
    // emissores
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      e.t += dt;
      if (e.t > e.duration) { this.emitters.splice(i, 1); continue; }
      const k = 1 - e.t / e.duration;
      e.acc += dt;
      while (e.acc > 0.07) {
        e.acc -= 0.07;
        const g = 0.09 + Math.random() * 0.06;
        this.smoke.spawn(e.pos.x + rnd(2 * e.size), e.pos.y + 1, e.pos.z + rnd(2 * e.size), rnd(2) + 3, 9 + Math.random() * 6, rnd(2) + 1,
          5 + Math.random() * 3, 4 * e.size, 26 * e.size, g, g, g, 0.65 * k + 0.1, 0.2, -1.2);
        if (e.fire && k > 0.25) this.fire.spawn(e.pos.x + rnd(2.5 * e.size), e.pos.y + 1, e.pos.z + rnd(2.5 * e.size), rnd(1), 6 + Math.random() * 6, rnd(1),
          0.6 + Math.random() * 0.4, 3 * e.size, 1.2 * e.size, 1, 0.5, 0.15, 0.85, 0.5, 0);
      }
    }
    // destroços
    let dirty = false;
    for (let i = this.debrisList.length - 1; i >= 0; i--) {
      const d = this.debrisList[i];
      d.life += dt;
      if (d.life > d.maxLife) {
        this.debris.setMatrixAt(d.idx, _m.makeScale(0, 0, 0));
        this.debrisList.splice(i, 1); dirty = true; continue;
      }
      if (!d.landed) {
        d.vel.y -= 30 * dt; d.vel.multiplyScalar(1 - 0.4 * dt);
        d.pos.addScaledVector(d.vel, dt);
        d.rot.x += d.spin.x * dt; d.rot.y += d.spin.y * dt; d.rot.z += d.spin.z * dt;
        const gh = world ? Math.max(world.groundHeight(d.pos.x, d.pos.z), 0) : 0;
        if (d.pos.y < gh) {
          if (gh <= 0.01) { this.splash(d.pos, true); d.maxLife = d.life + 0.05; }
          d.pos.y = gh; d.landed = true;
        }
        if (d.smoking && Math.random() < dt * 30) {
          const g = 0.15; this.smoke.spawn(d.pos.x, d.pos.y, d.pos.z, 0, 2, 0, 1.6, 1.5, 6, g, g, g, 0.6, 0.5, 0);
          this.fire.spawn(d.pos.x, d.pos.y, d.pos.z, 0, 0, 0, 0.2, 2, 0.8, 1, 0.55, 0.2, 0.8, 0, 0);
        }
      }
      const sc = d.scale * (d.life > d.maxLife - 0.5 ? (d.maxLife - d.life) * 2 : 1);
      _q.setFromEuler(d.rot); _s.set(sc, sc * 0.6, sc * 1.4);
      this.debris.setMatrixAt(d.idx, _m.compose(d.pos, _q, _s));
      dirty = true;
    }
    if (dirty) this.debris.instanceMatrix.needsUpdate = true;
  }
}

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();
function rnd(a) { return (Math.random() * 2 - 1) * a; }
function dir(out) {
  const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  return out.set(s * Math.cos(a), u, s * Math.sin(a));
}
