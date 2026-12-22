// An electronic drum kit as an input of its own: which note is which drum, the
// hi-hat pedal, the "hit each drum once" setup, and how a live hit sits in the
// groove. No browser APIs.

import { METRES } from './rhythm.js';

export const DRUMS = {
  kick: 'Kick', snare: 'Snare', rim: 'Snare rim', hatC: 'Closed hat', hatO: 'Open hat', hatP: 'Hat pedal',
  tomH: 'High tom', tomM: 'Mid tom', tomL: 'Low tom', crash: 'Crash', ride: 'Ride', cowbell: 'Cowbell', tamb: 'Tambourine', clap: 'Clap',
};

// General MIDI, plus the extra rim and edge notes that kits commonly send.
const GM = {
  kick: [35, 36], snare: [38, 40], rim: [37], clap: [39], hatC: [42, 22], hatP: [44], hatO: [46, 26],
  tomH: [48, 50], tomM: [45, 47], tomL: [41, 43, 58], crash: [49, 52, 55, 57], ride: [51, 53, 59], cowbell: [56], tamb: [54],
};
export const GM_NOTES = Object.fromEntries(Object.entries(GM).flatMap(([d, notes]) => notes.map((n) => [n, d])));

export const SETUP = [
  ['kick', 'Hit the kick'], ['snare', 'Hit the snare'],
  ['hatC', 'Hold the hat pedal down and hit the hat'], ['hatO', 'Lift your foot and hit the hat'],
  ['tomH', 'Hit the high tom'], ['tomM', 'Hit the middle tom'], ['tomL', 'Hit the low tom'],
  ['crash', 'Hit the crash'], ['ride', 'Hit the ride'],
];

const PAD_OF = { rim: 'snare', hatC: 'hat', hatO: 'hat', hatP: 'hat' };
const SAME_HIT = 25; // ms: a second note this soon from one pad is the same hit
const GATHER = 400; // ms: notes this close together in setup are one drum
const FAINT = 0.12; // softer than this in setup is another pad shaking

export class Kit {
  constructor(saved) {
    this.notes = {}; // learned: note -> drum
    this.byPedal = false; // open and closed share a note, so the pedal decides
    this.closedHigh = true; // most kits send 127 with the foot down
    this.pedal = 0;
    this.setup = null; // { i, since, got, pedals }
    this.unknown = null; // the last note with no drum
    this.last = new Map();
    this.onChange = () => {};
    if (saved && typeof saved === 'object') {
      for (const [n, d] of Object.entries(saved.notes ?? {})) if (d in DRUMS) this.notes[n] = d;
      this.byPedal = !!saved.byPedal;
      this.closedHigh = saved.closedHigh !== false;
    }
  }

  toJSON() { return { notes: this.notes, byPedal: this.byPedal, closedHigh: this.closedHigh }; }

  get pedalDown() { return this.closedHigh ? this.pedal >= 0.5 : this.pedal < 0.5; }

  drumFor(note) {
    const drum = this.notes[note] ?? GM_NOTES[note] ?? null;
    if (this.byPedal && (drum === 'hatC' || drum === 'hatO')) return this.pedalDown ? 'hatC' : 'hatO';
    return drum;
  }

  // Returns the drum to play, or null. `ms` is when it was hit.
  hit(note, vel, ms) {
    this.poll(ms);
    if (this.setup) { this.learn(note, vel, ms); return null; }
    const drum = this.drumFor(note);
    if (!drum) { this.unknown = note; this.onChange(); return null; }
    const pad = PAD_OF[drum] ?? drum;
    const before = this.last.get(pad);
    if (before !== undefined && ms - before < SAME_HIT) return null;
    this.last.set(pad, ms);
    return drum;
  }

  // CC 4. Returns true when the foot has just come down.
  movePedal(value) {
    const was = this.pedalDown;
    this.pedal = value;
    return !was && this.pedalDown;
  }

  assign(note, drum) {
    if (!(drum in DRUMS)) return;
    this.notes[note] = drum;
    if (this.unknown === note) this.unknown = null;
    this.onChange();
  }

  reset() {
    this.notes = {};
    this.byPedal = false;
    this.closedHigh = true;
    this.setup = null;
    this.unknown = null;
    this.onChange();
  }

  // ---- hit each drum once --------------------------------------------------------

  startSetup() {
    this.reset();
    this.setup = { i: 0, since: null, taken: new Set(), closedAt: 0, note: '' };
    this.onChange();
  }

  learn(note, vel, ms) {
    const S = this.setup;
    const [drum] = SETUP[S.i];
    if (vel < FAINT || GM_NOTES[note] === 'hatP') return; // the pedal itself is not a hat hit
    if (S.taken.has(note)) {
      if (this.notes[note] === drum) return; // the same pad again
      if (drum !== 'hatO' || this.notes[note] !== 'hatC') {
        S.note = `That one is already the ${DRUMS[this.notes[note]].toLowerCase()}.`;
        return this.onChange();
      }
      if (this.pedal === S.closedAt) { S.note = 'That still looks closed. Lift your foot, or skip this one.'; return this.onChange(); }
      this.byPedal = true;
      this.closedHigh = S.closedAt > this.pedal;
    } else {
      S.taken.add(note);
      this.notes[note] = drum;
    }
    if (drum === 'hatC') S.closedAt = this.pedal;
    S.note = 'Got it.';
    S.since ??= ms;
    this.onChange();
  }

  // Moves on once a drum's notes have all arrived. Call it now and then.
  poll(ms) {
    if (this.setup?.since != null && ms - this.setup.since >= GATHER) this.nextDrum();
  }

  nextDrum() {
    const S = this.setup;
    if (!S) return;
    S.i += 1;
    S.since = null;
    S.note = '';
    if (S.i >= SETUP.length) this.setup = null;
    this.onChange();
  }

  stopSetup() { this.setup = null; this.onChange(); }
}

// ---- how a live hit fits ----------------------------------------------------------------

const LANES = {
  low: ['kick'], back: ['snare', 'rim', 'clap'], hats: ['hatC', 'hatO', 'hatP', 'ride', 'tamb'],
  bell: ['cowbell', 'clave', 'block'], shaker: ['shaker'],
};
export const laneOf = (voice) => Object.keys(LANES).find((l) => LANES[l].includes(voice)) ?? null;

const SAY = { with: 'Right with the groove', ahead: 'Just ahead of the beat', behind: 'Sitting back behind the beat', own: 'Adding a beat of your own', free: 'Playing between the beats' };

// `sounded(layer, hit)` gives the step a written hit is really heard on, so
// playing along with a swung groove counts as being with it.
export function fitHit(groove, voice, step, stepMs, sounded = (layer, h) => h.at) {
  const { steps } = METRES[groove.metre];
  const lane = laneOf(voice);
  const off = (at) => { const d = step - at; return d > steps / 2 ? d - steps : d < -steps / 2 ? d + steps : d; };
  const layers = lane && groove.layers[lane].length ? [lane] : Object.keys(groove.layers);
  let best = null;
  for (const l of layers) for (const h of groove.layers[l]) {
    const d = off(sounded(l, h));
    if (!best || Math.abs(d) < Math.abs(best.d)) best = { d, at: h.at };
  }
  const result = (kind, show) => ({ voice, lane, kind, say: SAY[kind], step: ((show % steps) + steps) % steps });
  if (best && Math.abs(best.d) <= 0.5 && Math.abs(best.d) * stepMs <= 110) {
    return result(Math.abs(best.d) * stepMs <= 40 ? 'with' : best.d < 0 ? 'ahead' : 'behind', best.at + best.d);
  }
  return result(Math.abs(step - Math.round(step)) * stepMs <= 45 ? 'own' : 'free', step);
}
