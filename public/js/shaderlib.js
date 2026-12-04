// Pedaços de GLSL partilhados (ruído procedural) e utilitários de material.
import * as THREE from 'three';

export const NOISE_GLSL = /* glsl */`
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash13(i), hash13(i + vec3(1,0,0)), u.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), u.x), u.y);
  float b = mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), u.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), u.x), u.y);
  return mix(a, b, u.z);
}
float fbm2(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; } return s / 0.9375; }
float fbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a * vnoise3(p); p = p * 2.07 + vec3(5.1, 13.7, 3.3); a *= 0.5; } return s / 0.875; }
vec3 srgb(vec3 c){ return pow(c, vec3(2.2)); }
// perturbação de normal a partir de uma altura (bump procedural), em espaço de vista
vec3 perturbN(vec3 surfPos, vec3 surfNorm, float hgt){
  vec3 sx = dFdx(surfPos), sy = dFdy(surfPos);
  vec3 r1 = cross(sy, surfNorm), r2 = cross(surfNorm, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2);
  return normalize(abs(det) * surfNorm - grad);
}
`;

// mapa de ambiente simples (gradiente do céu) para reflexos nos aviões
let _env = null;
export function getEnvMap(renderer) {
  if (_env) return _env;
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vD; void main(){
      vec3 d = normalize(vD);
      vec3 zen = vec3(0.10, 0.28, 0.62), hor = vec3(0.62, 0.74, 0.86), gnd = vec3(0.10, 0.16, 0.20);
      vec3 c = d.y > 0.0 ? mix(hor, zen, pow(d.y, 0.6)) : mix(hor * 0.7, gnd, pow(-d.y, 0.4));
      vec3 sun = normalize(vec3(-0.45, 0.62, 0.42));
      c += vec3(1.0, 0.9, 0.75) * (pow(max(dot(d, sun), 0.0), 300.0) * 25.0 + pow(max(dot(d, sun), 0.0), 8.0) * 0.4);
      gl_FragColor = vec4(c, 1.0);
    }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat));
  const pm = new THREE.PMREMGenerator(renderer);
  _env = pm.fromScene(scene, 0).texture;
  pm.dispose();
  return _env;
}
