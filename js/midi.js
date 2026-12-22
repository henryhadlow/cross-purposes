// Web MIDI: keyboard and drum kit in, told apart by device, General MIDI
// drum notes out on channel 10, and a mapping that can be taught.

import { PARAMS } from './engine.js';
import { VOICES } from './drums.js';
import { Kit } from './kit.js';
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
};

// Which kind of thing an input is, going by its name.
const KEYBOARD = /minilab|arturia|keylab|keystep|launchkey|launchpad|keystation|oxygen|mpk|mpd|keyboard|piano/i;
const DRUM_KIT = /drum|\bkit\b|\btd-?\d|v-?drums|dtx|nitro|alesis|strike|surge|simmons|millenium|\befnote|\bhxd/i;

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
    this.kit = new Kit();
    this.roles = {}; // chosen by hand or in setup: port id, or "name:…", -> keys | kit | off
    this.onChange = () => {};
    this.onActivity = () => {};
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (saved?.profile in PROFILES) {
        this.profile = saved.profile;
        if (saved.map && typeof saved.map === 'object') this.map = saved.map;
      }
      if (saved?.roles && typeof saved.roles === 'object') this.roles = saved.roles;
      if (saved?.kit) this.kit = new Kit(saved.kit);
      if (Number.isInteger(saved?.base)) this.base = saved.base;
      if (typeof saved?.outputId === 'string') this.outputId = saved.outputId;
    } catch { /* no storage: start from the defaults */ }
    this.kit.onChange = () => this.changed();
  }

  get supported() { return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator; }

  save() {
    try { localStorage.setItem(STORE, JSON.stringify({ map: this.map, profile: this.profile, base: this.base, outputId: this.outputId, roles: this.roles, kit: this.kit })); } catch { /* fine without it */ }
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
    for (const input of this.access.inputs.values()) input.onmidimessage = (e) => this.receive(e.data, input, e.timeStamp);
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

  // What an input is for. Your own choice wins, then its name. A device with a
  // name that says nothing is a kit if there is a known keyboard beside it.
  roleOf(port) {
    if (!port) return 'keys';
    const chosen = this.roles[port.id] ?? this.roles[`name:${port.name}`];
    if (chosen) return chosen;
    if (KEYBOARD.test(port.name)) return 'keys';
    if (DRUM_KIT.test(port.name)) return 'kit';
    return this.ports('inputs').some((p) => p.id !== port.id && KEYBOARD.test(p.name)) ? 'kit' : 'keys';
  }

  setRole(port, role) {
    this.roles[port.id] = role;
    this.roles[`name:${port.name}`] = role; // in case the browser gives it a new id
    this.changed();
  }

  // In setup, the first drum hit tells us which device the kit is.
  claimsKit(port) {
    if (!this.kit.setup || !port || KEYBOARD.test(port.name)) return false;
    if (this.ports('inputs').some((p) => this.roleOf(p) === 'kit')) return false;
    return this.roles[port.id] !== 'off';
  }

  receive([status, d1, d2 = 0], port, stamp) {
    const kind = status & 0xf0;
    if (kind === 0x90 && d2 > 0 && this.claimsKit(port)) this.setRole(port, 'kit');
    const role = this.roleOf(port);
    if (role === 'off') return;
    if (role === 'kit') return this.kitIn(kind, d1, d2, stamp);
    const ch = (status & 0x0f) + 1;
    if (kind === 0x90 && d2 > 0) this.noteOn(ch, d1, d2 / 127);
    else if (kind === 0x80 || kind === 0x90) this.noteOff(ch, d1);
    else if (kind === 0xb0) this.cc(d1, d2 / 127);
    else if (kind === 0xe0) for (const s of this.inst.sinks) s.bend?.(((((d2 << 7) | d1) - 8192) / 8192) * 7);
    else return;
    this.onActivity();
  }

  // Everything from the kit goes through here, whatever its channel, and
  // nothing from here can reach the pads, the keys, Learn or MIDI out.
  kitIn(kind, d1, d2, stamp) {
    const now = performance.now();
    const ms = stamp > 0 && stamp <= now ? stamp : now;
    if (kind === 0xb0 && d1 === 4) {
      if (this.kit.movePedal(d2 / 127)) for (const s of this.inst.sinks) s.choke?.();
    } else if (kind === 0x90 && d2 > 0) {
      const drum = this.kit.hit(d1, d2 / 127, ms);
      if (drum) this.inst.kitHit(drum, d2 / 127, Math.min(0.2, (now - ms) / 1000));
    } else return;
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
    if (!this.output || layer === 'live') return; // never send the kit back to itself
    const level = ['hits', 'fill'].includes(layer) ? 1 : this.inst.get(`${layer}.vol`);
    const v = Math.max(1, Math.min(127, Math.round(vel * (0.4 + 0.6 * level) * 127)));
    const at = performance.now() + Math.max(0, time - this.inst.clock.now()) * 1000;
    const note = VOICES[voice][1];
    this.output.send([0x90 | DRUMS, note, v], at);
    this.output.send([0x80 | DRUMS, note, 0], at + 40);
  }

  allOff() { this.output?.send([0xb0 | DRUMS, 123, 0]); }
}
