import test from 'node:test';
import assert from 'node:assert/strict';
import { judge } from '../js/along.js';
import { buildGroove } from '../js/rhythm.js';

const g = buildGroove('4/4', 1, 0); // Backbeat: snare on 4 and 12
test('play along judges a hit against the nearest mark in its lane', () => {
  assert.equal(judge(g, 'snare', 4.1, 125).say, 'On it');
  assert.deepEqual([judge(g, 'snare', 3.5, 125).say, judge(g, 'snare', 3.5, 125).ms], ['A bit early', -62]);
  assert.equal(judge(g, 'snare', 12.6, 125).say, 'A bit late');
  assert.equal(judge(g, 'snare', 8, 125).say, 'Extra');
  assert.equal(judge(g, 'kick', 15.9, 125).say, 'On it'); // just before the one
  assert.equal(judge(g, 'crash', 0, 125), null);
});
