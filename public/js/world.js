// Mundo: ilhas com montanhas rochosas, desfiladeiro, arcos de pedra, pilares marinhos, oceano, céu e nuvens.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createNoise2D, mulberry32 } from './noise.js';
import { NOISE_GLSL } from './shaderlib.js';

export const WORLD = { half: 4800, N: 360, playRadius: 4500, killRadius: 5300, ceiling: 3000 };
export const SUN_DIR = new THREE.Vector3(-0.45, 0.62, 0.42).normalize();
export const FOG = { color: new THREE.Color(0xb9d0e2), near: 1800, far: 15500 };

const ISLANDS = [
  { x: -1300, z: -700, r: 1550, h: 720 }, // grande ilha com desfiladeiro
  { x: 1500, z: 1000, r: 980, h: 580 },
  { x: 1900, z: -1850, r: 680, h: 230 },
  { x: -500, z: 2150, r: 860, h: 470 },
  { x: -3050, z: 1300, r: 580, h: 200 },
  { x: 3050, z: -200, r: 500, h: 660 },
  { x: 300, z: -3050, r: 760, h: 340 },
  { x: -3150, z: -2650, r: 520, h: 300 },
  { x: 3150, z: 2850, r: 540, h: 260 },
];
// desfiladeiro que atravessa a ilha grande (com água no fundo)
const CANYON = { ax: -2650, az: -1430, bx: 0, bz: 30, w: 200, floor: -12 };

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ material do terreno (procedural)
const TERRAIN_COLOR = /* glsl */`
  vec3 wp = vWPos;
  vec3 wn = normalize(vWNrm);
  float camDist = length(vViewPosition);
  float detailFade = 1.0 - smoothstep(500.0, 2600.0, camDist);
  float slope = 1.0 - wn.y;
  float h = wp.y;
  float nL = fbm2(wp.xz * 0.0024);
  float nM = vnoise(wp.xz * 0.021);
  float nF = mix(0.5, vnoise(wp.xz * 0.19), detailFade);
  float nR = mix(0.5, fbm3(wp * vec3(0.055, 0.13, 0.055)), 0.35 + 0.65 * detailFade);
  float closeFade = 1.0 - smoothstep(60.0, 450.0, camDist);
  float nX = closeFade > 0.0 ? (vnoise3(wp * 0.5) * 0.6 + vnoise3(wp * 1.4) * 0.4 - 0.5) * closeFade : 0.0;
  nR += nX * 0.5;
  // erva com variação, prados secos e manchas de floresta
  vec3 grass = mix(srgb(vec3(0.47, 0.58, 0.25)), srgb(vec3(0.27, 0.43, 0.16)), smoothstep(0.3, 0.72, nL));
  grass = mix(grass, srgb(vec3(0.62, 0.59, 0.34)), smoothstep(0.62, 0.86, nM) * 0.45);
  float forest = smoothstep(0.5, 0.64, fbm2(wp.xz * 0.0062 + 7.0)) * (1.0 - smoothstep(260.0, 380.0, h)) * smoothstep(10.0, 28.0, h);
  grass = mix(grass, srgb(vec3(0.13, 0.25, 0.10)), forest * 0.85);
  grass *= 0.84 + 0.32 * nF;
  // rocha estratificada
  float strata = smoothstep(0.2, 0.8, sin(h * 0.12 + nR * 4.0 + nL * 9.0) * 0.5 + 0.5);
  vec3 rock = mix(srgb(vec3(0.54, 0.5, 0.46)), srgb(vec3(0.43, 0.4, 0.37)), strata * 0.55 + nM * 0.45);
  rock = mix(rock, srgb(vec3(0.6, 0.52, 0.42)), smoothstep(0.6, 0.85, nL) * 0.45);
  rock *= 0.74 + 0.46 * nR;
  vec3 sand = srgb(vec3(0.87, 0.79, 0.6)) * (0.9 + 0.15 * nF);
  vec3 snow = srgb(vec3(0.95, 0.96, 0.99)) * (0.94 + 0.08 * nF);
#ifdef ROCK_ONLY
  float rockW = 1.0; float sandW = 0.0; float snowW = 0.0;
  rock = mix(srgb(vec3(0.66, 0.55, 0.44)), srgb(vec3(0.5, 0.42, 0.35)), strata * 0.5 + nM * 0.5) * (0.74 + 0.46 * nR);
  rock = mix(rock, grass * 0.9, smoothstep(0.65, 0.92, wn.y) * 0.75);
#else
  float rockW = smoothstep(0.24, 0.42, slope + (nM - 0.5) * 0.2);
  rockW = max(rockW, smoothstep(330.0, 440.0, h + nL * 90.0) * 0.9);
  float sandW = (1.0 - smoothstep(4.0, 12.0, h + nM * 6.0)) * (1.0 - smoothstep(0.25, 0.45, slope));
  float snowW = smoothstep(450.0, 540.0, h + nM * 70.0) * (1.0 - smoothstep(0.4, 0.65, slope));
#endif
  vec3 tcol = mix(grass, rock, rockW);
  tcol = mix(tcol, sand, sandW);
  tcol = mix(tcol, snow, snowW);
  float wetK = 1.0 - smoothstep(0.3, 3.0, h);
  tcol *= mix(1.0, 0.6, wetK);
  tcol *= 1.0 - 0.2 * smoothstep(0.55, 0.95, slope);
  diffuseColor.rgb = tcol;
  tcol *= 1.0 + nX * 0.35;
  float bumpH = (nR * 2.6 * rockW + nF * 0.45 * (1.0 - rockW) * (1.0 - snowW)) * detailFade + nX * 0.35 * closeFade;
`;

function terrainMaterial(rockOnly) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0 });
  if (rockOnly) mat.defines = { ROCK_ONLY: 1 };
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 _wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _wp = instanceMatrix * _wp;
        #endif
        vWPos = (modelMatrix * _wp).xyz;
        vWNrm = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', TERRAIN_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.4, wetK) - snowW * 0.25;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = perturbN(-vViewPosition, normal, bumpH);');
  };
  mat.customProgramCacheKey = () => 'terrain-' + (rockOnly ? 'rock' : 'land');
  return mat;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.n1 = createNoise2D(11);
    this.n2 = createNoise2D(23);
    this.n3 = createNoise2D(37);
    this.rocks = []; // colisores de arcos e pilares
    this.time = 0;

    this.buildHeights();
    this.buildTerrain();
    this.buildTrees();
    this.buildRocks();
    this.buildOcean();
    this.buildSky();
    this.buildClouds();
    this.buildLights();
  }

  // ------------------------------------------------------------------ alturas
  // multifractal "erodido": cristas afiadas, vales suaves
  ridged(x, z) {
    let sum = 0, amp = 1, f = 0.0016, weight = 1;
    for (let o = 0; o < 4; o++) {
      let v = 1 - Math.abs(this.n1(x * f + o * 17.3, z * f - o * 9.1));
      v *= v; v *= weight;
      weight = Math.min(1, Math.max(0, v * 1.4));
      sum += v * amp; amp *= 0.4; f *= 1.95;
    }
    return Math.min(1.2, sum / 1.15);
  }

  heightAt(x, z) {
    let best = -70 + 8 * this.n2(x * 0.002, z * 0.002);
    // deformação do domínio para formas mais naturais
    const wx = x + 140 * this.n3(x * 0.0013, z * 0.0013), wz = z + 140 * this.n3(x * 0.0013 + 41, z * 0.0013 - 17);
    let rid = -1;
    for (const isl of ISLANDS) {
      const dx = x - isl.x, dz = z - isl.z;
      let d = Math.sqrt(dx * dx + dz * dz);
      d *= 1 + 0.22 * this.n2(x * 0.0022 + isl.x * 0.01, z * 0.0022);
      if (d >= isl.r) continue;
      const f = 1 - d / isl.r;
      const base = -70 + 86 * smooth(0, 0.2, f);
      if (rid < 0) rid = this.ridged(wx, wz);
      let mount = isl.h * Math.pow(f, 1.75) * (0.3 + 0.85 * rid);
      // erosão: encostas inferiores mais suaves (aluviões)
      mount *= 0.75 + 0.25 * smooth(0.15, 0.6, f);
      const detail = 5 * this.n3(x * 0.014, z * 0.014) * smooth(0.05, 0.3, f);
      const h = base + mount + detail;
      if (h > best) best = h;
    }
    // desfiladeiro
    const c = CANYON;
    const vx = c.bx - c.ax, vz = c.bz - c.az;
    let t = ((x - c.ax) * vx + (z - c.az) * vz) / (vx * vx + vz * vz);
    t = Math.min(1, Math.max(0, t));
    const px = c.ax + vx * t - x, pz = c.az + vz * t - z;
    const cd = Math.sqrt(px * px + pz * pz) + 25 * this.n3(x * 0.006, z * 0.006);
    if (cd < c.w * 1.7 && best > c.floor) {
      const k = smooth(c.w * 0.42, c.w * 1.7, cd);
      best = lerp(c.floor, best, k * k);
    }
    return best;
  }

  buildHeights() {
    const { half, N } = WORLD;
    this.cell = (half * 2) / N;
    this.heights = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        this.heights[j * (N + 1) + i] = this.heightAt(-half + i * this.cell, -half + j * this.cell);
      }
    }
    // suavizar agulhas nas cristas (duas passagens leves só em zonas altas)
    const W = N + 1;
    for (let pass = 0; pass < 2; pass++) {
      const src = this.heights.slice();
      for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
        const k = j * W + i, h = src[k];
        if (h < 60) continue;
        const avg = (src[k - 1] + src[k + 1] + src[k - W] + src[k + W]) * 0.25;
        const w = Math.min(1, (h - 60) / 120) * (h > avg ? 0.55 : 0.3);
        this.heights[k] = h + (avg - h) * w;
      }
    }
  }

  // altura exatamente igual à malha (interpolação triangular)
  groundHeight(x, z) {
    const { half, N } = WORLD;
    const gx = (x + half) / this.cell, gz = (z + half) / this.cell;
    if (gx < 0 || gz < 0 || gx >= N || gz >= N) return -70;
    const i = Math.floor(gx), j = Math.floor(gz);
    const fx = gx - i, fz = gz - j;
    const H = this.heights, W = N + 1;
    const ha = H[j * W + i], hb = H[j * W + i + 1], hc = H[(j + 1) * W + i], hd = H[(j + 1) * W + i + 1];
    if (fx + fz <= 1) return ha + (hb - ha) * fx + (hc - ha) * fz;
    return hd + (hc - hd) * (1 - fx) + (hb - hd) * (1 - fz);
  }

  slopeAt(x, z) {
    const e = 6;
    const dx = this.groundHeight(x + e, z) - this.groundHeight(x - e, z);
    const dz = this.groundHeight(x, z + e) - this.groundHeight(x, z - e);
    return Math.sqrt(dx * dx + dz * dz) / (2 * e);
  }

  inCanyon(x, z, margin = 1) {
    const c = CANYON;
    const vx = c.bx - c.ax, vz = c.bz - c.az;
    let t = ((x - c.ax) * vx + (z - c.az) * vz) / (vx * vx + vz * vz);
    t = Math.min(1, Math.max(0, t));
    const px = c.ax + vx * t - x, pz = c.az + vz * t - z;
    return Math.sqrt(px * px + pz * pz) < c.w * 1.8 * margin;
  }

  // ------------------------------------------------------------------ terreno
  buildTerrain() {
    const { half, N } = WORLD;
    const W = N + 1, H = this.heights, cell = this.cell;
    const pos = new Float32Array(W * W * 3);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const k = (j * W + i) * 3;
      pos[k] = -half + i * cell; pos[k + 1] = H[j * W + i]; pos[k + 2] = -half + j * cell;
    }
    const idx = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
        if (Math.max(H[a], H[b], H[c], H[d]) < -24) continue;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    this.terrain = new THREE.Mesh(geo, terrainMaterial(false));
    this.terrain.receiveShadow = true;
    this.terrain.castShadow = true;
    this.scene.add(this.terrain);
  }

  buildTrees() {
    const rand = mulberry32(4242);
    const paint = (g, hex) => {
      g = g.index ? g.toNonIndexed() : g;
      const cc = new THREE.Color(hex); const n = g.attributes.position.count; const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = cc.r; arr[i * 3 + 1] = cc.g; arr[i * 3 + 2] = cc.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); g.deleteAttribute('uv'); return g;
    };
    // pinheiro: tronco + 4 camadas de ramos
    const pineParts = [paint(new THREE.CylinderGeometry(0.35, 0.7, 6, 6).translate(0, 3, 0), 0x5a3d26)];
    [[4.8, 5.5, 5.5], [3.9, 5, 8.6], [2.9, 4.4, 11.4], [1.8, 3.6, 13.9]].forEach(([r, hh, y], i) => {
      const g = new THREE.ConeGeometry(r, hh, 9, 1).translate(0, y, 0);
      pineParts.push(paint(g, [0x2f5f2c, 0x356a30, 0x3b7434, 0x427d38][i]));
    });
    const pine = mergeGeometries(pineParts);
    // árvore de folha larga: tronco + copa em bolas
    const leafParts = [paint(new THREE.CylinderGeometry(0.45, 0.8, 5, 6).translate(0, 2.5, 0), 0x6b4a2f)];
    [[0, 7.2, 0, 3.6], [1.9, 6.2, 0.8, 2.6], [-1.6, 6.4, -1.0, 2.7], [0.3, 9.0, -0.4, 2.4]].forEach(([x, y, z, r], i) => {
      leafParts.push(paint(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), [0x4c7d30, 0x568a36, 0x46732c, 0x5f9640][i]));
    });
    const leafy = mergeGeometries(leafParts);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: false });
    const MAX = 3200;
    const meshes = [new THREE.InstancedMesh(pine, mat, MAX), new THREE.InstancedMesh(leafy, mat, MAX)];
    const counts = [0, 0];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const col = new THREE.Color();
    for (let tries = 0; tries < 90000 && counts[0] + counts[1] < MAX * 1.4; tries++) {
      const x = (rand() * 2 - 1) * WORLD.half, z = (rand() * 2 - 1) * WORLD.half;
      const h = this.groundHeight(x, z);
      if (h < 14 || h > 360) continue;
      if (this.slopeAt(x, z) > 0.4) continue;
      const cluster = this.n3(x * 0.005, z * 0.005);
      if (cluster < -0.15 && rand() > 0.15) continue; // árvores em bosques
      const type = h > 140 + this.n1(x * 0.01, z * 0.01) * 60 || rand() < 0.3 ? 0 : 1;
      if (counts[type] >= MAX) continue;
      const sc = 0.7 + rand() * 0.75;
      p.set(x, h - 0.6, z);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rand() * 6.28);
      s.set(sc, sc * (0.85 + rand() * 0.4), sc);
      m.compose(p, q, s);
      meshes[type].setMatrixAt(counts[type], m);
      col.setHSL(type ? 0.22 + rand() * 0.07 : 0.3 + rand() * 0.04, 0.35 + rand() * 0.2, 0.42 + rand() * 0.18);
      meshes[type].setColorAt(counts[type], col);
      counts[type]++;
    }
    meshes.forEach((mesh, i) => { mesh.count = counts[i]; mesh.castShadow = true; mesh.receiveShadow = true; this.scene.add(mesh); });
  }

  // ------------------------------------------------------------------ rochas
  rockify(geo, amount, seed) {
    // fundir costuras, deslocar com ruído em várias oitavas e alisar as normais
    geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
    geo = mergeVertices(geo, 0.01);
    geo.computeVertexNormals();
    const p = geo.attributes.position, n = geo.attributes.normal;
    const v = new THREE.Vector3(), nv = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); nv.fromBufferAttribute(n, i);
      const d = this.n2(v.x * 0.025 + seed, v.y * 0.03 + v.z * 0.025) * 0.55
        + this.n3(v.x * 0.07 - v.z * 0.05, v.y * 0.07 + seed) * 0.3
        + this.n1(v.x * 0.18 + v.y * 0.1, v.z * 0.18 - seed) * 0.15;
      v.addScaledVector(nv, d * amount);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  addArch(x, z, y, R, r, rotY, legH, seed) {
    const torus = new THREE.TorusGeometry(R, r, 16, 64, Math.PI);
    const legL = new THREE.CylinderGeometry(r * 1.05, r * 1.6, legH, 16, 6).translate(-R, -legH / 2, 0);
    const legR = new THREE.CylinderGeometry(r * 1.05, r * 1.6, legH, 16, 6).translate(R, -legH / 2, 0);
    const geo = this.rockify(mergeGeometries([torus, legL, legR]), r * 0.34, seed);
    const mesh = new THREE.Mesh(geo, this.rockMat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.scene.add(mesh);
    mesh.updateMatrixWorld();
    this.rocks.push({
      type: 'arch', x, y, z, R, r: r * 0.82, legH,
      inv: mesh.matrixWorld.clone().invert(),
      bound: R + r * 1.7 + 10,
      mesh,
    });
  }

  addPillar(x, z, base, H, rBot, rTop, seed) {
    const geo = this.rockify(new THREE.CylinderGeometry(rTop, rBot, H, 16, 12).translate(0, H / 2, 0), rBot * 0.25, seed);
    const mesh = new THREE.Mesh(geo, this.rockMat);
    mesh.position.set(x, base, z);
    mesh.rotation.y = seed;
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.rocks.push({ type: 'pillar', x, z, base, H, rBot: rBot * 0.85, rTop: rTop * 0.85, bound: Math.max(H, rBot) + 20, y: base + H / 2 });
  }

  buildRocks() {
    this.rockMat = terrainMaterial(true);
    const c = CANYON;
    const ang = Math.atan2(c.bx - c.ax, c.bz - c.az);
    const along = (t) => [c.ax + (c.bx - c.ax) * t, c.az + (c.bz - c.az) * t];
    // arcos no desfiladeiro (voa-se por baixo, ao longo do desfiladeiro)
    let [x, z] = along(0.5); this.addArch(x, z, 30, 230, 46, ang, 260, 1.3);
    [x, z] = along(0.28); this.addArch(x, z, 10, 200, 38, ang + 0.15, 240, 2.1);
    [x, z] = along(0.74); this.addArch(x, z, 20, 215, 40, ang - 0.1, 240, 3.7);
    // arcos marinhos
    const sea = [
      [420, -650, 0.6, 150], [-2300, -150, 1.4, 165], [2350, -1050, 2.4, 140], [900, 2650, 0.2, 155],
      [-1900, 2700, 1.9, 140], [3600, 1200, 0.9, 170], [-3800, -900, 0.3, 150], [1200, -3800, 1.2, 145],
      [2500, 1900, 2.6, 150], [-2600, 500, 0.4, 135], [600, 3700, 1.6, 160],
    ];
    sea.forEach(([sx, sz, rot, R], i) => {
      if (this.groundHeight(sx, sz) > -5) return; // só em mar aberto
      this.addArch(sx, sz, -18, R, 34 + (i % 3) * 5, rot, 120, 5 + i);
    });
    // pilares marinhos em grupos + "portões" de rocha
    const rand = mulberry32(777);
    let placed = 0;
    for (let tries = 0; tries < 2000 && placed < 46; tries++) {
      const px = (rand() * 2 - 1) * 4300, pz = (rand() * 2 - 1) * 4300;
      const h = this.groundHeight(px, pz);
      if (h > -25) continue;
      if (this.rocks.some((r) => Math.hypot(r.x - px, r.z - pz) < 320)) continue;
      const Hh = 120 + rand() * 230, rb = 24 + rand() * 26;
      this.addPillar(px, pz, -50, Hh + 50, rb, rb * (0.35 + rand() * 0.3), placed * 1.7);
      if (rand() < 0.55) {
        const a = rand() * 6.28, gap = 100 + rand() * 50 + rb * 2;
        this.addPillar(px + Math.cos(a) * gap, pz + Math.sin(a) * gap, -50, Hh * (0.75 + rand() * 0.4) + 50, rb * 0.9, rb * 0.4, placed * 2.3 + 1);
      }
      placed++;
    }
  }

  // ------------------------------------------------------------------ colisões
  rockHit(p, radius) {
    for (const r of this.rocks) {
      const dx = p.x - r.x, dz = p.z - r.z;
      if (Math.abs(dx) > r.bound + radius || Math.abs(dz) > r.bound + radius) continue;
      if (r.type === 'pillar') {
        const t = (p.y - r.base) / r.H;
        if (t < 0 || t > 1.02) continue;
        const rr = lerp(r.rBot, r.rTop, Math.min(1, t));
        if (dx * dx + dz * dz < (rr + radius) * (rr + radius)) return true;
      } else {
        _v.copy(p).applyMatrix4(r.inv);
        if (_v.y >= 0) {
          const q = Math.sqrt(_v.x * _v.x + _v.y * _v.y) - r.R;
          if (q * q + _v.z * _v.z < (r.r + radius) * (r.r + radius)) return true;
        } else if (_v.y > -r.legH) {
          const lx = Math.abs(_v.x) - r.R;
          const lr = r.r * 1.25;
          if (lx * lx + _v.z * _v.z < (lr + radius) * (lr + radius)) return true;
        }
      }
    }
    return false;
  }

  // devolve 'ground' | 'water' | 'rock' | null
  collide(p, radius = 3) {
    const g = this.groundHeight(p.x, p.z);
    if (g > 0 && p.y - radius < g) return 'ground';
    if (p.y - radius * 0.5 < 0.5) return 'water';
    if (this.rockHit(p, radius)) return 'rock';
    return null;
  }

  clearanceAt(x, z) { return Math.max(this.groundHeight(x, z), 0); }

  // ------------------------------------------------------------------ oceano
  makeWaterNormals(size = 256) {
    // mapa de normais repetível (soma de ondas com frequências inteiras)
    const rand = mulberry32(31337);
    const waves = [];
    for (let i = 0; i < 28; i++) {
      const a = rand() * Math.PI * 2, f = 2 + Math.floor(rand() * rand() * 22);
      waves.push({ fx: Math.round(Math.cos(a) * f), fy: Math.round(Math.sin(a) * f), amp: 1 / (f + 1.5), ph: rand() * 6.28 });
    }
    const hgt = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let h = 0;
      for (const w of waves) h += w.amp * Math.sin(((w.fx * x + w.fy * y) / size) * Math.PI * 2 + w.ph);
      hgt[y * size + x] = h;
    }
    const data = new Uint8Array(size * size * 4);
    const k = 14;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const hx = hgt[y * size + ((x + 1) % size)] - hgt[y * size + ((x - 1 + size) % size)];
      const hy = hgt[((y + 1) % size) * size + x] - hgt[((y - 1 + size) % size) * size + x];
      const nx = -hx * k, ny = -hy * k, l = Math.sqrt(nx * nx + ny * ny + 1);
      const i = (y * size + x) * 4;
      data[i] = (nx / l * 0.5 + 0.5) * 255; data[i + 1] = (ny / l * 0.5 + 0.5) * 255; data[i + 2] = (1 / l * 0.5 + 0.5) * 255; data[i + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true; tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  buildOcean() {
    const { half, N } = WORLD;
    const W = N + 1;
    const data = new Uint8Array(W * W);
    for (let i = 0; i < W * W; i++) data[i] = Math.max(0, Math.min(255, ((this.heights[i] + 70) / 90) * 255));
    const tex = new THREE.DataTexture(data, W, W, THREE.RedFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;

    this.oceanUniforms = {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uSun: { value: SUN_DIR },
      uFogColor: { value: FOG.color.clone() },
      uFogNear: { value: FOG.near }, uFogFar: { value: FOG.far },
      uDepth: { value: tex },
      uNormalMap: { value: this.makeWaterNormals() },
      uHalf: { value: half },
      uDeep: { value: new THREE.Color(0x0a3560) },
      uMid: { value: new THREE.Color(0x0f6a8c) },
      uShallow: { value: new THREE.Color(0x3cc8bf) },
      uSand: { value: new THREE.Color(0xc9b98c) },
      uHorizon: { value: FOG.color.clone() },
      uZenith: { value: new THREE.Color(0x3a78bd) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      vertexShader: /* glsl */`
        uniform float uTime; uniform vec3 uCenter;
        varying vec3 vWorld; varying vec3 vNormal; varying float vWaveH;
        // ondas geométricas (mesmas de antes) com normal analítica
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.0);
          float fade = 1.0 - smoothstep(4500.0, 6800.0, length(w.xz - uCenter.xz));
          vec2 p = w.xz;
          vec2 k1 = vec2(0.011, 0.007), k2 = vec2(-0.006, 0.015), k3 = vec2(0.022, -0.014);
          float a1 = dot(p, k1) + uTime * 1.1, a2 = dot(p, k2) + uTime * 0.85, a3 = dot(p, k3) + uTime * 1.7;
          float hgt = sin(a1) * 1.5 + sin(a2) * 1.1 + sin(a3) * 0.45;
          vec2 grad = (k1 * cos(a1) * 1.5 + k2 * cos(a2) * 1.1 + k3 * cos(a3) * 0.45) * fade;
          w.y += hgt * fade;
          vWaveH = hgt * fade;
          vNormal = normalize(vec3(-grad.x, 1.0, -grad.y));
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uSun, uFogColor, uDeep, uMid, uShallow, uSand, uHorizon, uZenith;
        uniform float uFogNear, uFogFar, uHalf, uTime;
        uniform sampler2D uDepth, uNormalMap;
        varying vec3 vWorld; varying vec3 vNormal; varying float vWaveH;
        ${NOISE_GLSL}
        void main(){
          float dist = length(cameraPosition - vWorld);
          // pequenas ondulações (duas camadas a deslizar)
          vec2 uv1 = vWorld.xz / 95.0 + vec2(uTime * 0.011, uTime * 0.007);
          vec2 uv2 = vWorld.xz / 33.0 + vec2(-uTime * 0.018, uTime * 0.012);
          vec3 d1 = texture2D(uNormalMap, uv1).xyz * 2.0 - 1.0;
          vec3 d2 = texture2D(uNormalMap, uv2).xyz * 2.0 - 1.0;
          float rip = mix(1.0, 0.3, smoothstep(250.0, 3500.0, dist));
          vec3 n = normalize(vNormal + vec3(d1.x + d2.x * 0.7, 0.0, d1.y + d2.y * 0.7) * 0.42 * rip);

          vec2 uv = (vWorld.xz + uHalf) / (2.0 * uHalf);
          float th = -70.0;
          if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) th = texture2D(uDepth, uv).r * 90.0 - 70.0;
          float depth = max(0.0, -th);

          vec3 V = normalize(cameraPosition - vWorld);
          float NdV = max(dot(n, V), 0.0);
          float fres = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
          vec3 R = reflect(-V, n); R.y = abs(R.y);
          vec3 sky = mix(uHorizon, uZenith, pow(clamp(R.y, 0.0, 1.0), 0.5));
          float sunR = max(dot(R, uSun), 0.0);
          vec3 spec = vec3(1.0, 0.93, 0.8) * (pow(sunR, 700.0) * 40.0 + pow(sunR, 80.0) * 1.1);

          // cor do corpo de água: absorção pela profundidade
          vec3 body = mix(uShallow, uMid, smoothstep(1.0, 14.0, depth));
          body = mix(body, uDeep, smoothstep(14.0, 55.0, depth));
          float diff = max(dot(n, uSun), 0.0) * 0.35 + 0.65;
          body *= diff;
          // luz que atravessa as cristas das ondas
          body += uShallow * 0.18 * smoothstep(0.5, 3.0, vWaveH) * max(dot(V, -uSun) + 0.4, 0.0);
          // areia visível em águas muito baixas
          float sandK = 1.0 - smoothstep(0.0, 3.5, depth);
          body = mix(body, uSand * diff, sandK * 0.75);

          float fn = vnoise(vWorld.xz * 0.07 + vec2(uTime * 0.25, 0.0)) * 0.6 + vnoise(vWorld.xz * 0.27 - uTime * 0.2) * 0.4;
          float shore = smoothstep(3.5, 0.2, depth + (fn - 0.5) * 2.6);
          float band = smoothstep(0.62, 1.0, sin(depth * 1.7 - uTime * 1.5 + fn * 3.0) * 0.5 + 0.5) * smoothstep(7.5, 1.5, depth);
          float caps = smoothstep(2.3, 3.1, vWaveH + fn * 1.3) * (1.0 - smoothstep(700.0, 2500.0, dist));
          float foam = clamp(shore + band * 0.55 + caps * 0.45, 0.0, 1.0) * (0.55 + 0.45 * fn);

          vec3 col = mix(body, sky, fres * (1.0 - sandK * 0.6));
          col += spec * (1.0 - foam);
          col = mix(col, vec3(0.92, 0.95, 0.97) * (0.8 + 0.2 * diff), foam);

          float fog = smoothstep(uFogNear, uFogFar, dist);
          col = mix(col, uFogColor, fog);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(15000, 15000, 170, 170).rotateX(-Math.PI / 2), mat);
    const outer = new THREE.Mesh(new THREE.RingGeometry(7400, 60000, 48, 1).rotateX(-Math.PI / 2), mat);
    inner.frustumCulled = false; outer.frustumCulled = false;
    this.oceanStep = 15000 / 170;
    this.ocean = inner; this.oceanOuter = outer;
    outer.position.y = -0.05;
    this.scene.add(inner, outer);
  }

  // ------------------------------------------------------------------ céu
  buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uSun: { value: SUN_DIR },
        uHorizon: { value: FOG.color.clone() },
        uZenith: { value: new THREE.Color(0x2a64ad) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 uSun, uHorizon, uZenith; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.42));
          col = mix(col, uHorizon * 1.04, exp(-max(h, 0.0) * 22.0) * 0.55); // neblina no horizonte
          if (h < 0.0) col = mix(uHorizon, uHorizon * 0.86, clamp(-h * 4.0, 0.0, 1.0));
          float s = max(dot(d, uSun), 0.0);
          col += vec3(1.0, 0.82, 0.55) * pow(s, 5.0) * 0.16;
          col += vec3(1.0, 0.9, 0.7) * pow(s, 64.0) * 0.55;
          col += vec3(1.0, 0.97, 0.9) * smoothstep(0.99935, 0.99975, s) * 18.0;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(35000, 48, 24), mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
  }

  // ------------------------------------------------------------------ nuvens (cúmulos feitos de "puffs" com sombreamento)
  makeCloudTexture(size = 128) {
    const noise = createNoise2D(91);
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size * 2 - 1, v = (y + 0.5) / size * 2 - 1;
      const d = Math.sqrt(u * u + v * v);
      let n = 0, a = 0.5, f = 2.2;
      for (let o = 0; o < 5; o++) { n += a * noise(u * f + o * 3.1, v * f - o * 1.7); a *= 0.5; f *= 2.1; }
      const radial = Math.max(0, 1 - d);
      const alpha = Math.max(0, Math.min(1, radial * 1.7 * (0.7 + 0.55 * n) - 0.08));
      const i = (y * size + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, (0.55 + n * 0.6) * 255));
      img.data[i + 1] = 255; img.data[i + 2] = 255;
      img.data[i + 3] = alpha * alpha * (3 - 2 * alpha) * 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  }

  buildClouds() {
    const rand = mulberry32(5150);
    const puffs = [];
    for (let c = 0; c < 58; c++) {
      const cx = (rand() * 2 - 1) * 9500, cz = (rand() * 2 - 1) * 9500, cy = 820 + rand() * 420;
      const R = 170 + rand() * 230, H = R * (0.42 + rand() * 0.25);
      const n = Math.floor(20 + R / 12 + rand() * 10);
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2, rr = R * Math.sqrt(rand());
        const top = H * (1 - (rr / R) * (rr / R));
        const py = Math.pow(rand(), 0.7) * top;
        puffs.push({
          x: cx + Math.cos(a) * rr * 1.35, y: cy + py, z: cz + Math.sin(a) * rr * 0.85,
          size: (70 + rand() * 85) * (1 - 0.35 * py / H) * (0.8 + R / 900),
          shade: Math.min(1, py / H + rand() * 0.15), rot: rand() * 6.28,
        });
      }
      // base achatada e escura
      for (let i = 0; i < 6; i++) {
        const a = rand() * Math.PI * 2, rr = R * 0.6 * Math.sqrt(rand());
        puffs.push({ x: cx + Math.cos(a) * rr * 1.3, y: cy - 8, z: cz + Math.sin(a) * rr * 0.8, size: 120 + rand() * 80, shade: 0, rot: rand() * 6.28 });
      }
    }
    const n = puffs.length;
    this.cloudPuffs = puffs;
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    this.cOff = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.cData = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iOffset', this.cOff);
    geo.setAttribute('iData', this.cData);
    geo.instanceCount = n;
    this.cloudUniforms = {
      uTex: { value: this.makeCloudTexture() },
      uDrift: { value: new THREE.Vector3() },
      uSun: { value: SUN_DIR },
      uLit: { value: new THREE.Color(0xf4f6fa) },
      uShadow: { value: new THREE.Color(0x8494ab) },
      uFogColor: { value: FOG.color.clone() },
      uFogNear: { value: FOG.near }, uFogFar: { value: FOG.far },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.cloudUniforms,
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */`
        attribute vec3 iOffset; attribute vec3 iData; // tamanho, sombreamento, rotação
        uniform vec3 uDrift, uSun; uniform float uFogNear, uFogFar;
        varying vec2 vUv; varying float vShade, vFog, vNear, vSunF, vLocalY;
        void main(){
          vec3 wc = iOffset + uDrift;
          vec4 mv = viewMatrix * vec4(wc, 1.0);
          float c = cos(iData.z), s = sin(iData.z);
          vec2 p = position.xy * iData.x;
          vec2 rp = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
          mv.xy += rp;
          gl_Position = projectionMatrix * mv;
          vUv = uv; vShade = iData.y;
          vLocalY = rp.y / iData.x;
          float d = -mv.z;
          vFog = smoothstep(uFogNear, uFogFar * 1.5, d) * 0.9;
          vNear = smoothstep(25.0, 220.0, d);
          vec3 vd = normalize(wc - cameraPosition);
          vSunF = pow(max(dot(vd, uSun), 0.0), 5.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uTex; uniform vec3 uLit, uShadow, uFogColor;
        varying vec2 vUv; varying float vShade, vFog, vNear, vSunF, vLocalY;
        void main(){
          vec4 t = texture2D(uTex, vUv);
          float a = t.a * vNear;
          if (a < 0.01) discard;
          float k = clamp(vShade * 0.7 + 0.18 + (t.r - 0.5) * 0.55 + vLocalY * 0.45, 0.0, 1.0);
          vec3 col = mix(uShadow, uLit, k);
          col += vec3(1.0, 0.88, 0.7) * vSunF * 0.45 * (1.0 - t.a * 0.7);
          col = mix(col, uFogColor, vFog);
          gl_FragColor = vec4(col, a * 0.95);
        }`,
    });
    this.clouds = new THREE.Mesh(geo, mat);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 3;
    this.scene.add(this.clouds);
    this.cloudOrder = puffs.map((_, i) => i);
    this.cloudSortT = 0;
    this.sortClouds(new THREE.Vector3(0, 500, 0));
  }

  sortClouds(cam) {
    const P = this.cloudPuffs, d = this.cloudUniforms.uDrift.value;
    const dist = new Float32Array(P.length);
    for (let i = 0; i < P.length; i++) {
      const dx = P[i].x + d.x - cam.x, dy = P[i].y - cam.y, dz = P[i].z + d.z - cam.z;
      dist[i] = dx * dx + dy * dy + dz * dz;
    }
    this.cloudOrder.sort((a, b) => dist[b] - dist[a]);
    const o = this.cOff.array, dd = this.cData.array;
    for (let k = 0; k < this.cloudOrder.length; k++) {
      const p = P[this.cloudOrder[k]];
      o[k * 3] = p.x; o[k * 3 + 1] = p.y; o[k * 3 + 2] = p.z;
      dd[k * 3] = p.size; dd[k * 3 + 1] = p.shade; dd[k * 3 + 2] = p.rot;
    }
    this.cOff.needsUpdate = true; this.cData.needsUpdate = true;
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xcfe2ff, 0x55603f, 1.05);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 2.8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const s = 280;
    Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 10, far: 4000 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.8;
    this.scene.add(this.sun, this.sun.target);
    this.scene.fog = new THREE.Fog(FOG.color, FOG.near, FOG.far);
  }

  update(dt, camera, focus) {
    this.time += dt;
    this.oceanUniforms.uTime.value = this.time;
    const st = this.oceanStep;
    this.ocean.position.set(Math.round(camera.position.x / st) * st, 0, Math.round(camera.position.z / st) * st);
    this.oceanOuter.position.x = this.ocean.position.x; this.oceanOuter.position.z = this.ocean.position.z;
    this.oceanUniforms.uCenter.value.copy(this.ocean.position);
    this.sky.position.copy(camera.position);
    const snap = 4;
    const fx = Math.round(focus.x / snap) * snap, fy = Math.round(focus.y / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    this.sun.target.position.set(fx, fy, fz);
    this.sun.position.set(fx + SUN_DIR.x * 1500, fy + SUN_DIR.y * 1500, fz + SUN_DIR.z * 1500);
    this.cloudUniforms.uDrift.value.set(this.time * 5, 0, this.time * 1.5);
    this.cloudSortT -= dt;
    if (this.cloudSortT <= 0) { this.cloudSortT = 0.2; this.sortClouds(camera.position); }
  }

  // mapa para o radar
  makeMapCanvas(size = 512) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    const { half } = WORLD;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const wx = -half + (x / size) * half * 2, wz = -half + (y / size) * half * 2;
        const h = this.groundHeight(wx, wz);
        let r, g, b, a = 255;
        if (h <= 0) { const d = Math.min(1, -h / 40); r = 20 + 20 * (1 - d); g = 60 + 70 * (1 - d); b = 90 + 40 * (1 - d); a = 150; }
        else if (h < 12) { r = 200; g = 190; b = 140; }
        else if (h < 300) { const k = h / 300; r = 70 + 60 * k; g = 120 + 10 * k; b = 60 + 50 * k; }
        else { r = 170; g = 165; b = 160; }
        const i = (y * size + x) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }
}

const _v = new THREE.Vector3();
