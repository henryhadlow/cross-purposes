import test from 'node:test';
import assert from 'node:assert/strict';
import { VOICES, render } from '../js/drums.js';
import { KITS, LAYER_SOUNDS, Instrument } from '../js/engine.js';
import { Midi, PADS, TOP, PROFILES, targetLabel } from '../js/midi.js';

test('every drum in every kit is a clean, full-level sound that ends quietly', () => {
  for (const kit of Object.keys(KITS)) for (const v of Object.keys(VOICES)) {
    const b = render(v, kit, 22050);
    let peak = 0;
    for (const x of b) { assert.ok(Number.isFinite(x)); peak = Math.max(peak, Math.abs(x)); }
    assert.ok(peak > 0.7 && peak <= 1.0001, `${kit} ${v} ${peak}`);
    assert.ok(Math.abs(b[b.length - 1]) < 0.01);
  }
});

test('kits differ', () => {
  const sig = (kit) => [...render('kick', kit, 8000).slice(0, 400)].map((x) => x.toFixed(2)).join();
  assert.equal(new Set(Object.keys(KITS).map(sig)).size, 4);
});

test('the Machine kick jumps, then sinks to a long low tone', () => {
  const sr = 48000;
  const b = render('kick', 'machine', sr);
  const pitch = (from, to) => { // from the upward zero crossings
    const at = [];
    for (let i = Math.floor(from * sr); i < to * sr; i++) if (b[i] < 0 && b[i + 1] >= 0) at.push(i + b[i] / (b[i] - b[i + 1]));
    return ((at.length - 1) * sr) / (at[at.length - 1] - at[0]);
  };
  const early = pitch(0.03, 0.1);
  const late = pitch(0.4, 0.7);
  assert.ok(Math.abs(late - 49.5) < 0.4, `${late}`);
  assert.ok(early > late + 0.8 && early < late * 1.07, `${early}`);
  const level = (from) => Math.max(...b.slice(from * sr, (from + 0.03) * sr).map(Math.abs));
  assert.ok(level(0.4) > 0.1 && level(1.1) < 0.02);
});

test('MIDI out uses General MIDI drum notes, one to a sound', () => {
  assert.deepEqual([VOICES.kick[1], VOICES.snare[1], VOICES.hatC[1], VOICES.hatO[1], VOICES.clave[1], VOICES.cowbell[1]], [36, 38, 42, 46, 75, 56]);
  const notes = Object.values(VOICES).map((v) => v[1]);
  assert.equal(new Set(notes).size, notes.length);
  for (const list of Object.values(LAYER_SOUNDS)) for (const s of list) assert.ok(s === 'hat' || s in VOICES, s);
});

test('the 37 keys and 16 pads all do something with a name', () => {
  assert.equal(TOP.length, 13);
  for (const t of TOP) assert.ok(targetLabel(`act:${t}`));
  for (const p of PADS) assert.ok(p in VOICES);
  const map = PROFILES.minilab.map();
  for (let n = 36; n < 52; n++) assert.ok(map[`note:10:${n}`]);
  for (const t of Object.values(map)) assert.ok(targetLabel(t) && targetLabel(t) !== t, t);
});

test('controller messages reach the instrument', () => {
  const clock = { t: 5, now() { return this.t; } };
  const inst = new Instrument(clock);
  const heard = [];
  inst.addSink({ hit: (l, v) => heard.push(v) });
  const midi = new Midi(inst);
  midi.receive([0x90, 48, 100]); // C3: first groove key
  assert.equal(inst.playing, true);
  assert.equal(inst.slot, 0);
  midi.receive([0x90, 41, 100]); // F2: sixth rung
  assert.equal(inst.rungNo(), 5);
  midi.receive([0x90, 60, 100]); // C4: low conga
  assert.ok(heard.includes('congaL'));
  midi.receive([0x99, 37, 100]); // pad 2
  assert.ok(heard.includes('snare'));
  midi.receive([0xb0, 1, 127]); // mod strip
  assert.equal(inst.state.tension, 1);
  midi.startLearn('fx.room');
  midi.receive([0xb0, 99, 0]);
  midi.receive([0xb0, 99, 127]);
  assert.equal(inst.state.fx.room, 1);
});

test('drum notes go out on channel 10', () => {
  const inst = new Instrument({ now: () => 1 });
  const midi = new Midi(inst);
  const sent = [];
  midi.output = { send: (d) => sent.push(d) };
  midi.hit('low', 'kick', 1, 1);
  assert.equal(sent[0][0], 0x99);
  assert.equal(sent[0][1], 36);
  assert.equal(sent[1][0], 0x89);
});
