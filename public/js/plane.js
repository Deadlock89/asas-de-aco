// Modelo detalhado do caça (desenho original) + pinturas procedurais.
// Convenção: nariz aponta para -Z, cima é +Y, asa direita é +X.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL } from './shaderlib.js';

export const SKINS = [
  { name: 'Cinzento Naval', camo: [0x8b96a1, 0x76828e], belly: 0xc4ccd3, accent: 0xd23b2b, nose: 0x3b4046, seed: 1 },
  { name: 'Selva', camo: [0x5b6a3a, 0x3c4628, 0x7a6f45], belly: 0xb3b096, accent: 0xe8c33a, nose: 0x2c3027, seed: 2 },
  { name: 'Deserto', camo: [0xc4a46c, 0x9a7748, 0xdcc391], belly: 0xe3d6b8, accent: 0x2b6cb0, nose: 0x4a3d2c, seed: 3 },
  { name: 'Noite', camo: [0x2a2f3a, 0x1b1f27], belly: 0x394050, accent: 0xff4d3d, nose: 0x15171c, seed: 4 },
  { name: 'Ártico', camo: [0xe6ecf1, 0xa7b3bd, 0xffffff], belly: 0xf2f5f7, accent: 0x2a7bd4, nose: 0x5b6670, seed: 5 },
  { name: 'Fénix', camo: [0xb3221e, 0x861915], belly: 0xeee4d6, accent: 0xf5c518, nose: 0x222222, seed: 6 },
];

let ENV = null;
export function setPlaneEnvironment(tex) { ENV = tex; }

// ------------------------------------------------------------------ geometria
const _c = new THREE.Color();
// converte para não indexado e acrescenta cor + máscara de pintura por triângulo
function finish(geo, { color = 0xffffff, paint = 1, face = null } = {}) {
  let g = geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position, n = g.attributes.normal;
  const cols = new Float32Array(p.count * 3), pm = new Float32Array(p.count);
  const cen = new THREE.Vector3(), nn = new THREE.Vector3();
  const base = new THREE.Color(color);
  for (let i = 0; i < p.count; i += 3) {
    cen.set(0, 0, 0); nn.set(0, 0, 0);
    for (let k = 0; k < 3; k++) {
      cen.x += p.getX(i + k); cen.y += p.getY(i + k); cen.z += p.getZ(i + k);
      nn.x += n.getX(i + k); nn.y += n.getY(i + k); nn.z += n.getZ(i + k);
    }
    cen.multiplyScalar(1 / 3); nn.normalize();
    let c = base, pv = paint;
    if (face) { const r = face(cen, nn); if (r) { c = _c.set(r.color); pv = r.paint ?? 0; } }
    for (let k = 0; k < 3; k++) { cols[(i + k) * 3] = c.r; cols[(i + k) * 3 + 1] = c.g; cols[(i + k) * 3 + 2] = c.b; pm[i + k] = pv; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.setAttribute('aPaint', new THREE.BufferAttribute(pm, 1));
  return g;
}

// secção transversal superelíptica (fundo mais achatado)
function ring(w, h, y, z, pw, seg) {
  const pts = [];
  for (let k = 0; k < seg; k++) {
    const t = (k / seg) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    const ex = Math.sign(c) * Math.pow(Math.abs(c), pw);
    let ey = Math.sign(s) * Math.pow(Math.abs(s), pw);
    if (ey < 0) ey *= 0.92; // barriga ligeiramente mais plana
    pts.push([ex * w, ey * h + y, z]);
  }
  return pts;
}

// loft suave a partir de estações [z, meia-largura, meia-altura, y, expoente]
function loft(stations, seg = 28, capStart = false, capEnd = false) {
  const pos = [], idx = [];
  stations.forEach(([z, w, h, y, pw]) => ring(w, h, y, z, pw, seg).forEach((p) => pos.push(...p)));
  for (let s = 0; s < stations.length - 1; s++) {
    for (let k = 0; k < seg; k++) {
      const a = s * seg + k, b = s * seg + ((k + 1) % seg), c = a + seg, d = b + seg;
      idx.push(a, c, b, b, c, d);
    }
  }
  const addCap = (s, flip) => {
    const ci = pos.length / 3;
    const [z, , , y] = stations[s];
    pos.push(0, y, z);
    for (let k = 0; k < seg; k++) {
      const a = s * seg + k, b = s * seg + ((k + 1) % seg);
      if (flip) idx.push(a, b, ci); else idx.push(a, ci, b);
    }
  };
  if (capStart) addCap(0, true);
  if (capEnd) addCap(stations.length - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function flatShape(points, depth, bevel = 0.05, segs = 2) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) s.lineTo(points[i][0], points[i][1]);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: segs, steps: 1 });
}

// asa no plano XZ (pontos [x, z]), espessura em Y
function wingGeo(points, thick, bevel = 0.05) {
  const g = flatShape(points, thick, bevel);
  g.rotateX(Math.PI / 2);
  g.translate(0, thick / 2, 0);
  return g;
}

function missileGeo() {
  // corpo torneado (lathe) com cabeça de guiamento
  const prof = [[0, -1.58], [0.045, -1.5], [0.09, -1.36], [0.125, -1.18], [0.14, -1.02], [0.14, 1.18], [0.115, 1.3], [0.07, 1.32], [0, 1.32]];
  const body = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 18).rotateX(Math.PI / 2);
  const parts = [finish(body, {
    face: (c) => c.z < -1.12 ? { color: 0x3b4148 } : (c.z > -0.95 && c.z < -0.75) ? { color: 0xd8b13a } : (c.z > 1.15 ? { color: 0x2b2b2b } : { color: 0xeceff1 }),
  })];
  for (let i = 0; i < 4; i++) {
    const rot = (i * Math.PI) / 2 + Math.PI / 4;
    parts.push(finish(new THREE.BoxGeometry(0.018, 0.36, 0.5).translate(0, 0.2, 1.0).rotateZ(rot), { color: 0x9aa1a7 }));
    parts.push(finish(new THREE.BoxGeometry(0.018, 0.2, 0.28).translate(0, 0.13, -0.7).rotateZ(rot), { color: 0x9aa1a7 }));
  }
  const g = mergeGeometries(parts);
  g.deleteAttribute('aPaint');
  return g;
}
let _missileGeo = null;
export function getMissileGeo() { return _missileGeo || (_missileGeo = missileGeo()); }

// ------------------------------------------------------------------ materiais
const PAINT_FRAG = /* glsl */`
  if (vPaint > 0.5) {
    vec3 cp = vObj * vec3(0.3, 0.28, 0.24) + vec3(uSeed * 7.3, uSeed * 3.1, uSeed * 5.7);
    float n = fbm3(cp);
    vec3 pc = uC0;
    if (uN > 1.5) pc = mix(pc, uC1, smoothstep(0.475, 0.49, n));
    if (uN > 2.5) pc = mix(pc, uC2, smoothstep(0.6, 0.615, n));
    float belly = 1.0 - smoothstep(-0.48, -0.22, normalize(vObjN).y);
    pc = mix(pc, uBelly, belly);
    // linhas de painéis (anti-serrilhadas, desaparecem ao longe)
    float lz = vObj.z / 1.25;
    float fz = fwidth(lz);
    float dz = min(fract(lz), 1.0 - fract(lz));
    float line = (1.0 - smoothstep(0.012, 0.012 + fz * 1.2, dz)) * (1.0 - smoothstep(0.03, 0.12, fz));
    float lx = (vObj.x + 0.2) / 1.6;
    float fx = fwidth(lx);
    float dx = min(fract(lx), 1.0 - fract(lx));
    line = max(line, (1.0 - smoothstep(0.01, 0.01 + fx * 1.2, dx)) * (1.0 - smoothstep(0.03, 0.12, fx)) * step(0.6, abs(normalize(vObjN).y)));
    pc *= 1.0 - 0.32 * line;
    // sujidade e desgaste
    pc *= 0.9 + 0.14 * vnoise3(vObj * 3.1);
    // fuligem do escape
    pc = mix(pc, pc * 0.5, smoothstep(5.2, 7.4, vObj.z) * (1.0 - abs(vObj.x) * 0.5));
    diffuseColor.rgb = pc;
  }
`;

const matCache = new Map();
function paintMaterial(skin, skinIndex) {
  if (matCache.has(skinIndex)) return matCache.get(skinIndex);
  const c = skin.camo.map((h) => new THREE.Color(h));
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.18, envMap: ENV, envMapIntensity: 0.6 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uC0: { value: c[0] }, uC1: { value: c[1] || c[0] }, uC2: { value: c[2] || c[0] },
      uN: { value: c.length }, uBelly: { value: new THREE.Color(skin.belly) }, uSeed: { value: skin.seed },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPaint;\nvarying float vPaint;\nvarying vec3 vObj;\nvarying vec3 vObjN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = aPaint; vObj = position; vObjN = objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vPaint;\nvarying vec3 vObj;\nvarying vec3 vObjN;\nuniform vec3 uC0, uC1, uC2, uBelly;\nuniform float uN, uSeed;\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + PAINT_FRAG)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = vPaint > 0.5 ? 0.5 + 0.15 * vnoise3(vObj * 2.0) : 0.38;');
  };
  m.customProgramCacheKey = () => 'planepaint';
  matCache.set(skinIndex, m);
  return m;
}

const FLAME_VERT = `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
  void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const FLAME_FRAG = `uniform float uI, uBoost, uTime; uniform vec3 uCore, uOuter; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
  void main(){
    float t = vUv.y;
    float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.5);
    float diamonds = uBoost * (0.55 + 0.45 * sin(t * 34.0 - uTime * 20.0));
    vec3 col = mix(uCore, uOuter, smoothstep(0.0, 0.55, t)) * (1.0 + diamonds * 0.6);
    float a = pow(1.0 - t, 1.6) * edge * uI;
    gl_FragColor = vec4(col * a, a);
  }`;

function flameMaterial(core, outer) {
  return new THREE.ShaderMaterial({
    uniforms: { uI: { value: 0.5 }, uBoost: { value: 0 }, uTime: { value: 0 }, uCore: { value: core }, uOuter: { value: outer } },
    vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
}

// ------------------------------------------------------------------ avião
const bodyCache = new Map();

function buildBody(skin) {
  const accent = skin.accent, nose = skin.nose;
  const dark = 0x1c1f24, metal = 0x6b7278;
  const parts = [];
  const P = (g, opts) => parts.push(finish(g, opts));

  // fuselagem (radome + corpo)
  P(loft([
    [-9.0, 0.02, 0.02, -0.07, 1], [-8.6, 0.16, 0.15, -0.06, 1], [-8.0, 0.29, 0.27, -0.05, 1], [-7.3, 0.41, 0.39, -0.03, 0.97],
  ], 28, true), { color: nose, paint: 0 });
  P(loft([
    [-7.3, 0.41, 0.39, -0.03, 0.97], [-7.15, 0.429, 0.407, -0.026, 0.966], [-6.95, 0.455, 0.43, -0.02, 0.96],
    [-6.6, 0.5, 0.47, -0.01, 0.95], [-5.4, 0.64, 0.6, 0.02, 0.9], [-4.2, 0.76, 0.69, 0.05, 0.85],
    [-3.0, 0.86, 0.75, 0.06, 0.8], [-1.6, 0.98, 0.77, 0.03, 0.75], [0.0, 1.14, 0.76, -0.02, 0.7], [1.8, 1.22, 0.74, -0.04, 0.7],
    [3.6, 1.19, 0.72, -0.03, 0.72], [5.0, 1.06, 0.68, 0.0, 0.75], [6.2, 0.88, 0.62, 0.03, 0.8], [7.1, 0.75, 0.58, 0.05, 0.85],
  ], 28), {
    face: (c) => (c.z > -7.15 && c.z < -6.95 ? { color: accent } : null),
  });
  // espinha dorsal
  P(new THREE.CapsuleGeometry(0.34, 5.2, 4, 14).rotateX(Math.PI / 2).scale(1, 0.55, 1).translate(0, 0.66, 2.6), {});
  // base do cockpit e trilhos da cobertura
  P(new THREE.BoxGeometry(0.98, 0.3, 4.1).translate(0, 0.62, -3.5), { color: dark, paint: 0 });
  for (const s of [-1, 1]) P(new THREE.BoxGeometry(0.06, 0.08, 4.2).translate(s * 0.53, 0.7, -3.5), { color: 0x2a2e33, paint: 0 });

  // entradas de ar com rampa inclinada
  for (const s of [-1, 1]) {
    const box = new THREE.BoxGeometry(0.74, 1.0, 3.6, 1, 2, 2);
    const p = box.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i);
      if (z < 0) p.setZ(i, z - (y + 0.5) * 0.45);
      if (Math.abs(p.getX(i)) > 0.3) p.setX(i, p.getX(i) * (1 - (y + 0.5) * 0.12));
    }
    box.computeVertexNormals();
    box.translate(s * 1.32, -0.22, -0.2);
    P(box, { face: (c, n) => (n.z < -0.55 ? { color: 0x0b0c0e } : null) });
    P(new THREE.BoxGeometry(0.05, 0.85, 2.0).translate(s * 0.93, -0.2, -1.3), { color: metal, paint: 0 }); // placa separadora
    P(new THREE.BoxGeometry(0.62, 0.86, 0.05).translate(s * 1.33, -0.2, -1.6), { color: 0x2f3338, paint: 0 }); // fundo da entrada
  }

  // asas
  const wingPts = [[0.9, -1.4], [6.7, 2.7], [6.7, 4.0], [0.9, 4.7]];
  P(wingGeo(wingPts, 0.16).translate(0, -0.16, 0), {});
  P(wingGeo(wingPts.map(([x, z]) => [-x, z]), 0.16).translate(0, -0.16, 0), {});
  for (const s of [-1, 1]) {
    P(new THREE.BoxGeometry(0.14, 0.2, 1.5).translate(s * 6.76, -0.1, 3.35), { color: accent, paint: 0 }); // calhas nas pontas
    P(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 8).rotateX(Math.PI / 2).translate(s * 6.76, -0.1, 2.3), { color: metal, paint: 0 });
  }
  // extensões do bordo de ataque
  const lerx = [[0.6, -5.4], [1.35, -1.6], [0.6, -1.2]];
  P(wingGeo(lerx, 0.08, 0.03).translate(0, 0.0, 0), {});
  P(wingGeo(lerx.map(([x, z]) => [-x, z]), 0.08, 0.03).translate(0, 0.0, 0), {});
  // estabilizadores horizontais
  const stab = [[0.9, 4.6], [3.7, 6.5], [3.7, 7.4], [0.9, 7.5]];
  P(wingGeo(stab, 0.12, 0.04).translate(0, -0.05, 0), {});
  P(wingGeo(stab.map(([x, z]) => [-x, z]), 0.12, 0.04).translate(0, -0.05, 0), {});
  // derivas verticais duplas inclinadas
  for (const s of [-1, 1]) {
    const fin = flatShape([[3.4, 0], [5.6, 3.5], [6.7, 3.5], [7.1, 0]], 0.12, 0.04);
    fin.rotateY(-Math.PI / 2); fin.translate(0.06, 0, 0); fin.rotateZ(-s * 0.24); fin.translate(s * 0.85, 0.45, 0);
    P(fin, { face: (c) => (c.y > 3.3 ? { color: accent } : c.y > 3.15 ? { color: 0xf2f2f2 } : null) });
    // barbatanas ventrais
    const vf = flatShape([[4.6, 0], [5.6, -0.7], [6.3, -0.7], [6.4, 0]], 0.07, 0.02, 1);
    vf.rotateY(-Math.PI / 2); vf.translate(0.035, 0, 0); vf.rotateZ(s * 0.35); vf.translate(s * 0.7, -0.45, 0);
    P(vf, {});
  }
  // pilões
  for (const x of [-4.3, -2.7, 2.7, 4.3]) P(new THREE.BoxGeometry(0.12, 0.26, 1.6).translate(x, -0.41, 1.8), { color: metal, paint: 0 });
  // sonda pitot, antenas, porta do canhão
  P(new THREE.CylinderGeometry(0.025, 0.035, 1.1, 6).rotateX(Math.PI / 2).translate(0, -0.07, -9.5), { color: 0x9aa1a7, paint: 0 });
  P(new THREE.BoxGeometry(0.04, 0.32, 0.22).translate(0, 1.0, 1.2), { color: dark, paint: 0 });
  P(new THREE.BoxGeometry(0.04, 0.22, 0.18).translate(0, -0.78, -1.0), { color: dark, paint: 0 });
  P(new THREE.BoxGeometry(0.06, 0.12, 0.45).translate(-0.86, 0.16, -4.6), { color: 0x0b0c0e, paint: 0 });
  // anel de titânio junto ao escape
  P(new THREE.CylinderGeometry(0.76, 0.78, 0.5, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0.05, 6.95), { color: 0x6d5f50, paint: 0 });

  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
}

export function buildPlane(skinIndex = 0) {
  const si = skinIndex % SKINS.length;
  const skin = SKINS[si];
  let body = bodyCache.get(si);
  if (!body) { body = buildBody(skin); bodyCache.set(si, body); }

  const group = new THREE.Group();
  const bodyMat = paintMaterial(skin, si);
  const bodyMesh = new THREE.Mesh(body, bodyMat);
  bodyMesh.castShadow = true; bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // interior do cockpit + piloto
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 10), new THREE.MeshStandardMaterial({ color: 0xe9e9e9, roughness: 0.35 }));
  helmet.position.set(0, 1.0, -3.25);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.205, 14, 8, -1.0, 2.0, 1.0, 0.95), new THREE.MeshStandardMaterial({ color: 0xc98a1f, metalness: 0.9, roughness: 0.12, envMap: ENV }));
  visor.rotation.y = Math.PI; visor.position.set(0, 1.0, -3.31);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.28), new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.8 }));
  seat.position.set(0, 0.78, -2.95);
  const hud = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.24), new THREE.MeshBasicMaterial({ color: 0x5cff9a, transparent: true, opacity: 0.35, toneMapped: false, depthWrite: false }));
  hud.position.set(0, 1.0, -4.15); hud.rotation.x = -0.35;
  group.add(helmet, visor, seat, hud);

  // cobertura em vidro com reflexos
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.56, 0.62, 2.05),
    new THREE.MeshStandardMaterial({ color: 0x1a3448, metalness: 0.25, roughness: 0.04, transparent: true, opacity: 0.5, envMap: ENV, envMapIntensity: 2.2, depthWrite: false })
  );
  canopy.position.set(0, 0.7, -3.55);
  canopy.renderOrder = 2;
  group.add(canopy);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.5, metalness: 0.4 });
  const frame = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 32, Math.PI).scale(0.535, 0.59, 1), frameMat);
  frame.position.set(0, 0.7, -2.9);
  group.add(frame);

  // tubeira com pétalas (metal escuro)
  const nozGeo = new THREE.CylinderGeometry(0.64, 0.76, 1.5, 36, 1, true);
  const np = nozGeo.attributes.position;
  for (let i = 0; i < np.count; i++) {
    const x = np.getX(i), z = np.getZ(i), a = Math.atan2(z, x);
    const k = 1 + 0.035 * Math.max(0, Math.cos(a * 12));
    np.setX(i, x * k); np.setZ(i, z * k);
  }
  nozGeo.computeVertexNormals();
  nozGeo.rotateX(Math.PI / 2);
  const nozzle = new THREE.Mesh(nozGeo, new THREE.MeshStandardMaterial({ color: 0x5a5c60, metalness: 0.85, roughness: 0.38, envMap: ENV, side: THREE.DoubleSide }));
  nozzle.position.set(0, 0.05, 7.85);
  nozzle.castShadow = true;
  group.add(nozzle);
  const innerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.55, 0.18), toneMapped: false });
  const inner = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), innerMat);
  inner.position.set(0, 0.05, 7.3);
  group.add(inner);

  // chama: núcleo azulado + envelope laranja, com "diamantes" no turbo
  const flame = new THREE.Group();
  const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
    flameMaterial(new THREE.Color(2.4, 1.3, 0.5), new THREE.Color(1.6, 0.4, 0.08)));
  const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1, 16, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5),
    flameMaterial(new THREE.Color(2.2, 2.6, 3.2), new THREE.Color(1.2, 0.8, 1.6)));
  flame.add(flameOuter, flameInner);
  flame.position.set(0, 0.05, 8.55);
  group.add(flame);

  // mísseis visíveis nos pilões
  const missiles = [];
  const mmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2, envMap: ENV, envMapIntensity: 0.5 });
  for (const x of [-4.3, 4.3, -2.7, 2.7]) {
    const m = new THREE.Mesh(getMissileGeo(), mmat);
    m.position.set(x, -0.66, 1.6);
    m.castShadow = true;
    group.add(m);
    missiles.push(m);
  }

  // insígnias nas asas
  const decal = (color) => new THREE.MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const s of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.CircleGeometry(0.72, 28).rotateX(-Math.PI / 2), decal(skin.accent));
    r.position.set(s * 4.6, -0.026, 2.75);
    const ri = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24).rotateX(-Math.PI / 2), decal(0xf4f4f4));
    ri.position.set(s * 4.6, -0.022, 2.75);
    group.add(r, ri);
  }

  // luzes de navegação e anticolisão
  const light = (c, x, y, z, r = 0.11) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(x, y, z); group.add(m); return m; };
  light(new THREE.Color(3, 0.3, 0.3), -6.84, -0.1, 2.75);
  light(new THREE.Color(0.3, 3, 0.6), 6.84, -0.1, 2.75);
  const beacon = light(new THREE.Color(4, 4, 4), 0, 1.0, 1.6, 0.07);

  return {
    group, flame, flameOuter, flameInner, missiles, bodyMat, inner, beacon,
    wingtipL: new THREE.Vector3(-6.8, 0, 3.6),
    wingtipR: new THREE.Vector3(6.8, 0, 3.6),
    gunL: new THREE.Vector3(-1.1, 0.1, -4.5),
    gunR: new THREE.Vector3(1.1, 0.1, -4.5),
    exhaust: new THREE.Vector3(0, 0.05, 8.6),
  };
}

export function setFlame(model, throttle, boost, t) {
  const flick = 1 + Math.sin(t * 60) * 0.05 + Math.sin(t * 37) * 0.04;
  const len = (boost ? 6.0 : 1.3 + throttle * 1.7) * flick;
  const w = boost ? 1.05 : 0.8 + throttle * 0.15;
  model.flame.scale.set(w, w, len);
  const o = model.flameOuter.material.uniforms, i = model.flameInner.material.uniforms;
  o.uI.value = boost ? 1.0 : 0.25 + throttle * 0.35;
  i.uI.value = boost ? 1.0 : 0.45 + throttle * 0.35;
  o.uBoost.value = i.uBoost.value = boost ? 1 : 0;
  o.uTime.value = i.uTime.value = t;
  const h = 0.6 + throttle * 0.8 + (boost ? 1.2 : 0);
  model.inner.material.color.setRGB(1.0 * h, 0.4 * h, 0.13 * h);
  model.beacon.visible = Math.floor(t * 1.2 % 1 * 10) === 0;
}
