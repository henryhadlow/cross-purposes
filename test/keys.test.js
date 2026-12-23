import test from 'node:test';
import assert from 'node:assert/strict';
import { ROWS, DRUM_SETS, FILL_ACTIONS } from '../js/ui.js';
import { VOICES } from '../js/drums.js';
import { GROOVES, FILLS } from '../js/rhythm.js';

test('each computer key does one thing, and every row is full', () => {
  const codes = Object.values(ROWS).flat().map((k) => k.code);
  assert.equal(new Set(codes).size, codes.length);
  assert.ok(Object.values(ROWS).flat().every((k) => k.cap));
  assert.equal(ROWS.grooves.length, GROOVES.length);
  assert.equal(ROWS.rungs.length, 12);
  for (const set of DRUM_SETS) assert.equal(set.length, ROWS.drums.length);
  assert.equal(FILL_ACTIONS.length, ROWS.fills.length);
});

test('the drum keys play different drums, and every fill has a key', () => {
  const voices = DRUM_SETS.flat().map((a) => a.split(':')[1]);
  assert.equal(new Set(voices).size, voices.length);
  for (const v of voices) assert.ok(v in VOICES, v);
  for (const f of Object.keys(FILLS)) assert.ok(FILL_ACTIONS.includes(`fill:${f}`), f);
});
