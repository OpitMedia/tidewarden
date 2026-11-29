// All sound is synthesised here: surf, stone, bells and the deep.
export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.surfGain = null;
    this.started = false;
  }

  start() {
    if (this.started) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.started = true;

    // surf: filtered noise with a slow swell
    const len = this.ctx.sampleRate * 4;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.16;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.08;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    lfo.start();
    this.surfGain = gain;

    // a low drone under the sea
    const drone = this.ctx.createOscillator();
    drone.type = 'sine';
    drone.frequency.value = 48;
    const dg = this.ctx.createGain();
    dg.gain.value = 0.05;
    drone.connect(dg).connect(this.master);
    drone.start();
  }

  env(node, t0, peak, attack, decay) {
    node.gain.setValueAtTime(0.0001, t0);
    node.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }

  noiseBurst(dur, freq, peak, type = 'lowpass') {
    if (!this.started) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 3);
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = peak;
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
  }

  tone(freq, dur, peak, type = 'sine', slide = 0) {
    if (!this.started) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    const g = ctx.createGain();
    this.env(g, t0, peak, 0.01, dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  mineTick(hard) {
    this.noiseBurst(0.07, 900 + hard * 700, 0.16, 'bandpass');
  }

  blockBreak(id) {
    this.noiseBurst(0.22, id === 5 ? 2400 : 700, 0.35);
    this.tone(id === 5 ? 780 : 180, 0.12, 0.10, 'triangle', -40);
  }

  place() {
    this.noiseBurst(0.12, 420, 0.30);
    this.tone(120, 0.08, 0.09, 'square', -30);
  }

  splash() {
    this.noiseBurst(0.4, 1600, 0.30, 'highpass');
  }

  bubble() {
    this.tone(320 + Math.random() * 200, 0.09, 0.05, 'sine', 220);
  }

  bell(stage = 0) {
    if (!this.started) return;
    const base = 392 * Math.pow(1.122, stage);
    [1, 2.01, 2.98, 4.2, 5.4].forEach((m, i) => {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = base * m;
      const g = this.ctx.createGain();
      const t0 = this.ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.30 / (i + 1), t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.4 - i * 0.3);
      o.connect(g).connect(this.master);
      o.start(t0);
      o.stop(t0 + 3.6);
    });
  }

  win() {
    [0, 4, 7, 12, 16, 19].forEach((semi, i) => {
      setTimeout(() => this.tone(261.6 * Math.pow(2, semi / 12), 0.9, 0.16, 'sine'), i * 150);
    });
  }

  lose() {
    this.tone(180, 1.6, 0.22, 'sine', -120);
    this.noiseBurst(1.4, 380, 0.20);
  }

  ui() {
    this.tone(680, 0.05, 0.05, 'sine');
  }
}
