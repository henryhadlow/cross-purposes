import test from 'node:test';
import assert from 'node:assert/strict';
import { Instrument, PARAMS, DEMO, defaultState } from '../js/engine.js';
import { METRES, buildGroove } from '../js/rhythm.js';

function rig({ jitter = 0 } = {}) {
  const clock = { t: 10, now() { return this.t; } };
  const log = [];
  const inst = new Instrument(clock);
  inst.set('swing', 0);
  inst.addSink({ hit: (layer, voice, vel, time) => log.push({ layer, voice, vel, time, asked: clock.t }) });
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const run = (seconds, each) => {
    const end = clock.t + seconds;
    while (clock.t < end - 1e-9) { clock.t = Math.min(end, clock.t + 0.02 + jitter * rand()); inst.tick(); each?.(); }
  };
  const of = (layer) => log.filter((e) => e.layer === layer);
  return { clock, log, inst, run, of };
}
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} is not ${b}`);
const bars = (inst, n) => (n * inst.steps * inst.stepDur());

test('every setting has a definition and a default', () => {
  const state = defaultState();
  for (const path of Object.keys(PARAMS)) assert.notEqual(path.split('.').reduce((o, k) => o[k], state), undefined, path);
});

test('a key starts its groove at once', () => {
  const { inst, clock, run, of } = rig();
  inst.pressKey(0);
  run(bars(inst, 1) - 0.15);
  close(of('low')[0].time, 10);
  assert.equal(of('low').length, 4);
  close(of('low')[1].time - of('low')[0].time, 60 / 104);
  assert.ok(clock.t > 10);
});

test('hits are asked for before they are due and sound exactly once, however uneven the ticks', () => {
  const { inst, run, log, of } = rig({ jitter: 0.06 });
  inst.pressKey(4);
  run(20);
  for (const e of log) assert.ok(e.time >= e.asked - 1e-9, 'late');
  const seen = new Set(log.map((e) => `${e.layer}:${e.voice}:${e.time.toFixed(5)}`));
  assert.equal(seen.size, log.length);
  const beat = 60 / 104 / 4;
  for (const e of of('hats')) { const s = (e.time - 10) / beat; close(s, Math.round(s)); }
});

test('timing stays steady while tempo, tension and grooves all change', () => {
  const { inst, run, log, of } = rig({ jitter: 0.05 });
  inst.set('landing', 'now');
  inst.pressKey(4); // Drive: a hat on every step
  let n = 0;
  const lo = 60 / 160 / 4;
  const hi = 60 / 80 / 4;
  run(30, () => {
    n++;
    if (n % 9 === 0) inst.set('tempo', 80 + ((n * 37) % 81));
    if (n % 13 === 0) inst.setRung((n / 13) % 12);
  });
  const times = of('hats').map((e) => e.time);
  assert.ok(times.length > 150);
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    assert.ok(gap > lo - 1e-6 && gap < hi + 1e-6, `gap ${gap} at ${i}`);
  }
  for (const e of log) assert.ok(e.time >= e.asked - 1e-9);
});

test('changes land on the next bar, the next beat, or straight away', () => {
  const when = (landing, press) => {
    const { inst, run, clock } = rig();
    const landed = [];
    inst.on('land', () => landed.push(inst.timeAt(inst.cursor)));
    inst.set('tempo', 120);
    inst.set('landing', landing);
    inst.pressKey(0);
    run(press);
    inst.pressKey(6);
    run(3);
    assert.ok(clock.t);
    return landed[0] - 10;
  };
  close(when('bar', 0.7), 2);
  close(when('beat', 0.7), 1);
  assert.ok(when('now', 0.7) < 0.82);
  assert.ok(when('bar', 2.05) < 2.2, 'just late for the bar still counts');
  close(when('bar', 2.3), 4);
});

test('changes can wait for the next 4 or 8 bars', () => {
  // At 120 a bar of 4/4 lasts 2 seconds, so four bars are 8 and eight are 16.
  const when = (landing, press, then, metre = '4/4') => {
    const { inst, run } = rig();
    const landed = [];
    inst.on('land', () => landed.push([inst.bar, inst.timeAt(inst.cursor) - 10]));
    inst.set('metre', metre);
    inst.set('tempo', 120);
    inst.set('landing', landing);
    inst.pressKey(0);
    run(press);
    inst.pressKey(6);
    if (then) { run(1); inst.set('landing', then); }
    run(20);
    assert.equal(landed.length, 1, 'comes in once');
    return landed[0];
  };
  assert.deepEqual(when('bar4', 0.7).map(Math.round), [4, 8]);
  assert.deepEqual(when('bar4', 9).map(Math.round), [8, 16]);
  assert.deepEqual(when('bar8', 9).map(Math.round), [8, 16]);
  assert.deepEqual(when('bar8', 15.5).map(Math.round), [8, 16], 'the last bar is not too late');
  assert.deepEqual(when('bar8', 2.05).map(Math.round), [8, 16], 'just late for an ordinary bar still waits');
  const [bar, at] = when('bar4', 8.05);
  assert.equal(bar, 4);
  assert.ok(at < 8.2, 'just late for the four still counts');
  assert.equal(when('bar4', 0.7, null, '7/8')[0], 4);
  assert.deepEqual(when('bar8', 2.5, 'bar').map(Math.round), [2, 4], 'a waiting change follows a new choice');
});

test('a change on the bar line replaces the whole bar', () => {
  const { inst, run, of } = rig();
  inst.set('tempo', 120);
  inst.pressKey(0);
  run(1);
  inst.pressKey(10); // Drop: no low drum
  run(3);
  assert.equal(of('low').filter((e) => e.time > 11.999).length, 0);
  assert.equal(of('low').length, 4);
});

test('three against four is scheduled exactly evenly, even with swing on', () => {
  const { inst, run, of } = rig();
  inst.set('tempo', 120);
  inst.set('swing', 0.9);
  inst.setRung(10);
  inst.pressKey(6);
  run(6);
  const t = of('bell').map((e) => e.time);
  for (let i = 1; i < t.length; i++) close(t[i] - t[i - 1], 2 / 3);
});

test('odd metres keep their own bar length and change at the bar line', () => {
  const { inst, run, of } = rig();
  inst.set('tempo', 120);
  inst.pressKey(0);
  run(1);
  inst.set('metre', '7/8');
  run(6);
  const ones = of('bell').filter((e) => e.vel > 0.6).map((e) => e.time);
  close(ones[1] - ones[0], 2);
  close(ones[2] - ones[1], 1.75);
  assert.equal(inst.steps, METRES['7/8'].steps);
});

test('a fill clears the kit, runs to the bar line and ends in a crash on the one', () => {
  const { inst, run, of, log } = rig();
  inst.set('tempo', 120);
  inst.pressKey(0);
  run(0.5);
  inst.playFill('long');
  run(2);
  const fill = of('fill');
  assert.ok(fill.length > 4);
  for (const e of fill) assert.ok(e.time > 10.999 && e.time < 12);
  assert.equal(of('back').filter((e) => e.time > 11 && e.time < 12).length, 0);
  close(log.find((e) => e.voice === 'crash').time, 12);
});

test('early hits are held back by the snap setting, late ones are not delayed', () => {
  const { inst, run, clock, of } = rig();
  inst.set('tempo', 120);
  inst.set('snap', 1);
  inst.pressKey(0);
  run(0.48);
  inst.hit('snare');
  close(of('hits')[0].time, 10.5);
  run(0.05);
  const t = clock.t;
  inst.hit('snare');
  close(of('hits')[1].time, t);
});

test('the looper repeats hits and groove changes in whole bars without doubling', () => {
  const { inst, run, of } = rig();
  inst.set('tempo', 120);
  inst.set('snap', 1);
  inst.loopRec(0);
  inst.pressKey(0); // starts the recording
  run(0.5);
  inst.hit('cowbell');
  run(1);
  inst.pressKey(6);
  run(2);
  inst.loopRec(0); // close in bar two
  assert.equal(inst.loop.slots[0].bars, 2);
  run(8.4);
  const hits = of('hits').filter((e) => e.voice === 'cowbell').map((e) => e.time);
  assert.equal(hits.length, 3);
  close(hits[1] - hits[0], 4);
  close(hits[2] - hits[1], 4);
  assert.equal(inst.slot, 6);
  inst.loopRec(0); // add
  run(0.6);
  inst.hit('clap');
  const n = of('hits').filter((e) => e.voice === 'clap').length;
  assert.equal(n, 1);
  run(0.8);
  assert.equal(of('hits').filter((e) => e.voice === 'clap').length, 1);
  run(4);
  assert.equal(of('hits').filter((e) => e.voice === 'clap').length, 2);
});

test('waking from sleep skips ahead without a burst of old hits', () => {
  const { inst, run, clock, log } = rig();
  inst.pressKey(4);
  run(1);
  const before = log.length;
  clock.t += 30;
  inst.tick();
  assert.ok(log.length - before < 12, `${log.length - before}`);
  assert.ok(inst.bar > 10);
});

test('letting go stops the groove only when Keep playing is off', () => {
  const { inst } = rig();
  inst.pressKey(0); inst.releaseKey(0);
  assert.equal(inst.playing, true);
  inst.set('latch', false);
  inst.pressKey(1); inst.releaseKey(1);
  assert.equal(inst.playing, false);
});

test('the demo runs to the end, then leaves the groove going', () => {
  const { inst, run } = rig();
  const said = [];
  inst.on('demo', (t) => t && said.push(t));
  inst.playDemo();
  run(bars(inst, 23));
  assert.equal(inst.demo, null);
  assert.equal(inst.playing, true);
  assert.equal(said.length, DEMO.filter((d) => d.say).length);
  assert.equal(inst.slot, 1);
});

test('landing on settle after building tension brings the crash', () => {
  const { inst, run, log } = rig();
  inst.set('tempo', 160);
  inst.setRung(9);
  inst.pressKey(6);
  run(9.4);
  inst.pressKey(1);
  run(1.6);
  assert.ok(log.some((e) => e.voice === 'crash'));
  assert.equal(buildGroove('4/4', 1, 9).job, 'settle');
});
