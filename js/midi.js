// Web MIDI: controller in, General MIDI drum notes out on channel 10, and a
// mapping that can be taught.

import { PARAMS } from './engine.js';
import { VOICES } from './drums.js';
import { FILLS, GROOVES } from './rhythm.js';

export const PADS = ['kick', 'snare', 'hatC', 'hatO', 'rim', 'clap', 'tomL', 'crash', 'tomH', 'ride', 'cowbell', 'tamb'];
const PAD_TARGETS = [...PADS.map((v) => `act:hit:${v}`), 'act:fill:short', 'act:fill:bar', 'act:loopRec:0', 'act:loopPlay:0'];

// The top octave: hand drums on the white keys, fills on the black ones.
export const TOP = ['hit:congaL', 'fill:short', 'hit:congaH', 'fill:long', 'hit:slap', 'hit:bongoL', 'fill:bar', 'hit:bongoH', 'fill:roll', 'hit:timbL', 'fill:land', 'hit:timbH', 'hit:cowbell'];

export function targetLabel(target) {
  if (PARAMS[target]) return PARAMS[target].label;
  const [, kind, arg] = target.split(':');
  if (kind === 'hit') return VOICES[arg]?.[0] ?? arg;
  if (kind === 'fill') return FILLS[arg] ?? arg;
  if (kind === 'key') return `${GROOVES[+arg]?.name} key`;
  return { play: 'Play or stop', tap: 'Tap tempo', panic: 'Stop everything', loopRec: `Loop ${+arg + 1} record`, loopPlay: `Loop ${+arg + 1} play` }[kind] ?? target;
}

const padMap = () => Object.fromEntries(PAD_TARGETS.map((t, i) => [`note:10:${36 + i}`, t]));
const strips = { 'cc:1': 'tension', 'cc:64': 'act:play', 'cc:7': 'fx.volume' };

export const PROFILES = {
  minilab: { // knobs and faders as sent by the MiniLab 3's factory preset
    label: 'Arturia MiniLab 37 or 3',
    map: () => ({
      ...strips, ...padMap(),
      'cc:74': 'busy', 'cc:71': 'swing', 'cc:76': 'fx.filter', 'cc:77': 'fx.drive',
      'cc:93': 'fx.room', 'cc:18': 'fx.tune', 'cc:19': 'snap', 'cc:16': 'tempo',
      'cc:82': 'low.vol', 'cc:83': 'back.vol', 'cc:85': 'hats.vol', 'cc:17': 'bell.vol',
    }),
  },
  generic: { label: 'Generic keyboard with pads', map: () => ({ ...strips, ...padMap() }) },
  gmkit: { // an electronic drum kit, or anything else that sends GM drum notes
    label: 'Electronic drum kit (General MIDI)',
    map: () => ({ ...strips, ...Object.fromEntries(Object.entries(VOICES).map(([v, [, n]]) => [`note:10:${n}`, `act:hit:${v}`])), 'note:10:40': 'act:hit:snare', 'note:10:35': 'act:hit:kick', 'note:10:44': 'act:hit:hatC', 'note:10:43': 'act:hit:tomL', 'note:10:41': 'act:hit:tomL', 'note:10:48': 'act:hit:tomH', 'note:10:57': 'act:hit:crash' }),
  },
};

const STORE = 'cross-purposes.midi.v1';
const DRUMS = 9; // channel 10

export class Midi {
  constructor(instrument) {
    this.inst = instrument;
    this.access = null;
    this.output = null;
    this.outputId = '';
    this.profile = 'minilab';
    this.map = PROFILES.minilab.map();
    this.base = 36; // lowest key on a MiniLab 37 (C2)
    this.learning = null;
    this.down = new Map();
    this.onChange = () => {};
    this.onActivity = () => {};
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (saved?.map && typeof saved.map === 'object') this.map = saved.map;
      if (saved?.profile in PROFILES) this.profile = saved.profile;
      if (Number.isInteger(saved?.base)) this.base = saved.base;
      if (typeof saved?.outputId === 'string') this.outputId = saved.outputId;
    } catch { /* no storage: start from the defaults */ }
  }

  get supported() { return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator; }

  save() {
    try { localStorage.setItem(STORE, JSON.stringify({ map: this.map, profile: this.profile, base: this.base, outputId: this.outputId })); } catch { /* fine without it */ }
  }

  changed() { this.save(); this.onChange(); }

  // Call from a click. Resolves to an error message, or null.
  async connect() {
    if (!this.supported) return 'This browser has no Web MIDI. Chrome, Edge and Firefox on a computer do.';
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch (err) {
      return window.top !== window
        ? 'MIDI is blocked inside this preview. Open the page at its own address.'
        : `The browser refused MIDI (${err.name}). Allow it in the site settings and try again.`;
    }
    this.access.onstatechange = () => this.bindPorts();
    this.bindPorts();
    return null;
  }

  bindPorts() {
    for (const input of this.access.inputs.values()) input.onmidimessage = (e) => this.receive(e.data);
    this.output = this.access.outputs.get(this.outputId) ?? null;
    this.onChange();
  }

  ports(kind) { return this.access ? [...this.access[kind].values()].filter((p) => p.state === 'connected') : []; }

  setOutput(id) {
    this.outputId = id || '';
    this.output = this.access?.outputs.get(this.outputId) ?? null;
    this.changed();
  }

  setProfile(name) {
    if (!(name in PROFILES)) return;
    this.profile = name;
    this.map = PROFILES[name].map();
    this.changed();
  }

  setBase(note) { this.base = note; this.changed(); }
  unbind(control) { delete this.map[control]; this.changed(); }
  startLearn(target) { this.learning = target; this.onChange(); }

  bind(control) {
    for (const [k, t] of Object.entries(this.map)) if (t === this.learning) delete this.map[k];
    this.map[control] = this.learning;
    this.learning = null;
    this.changed();
  }

  // ---- in ----------------------------------------------------------------------

  receive([status, d1, d2 = 0]) {
    const kind = status & 0xf0;
    const ch = (status & 0x0f) + 1;
    if (kind === 0x90 && d2 > 0) this.noteOn(ch, d1, d2 / 127);
    else if (kind === 0x80 || kind === 0x90) this.noteOff(ch, d1);
    else if (kind === 0xb0) this.cc(d1, d2 / 127);
    else if (kind === 0xe0) for (const s of this.inst.sinks) s.bend?.(((((d2 << 7) | d1) - 8192) / 8192) * 7);
    else return;
    this.onActivity();
  }

  cc(number, value) {
    const control = `cc:${number}`;
    if (this.learning) return this.bind(control);
    const target = this.map[control];
    if (!target) return;
    if (!target.startsWith('act:')) return this.inst.setNormalized(target, value);
    const was = this.down.get(control); // act once per press, not once per message
    if (value >= 0.5 && !was) { this.down.set(control, true); this.inst.action(target.slice(4), true); }
    else if (value < 0.5 && was) { this.down.delete(control); this.inst.action(target.slice(4), false); }
  }

  noteOn(ch, note, vel) {
    const control = `note:${ch}:${note}`;
    if (this.learning) return this.bind(control);
    let target = this.map[control];
    if (target && !target.startsWith('act:')) return this.inst.cycle(target);
    if (!target) {
      if (ch === 10) return; // a pad with nothing on it
      const offset = note - this.base;
      if (offset >= 0 && offset < 12) target = `act:rung:${offset}`;
      else if (offset >= 12 && offset < 24) target = `act:key:${offset - 12}`;
      else if (offset >= 24 && offset < 24 + TOP.length) target = `act:${TOP[offset - 24]}`;
      else return;
    }
    const name = target.slice(4);
    this.down.set(control, name);
    this.inst.action(name, true, vel);
  }

  noteOff(ch, note) {
    const control = `note:${ch}:${note}`;
    const name = this.down.get(control);
    if (!name) return;
    this.down.delete(control);
    this.inst.action(name, false);
  }

  // ---- out (this object is a sink) ----------------------------------------------------

  hit(layer, voice, vel, time) {
    if (!this.output) return;
    const level = ['hits', 'fill'].includes(layer) ? 1 : this.inst.get(`${layer}.vol`);
    const v = Math.max(1, Math.min(127, Math.round(vel * (0.4 + 0.6 * level) * 127)));
    const at = performance.now() + Math.max(0, time - this.inst.clock.now()) * 1000;
    const note = VOICES[voice][1];
    this.output.send([0x90 | DRUMS, note, v], at);
    this.output.send([0x80 | DRUMS, note, 0], at + 40);
  }

  allOff() { this.output?.send([0xb0 | DRUMS, 123, 0]); }
}
