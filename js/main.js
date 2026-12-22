// Wires the instrument to the sound, MIDI, the page and the computer keyboard.

import { Instrument } from './engine.js';
import { AudioEngine } from './audio.js';
import { Midi } from './midi.js';
import { buildUI, PAD_ACTIONS } from './ui.js';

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
window.addEventListener('pointerdown', wake, true);
window.addEventListener('keydown', wake, true);

buildUI(inst, midi);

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

const codes = (s) => s.split(' ');
const GROOVE_KEYS = codes('KeyA KeyW KeyS KeyE KeyD KeyF KeyT KeyG KeyY KeyH KeyU KeyJ');
const RUNG_KEYS = codes('Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal');
const PAD_KEYS = codes('KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma');
const ONCE = {
  KeyI: 'fill:short', KeyO: 'fill:long', KeyP: 'fill:bar', BracketLeft: 'fill:roll', BracketRight: 'fill:land',
  KeyQ: 'tap', KeyR: 'loopRec:0', Escape: 'panic',
};

let tabbing = false; // moving focus with Tab: leave Space and the arrows alone
window.addEventListener('pointerdown', () => { tabbing = false; }, true);
const typing = (t) => t instanceof HTMLElement && (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'range'));

window.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') tabbing = true;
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
  if ((i = GROOVE_KEYS.indexOf(code)) >= 0) inst.pressKey(i);
  else if ((i = RUNG_KEYS.indexOf(code)) >= 0) inst.setRung(i);
  else if ((i = PAD_KEYS.indexOf(code)) >= 0) inst.action(PAD_ACTIONS[i + (e.shiftKey ? 8 : 0)], true);
  else if (ONCE[code]) inst.action(ONCE[code], true);
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && !tabbing && !typing(e.target)) e.preventDefault();
  const i = GROOVE_KEYS.indexOf(e.code);
  if (i >= 0) inst.releaseKey(i);
});
window.addEventListener('blur', () => { for (const slot of [...inst.held]) inst.releaseKey(slot); });

// Handy from the browser console.
window.crossPurposes = { inst, audio, midi };
