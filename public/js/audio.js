// Som sintetizado com WebAudio (sem ficheiros externos).
export class GameAudio {
  constructor() {
    this.ctx = null; this.muted = false; this.listener = null;
    this.lockState = 'none'; this.warn = false; this.beepT = 0; this.warnT = 0;
    this.gunCount = 0;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.connect(this.master); this.out = comp;
    const sr = ctx.sampleRate;
    // ruído branco
    const nb = ctx.createBuffer(1, sr * 2, sr); const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    // tiro de canhão
    const gb = ctx.createBuffer(1, sr * 0.14, sr); const gd = gb.getChannelData(0);
    for (let i = 0; i < gd.length; i++) { const t = i / sr; gd[i] = (Math.random() * 2 - 1) * Math.exp(-t * 45) * 0.8 + Math.sin(2 * Math.PI * 95 * t) * Math.exp(-t * 30) * 0.7; }
    this.gunBuf = gb;
    // explosão (ruído castanho)
    const eb = ctx.createBuffer(1, sr * 3, sr); const ed = eb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < ed.length; i++) {
      const t = i / sr; const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02;
      ed[i] = (last * 3.5 * Math.exp(-t * 1.6) + Math.sin(2 * Math.PI * (55 - t * 12) * t) * Math.exp(-t * 3.5) * 0.8 + w * Math.exp(-t * 18) * 0.5);
    }
    this.boomBuf = eb;

    // motor: osciladores + ruído de vento
    const eg = ctx.createGain(); eg.gain.value = 0; eg.connect(comp); this.engineGain = eg;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; lp.connect(eg); this.engineLP = lp;
    this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth'; this.osc1.frequency.value = 60; this.osc1.connect(lp); this.osc1.start();
    this.osc2 = ctx.createOscillator(); this.osc2.type = 'square'; this.osc2.frequency.value = 90; const o2g = ctx.createGain(); o2g.gain.value = 0.25; this.osc2.connect(o2g); o2g.connect(lp); this.osc2.start();
    const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6; this.windBP = bp;
    const wg = ctx.createGain(); wg.gain.value = 0; this.windGain = wg;
    ns.connect(bp); bp.connect(wg); wg.connect(comp); ns.start();
    // jato (ruído grave)
    const js = ctx.createBufferSource(); js.buffer = nb; js.loop = true;
    const jl = ctx.createBiquadFilter(); jl.type = 'lowpass'; jl.frequency.value = 300; this.jetLP = jl;
    const jg = ctx.createGain(); jg.gain.value = 0; this.jetGain = jg;
    js.connect(jl); jl.connect(jg); jg.connect(comp); js.start();
  }

  setListener(pos) { this.listener = pos; }
  distTo(p) { return this.listener ? this.listener.distanceTo(p) : 0; }
  vol(dist, range = 2500) { const k = Math.max(0, 1 - dist / range); return k * k; }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.55; }

  engine(throttle, speed, boost, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = active ? 1 : 0;
    this.engineGain.gain.setTargetAtTime(on * (0.1 + throttle * 0.08 + (boost ? 0.08 : 0)), t, 0.1);
    this.osc1.frequency.setTargetAtTime(50 + throttle * 45 + (boost ? 30 : 0), t, 0.2);
    this.osc2.frequency.setTargetAtTime(75 + throttle * 70 + (boost ? 45 : 0), t, 0.2);
    this.engineLP.frequency.setTargetAtTime(350 + throttle * 500 + (boost ? 600 : 0), t, 0.2);
    this.windGain.gain.setTargetAtTime(on * Math.min(0.35, speed / 900), t, 0.2);
    this.windBP.frequency.setTargetAtTime(500 + speed * 4, t, 0.2);
    this.jetGain.gain.setTargetAtTime(on * (0.25 + throttle * 0.25 + (boost ? 0.45 : 0)), t, 0.15);
    this.jetLP.frequency.setTargetAtTime(220 + throttle * 250 + (boost ? 500 : 0), t, 0.2);
  }

  play(buf, gain, rate = 1, lp = null) {
    if (!this.ctx || gain <= 0.003) return;
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = gain;
    if (lp) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; s.connect(f); f.connect(g); }
    else s.connect(g);
    g.connect(this.out); s.start();
  }

  gun(dist = 0) { this.play(this.gunBuf, 0.35 * this.vol(dist, 1800), 0.9 + Math.random() * 0.2, dist > 300 ? 1500 : null); }
  explosion(dist = 0, big = false) { this.play(this.boomBuf, (big ? 1.2 : 0.85) * this.vol(dist, 4000), big ? 0.8 : 0.95 + Math.random() * 0.15, dist > 600 ? 900 : null); }
  missileLaunch(dist = 0) {
    if (!this.ctx) return;
    const g = 0.5 * this.vol(dist, 2000); if (g < 0.01) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    const gg = this.ctx.createGain(); const t = this.ctx.currentTime;
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2500, t + 0.5);
    gg.gain.setValueAtTime(g, t); gg.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    s.connect(f); f.connect(gg); gg.connect(this.out); s.start(t); s.stop(t + 1.5);
  }
  beep(freq, dur, gain = 0.12, type = 'square') {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this.ctx.createGain(); const t = this.ctx.currentTime;
    g.gain.setValueAtTime(gain, t); g.gain.setValueAtTime(gain, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.02);
  }
  hit() { this.beep(1800, 0.04, 0.06, 'triangle'); }
  hurt() { this.play(this.gunBuf, 0.4, 0.5, 600); }
  click() { this.beep(900, 0.05, 0.06, 'triangle'); }
  kill() { this.beep(660, 0.09, 0.1, 'triangle'); setTimeout(() => this.beep(990, 0.14, 0.1, 'triangle'), 90); }

  // tons de bloqueio e aviso de míssil
  update(dt, lockState, warn) {
    if (!this.ctx) return;
    this.beepT -= dt; this.warnT -= dt;
    if (lockState === 'locking' && this.beepT <= 0) { this.beep(1000, 0.06, 0.07); this.beepT = 0.18; }
    if (lockState === 'locked' && this.beepT <= 0) { this.beep(1500, 0.1, 0.08); this.beepT = 0.11; }
    if (warn && this.warnT <= 0) { this.beep(2200, 0.05, 0.1, 'sawtooth'); this.warnT = 0.12; }
  }
}
