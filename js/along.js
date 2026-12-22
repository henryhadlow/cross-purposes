// Play along: the groove as three plain lanes with the count underneath, and a
// verdict on how close each live hit was.

import { METRES } from './rhythm.js';
import { fit, INK, JOB_COLOURS } from './circle.js';

const LANES = [
  { layer: 'hats', name: 'Hat', voices: ['hatC', 'hatO', 'ride', 'tamb'] },
  { layer: 'back', name: 'Snare', voices: ['snare', 'rim', 'clap'] },
  { layer: 'low', name: 'Kick', voices: ['kick', 'tomL', 'congaL'] },
];
export const ALONG_LAYERS = LANES.map(({ layer, name }) => ({ layer, name }));

// How a hit compares with the nearest one written in its lane. ms < 0 is early.
export function judge(groove, voice, step, stepMs) {
  const lane = LANES.find((l) => l.voices.includes(voice));
  if (!lane) return null;
  const { steps } = METRES[groove.metre];
  let best = null;
  for (const h of groove.layers[lane.layer]) {
    let d = step - h.at;
    if (d > steps / 2) d -= steps;
    if (d < -steps / 2) d += steps;
    if (best === null || Math.abs(d) < Math.abs(best)) best = d;
  }
  if (best === null) return { lane: lane.layer, ms: null, say: 'Extra' };
  const ms = Math.round(best * stepMs);
  if (Math.abs(ms) > 120) return { lane: lane.layer, ms, say: 'Extra' };
  if (Math.abs(ms) <= 35) return { lane: lane.layer, ms, say: 'On it' };
  return { lane: lane.layer, ms, say: ms < 0 ? 'A bit early' : 'A bit late' };
}

export function drawLanes(canvas, inst, marks) {
  const { g, width, height } = fit(canvas);
  if (!width) return;
  const { groove, state, playing } = inst;
  const { steps, beats, count } = METRES[groove.metre];
  const { step } = inst.position();
  const left = 58;
  const cell = (width - left - 6) / steps;
  const laneH = (height - 44) / 3;
  const x = (s) => left + (s + 0.5) * cell;
  const colour = JOB_COLOURS[groove.job];
  g.clearRect(0, 0, width, height);
  g.textBaseline = 'middle';

  for (const b of beats) { // a stripe behind each beat
    g.fillStyle = '#e6dac0';
    g.fillRect(left + b * cell, 0, cell, height - 34);
  }
  if (playing) {
    g.fillStyle = colour; g.globalAlpha = 0.45;
    g.fillRect(x(step) - 2, 0, 4, height - 34);
    g.globalAlpha = 1;
  }
  LANES.forEach(({ layer, name }, i) => {
    const y = laneH * (i + 0.5) + 4;
    g.textAlign = 'left';
    g.fillStyle = INK; g.font = '700 15px "Avenir Next", "Segoe UI", sans-serif';
    g.fillText(name, 0, y);
    g.fillRect(left, y - 0.5, width - left, 1);
    for (const h of groove.layers[layer]) {
      const r = Math.min(cell * 0.46, 15) * (0.6 + h.vel * 0.4);
      const lit = playing && step >= h.at && step - h.at < 1;
      g.beginPath(); g.arc(x(h.at), y, r, 0, 7);
      g.fillStyle = lit ? colour : state[layer].on ? INK : '#fbf6ea';
      g.fill(); g.lineWidth = 3; g.strokeStyle = lit ? colour : INK; g.stroke(); // hollow means yours to play
    }
    for (const m of marks) {
      if (m.lane !== layer) continue;
      g.globalAlpha = Math.max(0, 1 - m.age / 2.2);
      g.fillStyle = m.say === 'On it' ? JOB_COLOURS.settle : JOB_COLOURS.pull;
      g.fillRect(x(m.step) - 2, y - laneH * 0.42, 4, laneH * 0.84);
      g.globalAlpha = 1;
    }
  });
  g.textAlign = 'center';
  count.forEach((n, s) => {
    const beat = beats.includes(s);
    g.fillStyle = beat ? INK : '#6b6355';
    g.font = `${beat ? 800 : 500} ${beat ? 18 : 12}px "Avenir Next", "Segoe UI", sans-serif`;
    g.fillText(n, x(s), height - 15);
  });
}
