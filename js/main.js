// Wires the instrument to the sound, MIDI, the page and the computer keyboard.

import { Instrument } from './engine.js';
import { AudioEngine } from './audio.js';
import { Midi } from './midi.js';
import { buildUI, ROWS, FILL_ACTIONS } from './ui.js';

const STORE = 'cross-purposes.state.v1';
const audio = new AudioEngine();
// One timeline for everything: the audio clock once there is one.
const clock = {
  now: () => (audio.ctx ? audio.ctx.currentTime : performance.now() / 1000),
  latency: () => audio.ctx?.outputLatency || 0,
};
const inst = new Instrument(clock);
const midi = new Midi(inst);
inst.addSink(audio);
inst.addSink(midi);

try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved) inst.loadState(saved);
} catch { /* start from the defaults */ }
let saving = 0;
inst.on('change', () => {
  clearTimeout(saving);
  saving = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(inst.state)); } catch { /* fine without it */ } }, 400);
});

// Browsers allow sound only after a click or key press, so the first one
// anywhere on the page switches it on, before anything else handles it.
const wake = () => { audio.start(inst.state).catch(() => {}); };
// A mouse or key counts as soon as it goes down. On a touch screen only lifting
// the finger counts, so listen for that as well: it is what iPhones need. This
// stays on, because a phone also stops the sound when it locks or takes a call.
for (const type of ['pointerdown', 'keydown', 'pointerup', 'touchend', 'click']) window.addEventListener(type, wake, true);

const page = buildUI(inst, midi);

const beat = () => { inst.tick(); midi.kit.poll(performance.now()); };
// A worker keeps time when the tab is in the background, where ordinary
// timers slow to once a second.
try {
  const src = 'setInterval(() => postMessage(0), 25);';
  new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))).onmessage = beat;
} catch {
  setInterval(beat, 25);
}

// ---- computer keyboard ------------------------------------------------------------

const place = (row, code) => ROWS[row].findIndex((k) => k.code === code);

let tabbing = false; // moving focus with Tab: leave Space and the arrows alone
window.addEventListener('pointerdown', () => { tabbing = false; }, true);
const typing = (t) => t instanceof HTMLElement && (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'range'));

window.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') tabbing = true;
  if (!typing(e.target)) page.setShift(e.shiftKey && !tabbing);
  if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
  const { code } = e;
  if (code === 'Space') {
    if (tabbing) return;
    e.preventDefault();
    if (!e.repeat) inst.toggle();
    return;
  }
  if (code.startsWith('Arrow')) {
    if (tabbing) return;
    e.preventDefault();
    if (code === 'ArrowLeft') inst.nudgeRung(-1);
    else if (code === 'ArrowRight') inst.nudgeRung(1);
    else inst.set('tempo', inst.state.tempo + (code === 'ArrowUp' ? 2 : -2));
    return;
  }
  if (e.repeat) return;
  let i;
  if ((i = place('grooves', code)) >= 0) inst.pressKey(i);
  else if ((i = place('rungs', code)) >= 0) inst.setRung(i);
  else if ((i = place('drums', code)) >= 0) { e.preventDefault(); inst.action(page.drumAction(i), true); } // ' opens a search in Firefox
  else if ((i = place('fills', code)) >= 0) inst.action(FILL_ACTIONS[i], true);
  else if (code === 'Escape') inst.action('panic', true);
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && !tabbing && !typing(e.target)) e.preventDefault();
  page.setShift(e.shiftKey && !tabbing);
  const i = place('grooves', e.code);
  if (i >= 0) inst.releaseKey(i);
});
window.addEventListener('blur', () => { page.setShift(false); for (const slot of [...inst.held]) inst.releaseKey(slot); });

// Handy from the browser console.
window.crossPurposes = { inst, audio, midi };
