import test from 'node:test';
import assert from 'node:assert/strict';
import { Instrument } from '../js/engine.js';
import { Midi } from '../js/midi.js';
import { Kit, fitHit, SETUP } from '../js/kit.js';
import { buildGroove } from '../js/rhythm.js';

// Fake devices, sending real MIDI bytes through the page's own input code.
function rig(names) {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const clock = { t: 10, now() { return this.t; } };
  const inst = new Instrument(clock);
  inst.set('swing', 0);
  const heard = [];
  const live = [];
  inst.addSink({ hit: (layer, voice) => heard.push({ layer, voice }) });
  inst.on('live', (h) => live.push(h));
  const ports = new Map(names.map((name, i) => [`p${i}`, { id: `p${i}`, name, state: 'connected' }]));
  const plug = () => { const m = new Midi(inst); m.access = { inputs: ports, outputs: new Map() }; m.bindPorts(); return m; };
  const midi = plug();
  const send = (i, ...bytes) => ports.get(`p${i}`).onmidimessage({ data: bytes, timeStamp: 0 });
  return { clock, inst, heard, live, midi, send, plug, ports };
}

test('the same note is a pad from the MiniLab and a drum from the kit', () => {
  const { send, heard, live, inst } = rig(['Minilab37 MIDI', 'Roland TD-07']);
  send(0, 0x99, 37, 100); // pad 2 on the MiniLab is a snare
  assert.deepEqual(heard, [{ layer: 'hits', voice: 'snare' }]);
  assert.equal(live[0].kit, false);
  send(1, 0x99, 37, 100); // on a kit, 37 is the snare rim
  assert.equal(live[1].voice, 'rim');
  assert.equal(live[1].kit, true);
  assert.equal(heard.length, 1, 'the kit makes its own sound');
  send(1, 0x90, 48, 100); // a kit on channel 1 must not press a groove key
  assert.equal(inst.playing, false);
  assert.equal(live[2].voice, 'tomH');
  send(0, 0x90, 48, 100); // the keyboard does
  assert.equal(inst.playing, true);
});

test('kit controls and hits never reach mappings, Learn, the looper or MIDI out', () => {
  const { send, inst, midi } = rig(['Minilab37 MIDI', 'Alesis Nitro']);
  const sent = [];
  midi.output = { send: (d) => sent.push(d) };
  inst.addSink(midi);
  inst.set('kitSound', true);
  const before = JSON.stringify(inst.state);
  midi.startLearn('fx.room');
  send(1, 0xb9, 4, 127);
  send(1, 0xb9, 1, 127);
  send(1, 0xb9, 7, 0);
  send(1, 0x99, 38, 90);
  assert.equal(midi.learning, 'fx.room');
  assert.equal(JSON.stringify(inst.state), before);
  assert.equal(sent.length, 0);
  inst.loopRec(0);
  send(1, 0x99, 36, 90);
  assert.equal(inst.loop.mode, 'armed');
});

test('kit sounds play here only when switched on', () => {
  const { send, heard, inst } = rig(['TD-17']);
  send(0, 0x99, 36, 100);
  assert.equal(heard.length, 0);
  inst.set('kitSound', true);
  send(0, 0x99, 38, 100);
  assert.deepEqual(heard, [{ layer: 'live', voice: 'snare' }]);
});

test('devices are told apart by name, by company, or by choice', () => {
  const alone = rig(['USB MIDI Interface']);
  assert.equal(alone.midi.roleOf(alone.ports.get('p0')), 'keys');
  const { midi, ports, plug } = rig(['USB MIDI Interface', 'Arturia MiniLab 37']);
  assert.equal(midi.roleOf(ports.get('p0')), 'kit');
  assert.equal(midi.roleOf(ports.get('p1')), 'keys');
  midi.setRole(ports.get('p0'), 'off');
  assert.equal(plug().roleOf(ports.get('p0')), 'off', 'remembered');
});

test('hit each drum once: learns odd notes, finds the kit, and remembers', () => {
  const { midi, send, plug, ports, live } = rig(['USB MIDI Interface']);
  midi.kit.startSetup();
  const odd = [1, 3, 5, 6, 8, 10, 11, 13, 15];
  odd.forEach((n) => {
    send(0, 0x92, n, 90);
    if (n === 3) send(0, 0x92, 4, 90); // the snare sends two notes
    midi.kit.setup && midi.kit.poll(performance.now() + 500);
  });
  assert.equal(midi.kit.setup, null);
  assert.equal(midi.roleOf(ports.get('p0')), 'kit');
  const again = plug();
  odd.forEach((n, i) => assert.equal(again.kit.drumFor(n), SETUP[i][0]));
  assert.equal(again.kit.drumFor(4), 'snare');
  assert.equal(again.kit.drumFor(36), 'kick', 'General MIDI still works for the rest');
  send(0, 0x92, 13, 90);
  assert.equal(live.at(-1).voice, 'crash');
});

test('the MiniLab cannot be taken for the kit during setup', () => {
  const { midi, send, inst } = rig(['Minilab37 MIDI', 'USB MIDI Interface']);
  midi.setRole(midi.ports('inputs')[1], 'keys');
  midi.kit.startSetup();
  send(0, 0x90, 50, 100);
  assert.equal(inst.playing, true);
  assert.equal(midi.kit.setup.since, null);
  send(1, 0x99, 36, 100);
  assert.equal(midi.kit.notes[36], 'kick');
});

test('setup ignores faint rattles, the pedal and drums already done', () => {
  const kit = new Kit();
  kit.startSetup();
  kit.hit(36, 0.9, 0);
  kit.hit(38, 0.05, 500); // the snare rattling
  assert.equal(kit.notes[38], undefined);
  kit.hit(36, 0.9, 600);
  assert.match(kit.setup.note, /already the kick/);
  kit.hit(38, 0.9, 700);
  kit.hit(44, 0.9, 1200); // foot down
  assert.equal(SETUP[kit.setup.i][0], 'hatC');
  assert.equal(kit.setup.since, null);
});

test('one drum sending two notes counts once', () => {
  const kit = new Kit();
  assert.equal(kit.hit(38, 0.8, 100), 'snare');
  assert.equal(kit.hit(40, 0.8, 104), null);
  assert.equal(kit.hit(36, 0.8, 104), 'kick');
  assert.equal(kit.hit(38, 0.8, 190), 'snare');
});

test('a hat with one note uses the pedal, whichever way round it works', () => {
  for (const [down, up] of [[1, 0], [0, 1]]) {
    const kit = new Kit();
    kit.startSetup();
    kit.hit(36, 0.9, 0);
    kit.hit(38, 0.9, 500);
    kit.movePedal(down);
    kit.hit(8, 0.9, 1000);
    kit.poll(1500);
    kit.movePedal(up);
    kit.hit(8, 0.9, 1600);
    kit.stopSetup();
    assert.equal(kit.hit(8, 0.9, 3000), 'hatO');
    kit.movePedal(down);
    assert.equal(kit.hit(8, 0.9, 4000), 'hatC');
    assert.equal(new Kit(JSON.parse(JSON.stringify(kit))).byPedal, true);
  }
});

test('a live hit is placed against the groove, kindly', () => {
  const g = buildGroove('4/4', 1, 0); // Backbeat: snare on 4 and 12
  const kind = (v, s) => fitHit(g, v, s, 125).kind;
  assert.equal(kind('snare', 4.1), 'with');
  assert.equal(kind('snare', 3.6), 'ahead');
  assert.equal(kind('snare', 12.45), 'behind');
  assert.equal(kind('snare', 8), 'own');
  assert.equal(kind('kick', 15.9), 'with'); // just before the one
  assert.equal(kind('crash', 0), 'with');
});

test('playing along with a swung groove counts as with it', () => {
  const { inst, send, live, clock } = rig(['Drum kit']);
  inst.set('tempo', 60);
  inst.set('swing', 1);
  inst.pressKey(4); // Drive: hats on every step
  clock.t = 10 + inst.stepDur() * 1.5; // where a dotted swing puts the second step
  send(0, 0x99, 42, 90);
  assert.equal(live[0].kind, 'with');
  assert.ok(Math.abs(live[0].step - 1) < 1e-9);
});
