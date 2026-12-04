// Modelo de voo arcade com "instrutor" que segue a direção de mira do rato.
import * as THREE from 'three';

export const FLIGHT = {
  minSpeed: 85, cruiseMin: 120, cruiseMax: 235, boostSpeed: 340,
  accel: 28, boostAccel: 55,
  pitchRate: 1.55, rollRate: 3.6, yawRate: 0.45,
};

const FWD = new THREE.Vector3(0, 0, -1);
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _l = new THREE.Vector3();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);

export class FlightModel {
  constructor() {
    this.pos = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.speed = 180;
    this.throttle = 0.6;
    this.boost = false;
    this.boostFuel = 1;
    this.aimDir = new THREE.Vector3(0, 0, -1);
    this.rollInput = 0; this.yawInput = 0; this.pitchInput = 0;
    this.turnFactor = 1; // usado pela IA (dificuldade)
    this.pitchRateNow = 0; this.rollRateNow = 0; this.yawRateNow = 0;
    this.g = 1;
    this.stall = false;
  }

  forward(out = new THREE.Vector3()) { return out.copy(FWD).applyQuaternion(this.quat); }
  up(out = new THREE.Vector3()) { return out.set(0, 1, 0).applyQuaternion(this.quat); }
  right(out = new THREE.Vector3()) { return out.set(1, 0, 0).applyQuaternion(this.quat); }

  reset(pos, dir) {
    this.pos.copy(pos);
    this.quat.setFromUnitVectors(FWD, _v.copy(dir).normalize());
    this.aimDir.copy(dir).normalize();
    this.speed = 190; this.throttle = 0.65; this.boost = false; this.boostFuel = 1;
    this.pitchRateNow = this.rollRateNow = this.yawRateNow = 0;
  }

  // calcula comandos (pitch, roll, yaw em -1..1) para apontar o nariz para aimDir
  steer(aimDir) {
    _l.copy(aimDir).applyQuaternion(_q.copy(this.quat).invert()).normalize(); // direção no referencial do avião
    const ahead = -_l.z;
    const angleOff = Math.acos(Math.max(-1, Math.min(1, ahead)));
    let pitch = THREE.MathUtils.clamp(_l.y * 3.2, -1, 1);
    let yaw = THREE.MathUtils.clamp(_l.x * 2.5, -1, 1);
    const aggressiveRoll = THREE.MathUtils.clamp(_l.x * 4, -1, 1);
    const rightY = this.right(_v).y;
    const wingsLevelRoll = THREE.MathUtils.clamp(rightY * 2.5, -1, 1);
    const influence = THREE.MathUtils.clamp(angleOff / THREE.MathUtils.degToRad(9), 0, 1);
    let roll = THREE.MathUtils.lerp(wingsLevelRoll, aggressiveRoll, influence);
    if (ahead < 0) { // alvo atrás: puxar com força
      pitch = _l.y >= -0.2 ? 1 : pitch;
    }
    return { pitch, roll, yaw };
  }

  update(dt) {
    const cmd = this.steer(this.aimDir);
    if (Math.abs(this.rollInput) > 0.01) cmd.roll = this.rollInput;
    if (Math.abs(this.pitchInput) > 0.01) cmd.pitch = this.pitchInput;
    cmd.yaw = THREE.MathUtils.clamp(cmd.yaw + this.yawInput, -1, 1);

    // autoridade de controlo depende da velocidade
    const sp = this.speed;
    let auth = THREE.MathUtils.clamp((sp - 50) / 110, 0.3, 1.0);
    if (sp > 270) auth *= 1 - (sp - 270) / 400;
    auth *= this.turnFactor;
    const pitchDown = cmd.pitch < 0 ? 0.6 : 1;
    const targetP = cmd.pitch * FLIGHT.pitchRate * auth * pitchDown;
    const targetR = cmd.roll * FLIGHT.rollRate * Math.min(1, auth * 1.15);
    const targetY = cmd.yaw * FLIGHT.yawRate * auth;
    const k = 1 - Math.exp(-dt * 7);
    this.pitchRateNow += (targetP - this.pitchRateNow) * k;
    this.rollRateNow += (targetR - this.rollRateNow) * k;
    this.yawRateNow += (targetY - this.yawRateNow) * k;

    this.quat.multiply(_q.setFromAxisAngle(AX, this.pitchRateNow * dt));
    this.quat.multiply(_q.setFromAxisAngle(AY, -this.yawRateNow * dt));
    this.quat.multiply(_q.setFromAxisAngle(AZ, -this.rollRateNow * dt));

    const fwd = this.forward(_v);
    // perda de sustentação: o nariz cai
    this.stall = sp < FLIGHT.minSpeed;
    if (this.stall) {
      const drop = (FLIGHT.minSpeed - sp) / FLIGHT.minSpeed;
      const target = _l.copy(fwd).lerp(new THREE.Vector3(0, -1, 0), Math.min(1, drop * 2.5 * dt)).normalize();
      _q.setFromUnitVectors(fwd, target);
      this.quat.premultiply(_q);
    }
    this.quat.normalize();

    // velocidade
    if (this.boost && this.boostFuel > 0) {
      this.boostFuel = Math.max(0, this.boostFuel - dt / 7);
    } else {
      this.boost = false;
      this.boostFuel = Math.min(1, this.boostFuel + dt / 12);
    }
    const targetSpeed = this.boost ? FLIGHT.boostSpeed : FLIGHT.cruiseMin + (FLIGHT.cruiseMax - FLIGHT.cruiseMin) * this.throttle;
    const acc = this.boost ? FLIGHT.boostAccel : FLIGHT.accel;
    this.speed += THREE.MathUtils.clamp(targetSpeed - this.speed, -acc * dt * 0.8, acc * dt);
    this.speed -= fwd.y * 16 * dt; // subir abranda, mergulhar acelera
    this.speed -= Math.abs(this.pitchRateNow) * 6 * dt; // curvas apertadas perdem energia
    this.speed = THREE.MathUtils.clamp(this.speed, 40, 420);

    this.pos.addScaledVector(fwd, this.speed * dt);
    this.g = 1 + Math.abs(this.pitchRateNow) * this.speed / 9.81;
  }
}
