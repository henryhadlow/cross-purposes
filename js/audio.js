// Web Audio: plays the drum sounds from memory through one effects chain.

import { render, trim, VOICES } from './drums.js';

const BUSES = ['low', 'back', 'hats', 'bell', 'shaker', 'hits', 'fill', 'live'];
const PAN = { hatC: 0.18, hatO: 0.18, ride: 0.3, crash: -0.25, tomH: -0.2, tomL: 0.25, clave: -0.28, cowbell: -0.28, block: -0.28, shaker: 0.35, tamb: 0.3, congaL: 0.22, congaH: 0.12, slap: 0.12, bongoL: -0.15, bongoH: -0.22, timbL: 0.12, timbH: -0.12 };
const CHOKES = { hatC: true, hatO: true };

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.kit = 'studio';
    this.tune = 0;
    this.bendBy = 0;
    this.buffers = new Map(); // "kit:voice"
    this.openHat = null;
    this.boom = null; // the Machine kick still ringing
    this.live = new Set();
  }

  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  // Must be called from a click or key press.
  async start(state) {
    if (!this.ctx) {
      // An instrument should sound with the iPhone's silent switch on, as a music app does.
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not offered here */ }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
      this.build();
      for (const b of BUSES) if (state[b]) this.param(`${b}.vol`, state[b].vol);
      for (const k of Object.keys(state.fx)) this.param(`fx.${k}`, state.fx[k]);
      this.param('kit', state.kit);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    return this.running;
  }

  build() {
    const ctx = this.ctx;
    const gain = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const biquad = (type, hz) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = hz; return n; };
    this.mix = gain();
    this.buses = {};
    for (const b of BUSES) { this.buses[b] = gain(0.8); this.buses[b].connect(this.mix); }

    this.pre = gain();
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 1024 - 1) * 1.6) / Math.tanh(1.6);
    this.shaper.curve = curve;
    this.shaper.oversample = '2x';
    this.post = gain();
    this.lp = biquad('lowpass', 20000);
    this.hp = biquad('highpass', 20);

    // A slow-ish attack lets the front of each hit through: that is the punch.
    this.glue = ctx.createDynamicsCompressor();
    Object.entries({ threshold: -20, knee: 8, ratio: 3, attack: 0.018, release: 0.12 }).forEach(([k, v]) => { this.glue[k].value = v; });
    this.limit = ctx.createDynamicsCompressor();
    Object.entries({ threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.08 }).forEach(([k, v]) => { this.limit[k].value = v; });

    this.room = ctx.createConvolver();
    this.room.buffer = this.impulse(0.9);
    this.roomSend = gain(0);
    this.roomCut = biquad('highpass', 220); // keep the low drum dry
    this.master = gain(0.8);

    this.mix.connect(this.pre).connect(this.shaper).connect(this.post).connect(this.lp).connect(this.hp).connect(this.glue);
    this.hp.connect(this.roomCut).connect(this.roomSend).connect(this.room).connect(this.glue);
    this.glue.connect(this.limit).connect(this.master).connect(ctx.destination);
  }

  impulse(seconds) {
    const { sampleRate } = this.ctx;
    const n = Math.floor(sampleRate * seconds);
    const buf = this.ctx.createBuffer(2, n, sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let s = 0;
      for (let i = 0; i < n; i++) { const t = i / n; s += (Math.random() * 2 - 1 - s) * (0.75 - 0.5 * t); d[i] = s * (1 - t) ** 3; }
    }
    return buf;
  }

  buffer(voice) {
    const key = `${this.kit}:${voice}`;
    if (!this.buffers.has(key)) {
      const data = render(voice, this.kit, this.ctx.sampleRate);
      const buf = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      buf.copyToChannel(data, 0);
      this.buffers.set(key, buf);
    }
    return this.buffers.get(key);
  }

  param(path, value) {
    if (path === 'kit') this.kit = value;
    if (path === 'fx.tune') this.tune = value;
    if (!this.ctx) return;
    if (path === 'kit') { for (const v of Object.keys(VOICES)) this.buffer(v); return; } // all ready before they are needed
    const glide = (p, v) => p.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    const [a, b] = path.split('.');
    if (b === 'vol' && this.buses[a]) glide(this.buses[a].gain, value * value * 1.4);
    else if (path === 'fx.volume') glide(this.master.gain, value * value * 1.5);
    else if (path === 'fx.drive') { glide(this.pre.gain, 0.6 + value * 5); glide(this.post.gain, 1.25 / (1 + value * 2)); }
    else if (path === 'fx.room') glide(this.roomSend.gain, value * value * 1.6);
    else if (path === 'fx.filter') { // low-pass below the middle, high-pass above
      glide(this.lp.frequency, 140 * (20000 / 140) ** Math.min(1, value * 2));
      glide(this.hp.frequency, 20 * (4000 / 20) ** Math.max(0, value * 2 - 1));
    }
  }

  bend(semitones) {
    this.bendBy = semitones;
    if (!this.ctx) return;
    for (const src of this.live) src.detune?.setTargetAtTime((this.tune + semitones) * 100, this.ctx.currentTime, 0.01);
  }

  hit(layer, voice, vel, time) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = Math.max(ctx.currentTime, time);
    const src = ctx.createBufferSource();
    src.buffer = this.buffer(voice);
    src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.016; // no two hits quite alike
    src.detune.value = (this.tune + this.bendBy) * 100;
    const amp = ctx.createGain();
    amp.gain.value = VOICES[voice][2] * trim(voice, this.kit) * (0.12 + 0.88 * vel * vel);
    const tone = ctx.createBiquadFilter(); // softer hits are duller as well as quieter
    tone.type = 'lowpass';
    tone.frequency.value = 2200 + 16000 * vel;
    const pan = ctx.createStereoPanner();
    pan.pan.value = PAN[voice] ?? 0;
    src.connect(tone).connect(amp).connect(pan).connect(this.buses[layer]);
    if (CHOKES[voice]) { // a closed hat shuts an open one
      if (this.openHat && this.openHat.t <= t) this.openHat.amp.gain.setTargetAtTime(0, t, 0.008);
      this.openHat = voice === 'hatO' ? { amp, t, live: layer === 'live' } : null;
    }
    if (voice === 'kick') { // one long kick at a time, so they never pile up
      this.boom?.gain.setTargetAtTime(0, t, 0.004);
      this.boom = this.kit === 'machine' ? amp : null;
    }
    src.start(t);
    this.live.add(src);
    src.onended = () => { this.live.delete(src); pan.disconnect(); };
  }

  // The hat pedal came down on an open hat.
  choke() {
    if (!this.openHat?.live) return; // leave the groove's own hats alone
    this.openHat.amp.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
    this.openHat = null;
  }

  allOff() {
    for (const src of this.live) { try { src.stop(); } catch { /* not started yet */ } }
  }
}
