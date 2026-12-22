// The bar as a circle: twelve o'clock is the one. Each layer has a ring, the
// knob's rhythm is a filled shape, the beat is an outline, and the crossing
// between the two is the clash you hear.

import { METRES, landings } from './rhythm.js';
import { LAYERS } from './engine.js';

export const INK = '#1c1a17';
export const JOB_COLOURS = { settle: '#17776c', push: '#eda91c', pull: '#d5452c', break: '#3a4396' };
const RINGS = { bell: 0.8, hats: 0.67, shaker: 0.56, back: 0.45, low: 0.32 };

// Size a canvas to its box at the screen's own resolution.
export function fit(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const k = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(width * k);
  const h = Math.round(height * k);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const g = canvas.getContext('2d');
  g.setTransform(k, 0, 0, k, 0, 0);
  return { g, width, height };
}

// Live hits stay for about a bar, so you can see your beat take shape.
export function freshness(inst, hit) {
  const life = Math.max(2, inst.steps * inst.stepDur() * 0.9);
  return Math.max(0, 1 - ((inst.clock.now() - hit.time) / life) ** 2);
}

export function drawCircle(canvas, inst) {
  const { g, width } = fit(canvas);
  if (!width) return;
  const { groove, playing, state } = inst;
  const { steps, beats, count } = METRES[groove.metre];
  const colour = JOB_COLOURS[groove.job];
  const c = width / 2;
  const R = width / 2 - 4;
  const { step, phase } = inst.position();
  const pull = inst.pull();
  const angle = (at) => (at / steps) * Math.PI * 2 - Math.PI / 2;
  const at = (s, r) => [c + Math.cos(angle(s)) * R * r, c + Math.sin(angle(s)) * R * r];
  const shape = (onsets, r) => { g.beginPath(); onsets.forEach((o, i) => (i ? g.lineTo : g.moveTo).apply(g, at(o, r))); g.closePath(); };
  const text = (s, x, y, size, weight = 600, fill = INK) => { g.fillStyle = fill; g.font = `${weight} ${size}px "Avenir Next", "Segoe UI", sans-serif`; g.fillText(s, x, y); };

  g.clearRect(0, 0, width, width);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // the drum head
  g.beginPath(); g.arc(c, c, R * 0.86, 0, 7); g.fillStyle = '#fbf6ea'; g.fill();

  // the pull: a wedge that fills back from the one as it gets nearer
  if (pull > 0.02) {
    g.beginPath(); g.moveTo(c, c); g.arc(c, c, R * 0.86, angle(0) - pull * 1.1, angle(0)); g.closePath();
    g.globalAlpha = 0.12 + pull * 0.25; g.fillStyle = JOB_COLOURS.pull; g.fill(); g.globalAlpha = 1;
  }

  // the knob's rhythm against the beat
  shape(groove.rhythm.onsets, RINGS.bell); g.globalAlpha = 0.22; g.fillStyle = colour; g.fill(); g.globalAlpha = 1;
  g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = colour; g.stroke();
  shape(beats, RINGS.bell); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();

  // rings and hits
  for (const layer of LAYERS) {
    const r = RINGS[layer];
    const on = state[layer].on;
    g.beginPath(); g.arc(c, c, R * r, 0, 7); g.lineWidth = 1; g.strokeStyle = 'rgba(28,26,23,.2)'; g.stroke();
    for (const h of groove.layers[layer]) {
      const [x, y] = at(h.at, r);
      const since = playing ? (step - h.at + steps) % steps : 99;
      const lit = on && since < steps / 9 ? 1 - since / (steps / 9) : 0;
      const size = (width / 430) * ((layer === 'low' ? 5.5 : layer === 'back' ? 5 : 3.6) + h.vel * 3.2) * (1 + lit * 0.7);
      g.beginPath();
      if (layer === 'back') g.rect(x - size, y - size, size * 2, size * 2);
      else if (layer === 'hats') { g.moveTo(x, y - size * 1.2); g.lineTo(x + size * 1.2, y); g.lineTo(x, y + size * 1.2); g.lineTo(x - size * 1.2, y); g.closePath(); }
      else g.arc(x, y, size, 0, 7);
      const fill = layer === 'bell' || lit > 0.02 ? colour : INK;
      g.globalAlpha = on ? 0.35 + 0.65 * Math.max(h.vel, lit) : 0.18;
      if (on && !h.open) { g.fillStyle = fill; g.fill(); } else { g.lineWidth = 2; g.strokeStyle = fill; g.stroke(); }
      g.globalAlpha = 1;
    }
  }

  // what you are playing: a ring round the hit it goes with
  for (const m of playing ? inst.live : []) {
    const [x, y] = at(m.step, RINGS[m.lane] ?? 0.86);
    const size = (width / 430) * 13;
    g.globalAlpha = freshness(inst, m);
    g.beginPath(); g.arc(x, y, size, 0, 7);
    g.lineWidth = 7; g.strokeStyle = '#fbf6ea'; g.stroke();
    g.lineWidth = 4; g.strokeStyle = m.kind === 'with' ? JOB_COLOURS.settle : JOB_COLOURS.break; g.stroke();
    g.globalAlpha = 1;
  }

  // where the rhythm wants to land
  g.setLineDash([4, 4]); g.lineWidth = 2; g.strokeStyle = colour; g.fillStyle = colour;
  for (const l of landings(groove.metre, groove.rhythm.onsets)) {
    let to = l.to;
    if (to < l.from) to += steps;
    const r = R * 0.885;
    const tip = angle(to);
    g.beginPath(); g.arc(c, c, r, angle(l.from), tip - 0.05); g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(c + Math.cos(tip) * r, c + Math.sin(tip) * r);
    for (const k of [0.965, 1.035]) g.lineTo(c + Math.cos(tip - 0.07) * r * k, c + Math.sin(tip - 0.07) * r * k);
    g.fill();
    g.setLineDash([4, 4]);
  }
  g.setLineDash([]);

  // counting, round the edge
  for (let s = 0; s < steps; s++) {
    const beat = beats.includes(s);
    if (!beat && width < 330) continue;
    const [x, y] = at(s, 0.945);
    text(count[s], x, y, beat ? 17 : 11, beat ? 800 : 500, beat ? INK : '#6b6355');
  }

  // the hand
  if (playing) {
    const a = phase * Math.PI * 2 - Math.PI / 2;
    g.beginPath(); g.moveTo(c + Math.cos(a) * R * 0.2, c + Math.sin(a) * R * 0.2); g.lineTo(c + Math.cos(a) * R * 0.86, c + Math.sin(a) * R * 0.86);
    g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
  }

  // the middle: how tense, 0 to 100
  const beatOn = playing && beats.some((b) => step >= b && step - b < 0.9);
  g.beginPath(); g.arc(c, c, R * (beatOn ? 0.215 : 0.2), 0, 7); g.fillStyle = colour; g.fill();
  const pale = groove.job === 'push' ? INK : '#fff';
  text(String(Math.round(groove.tension * 100)), c, c - 4, width * 0.066, 800, pale);
  text('tension', c, c + width * 0.04, 12, 600, pale);
}

