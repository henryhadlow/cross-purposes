// Rhythm as pure data and functions: metres, the named rhythms on the tension
// knob, the grooves on the keys, the tension model, fills and swing.
// Positions are steps from the start of the bar. They may be fractions, which
// is how three-against-four sits exactly evenly across a sixteen-step bar.

export const mod = (n, m) => ((n % m) + m) % m;
export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const EPS = 1e-6;

// ---- metres ----------------------------------------------------------------

// weights: 0 is the downbeat, more negative is weaker (Longuet-Higgins & Lee).
// beats: where each beat starts. beatSteps: steps in one beat of the tempo.
const fourfour = [0, -4, -3, -4, -2, -4, -3, -4, -1, -4, -3, -4, -2, -4, -3, -4];
export const METRES = {
  '4/4': { steps: 16, beatSteps: 4, beats: [0, 4, 8, 12], weights: fourfour, count: ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a'] },
  '3/4': { steps: 12, beatSteps: 4, beats: [0, 4, 8], weights: [0, -3, -2, -3, -1, -3, -2, -3, -1, -3, -2, -3], count: ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a'] },
  '12/8': { steps: 12, beatSteps: 3, beats: [0, 3, 6, 9], weights: [0, -3, -3, -2, -3, -3, -1, -3, -3, -2, -3, -3], count: ['1', '&', 'a', '2', '&', 'a', '3', '&', 'a', '4', '&', 'a'] },
  '7/8': { steps: 14, beatSteps: 4, beats: [0, 4, 8], weights: [0, -3, -2, -3, -1, -3, -2, -3, -1, -3, -2, -3, -2, -3], count: ['1', '&', '2', '&', '3', '&', '4', '&', '5', '&', '6', '&', '7', '&'] },
};

// ---- the tension knob --------------------------------------------------------

const evenly = (n, steps) => Array.from({ length: n }, (_, i) => (i * steps) / n);
const box = (s) => [...s.replace(/ /g, '')].flatMap((c, i) => (c === '.' ? [] : [i]));
const rung = (name, onsets, from, note, even = false) => ({ name, onsets, from, note, even });
const cross = (name, n, steps, from, note) => rung(name, evenly(n, steps), from, note, true);

// Plainest first. Sources for every traditional pattern are in the README.
export const LADDERS = {
  '4/4': [
    rung('Plain pulse', box('x...x...x...x...'), 'Everywhere', 'Every hit is on a beat. Nothing pulls.'),
    rung('Habanera', box('x..xx.x.x..xx.x.'), 'Cuban contradanza', 'The tresillo with the main beats left in.'),
    rung('Shiko', box('x...x.x...x.x...'), 'West Africa', 'One hit leans over the middle of the bar.'),
    rung('Tresillo', box('x..x..x.x..x..x.'), 'Sub-Saharan Africa and Cuba', 'Three, three, two. The cell inside much of what follows.'),
    rung('Son clave (3-2)', box('x..x..x...x.x...'), 'Cuba', 'Three hits ask, two hits answer.'),
    rung('Rumba clave (3-2)', box('x..x...x..x.x...'), 'Cuba', 'Son clave with its third hit one step later.'),
    rung('Gahu bell', box('x..x..x...x...x.'), 'Ewe people, Ghana', 'Son clave with its last hit two steps later.'),
    rung('Bossa nova', box('x..x..x...x..x..'), 'Brazil', 'Almost five equal hits in sixteen steps.'),
    rung('Soukous', box('x..x..x...xx....'), 'Central Africa', 'The answer comes early and leaves a hole.'),
    cross('Three against two (3:2)', 6, 16, 'A cross-rhythm', 'Three even hits for every two beats.'),
    cross('Three against four (3:4)', 3, 16, 'A cross-rhythm', 'Three even hits across four beats. They only meet on the one.'),
    cross('Five against four (5:4)', 5, 16, 'A cross-rhythm', 'Five even hits across four beats.'),
  ],
  '3/4': [
    rung('Plain three', box('x...x...x...'), 'Everywhere', 'Every hit is on a beat.'),
    rung('Three with a pick-up', box('x...x...x.x.'), 'Common practice', 'The last hit leads back to the one.'),
    rung('Dotted three', box('x.....x.x...'), 'Common practice', 'Beat two slides half a beat late.'),
    cross('Two against three (2:3)', 2, 12, 'A cross-rhythm, common in jazz waltzes', 'Two even hits across three beats.'),
    rung('Leaning three', box('x..x..x.x...'), 'Made for this instrument', 'A 3:4 that gives up and lands on beat three.'),
    rung('Pushed three', box('x..x..x...x.'), 'Made for this instrument', 'It skips beats two and three.'),
    cross('Four against three (4:3)', 4, 12, 'A cross-rhythm', 'Four even hits across three beats.'),
    cross('Five against three (5:3)', 5, 12, 'A cross-rhythm', 'Five even hits across three beats.'),
  ],
  '12/8': [
    rung('Plain four', box('x..x..x..x..'), 'Everywhere', 'Every hit is on a beat.'),
    rung('Shuffle', box('x.xx.xx.xx.x'), 'Blues', 'Each beat gets a short hit leading into it.'),
    cross('Three against two (3:2)', 6, 12, 'A cross-rhythm', 'Three even hits for every two beats.'),
    rung('Standard bell', box('x.x.xx.x.x.x'), 'West Africa; bembé in Cuba', 'Seven strokes, the best known African bell pattern.'),
    rung('Son clave in 12/8', box('x.x.x..x.x..'), 'Cuba and West Africa', 'Son clave, rounded into threes.'),
    rung('Rumba clave in 12/8', box('x.x..x.x.x..'), 'Cuba', 'Rumba clave, rounded into threes.'),
    rung('Venda clapping', box('x..x.x..x.x.'), 'Venda people, South Africa', 'Clapped with a children’s song.'),
    cross('Three against four (3:4)', 3, 12, 'A cross-rhythm', 'Three even hits across four beats.'),
    cross('Five against four (5:4)', 5, 12, 'A cross-rhythm', 'Five even hits across four beats.'),
  ],
  '7/8': [
    rung('Ruchenitza, 2+2+3', box('x...x...x.....'), 'Bulgaria', 'Two short beats and a long one.'),
    rung('Ruchenitza with a tail', box('x...x...x...x.'), 'Bulgaria', 'The long beat gets an extra step.'),
    rung('Turned, 2+3+2', box('x...x.....x...'), 'The same seven, turned', 'The long beat moves to the middle.'),
    rung('Nawakhat', box('x...x.x...x.x.'), 'Arab music', 'Five hits in seven.'),
    rung('Turned, 3+2+2', box('x.....x...x...'), 'The same seven, turned', 'The long beat comes first.'),
    rung('Leaning seven', box('x..x..x...x...'), 'Made for this instrument', 'A tresillo with a longer tail.'),
    cross('Three against the seven (3:7)', 3, 14, 'A cross-rhythm', 'Three even hits across the bar.'),
    cross('Four against the seven (4:7)', 4, 14, 'A cross-rhythm', 'Four even hits across the bar.'),
  ],
};

export const rungIndex = (metre, tension) => Math.round(clamp(tension) * (LADDERS[metre].length - 1));

// ---- the tension model ---------------------------------------------------------

export function weightAt(metre, at) {
  const w = METRES[metre].weights;
  const near = Math.round(at);
  if (Math.abs(at - near) < EPS) return w[mod(near, w.length)];
  return Math.min(...w) - 1; // between the steps: weaker than any step
}

// Every hit that stops short of a stronger, silent position is a syncopation.
// It "wants to land" on that position. (Longuet-Higgins & Lee, 1984.)
export function landings(metre, onsets) {
  const { steps } = METRES[metre];
  const sorted = [...onsets].sort((a, b) => a - b);
  const out = [];
  sorted.forEach((from, i) => {
    const next = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + steps;
    const own = weightAt(metre, from);
    let best = own;
    let to = null;
    for (let p = Math.floor(from + EPS) + 1; p < next - EPS; p++) {
      const w = weightAt(metre, p);
      if (w > best) { best = w; to = mod(p, steps); }
    }
    if (to !== null) out.push({ from, to, strength: best - own });
  });
  return out;
}

export const syncopation = (metre, onsets) => landings(metre, onsets).reduce((s, l) => s + l.strength, 0);
export const perHit = (metre, onsets) => (onsets.length ? syncopation(metre, onsets) / onsets.length : 0);

// How much of the tension each layer carries.
const SHARE = { low: 0.35, back: 0.15, hats: 0.15, bell: 0.35 };

export function grooveTension(metre, layers) {
  let sum = 0;
  let share = 0;
  for (const [name, k] of Object.entries(SHARE)) {
    const hits = layers[name];
    if (!hits?.length) continue;
    sum += k * perHit(metre, hits.map((h) => h.at));
    share += k;
  }
  const x = share ? sum / share : 0;
  return x / (x + 1); // 0 is at rest, 1 is never reached
}

// Tension left over from bar to bar. A settled bar pays most of it back.
export function carry(debt, tension, job) {
  if (job === 'settle') return clamp(debt * 0.25);
  return clamp(debt + 0.06 + tension * 0.22);
}

// How hard the downbeat is pulling at this point in the bar.
export function pullAt(metre, step, tension, debt) {
  const through = clamp(step / METRES[metre].steps);
  return clamp((0.15 + tension * 0.6 + debt * 0.5) * through ** 2);
}

// ---- jobs and grooves ------------------------------------------------------------

export const JOBS = {
  settle: { name: 'Settle', does: 'sits on the beat' },
  push: { name: 'Push', does: 'leans into the next bar' },
  pull: { name: 'Pull', does: 'plays against the beat' },
  break: { name: 'Break', does: 'opens a hole' },
};
export const JOB_ORDER = Object.keys(JOBS);
export const jobOf = (slot) => JOB_ORDER[Math.floor(slot / 3)];

// Three grooves to a job. Letters: X loud, x normal, o soft, - ghost, O open hat.
// follow says what a layer does with the rhythm on the tension knob:
//   join    adds its hits        take  plays it instead
//   accent  leans on its hits    gaps  leaves room for it
// Each metre lists [low, back, hats] in full.
const T = 'T'; // shorthand for "the knob's rhythm and nothing else"
export const GROOVES = [
  { name: 'Floor', hint: 'one low hit to the beat', follow: { hats: 'accent' }, bars: {
    '4/4': ['X...x...X...x...', '....X.......X...', '..x...x...x...x.'],
    '3/4': ['X...........', '....x...x...', '..x...x...x.'],
    '12/8': ['X..x..X..x..', '...X.....X..', '..x..x..x..x'],
    '7/8': ['X...x.........', '........X.....', 'x.x.x.x.x.x.x.'] } },
  { name: 'Backbeat', hint: 'the snare answers the low drum', follow: { hats: 'accent' }, bars: {
    '4/4': ['X.......X.x.....', '....X.......X...', 'x.x.x.x.x.x.x.x.'],
    '3/4': ['X.....x.....', '........X...', 'x.x.x.x.x.x.'],
    '12/8': ['X.....x.x...', '...X.....X..', 'x.xx.xx.xx.x'],
    '7/8': ['X.....x.......', '....X.....X...', 'x.x.x.x.x.x.x.'] } },
  { name: 'Soft feet', hint: 'the rim plays the knob’s rhythm', rim: true, bars: {
    '4/4': ['X..ox..ox..ox..o', T, 'x.o.x.o.x.o.x.o.'],
    '3/4': ['X......ox...', T, 'x...x.o.x...'],
    '12/8': ['X.....x.....', T, 'x..x..x..x..'],
    '7/8': ['X.......x.....', T, 'x...x...x.o.o.'] } },
  { name: 'Shell', hint: 'a busy shell pattern on top', rim: true, follow: { low: 'join' }, bars: {
    '4/4': ['X.....x.........', '....x.......X...', 'x.xx.x.xx.x.xx.x'], // hats: cáscara, 3-2
    '3/4': ['X.....x.....', '....x...x...', 'x.xx.x.xx.x.'],
    '12/8': ['X.....x.....', '...x.....x..', 'x.x.xx.x.x.x'],
    '7/8': ['X.....x.......', '....x.......x.', 'x.xx.xx.x.xx.x'] } },
  { name: 'Drive', hint: 'every step filled', follow: { hats: 'accent', low: 'join' }, bars: {
    '4/4': ['X.......X.......', '....X..-.-..X..-', 'xoxoxoxoxoxoxoxo'],
    '3/4': ['X.....x.....', '....X..-X..-', 'xoxoxoxoxoxo'],
    '12/8': ['X.....X.....', '...X..-..X.-', 'xooxooxooxoo'],
    '7/8': ['X.......X.....', '....X..-....X.', 'xoxoxoxoxoxoxo'] } },
  { name: 'Lift', hint: 'open hats between the beats', bars: {
    '4/4': ['X..x....X..x..x.', '....X.......X..x', '..O...O...O...O.'],
    '3/4': ['X.....x...x.', '....X...X..x', '..O...O...O.'],
    '12/8': ['X..x.xX..x.x', '...X.....X.x', '..O..O..O..O'],
    '7/8': ['X.....x.X.....', '....X.....X..x', '..O...O...O.O.'] } },
  { name: 'Under', hint: 'the low drum plays the knob’s rhythm', follow: { hats: 'accent' }, bars: {
    '4/4': [T, '....X.......X...', 'x.x.x.x.x.x.x.x.'],
    '3/4': [T, '....x...X...', 'x.x.x.x.x.x.'],
    '12/8': [T, '...X.....X..', 'x..x..x..x..'],
    '7/8': [T, '....X.....X...', 'x.x.x.x.x.x.x.'] } },
  { name: 'Across', hint: 'hats in groups that ignore the beat', follow: { low: 'join' }, bars: {
    '4/4': ['X.......x.......', '....X.......X...', 'X.oX.oX.oX.oX.oX'],
    '3/4': ['X...........', '........X...', 'X.oX.oX.oX.o'],
    '12/8': ['X.....x.....', '...X.....X..', 'X.o.X.o.X.o.'],
    '7/8': ['X.......x.....', '....X.....X...', 'X.oX.oX.oX.oX.'] } },
  { name: 'Late', hint: 'the snare lands beside the beat', follow: { low: 'join', hats: 'gaps' }, bars: {
    '4/4': ['X...............', '.......X..X.....', 'x.x.x.x.x.x.x.x.'],
    '3/4': ['X...........', '......X...x.', 'x.x.x.x.x.x.'],
    '12/8': ['X.....x.....', '.....X.....X', 'x..x..x..x..'],
    '7/8': ['X.............', '......X.....X.', 'x.x.x.x.x.x.x.'] } },
  { name: 'Stop-time', hint: 'everyone hits the knob’s rhythm', bars: {
    '4/4': [T, T, ''], '3/4': [T, T, ''], '12/8': [T, T, ''], '7/8': [T, T, ''] } },
  { name: 'Drop', hint: 'no low drum, no snare', follow: { hats: 'gaps' }, bars: {
    '4/4': ['', '', 'x.o.x.o.x.o.x.o.'],
    '3/4': ['', '', 'x.o.x.o.x.o.'],
    '12/8': ['', '', 'x.ox.ox.ox.o'],
    '7/8': ['', '', 'x.o.x.o.x.o.o.'] } },
  { name: 'Half-time', hint: 'the same speed, half the backbeats', bars: {
    '4/4': ['X.....x.........', '........X.......', 'X...x...X...x...'],
    '3/4': ['X...........', '........X...', 'X...........'],
    '12/8': ['X....x......', '......X.....', 'X..x..X..x..'],
    '7/8': ['X.............', '........X.....', 'X...X...X.....'] } },
];

const LOUD = { X: 1, x: 0.75, o: 0.45, '-': 0.25, O: 0.8 };
export function parse(line) {
  const hits = [];
  [...line].forEach((c, at) => { if (c !== '.') hits.push({ at, vel: LOUD[c], ...(c === 'O' ? { open: true } : {}) }); });
  return hits;
}

const near = (a, b, d = 0.01) => Math.abs(a - b) < d;
const onAny = (onsets, at, d) => onsets.some((o) => near(o, at, d));
const fromRung = (r, vel) => r.onsets.map((at) => ({ at, vel: at === 0 ? Math.min(1, vel + 0.15) : vel, even: r.even }));

function followRung(hits, how, r) {
  if (how === 'accent') return hits.map((h) => (onAny(r.onsets, h.at) ? { ...h, vel: Math.min(1, h.vel + 0.25) } : h));
  if (how === 'gaps') return hits.filter((h) => h.at === 0 || !onAny(r.onsets, h.at));
  if (how === 'join') {
    const extra = fromRung(r, 0.65).filter((h) => !hits.some((b) => near(b.at, h.at, 0.99)));
    return [...hits, ...extra].sort((a, b) => a.at - b.at);
  }
  return hits;
}

// The shaker is worked out from the job alone.
function shakerLine(metre, job, r) {
  const { steps, beats } = METRES[metre];
  const fast = metre === '12/8' ? 1 : 2;
  const hits = [];
  for (let at = 0; at < steps; at++) {
    const beat = beats.includes(at);
    if (job === 'settle' && at % fast === 0) hits.push({ at, vel: beat ? 0.7 : 0.4 });
    if (job === 'push') hits.push({ at, vel: beat ? 0.55 : at % 2 ? 0.35 : 0.75 });
    if (job === 'pull' && !onAny(r.onsets, at, 0.5)) hits.push({ at, vel: 0.55 });
    if (job === 'break' && beat) hits.push({ at, vel: 0.5 });
  }
  return hits;
}

function bellLine(metre, job, r) {
  const hits = fromRung(r, { settle: 0.55, push: 0.7, pull: 0.85, break: 0.8 }[job]);
  const last = METRES[metre].steps - 1;
  if (job === 'push' && !onAny(r.onsets, last, 0.99)) hits.push({ at: last, vel: 0.3 }); // a small lead-in
  return hits;
}

const GHOSTS = { '4/4': [7, 9, 15], '3/4': [3, 7, 11], '12/8': [2, 5, 8, 11], '7/8': [3, 7, 13] };

// busy: 0.5 plays what is written, less drops the soft hits, more adds ghosts.
export function buildGroove(metre, slot, rungNo, busy = 0.5) {
  const g = GROOVES[slot];
  const job = jobOf(slot);
  const r = LADDERS[metre][rungNo];
  const lines = g.bars[metre];
  const layers = {};
  ['low', 'back', 'hats'].forEach((name, i) => {
    const hits = lines[i] === T ? fromRung(r, name === 'back' ? 0.7 : 0.85) : parse(lines[i]);
    layers[name] = followRung(hits, g.follow?.[name], r);
  });
  if (g.rim) layers.back = layers.back.map((h) => ({ ...h, rim: true }));
  layers.bell = bellLine(metre, job, r);
  layers.shaker = slot === 9 ? [] : shakerLine(metre, job, r);
  if (busy < 0.5) {
    const floor = (0.5 - busy) * 1.35;
    for (const k of Object.keys(layers)) layers[k] = layers[k].filter((h) => h.at === 0 || h.vel >= floor);
  } else if (busy > 0.5 && job !== 'break') {
    const taken = layers.back.map((h) => h.at);
    const ghosts = GHOSTS[metre].filter((at) => !onAny(taken, at, 0.99));
    const count = Math.round((busy - 0.5) * 2 * ghosts.length);
    layers.back = [...layers.back, ...ghosts.slice(0, count).map((at) => ({ at, vel: 0.25 }))].sort((a, b) => a.at - b.at);
  }
  return { metre, slot, job, rung: rungNo, name: g.name, rhythm: r, layers, tension: grooveTension(metre, layers) };
}

// ---- what next ---------------------------------------------------------------------

export function likeness(a, b) {
  let both = 0;
  let either = 0;
  for (const k of ['low', 'back', 'hats']) {
    const x = a.layers[k];
    const y = b.layers[k];
    const shared = x.filter((h) => onAny(y.map((q) => q.at), h.at)).length;
    both += shared;
    either += x.length + y.length - shared;
  }
  return either ? both / either : 1;
}

// The usual next jobs, strongest first, and the key that gets there with the
// fewest hits changed (the rhythm version of a smooth chord change).
export function nextJobs(groove, debt = 0) {
  const { job, tension } = groove;
  const home = clamp(debt * 0.9 + tension * 0.35);
  const want = {
    settle: { push: 0.6, pull: 0.45, break: 0.2 },
    push: { pull: 0.55 - debt * 0.4, break: 0.3 + debt * 0.3, settle: 0.2 + home },
    pull: { settle: 0.5 + home, break: 0.35 + debt * 0.3, push: 0.25 - debt * 0.2 },
    break: { settle: 0.75 + home * 0.5, push: 0.4 },
  }[job];
  const why = {
    settle: 'land it on the one',
    push: job === 'break' ? 'pick it back up' : 'start leaning forward',
    pull: 'set something against the beat',
    break: 'clear a space before you land',
  };
  return Object.entries(want)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([to, weight]) => {
      const first = JOB_ORDER.indexOf(to) * 3;
      const options = [first, first + 1, first + 2]
        .map((slot) => ({ slot, like: likeness(groove, buildGroove(groove.metre, slot, groove.rung)) }))
        .sort((a, b) => b.like - a.like);
      return { job: to, slot: options[0].slot, weight: clamp(weight), why: why[to] };
    });
}

// ---- fills ----------------------------------------------------------------------------

export const FILLS = {
  short: 'One-beat fill', long: 'Half-bar fill', bar: 'Whole-bar fill', roll: 'Snare build', land: 'Crash on the one',
};

export function fillStart(metre, kind) {
  const { steps, beats } = METRES[metre];
  if (kind === 'land') return steps;
  if (kind === 'short') return beats[beats.length - 1];
  if (kind === 'long') return beats[Math.floor(beats.length / 2)];
  return 0;
}

// Fills run down the kit, leaning on whatever rhythm the knob is set to.
export function fillHits(metre, kind, rungNo, variant = 0) {
  const { steps, beats } = METRES[metre];
  const start = fillStart(metre, kind);
  const r = LADDERS[metre][rungNo];
  const hits = [];
  const span = steps - start;
  const kit = [['snare', 'tomH', 'tomM', 'tomL'], ['tomH', 'snare', 'tomL', 'tomL'], ['snare', 'congaH', 'tomM', 'tomL']][variant % 3];
  for (let at = start; at < steps; at++) {
    const through = (at - start) / span;
    if (kind === 'roll') {
      hits.push({ at, voice: 'snare', vel: 0.25 + 0.7 * through });
      if (through >= 0.5) hits.push({ at: at + 0.5, voice: 'snare', vel: 0.2 + 0.6 * through });
      if (beats.includes(at)) hits.push({ at, voice: 'kick', vel: 0.8 });
      continue;
    }
    const lean = onAny(r.onsets, at, 0.5);
    const strong = lean || beats.includes(at);
    if (!strong && (at + variant) % 4 === 1) continue; // leave some air
    hits.push({ at, voice: kit[Math.min(3, Math.floor(through * 4))], vel: strong ? 0.95 : 0.5 });
    if (lean) hits.push({ at, voice: 'kick', vel: 0.75 });
  }
  return hits;
}

// ---- swing and snapping --------------------------------------------------------------------

// Moves the second half of each pair later. 0 is straight, 2/3 is triplets, 1 is dotted.
export function swung(metre, at, amount, grid) {
  if (!amount || metre === '12/8') return at; // twelve-eight already has its lilt
  const g = metre === '7/8' ? 1 : grid;
  const pair = Math.floor(at / (2 * g)) * 2 * g;
  const inside = at - pair;
  const mid = g * (1 + 0.5 * amount);
  return pair + (inside < g ? inside * (mid / g) : mid + (inside - g) * ((2 * g - mid) / g));
}

// A live hit cannot be moved earlier, only held back to the step it was early for.
// Returns how it was played: the step it belongs to and how far off it was.
export function nearestStep(step, grid = 1) {
  const target = Math.round(step / grid) * grid;
  return { target, off: step - target };
}
