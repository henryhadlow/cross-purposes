// The instrument: settings, the bar-by-bar scheduler, landing changes, fills,
// live hits and the looper. It hands hits to "sinks" (the drum synth, MIDI
// out) and knows nothing about the page or Web Audio, so it runs under node.

import {
  METRES, LADDERS, GROOVES, FILLS, buildGroove, rungIndex, jobOf, nextJobs, carry, pullAt,
  fillStart, fillHits, swung, nearestStep, clamp, mod,
} from './rhythm.js';
import { fitHit } from './kit.js';

export const LAYERS = ['low', 'back', 'hats', 'bell', 'shaker'];
export const KITS = { studio: 'Studio', machine: 'Machine', street: 'Street', dust: 'Dust' };
export const LAYER_SOUNDS = {
  low: ['kick', 'tomL', 'congaL'],
  back: ['snare', 'rim', 'clap'],
  hats: ['hat', 'ride', 'tamb'],
  bell: ['clave', 'cowbell', 'block'],
  shaker: ['shaker', 'tamb', 'hat'],
};

export const PHRASE = 8; // bars in a phrase, counted from Play
const PHRASES = { bar4: 4, bar8: 8 }; // landings that wait for a line of bars

const float = (min, max, label) => ({ type: 'float', min, max, label });
const int = (min, max, label) => ({ type: 'int', min, max, label });
const bool = (label) => ({ type: 'bool', label });
const pick = (options, label) => ({ type: 'enum', options, label });

// Every setting, by path. The page, saved state and MIDI learn all use this.
export const PARAMS = {
  tension: float(0, 1, 'Tension'),
  tempo: int(50, 200, 'Tempo'),
  metre: pick(Object.keys(METRES), 'Time'),
  kit: pick(Object.keys(KITS), 'Kit'),
  landing: pick(['now', 'beat', 'bar', 'bar4', 'bar8'], 'Changes land'),
  latch: bool('Keep playing'),
  busy: float(0, 1, 'Busy'),
  swing: float(0, 1, 'Swing'),
  swingGrid: pick(['8', '16'], 'Swing on'),
  snap: float(0, 1, 'Snap hits'),
  crash: bool('Crash on landing'),
  kitSound: bool('Drum kit sounds here'),
  'fx.tune': float(-12, 12, 'Tune'),
  'fx.filter': float(0, 1, 'Filter'),
  'fx.drive': float(0, 1, 'Drive'),
  'fx.room': float(0, 1, 'Room'),
  'fx.volume': float(0, 1, 'Volume'),
};
const LAYER_NAMES = { low: 'Low', back: 'Backbeat', hats: 'Hats', bell: 'Bell', shaker: 'Shaker' };
for (const l of LAYERS) {
  PARAMS[`${l}.on`] = bool(`${LAYER_NAMES[l]} on`);
  PARAMS[`${l}.vol`] = float(0, 1, `${LAYER_NAMES[l]} level`);
  PARAMS[`${l}.swing`] = float(0, 1, `${LAYER_NAMES[l]} swing`);
  PARAMS[`${l}.sound`] = pick(LAYER_SOUNDS[l], `${LAYER_NAMES[l]} sound`);
}

export function defaultState() {
  return {
    tension: 4 / 11, tempo: 104, metre: '4/4', kit: 'studio', landing: 'bar', latch: true,
    busy: 0.5, swing: 0.12, swingGrid: '16', snap: 0.5, crash: true, kitSound: false,
    low: { on: true, vol: 0.85, swing: 1, sound: 'kick' },
    back: { on: true, vol: 0.75, swing: 1, sound: 'snare' },
    hats: { on: true, vol: 0.55, swing: 1, sound: 'hat' },
    bell: { on: true, vol: 0.6, swing: 1, sound: 'clave' },
    shaker: { on: true, vol: 0.4, swing: 1, sound: 'shaker' },
    fx: { tune: 0, filter: 0.5, drive: 0.15, room: 0.22, volume: 0.8 },
  };
}

const LOOKAHEAD = 0.1; // seconds scheduled ahead of the clock
const GRACE = 0.11; // a key this late still counts as on the line
const REBUILD = new Set(['busy']);

// Bars counted from the start of the demo. Each entry happens on its bar line.
export const DEMO = [
  { bar: 0, metre: '4/4', tempo: 104, swing: 0.12, tension: 0, slot: 0, say: 'Settle. A plain pulse, nothing pulling.' },
  { bar: 2, tension: 3 / 11, slot: 1, say: 'Settle, with a tresillo on the bell: three, three, two.' },
  { bar: 4, tension: 4 / 11, slot: 4, say: 'Push. The son clave starts to lean on the low drum.' },
  { bar: 7, fill: 'short' },
  { bar: 8, tension: 5 / 11, slot: 6, say: 'Pull. The low drum plays the rumba clave against the beat.' },
  { bar: 11, fill: 'long' },
  { bar: 12, tension: 7 / 11, slot: 3, say: 'Push again: a cáscara shell pattern over the bossa nova rhythm.' },
  { bar: 14, tension: 10 / 11, slot: 7, say: 'Pull. Three even hits against your four. Watch the triangle cross the square.' },
  { bar: 17, tension: 10 / 11, slot: 9, say: 'Break. Everyone plays the three.' },
  { bar: 18, fill: 'bar' },
  { bar: 19, tension: 4 / 11, slot: 1, say: 'And land. That is the pull towards the one, let go.' },
  { bar: 22, end: true, say: 'Your turn. Press any coloured key.' },
];

export class Instrument {
  // clock: { now() } in seconds, on the same timeline the sinks understand.
  // An optional latency() says how long a sound takes to reach the ear.
  constructor(clock) {
    this.clock = clock;
    this.state = defaultState();
    this.sinks = [];
    this.listeners = new Map();

    this.playing = false;
    this.barTime = 0; // clock time of the current bar line
    this.bar = 0; // bars since the start
    this.cursor = 0; // steps of this bar already scheduled
    this.slot = 1;
    this.vel = 0.85;
    this.metre = '4/4'; // the metre sounding, which can lag the setting by a bar
    this.groove = null;
    this.debt = 0;
    this.pending = null; // { slot, vel, bar, step }
    this.retune = null; // { bar, step }: when the knob's new rhythm comes in
    this.fill = null; // { kind, bar, start, hits }
    this.fillCount = 0;
    this.downbeat = 0; // extra weight for the next downbeat, after a fill
    this.held = [];
    this.taps = [];
    this.demo = null;
    this.live = []; // recent live hits, for the display

    this.loop = {
      slots: [0, 1, 2].map(() => ({ events: [], bars: 0, metre: '4/4' })),
      slot: 0,
      mode: 'stop', // stop | armed | rec | play | dub
      origin: 0, // bar the loop started on
      pending: null,
    };
    this.rebuild();
  }

  // ---- plumbing -------------------------------------------------------------

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(fn);
  }

  emit(event, ...args) {
    for (const fn of this.listeners.get(event) || []) fn(...args);
  }

  addSink(sink) { this.sinks.push(sink); }

  get(path) { return path.split('.').reduce((o, k) => o[k], this.state); }

  set(path, value) {
    const meta = PARAMS[path];
    if (!meta) return;
    if (meta.type === 'bool') value = !!value;
    else if (meta.type === 'enum') { if (!meta.options.includes(value)) return; }
    else {
      value = Number(value);
      if (!Number.isFinite(value)) return;
      value = clamp(value, meta.min, meta.max);
      if (meta.type === 'int') value = Math.round(value);
    }
    if (this.get(path) === value) return;

    // A tempo change pivots on the last step already scheduled, so the gap to
    // the next hit is right and nothing is played twice or skipped.
    const anchor = path === 'tempo' && this.playing ? this.timeAt(this.cursor) : null;
    const oldRung = this.rungNo();
    const keys = path.split('.');
    const leaf = keys.pop();
    keys.reduce((o, k) => o[k], this.state)[leaf] = value;

    if (anchor !== null) this.barTime = anchor - this.cursor * this.stepDur();
    if (path === 'metre') {
      if (!this.playing) { this.metre = value; this.rebuild(); }
    } else if (path === 'tension') {
      if (this.rungNo() !== oldRung) this.queueRung();
    } else if (path === 'landing') { // a groove already waiting follows the new choice
      if (this.pending) { Object.assign(this.pending, this.landingPoint(value)); this.tick(); }
    } else if (REBUILD.has(path)) this.rebuild();
    for (const s of this.sinks) s.param?.(path, value, this.state);
    this.emit('change', path, value);
  }

  setNormalized(path, x) { // 0..1 in, for MIDI knobs
    const meta = PARAMS[path];
    if (!meta) return;
    x = clamp(x);
    if (meta.type === 'bool') this.set(path, x >= 0.5);
    else if (meta.type === 'enum') this.set(path, meta.options[Math.min(meta.options.length - 1, Math.floor(x * meta.options.length))]);
    else this.set(path, meta.min + x * (meta.max - meta.min));
  }

  cycle(path) {
    const meta = PARAMS[path];
    if (meta?.type === 'bool') this.set(path, !this.get(path));
    else if (meta?.type === 'enum') this.set(path, meta.options[(meta.options.indexOf(this.get(path)) + 1) % meta.options.length]);
  }

  loadState(saved) {
    for (const path of Object.keys(PARAMS)) {
      let v;
      try { v = path.split('.').reduce((o, k) => o[k], saved); } catch { continue; }
      if (v !== undefined && v !== null) this.set(path, v);
    }
  }

  // ---- time --------------------------------------------------------------------

  get steps() { return METRES[this.metre].steps; }

  stepDur() { return 60 / this.state.tempo / METRES[this.metre].beatSteps; }

  timeAt(step) { return this.barTime + step * this.stepDur(); }

  stepAt(time) { return (time - this.barTime) / this.stepDur(); }

  // What is being heard now, for the display. Bars can be one behind the
  // scheduler, because it works slightly ahead.
  position() {
    if (!this.playing) return { bar: 0, step: 0, phase: 0 };
    let step = this.stepAt(this.clock.now());
    let bar = this.bar;
    if (step < 0 && bar > 0) { step += this.steps; bar -= 1; }
    step = clamp(step, 0, this.steps - 1e-6);
    return { bar, step, phase: step / this.steps };
  }

  pull() {
    if (!this.playing) return 0;
    return pullAt(this.metre, this.position().step, this.groove.tension, this.debt);
  }

  tap() {
    const now = this.clock.now();
    this.taps = this.taps.filter((t) => now - t < 2.5);
    this.taps.push(now);
    if (this.taps.length >= 2) this.set('tempo', (60 * (this.taps.length - 1)) / (now - this.taps[0]));
  }

  // ---- transport --------------------------------------------------------------------

  start(time = this.clock.now()) {
    if (this.playing) return;
    this.playing = true;
    this.metre = this.state.metre;
    this.barTime = time;
    this.bar = 0;
    this.cursor = 0;
    this.pending = null;
    this.retune = null;
    this.fill = null;
    this.downbeat = 0;
    this.debt = 0;
    this.rebuild();
    if (this.loop.mode === 'armed') this.beginRecording(0);
    this.loop.origin = 0;
    this.emit('play', true);
    this.tick();
  }

  stop() {
    this.endDemo();
    if (!this.playing) return;
    if (this.loop.mode !== 'stop') this.loopStop();
    this.playing = false;
    this.pending = null;
    this.fill = null;
    this.debt = 0;
    this.emit('play', false);
    this.emit('groove');
  }

  toggle() { this.playing ? this.stop() : this.start(); }

  panic() {
    this.held = [];
    this.stop();
    for (const s of this.sinks) s.allOff?.();
    this.emit('keys', []);
  }

  // ---- grooves ------------------------------------------------------------------------

  rungNo(metre = this.metre) { return rungIndex(metre, this.state.tension); }

  setRung(i) {
    const n = LADDERS[this.state.metre].length;
    if (i >= 0 && i < n) this.set('tension', i / (n - 1));
  }

  nudgeRung(by) { this.setRung(clamp(rungIndex(this.state.metre, this.state.tension) + by, 0, LADDERS[this.state.metre].length - 1)); }

  rebuild() {
    this.groove = buildGroove(this.metre, this.slot, this.rungNo(), this.state.busy);
    this.next = nextJobs(this.groove, this.debt);
    this.emit('groove');
  }

  // Where a change made at `now` should come in: { bar, step }.
  landingPoint(mode, now = this.clock.now()) {
    const every = PHRASES[mode];
    if (every) { // the bar line it would take, then on to the first of 4 or 8
      const { bar, step } = this.landingPoint('bar', now);
      return bar % every ? { bar: Math.ceil(bar / every) * every, step: 0 } : { bar, step };
    }
    if (mode === 'now') return { bar: this.bar, step: this.cursor };
    const at = this.stepAt(now);
    const late = GRACE / this.stepDur();
    const lines = mode === 'bar' ? [0] : METRES[this.metre].beats;
    // Just late for a line? Take it as meant for that line and come in at once.
    if (lines.some((l) => at >= l && at - l <= late) || (at < 0 && this.cursor <= late)) return { bar: this.bar, step: this.cursor };
    const next = lines.find((l) => l >= this.cursor && l > 0);
    return next === undefined ? { bar: this.bar + 1, step: 0 } : { bar: this.bar, step: next };
  }

  queueRung() {
    if (!this.playing) return this.rebuild();
    this.retune = this.landingPoint(this.state.landing === 'now' ? 'now' : 'beat');
  }

  pressKey(slot, vel = 0.85, { fromLoop = false } = {}) {
    if (!(slot >= 0 && slot < GROOVES.length)) return;
    if (!fromLoop) this.endDemo();
    if (!this.held.includes(slot) && !fromLoop) this.held.push(slot);
    this.emit('keys', this.held);
    if (!this.playing) {
      this.slot = slot;
      this.vel = vel;
      this.start();
      return;
    }
    this.pending = { slot, vel, ...this.landingPoint(this.state.landing) };
    this.tick();
    this.emit('pending');
  }

  releaseKey(slot) {
    this.held = this.held.filter((s) => s !== slot);
    this.emit('keys', this.held);
    if (this.state.latch) return;
    if (this.held.length) this.pressKey(this.held[this.held.length - 1], this.vel);
    else if (!this.loopRunning()) this.stop();
  }

  // Bring a groove in at the cursor.
  land(slot, vel, fromLoop = false) {
    const before = jobOf(this.slot);
    this.slot = slot;
    this.vel = vel;
    const home = jobOf(slot) === 'settle' && before !== 'settle';
    if (home && this.debt > 0.3 && this.cursor < 0.01) this.downbeat = Math.max(this.downbeat, 0.6 + this.debt * 0.4);
    this.rebuild();
    if (!fromLoop) this.record({ kind: 'key', slot, vel }, { bar: this.bar, step: this.cursor });
    this.emit('land', slot, home);
  }

  playFill(kind, { fromLoop = false } = {}) {
    if (!(kind in FILLS)) return;
    if (!fromLoop) this.endDemo();
    if (!this.playing) this.start();
    if (kind === 'land') { this.downbeat = 1; }
    else {
      const start = fillStart(this.metre, kind);
      const late = GRACE / this.stepDur();
      const inTime = this.cursor <= start + late + LOOKAHEAD / this.stepDur();
      this.fill = {
        kind, start, bar: inTime ? this.bar : this.bar + 1,
        hits: fillHits(this.metre, kind, this.rungNo(), this.fillCount++),
      };
      if (!fromLoop) this.record({ kind: 'fill', fill: kind }, { bar: this.fill.bar, step: 0 });
    }
    this.emit('fill', this.fill);
    this.tick();
  }

  // ---- live hits -------------------------------------------------------------------------

  hit(voice, vel = 0.85) {
    const now = this.clock.now();
    if (!this.playing) {
      if (this.loop.mode === 'armed') this.start(now);
      else { this.sound('hits', voice, vel, now); this.showLive(voice, now); return; }
    }
    const step = this.stepAt(now);
    const { off } = nearestStep(step);
    const strength = this.state.snap;
    // Early hits are held back towards the step. Late ones sound at once, and
    // are only tidied up on the loop.
    const wait = off < 0 ? -off * strength : 0;
    this.sound('hits', voice, vel, now + wait * this.stepDur());
    const taped = step - off * strength;
    this.record({ kind: 'hit', voice, vel }, { bar: this.bar + Math.floor(taped / this.steps), step: mod(taped, this.steps) }, true);
    this.showLive(voice, now);
  }

  // A hit on an electronic drum kit, `ago` seconds back. The kit makes its own
  // sound, so this only shows it unless Kit sounds is on. It is kept out of
  // the looper and MIDI out, and never starts or stops anything.
  kitHit(drum, vel = 0.85, ago = 0) {
    const now = this.clock.now();
    const voice = drum === 'hatP' ? 'hatC' : drum;
    if (this.state.kitSound) this.sound('live', voice, vel, now);
    this.showLive(drum, now - ago, true);
  }

  // Work out how a live hit sits against the groove as it is being heard.
  showLive(voice, time, kit = false) {
    let fit = { voice, lane: null, kind: null, say: '', step: null };
    if (this.playing) {
      const step = mod(this.stepAt(time - (this.clock.latency?.() ?? 0)), this.steps);
      fit = fitHit(this.groove, voice, step, this.stepDur() * 1000, (layer, h) => this.soundedAt(layer, h));
      this.live.push({ ...fit, time });
      if (this.live.length > 60) this.live.splice(0, 30);
    }
    this.emit('live', { ...fit, kit });
  }

  sound(layer, voice, vel, time) {
    vel = clamp(vel, 0.02, 1);
    for (const s of this.sinks) s.hit(layer, voice, vel, time);
  }

  action(name, on, vel = 0.85) {
    const [kind, arg] = name.split(':');
    if (kind === 'key') return on ? this.pressKey(+arg, vel) : this.releaseKey(+arg);
    if (!on) return;
    if (kind === 'hit') this.hit(arg, vel);
    else if (kind === 'fill') this.playFill(arg);
    else if (kind === 'rung') this.setRung(+arg);
    else if (kind === 'play') this.toggle();
    else if (kind === 'tap') this.tap();
    else if (kind === 'panic') this.panic();
    else if (kind === 'loopRec') this.loopRec(+arg);
    else if (kind === 'loopPlay') this.loopPlay(+arg);
  }

  // ---- scheduler ------------------------------------------------------------------------------

  // Call every 25 ms or so. Everything due in the next LOOKAHEAD is handed to
  // the sinks with its exact time, so a late or uneven tick is not heard.
  tick() {
    if (!this.playing) return;
    const now = this.clock.now();
    for (let guard = 0; guard < 10000; guard++) {
      if (!this.playing) return;
      this.applyDue();
      const horizon = this.stepAt(now + LOOKAHEAD);
      if (horizon <= this.cursor) return;
      this.loopChanges();
      let end = Math.min(horizon, this.steps);
      for (const due of [this.pending, this.retune, ...this.loopChangesHere()]) { // stop at each change
        if (due && (due.bar === this.bar || due.kind) && due.step > this.cursor + 1e-6 && due.step < end) end = due.step;
      }
      this.playSpan(this.cursor, end, now);
      this.cursor = end;
      if (end >= this.steps) this.nextBar();
    }
  }

  applyDue() {
    const due = (p) => p && (p.bar < this.bar || (p.bar === this.bar && p.step <= this.cursor + 1e-9));
    if (due(this.pending)) {
      const { slot, vel, fromLoop } = this.pending;
      this.pending = null;
      this.retune = null;
      this.land(slot, vel, fromLoop);
    }
    if (due(this.retune)) {
      this.retune = null;
      this.rebuild();
      this.record({ kind: 'tension', value: this.state.tension }, { bar: this.bar, step: this.cursor });
    }
  }

  nextBar() {
    this.barTime = this.timeAt(this.steps);
    this.bar += 1;
    this.cursor = 0;
    if (this.fill && this.fill.bar < this.bar) { this.fill = null; this.downbeat = Math.max(this.downbeat, 0.9); this.emit('fill', null); }
    this.debt = carry(this.debt, this.groove.tension, this.groove.job);
    if (this.metre !== this.state.metre) {
      this.metre = this.state.metre;
      this.fill = null;
      if (this.loop.pending === null && this.loopRunning() && this.loop.slots[this.loop.slot].metre !== this.metre) this.loopStop();
    }
    this.runDemo();
    if (!this.playing) return;
    this.loopBarLine();
    this.rebuild();
    this.emit('bar', this.bar);
  }

  // Schedule every hit from step `a` up to but not including step `b`.
  playSpan(a, b, now) {
    const s = this.state;
    const inSpan = (at) => at >= a - 1e-9 && at < b - 1e-9;
    const stale = now - 0.05; // woke from sleep: catch up in silence
    const filling = this.fill && this.fill.bar === this.bar ? this.fill : null;
    const grid = METRES[this.metre].beatSteps / (s.swingGrid === '8' ? 2 : 4);

    if (a === 0 && this.downbeat) {
      const t = this.timeAt(0);
      if (t >= stale && s.crash) this.sound('hits', 'crash', this.downbeat * 0.8, t);
      if (t >= stale) this.sound('hits', 'kick', this.downbeat, t);
      this.downbeat = 0;
    }
    for (const layer of LAYERS) {
      if (!s[layer].on) continue;
      for (const h of this.groove.layers[layer]) {
        if (!inSpan(h.at)) continue;
        if (filling && h.at >= filling.start && layer !== 'bell' && layer !== 'shaker') continue;
        const t = this.timeAt(this.soundedAt(layer, h));
        if (t < stale) continue;
        this.sound(layer, this.voiceFor(layer, h), h.vel * (0.55 + 0.45 * this.vel), t);
      }
    }
    if (filling) {
      for (const h of filling.hits) {
        if (!inSpan(h.at)) continue;
        const t = this.timeAt(Number.isInteger(h.at) ? swung(this.metre, h.at, s.swing, grid) : h.at);
        if (t >= stale) this.sound('fill', h.voice, h.vel, t);
      }
    }
    this.playLoop(a, b, stale);
  }

  // The step a written hit is heard on, once swing has moved it.
  soundedAt(layer, h) {
    const s = this.state;
    const grid = METRES[this.metre].beatSteps / (s.swingGrid === '8' ? 2 : 4);
    return h.even ? h.at : swung(this.metre, h.at, s.swing * s[layer].swing, grid);
  }

  voiceFor(layer, h) {
    const sound = this.state[layer].sound;
    if (sound === 'hat') return h.open ? 'hatO' : 'hatC';
    if (layer === 'back' && h.rim && sound === 'snare') return 'rim';
    return sound;
  }

  // ---- demo --------------------------------------------------------------------------------------

  playDemo() {
    if (this.demo) return this.stop();
    this.stop();
    this.demo = {};
    this.state.latch = true;
    this.runDemo(true);
    this.start();
  }

  runDemo(first = false) {
    if (!this.demo) return;
    const bar = first ? 0 : this.bar;
    for (const d of DEMO.filter((x) => x.bar === bar)) {
      if (d.end) { this.endDemo(d.say); return; }
      for (const k of ['metre', 'tempo', 'swing', 'tension']) if (k in d) this.set(k, d[k]);
      this.retune = null;
      if ('slot' in d) { if (first) this.slot = d.slot; else this.land(d.slot, 0.9); }
      if (d.fill) {
        this.fill = { kind: d.fill, start: fillStart(this.metre, d.fill), bar, hits: fillHits(this.metre, d.fill, this.rungNo(), this.fillCount++) };
      }
      if (d.say) this.emit('demo', d.say);
    }
  }

  endDemo(say = '') {
    if (!this.demo) return;
    this.demo = null;
    this.emit('demo', say);
  }

  // ---- looper --------------------------------------------------------------------------------------

  loopRunning() { return ['rec', 'play', 'dub'].includes(this.loop.mode); }

  // Events are kept by bar and step within the loop. `skip` is the pass on
  // which an overdubbed event was played live, so it does not sound twice.
  record(event, { bar, step }, live = false) {
    const L = this.loop;
    if (L.mode !== 'rec' && L.mode !== 'dub') return;
    const slot = L.slots[L.slot];
    const rel = bar - L.origin;
    if (rel < 0) return;
    slot.events.push({ ...event, bar: slot.bars ? mod(rel, slot.bars) : rel, step, skip: live || L.mode === 'dub' ? bar : -1 });
  }

  beginRecording(bar) {
    const L = this.loop;
    L.mode = 'rec';
    L.origin = bar;
    L.slots[L.slot] = { events: [{ kind: 'key', slot: this.slot, vel: this.vel, bar: 0, step: 0, skip: -1 }, { kind: 'tension', value: this.state.tension, bar: 0, step: 0, skip: -1 }], bars: 0, metre: this.state.metre };
    this.emit('loop');
  }

  loopRec(i) {
    const L = this.loop;
    this.endDemo();
    if (L.slot === i && L.mode === 'rec') return this.loopClose();
    if (L.slot === i && L.mode === 'armed') return this.loopStop();
    if (L.slot === i && (L.mode === 'play' || L.mode === 'dub')) {
      L.mode = L.mode === 'dub' ? 'play' : 'dub';
      return this.emit('loop');
    }
    if (L.mode !== 'stop') this.loopStop();
    L.slot = i;
    L.slots[i] = { events: [], bars: 0, metre: this.state.metre };
    L.mode = 'armed'; // starts at the next bar line, or with the first thing played
    this.emit('loop');
  }

  // Closing keeps going to the end of this bar, unless the bar has only just begun.
  loopClose() {
    const L = this.loop;
    const slot = L.slots[L.slot];
    const { bar, step } = this.position();
    const whole = bar - L.origin + (step * this.stepDur() < 0.25 && bar > L.origin ? 0 : 1);
    slot.bars = Math.max(1, whole);
    slot.events = slot.events.filter((e) => e.kind === 'hit' || e.bar < slot.bars);
    for (const e of slot.events) e.bar = mod(e.bar, slot.bars);
    L.mode = 'play';
    if (whole === bar - L.origin) this.loopChanges(0); // closed just after the line
    this.emit('loop');
  }

  loopPlay(i) {
    const L = this.loop;
    this.endDemo();
    if (L.slot === i && L.mode === 'rec') return this.loopClose();
    if (L.slot === i && (L.mode === 'play' || L.mode === 'dub')) return this.loopStop();
    if (!L.slots[i].bars) return;
    this.set('metre', L.slots[i].metre);
    if (!this.playing) {
      L.slot = i;
      L.mode = 'play';
      this.start();
    } else L.pending = i; // changes over at the next bar line
    this.emit('loop');
  }

  loopStop() {
    const L = this.loop;
    if (L.mode === 'rec' || L.mode === 'armed') L.slots[L.slot] = { events: [], bars: 0, metre: '4/4' };
    L.mode = 'stop';
    L.pending = null;
    this.emit('loop');
  }

  loopClear(i) {
    const L = this.loop;
    if (L.slot === i && L.mode !== 'stop') this.loopStop();
    if (L.pending === i) L.pending = null;
    L.slots[i] = { events: [], bars: 0, metre: '4/4' };
    this.emit('loop');
  }

  loopPosition() {
    const L = this.loop;
    const { bars } = L.slots[L.slot];
    if (!bars || !this.playing || (L.mode !== 'play' && L.mode !== 'dub')) return null;
    const { bar, phase } = this.position();
    return mod(bar - L.origin + phase, bars) / bars;
  }

  loopBarLine() {
    const L = this.loop;
    if (L.mode === 'armed') this.beginRecording(this.bar);
    if (L.pending !== null) {
      L.slot = L.pending;
      L.pending = null;
      L.origin = this.bar;
      L.mode = 'play';
      this.emit('loop');
    }
  }

  // Groove, tension and fill events in the loop's current bar.
  loopChangesHere() {
    const L = this.loop;
    if (L.mode !== 'play' && L.mode !== 'dub') return [];
    const slot = L.slots[L.slot];
    const here = mod(this.bar - L.origin, slot.bars);
    return slot.events.filter((e) => e.kind !== 'hit' && e.bar === here && e.skip !== this.bar);
  }

  // Bring in the ones that fall at the cursor (or, on closing a loop, up to it).
  loopChanges(from = this.cursor - 1e-6) {
    for (const e of this.loopChangesHere()) {
      if (e.step < from || e.step > this.cursor + 1e-6) continue;
      if (e.kind === 'tension') this.loopTension(e.value);
      else if (e.kind === 'key') this.land(e.slot, e.vel, true);
      else if (e.kind === 'fill') this.playLoopFill(e.fill);
    }
  }

  loopTension(value) {
    this.set('tension', value);
    this.retune = null;
    this.rebuild();
  }

  playLoopFill(kind) {
    this.fill = { kind, start: fillStart(this.metre, kind), bar: this.bar, hits: fillHits(this.metre, kind, this.rungNo(), this.fillCount++) };
    this.emit('fill', this.fill);
  }

  playLoop(a, b, stale) {
    const L = this.loop;
    if (L.mode !== 'play' && L.mode !== 'dub') return;
    const slot = L.slots[L.slot];
    const here = mod(this.bar - L.origin, slot.bars);
    for (const e of slot.events) {
      if (e.kind !== 'hit' || e.bar !== here || e.skip === this.bar || e.step < a - 1e-9 || e.step >= b - 1e-9) continue;
      const t = this.timeAt(e.step);
      if (t >= stale) this.sound('hits', e.voice, e.vel, t);
    }
  }
}
