import test from 'node:test';
import assert from 'node:assert/strict';
import {
  METRES, LADDERS, GROOVES, JOB_ORDER, buildGroove, syncopation, perHit, landings, nextJobs, carry,
  fillHits, fillStart, swung, nearestStep, jobOf, rungIndex, FILLS,
} from '../js/rhythm.js';

const find = (metre, name) => LADDERS[metre].find((r) => r.name.startsWith(name));

test('traditional patterns match their published onsets', () => {
  const published = { // Toussaint 2002 figure 3; Toussaint 2005
    '4/4': { Shiko: [0, 4, 6, 10, 12], 'Son clave': [0, 3, 6, 10, 12], 'Rumba clave': [0, 3, 7, 10, 12], 'Gahu': [0, 3, 6, 10, 14], 'Bossa nova': [0, 3, 6, 10, 13], Soukous: [0, 3, 6, 10, 11], Tresillo: [0, 3, 6, 8, 11, 14] },
    '12/8': { 'Standard bell': [0, 2, 4, 5, 7, 9, 11], 'Son clave': [0, 2, 4, 7, 9], 'Rumba clave': [0, 2, 5, 7, 9], Venda: [0, 3, 5, 8, 10] },
    '7/8': { 'Ruchenitza, 2+2+3': [0, 4, 8], 'Ruchenitza with': [0, 4, 8, 12], Nawakhat: [0, 4, 6, 10, 12] },
  };
  for (const [metre, set] of Object.entries(published)) for (const [name, onsets] of Object.entries(set)) assert.deepEqual(find(metre, name).onsets, onsets, name);
});

test('the syncopation score agrees with the published figures', () => {
  const score = (n) => syncopation('4/4', find('4/4', n).onsets); // Toussaint 2002, after Longuet-Higgins & Lee
  assert.deepEqual(['Shiko', 'Son clave', 'Rumba clave', 'Bossa nova'].map(score), [2, 4, 5, 6]);
  assert.ok(score('Soukous') > score('Gahu'));
  assert.equal(score('Plain'), 0);
});

test('every ladder starts at rest and never gets calmer', () => {
  for (const [metre, ladder] of Object.entries(LADDERS)) {
    const scores = ladder.map((r) => perHit(metre, r.onsets));
    assert.equal(scores[0], 0);
    scores.forEach((s, i) => { if (i) assert.ok(s >= scores[i - 1] - 1e-9, `${metre} ${ladder[i].name}: ${scores[i - 1]} to ${s}`); });
  }
});

test('three against four is exactly even and meets the beat only on the one', () => {
  const r = find('4/4', 'Three against four');
  assert.equal(r.onsets.length, 3);
  const gap = 16 / 3;
  r.onsets.forEach((o, i) => assert.ok(Math.abs(o - i * gap) < 1e-9));
  assert.deepEqual(r.onsets.filter((o) => METRES['4/4'].beats.includes(o)), [0]);
});

test('a syncopated hit wants to land on the stronger beat it skipped', () => {
  assert.deepEqual(landings('4/4', [0, 7]), [{ from: 7, to: 8, strength: 3 }]);
  assert.deepEqual(landings('4/4', [4, 15]), [{ from: 4, to: 8, strength: 1 }, { from: 15, to: 0, strength: 4 }]);
});

test('every written line fits its bar, and every groove builds at every rung', () => {
  for (const g of GROOVES) for (const [metre, lines] of Object.entries(g.bars)) for (const l of lines) if (l && l !== 'T') assert.equal(l.length, METRES[metre].steps, `${g.name} ${metre}`);
  for (const metre of Object.keys(METRES)) for (let slot = 0; slot < 12; slot++) LADDERS[metre].forEach((_, rung) => {
    for (const busy of [0, 0.5, 1]) {
      const g = buildGroove(metre, slot, rung, busy);
      for (const hits of Object.values(g.layers)) for (const h of hits) {
        assert.ok(h.at >= 0 && h.at < METRES[metre].steps && h.vel > 0 && h.vel <= 1, `${g.name} ${metre} ${rung}`);
      }
      assert.ok(g.tension >= 0 && g.tension < 1);
    }
  });
});

test('the jobs earn their names: on average settle is calmest and pull the tensest', () => {
  for (const metre of Object.keys(METRES)) {
    const mean = (job) => {
      const all = [];
      for (let s = 0; s < 12; s++) if (jobOf(s) === job) LADDERS[metre].forEach((_, r) => all.push(buildGroove(metre, s, r).tension));
      return all.reduce((a, b) => a + b) / all.length;
    };
    assert.ok(mean('settle') < mean('pull'), `${metre} ${mean('settle')} ${mean('pull')}`);
  }
});

test('turning the knob changes the drums as well as the bell', () => {
  for (let slot = 0; slot < 12; slot++) {
    const [a, b] = [0, 4].map((r) => { const { bell, ...rest } = buildGroove('4/4', slot, r).layers; return JSON.stringify(rest); });
    if (slot !== 5 && slot !== 11) assert.notEqual(a, b, GROOVES[slot].name); // Lift and Half-time are fixed
  }
});

test('next hints: tension wants to settle, rest wants to move', () => {
  const settle = nextJobs(buildGroove('4/4', 0, 4), 0);
  assert.notEqual(settle[0].job, 'settle');
  assert.equal(nextJobs(buildGroove('4/4', 6, 5), 0.6)[0].job, 'settle');
  assert.equal(nextJobs(buildGroove('4/4', 9, 5), 0.2)[0].job, 'settle');
  let debt = 0;
  for (let i = 0; i < 4; i++) debt = carry(debt, 0.5, 'push');
  assert.equal(nextJobs(buildGroove('4/4', 4, 5), debt)[0].job, 'settle');
  assert.ok(carry(debt, 0.1, 'settle') < debt / 2);
  for (const n of settle) assert.equal(JOB_ORDER.indexOf(n.job), Math.floor(n.slot / 3));
});

test('fills stay between their start and the bar line', () => {
  for (const metre of Object.keys(METRES)) for (const kind of Object.keys(FILLS)) for (let v = 0; v < 3; v++) {
    const start = fillStart(metre, kind);
    const hits = fillHits(metre, kind, 3, v);
    if (kind !== 'land') assert.ok(hits.length > 2);
    for (const h of hits) assert.ok(h.at >= start && h.at < METRES[metre].steps);
  }
});

test('swing moves only the off steps and keeps order', () => {
  assert.equal(swung('4/4', 4, 0.66, 1), 4);
  assert.ok(Math.abs(swung('4/4', 2, 2 / 3, 2) - 8 / 3) < 1e-9);
  assert.equal(swung('12/8', 1, 1, 1), 1);
  let last = -1;
  for (let s = 0; s < 16; s += 0.25) { const x = swung('4/4', s, 0.9, 1); assert.ok(x > last); last = x; }
});

test('knob positions cover the whole ladder', () => {
  assert.equal(rungIndex('4/4', 0), 0);
  assert.equal(rungIndex('4/4', 1), 11);
  assert.equal(rungIndex('7/8', 1), 7);
  assert.equal(nearestStep(3.8).target, 4);
});
