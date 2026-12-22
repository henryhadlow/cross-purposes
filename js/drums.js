// Drum sounds, worked out sample by sample. Each one is a pure function of the
// kit and the sample rate, so they can be tested without a browser and played
// back from memory without the timing wobbling under load.

const TAU = Math.PI * 2;

function noise(seed) { // small repeatable random generator, -1..1
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; };
}

// Standard two-pole filter (RBJ cookbook), run over a buffer in place.
function filter(buf, sr, type, hz, q = 0.707) {
  const w = (TAU * Math.min(hz, sr * 0.45)) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === 'low') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; }
  else if (type === 'high') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; }
  else { b0 = alpha; b1 = 0; b2 = -alpha; }
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    buf[i] = y;
  }
  return buf;
}

const make = (sr, seconds, fn) => {
  const out = new Float32Array(Math.ceil(sr * seconds));
  for (let i = 0; i < out.length; i++) out[i] = fn(i / sr, i);
  return out;
};
const mix = (...parts) => { // [buffer, gain] pairs
  const out = new Float32Array(Math.max(...parts.map(([b]) => b.length)));
  for (const [b, g] of parts) for (let i = 0; i < b.length; i++) out[i] += b[i] * g;
  return out;
};
const decay = (t, d) => Math.exp((-t * 4.6) / d); // down 40 dB after d seconds

// A struck skin: a sine whose pitch falls from top to hz.
function skin(sr, { hz, top, fall, d, drive = 1, bend = 1 }) {
  let phase = 0;
  return make(sr, d * 1.3, (t) => {
    phase += (TAU * (hz + (top - hz) * Math.exp(-t / fall) ** bend)) / sr;
    return Math.tanh(Math.sin(phase) * decay(t, d) * drive) / Math.tanh(drive);
  });
}
function hiss(sr, seed, d, type, hz, q, attack = 0) {
  const n = noise(seed);
  const b = make(sr, d * 1.3, () => n());
  filter(b, sr, type, hz, q);
  for (let i = 0; i < b.length; i++) { const t = i / sr; b[i] *= (attack ? Math.min(1, t / attack) : 1) * decay(Math.max(0, t - attack), d); }
  return b;
}
// Clashing square waves: the usual recipe for a cymbal or a bell.
function metal(sr, freqs, d, hp) {
  const b = make(sr, d * 1.3, (t) => freqs.reduce((s, f) => s + (((t * f) % 1) < 0.5 ? 1 : -1), 0) / freqs.length);
  filter(b, sr, 'high', hp);
  for (let i = 0; i < b.length; i++) b[i] *= decay(i / sr, d);
  return b;
}
const modes = (sr, list, d) => make(sr, d * 1.3, (t) => list.reduce((s, [f, g, k]) => s + g * Math.sin(TAU * f * t) * decay(t, d * k), 0));

const HAT = [205.3, 304.4, 369.6, 522.7, 540, 800];
const CYM = [263, 400, 421, 474, 587, 845, 1130, 1440];

// What makes each kit itself.
const KIT = {
  studio: { kick: { hz: 52, top: 210, fall: 0.022, d: 0.34, drive: 1.8 }, click: 0.35, snare: [188, 331], wires: 0.19, wireHz: 3200, tom: 1, hat: 0.055, open: 0.42, hatHz: 7600, hatNoise: 0.7, low: 0 },
  machine: { tom: 1, low: 0 }, // its main drums are in MACHINE
  street: { kick: { hz: 66, top: 150, fall: 0.035, d: 0.42, drive: 1.3 }, click: 0.18, snare: [246, 418], wires: 0.09, wireHz: 2600, tom: 1.3, hat: 0.06, open: 0.3, hatHz: 6400, hatNoise: 0.85, low: 0 },
  dust: { kick: { hz: 58, top: 140, fall: 0.028, d: 0.24, drive: 2.8 }, click: 0.08, snare: [172, 290], wires: 0.24, wireHz: 1900, tom: 0.92, hat: 0.045, open: 0.28, hatHz: 5200, hatNoise: 0.8, low: 5200 },
};

const VOICE = {
  kick: (k, sr) => mix([skin(sr, k.kick), 1], [hiss(sr, 11, 0.012, 'band', 3400, 0.7), k.click]),
  snare: (k, sr) => mix(
    [skin(sr, { hz: k.snare[0], top: k.snare[0] * 1.7, fall: 0.012, d: 0.13, drive: 1.4 }), 0.75],
    [skin(sr, { hz: k.snare[1], top: k.snare[1] * 1.3, fall: 0.01, d: 0.08 }), 0.35],
    [hiss(sr, 23, k.wires, 'high', k.wireHz * 0.45, 0.7), 0.5], [hiss(sr, 29, k.wires * 0.7, 'band', k.wireHz, 0.6), 0.6]),
  rim: (k, sr) => mix([modes(sr, [[1720 * k.tom ** 0.3, 1, 1], [512, 0.7, 0.9], [2630, 0.4, 0.5]], 0.045), 1], [hiss(sr, 31, 0.008, 'high', 3000, 0.7), 0.5]),
  clap: (k, sr) => {
    const b = hiss(sr, 37, 0.24, 'band', 1250, 1.1);
    for (let i = 0; i < b.length; i++) { // three quick slaps, then the tail
      const t = i / sr;
      const slap = t < 0.03 ? Math.exp(-(t % 0.01) * 260) : 0;
      b[i] = b[i] * (slap * 1.2 + (t >= 0.03 ? 1.1 * decay(t - 0.03, 0.17) : 0.1));
    }
    return b;
  },
  hatC: (k, sr) => mix([metal(sr, HAT, k.hat, k.hatHz), 1 - k.hatNoise * 0.5], [hiss(sr, 41, k.hat, 'high', k.hatHz, 0.8), k.hatNoise]),
  hatO: (k, sr) => mix([metal(sr, HAT, k.open, k.hatHz), 1 - k.hatNoise * 0.5], [hiss(sr, 43, k.open, 'high', k.hatHz, 0.8), k.hatNoise]),
  tomL: (k, sr) => mix([skin(sr, { hz: 78 * k.tom, top: 160 * k.tom, fall: 0.04, d: 0.42, drive: 1.4 }), 1], [hiss(sr, 47, 0.02, 'band', 1800, 0.7), 0.2]),
  tomM: (k, sr) => mix([skin(sr, { hz: 112 * k.tom, top: 220 * k.tom, fall: 0.035, d: 0.34, drive: 1.4 }), 1], [hiss(sr, 53, 0.02, 'band', 2200, 0.7), 0.2]),
  tomH: (k, sr) => mix([skin(sr, { hz: 158 * k.tom, top: 300 * k.tom, fall: 0.03, d: 0.27, drive: 1.4 }), 1], [hiss(sr, 59, 0.018, 'band', 2600, 0.7), 0.2]),
  crash: (k, sr) => mix([metal(sr, CYM, 1.3, 4200), 0.6], [hiss(sr, 61, 1.5, 'high', 5200, 0.6), 0.7], [hiss(sr, 67, 0.09, 'band', 3200, 0.5), 0.6]),
  ride: (k, sr) => mix([metal(sr, CYM, 0.7, 6200), 0.45], [modes(sr, [[3120, 1, 0.4], [4370, 0.6, 0.3], [5210, 0.4, 0.25]], 0.7), 0.4], [hiss(sr, 71, 0.4, 'high', 7600, 0.6), 0.2]),
  cowbell: (k, sr) => { const b = metal(sr, [562 * k.tom ** 0.5, 845 * k.tom ** 0.5], 0.26, 300); return filter(b, sr, 'band', 1300, 0.7); },
  clave: (k, sr) => modes(sr, [[2480, 1, 1], [5240, 0.2, 0.4]], 0.075),
  block: (k, sr) => mix([modes(sr, [[870, 1, 1], [1390, 0.6, 0.7], [2240, 0.25, 0.5]], 0.09), 1], [hiss(sr, 73, 0.006, 'band', 2600, 0.7), 0.4]),
  shaker: (k, sr) => hiss(sr, 79, 0.07, 'band', 6800, 0.9, 0.014),
  tamb: (k, sr) => mix([metal(sr, [2210, 3170, 4310, 5630, 7090], 0.15, 6000), 0.7], [hiss(sr, 83, 0.1, 'high', 7000, 0.8, 0.004), 0.5]),
  congaL: (k, sr) => mix([skin(sr, { hz: 176, top: 236, fall: 0.012, d: 0.34 }), 1], [modes(sr, [[352, 0.25, 0.3]], 0.3), 1], [hiss(sr, 89, 0.016, 'band', 1300, 0.8), 0.25]),
  congaH: (k, sr) => mix([skin(sr, { hz: 238, top: 310, fall: 0.01, d: 0.28 }), 1], [modes(sr, [[476, 0.25, 0.3]], 0.25), 1], [hiss(sr, 97, 0.014, 'band', 1700, 0.8), 0.25]),
  slap: (k, sr) => mix([skin(sr, { hz: 262, top: 420, fall: 0.006, d: 0.07 }), 0.6], [hiss(sr, 101, 0.035, 'band', 2700, 0.9), 1.1]),
  bongoL: (k, sr) => mix([skin(sr, { hz: 312, top: 390, fall: 0.008, d: 0.17 }), 1], [hiss(sr, 103, 0.01, 'band', 2300, 0.8), 0.35]),
  bongoH: (k, sr) => mix([skin(sr, { hz: 428, top: 540, fall: 0.007, d: 0.12 }), 1], [hiss(sr, 107, 0.01, 'band', 3000, 0.8), 0.35]),
  timbL: (k, sr) => mix([modes(sr, [[262, 1, 1], [417, 0.5, 0.8], [602, 0.4, 0.6], [1130, 0.2, 0.4]], 0.36), 1], [hiss(sr, 109, 0.03, 'high', 2600, 0.7), 0.3]),
  timbH: (k, sr) => mix([modes(sr, [[372, 1, 1], [592, 0.5, 0.8], [850, 0.4, 0.6], [1610, 0.2, 0.4]], 0.3), 1], [hiss(sr, 113, 0.03, 'high', 3000, 0.7), 0.3]),
};

// A plain decaying tone with a touch of bend at the front.
const ring = (sr, hz, d, bend = 1) => skin(sr, { hz, top: hz * bend, fall: 0.012, d, drive: 0.3 });

// The six clashing oscillators run all the time, so a hit catches each of them
// part way through a cycle. Starting them together would make a click instead.
function clash(sr, d, band, hp) {
  const b = make(sr, d * 1.3, (t) => HAT.reduce((s, f, i) => s + ((t * f + i * 0.381) % 1 < 0.5 ? 1 : -1), 0) / HAT.length);
  filter(filter(b, sr, 'band', band, 0.8), sr, 'high', hp);
  return b.map((x, i) => x * Math.min(1, i / sr / 0.001) * decay(i / sr, d));
}

// The Machine kit leans towards a Roland TR-808. The README says which numbers
// are published and which are guesses.
const MACHINE = {
  // About 6 ms at more than an octave up, then a long, nearly pure tone that
  // sinks the last semitone to 49.5 Hz.
  kick: (k, sr) => {
    let phase = 0;
    const b = make(sr, 1.25, (t) => {
      const hz = 49.5 * (1 + 0.06 * Math.exp(-t / 0.09)) + 75 / (1 + Math.exp((t - 0.006) / 0.0008));
      phase += (TAU * hz) / sr;
      return Math.tanh(1.1 * Math.sin(phase) * decay(t, 0.95));
    });
    return mix([b, 1], [hiss(sr, 11, 0.004, 'low', 2500, 0.7), 0.12]);
  },
  snare: (k, sr) => mix([ring(sr, 173, 0.15, 1.05), 0.8], [ring(sr, 336, 0.1, 1.05), 0.55], [hiss(sr, 23, 0.17, 'high', 1800, 0.7), 0.42]),
  rim: (k, sr) => filter(mix([ring(sr, 1667, 0.03), 1], [ring(sr, 455, 0.035), 0.8]), sr, 'high', 400),
  clap: (k, sr) => { // three bursts, then a longer one with a roomy tail
    const n = hiss(sr, 37, 9, 'band', 1000, 1.4).slice(0, Math.ceil(sr * 0.4));
    return n.map((x, i) => {
      const t = i / sr;
      return x * (t < 0.03 ? Math.exp(-(t % 0.01) / 0.0035) : 0.75 * Math.exp(-(t - 0.03) / 0.012) + 0.35 * decay(t - 0.03, 0.3));
    });
  },
  tomL: (k, sr) => mix([ring(sr, 90, 0.5, 1.25), 1], [hiss(sr, 47, 0.25, 'low', 900, 0.7), 0.06]),
  tomM: (k, sr) => mix([ring(sr, 135, 0.4, 1.25), 1], [hiss(sr, 53, 0.22, 'low', 1100, 0.7), 0.06]),
  tomH: (k, sr) => mix([ring(sr, 185, 0.32, 1.25), 1], [hiss(sr, 59, 0.2, 'low', 1300, 0.7), 0.06]),
  congaL: (k, sr) => ring(sr, 185, 0.3, 1.1),
  congaH: (k, sr) => ring(sr, 250, 0.24, 1.1),
  clave: (k, sr) => ring(sr, 2500, 0.06),
  cowbell: (k, sr) => { // a hard front on a longer ring
    const b = make(sr, 0.5, (t) => (((t * 540) % 1 < 0.5 ? 1 : -1) + ((t * 800) % 1 < 0.5 ? 1 : -1)) * (0.55 * decay(t, 0.04) + 0.45 * decay(t, 0.4)));
    return filter(b, sr, 'band', 900, 1);
  },
  crash: (k, sr) => mix([clash(sr, 1.4, 7100, 5000), 1], [clash(sr, 0.6, 3400, 2500), 0.5]),
  hatC: (k, sr) => clash(sr, 0.055, 8000, 6500),
  hatO: (k, sr) => clash(sr, 0.5, 8000, 6500),
  shaker: (k, sr) => hiss(sr, 79, 0.035, 'high', 5500, 0.8, 0.012),
};

// A long low tone sounds louder than a short one with the same peak.
export const trim = (voice, kit) => (kit === 'machine' && voice === 'kick' ? 0.6 : 1);

// name shown, General MIDI drum note, level in the mix
export const VOICES = {
  kick: ['Kick', 36, 1], snare: ['Snare', 38, 0.82], rim: ['Rim', 37, 0.6], clap: ['Clap', 39, 0.7],
  hatC: ['Hat', 42, 0.42], hatO: ['Open hat', 46, 0.42], tomL: ['Low tom', 45, 0.85], tomM: ['Mid tom', 47, 0.8], tomH: ['High tom', 50, 0.75],
  crash: ['Crash', 49, 0.5], ride: ['Ride', 51, 0.4], cowbell: ['Cowbell', 56, 0.48], clave: ['Clave', 75, 0.5], block: ['Block', 76, 0.55],
  shaker: ['Shaker', 70, 0.4], tamb: ['Tambourine', 54, 0.36], congaL: ['Low conga', 64, 0.75], congaH: ['High conga', 63, 0.7], slap: ['Slap', 62, 0.65],
  bongoL: ['Low bongo', 61, 0.65], bongoH: ['High bongo', 60, 0.6], timbL: ['Low timbale', 66, 0.6], timbH: ['High timbale', 65, 0.58],
};

export function render(voice, kit, sr) {
  const k = KIT[kit];
  let b = ((kit === 'machine' && MACHINE[voice]) || VOICE[voice])(k, sr);
  if (k.low) b = filter(b, sr, 'low', k.low);
  if (kit === 'dust') for (let i = 0; i < b.length; i++) b[i] = Math.round(b[i] * 48) / 48; // a worn sampler
  let peak = 0;
  for (const x of b) peak = Math.max(peak, Math.abs(x));
  const fade = Math.min(b.length, Math.floor(sr * 0.006)); // never end on a click
  for (let i = 0; i < b.length; i++) b[i] = (b[i] / (peak || 1)) * Math.min(1, (b.length - 1 - i) / fade);
  return b;
}
