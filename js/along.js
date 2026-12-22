// Play along: the groove as three plain lanes with the count underneath, and
// live hits marked where they fell.

import { METRES } from './rhythm.js';
import { fit, freshness, INK, JOB_COLOURS } from './circle.js';

const LANES = [
  { layer: 'hats', name: 'Hat' },
  { layer: 'back', name: 'Snare' },
  { layer: 'low', name: 'Kick' },
];
export const ALONG_LAYERS = LANES.map(({ layer, name }) => ({ layer, name }));

export function drawLanes(canvas, inst) {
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
    for (const m of inst.live) {
      if (m.lane !== layer) continue;
      g.globalAlpha = freshness(inst, m);
      g.fillStyle = m.kind === 'with' ? JOB_COLOURS.settle : JOB_COLOURS.break;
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
