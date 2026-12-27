// Sounds generated in the browser (no audio files). Starts after a user tap, as browsers require.
export class Ambience {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.ctx = null;
    this.gain = null;
    this.noise = null;
    this.eng = null;
  }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    // Brown noise buffer, 4 seconds, looped for wind and reused for impacts.
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    this.noise = buf;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 300;
    lfo.connect(lfoGain);
    lfoGain.connect(lp.frequency);

    const gain = ctx.createGain();
    gain.gain.value = this.enabled ? 0.35 : 0;
    src.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    lfo.start();
    this.gain = gain;
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.gain) this.gain.gain.setTargetAtTime(on ? 0.35 : 0, this.ctx.currentTime, 0.2);
    if (this.eng && !on) this.eng.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }

  engineOn() {
    if (!this.ctx || this.eng) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 40;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 650;
    const g = ctx.createGain();
    g.gain.value = 0;
    osc.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    osc.start();
    this.eng = { osc, f, g };
  }

  // rpm 0..1 from speed; load 0..1 from throttle.
  engineSet(rpm, load) {
    if (!this.eng || !this.ctx) return;
    const t = this.ctx.currentTime;
    const r = Math.min(1, Math.max(0, rpm));
    this.eng.osc.frequency.setTargetAtTime(35 + r * 150, t, 0.08);
    this.eng.f.frequency.setTargetAtTime(400 + r * 900, t, 0.1);
    this.eng.g.gain.setTargetAtTime(this.enabled ? 0.03 + 0.05 * load + 0.03 * r : 0, t, 0.1);
  }

  engineOff() {
    if (!this.eng || !this.ctx) return;
    const { osc, g } = this.eng;
    const t = this.ctx.currentTime;
    g.gain.setTargetAtTime(0, t, 0.1);
    osc.stop(t + 0.6);
    this.eng = null;
  }

  // Short low impact sound. strength 0..1.
  thud(strength) {
    if (!this.ctx || !this.enabled || !this.noise) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 260;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.6 * Math.min(1, strength), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start(t, Math.random() * 2, 0.4);
  }
}
