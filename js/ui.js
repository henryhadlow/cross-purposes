// The page: builds the controls, keeps them in step with the instrument and
// draws the display.

import { PARAMS, LAYERS, KITS } from './engine.js';
import { JOBS, JOB_ORDER, GROOVES, LADDERS, rungIndex } from './rhythm.js';
import { VOICES } from './drums.js';
import { PADS, TOP, PROFILES, targetLabel } from './midi.js';
import { drawCircle } from './circle.js';
import { drawLanes, ALONG_LAYERS } from './along.js';
import { DRUMS, SETUP } from './kit.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'data') Object.assign(n.dataset, v);
    else if (k.startsWith('aria-') || k === 'role') n.setAttribute(k, v);
    else n[k] = v;
  }
  n.append(...kids);
  return n;
};
const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const BLACK = new Set([1, 3, 6, 8, 10]);
const KEY_CAPS = [...'AWSEDFTGYHUJ'];
const RUNG_CAPS = [...'1234567890-='];
const PAD_CAPS = [...'ZXCVBNM,'];
const PAD_ACTIONS = [...PADS.map((v) => `hit:${v}`), 'fill:short', 'fill:bar', 'loopRec:0', 'loopPlay:0'];
const TOP_CAPS = { 'fill:short': 'I', 'fill:long': 'O', 'fill:bar': 'P', 'fill:roll': '[', 'fill:land': ']' };
const LAYER_LABEL = { low: 'Low', back: 'Backbeat', hats: 'Hats', bell: 'Bell', shaker: 'Shaker' };
const SOUND_LABEL = { ...Object.fromEntries(Object.entries(VOICES).map(([k, v]) => [k, v[0]])), hat: 'Hat' };
const percent = (v) => `${Math.round(v * 100)}`;
const SHOW = {
  'fx.tune': (v) => (Math.abs(v) < 0.05 ? '0' : `${v > 0 ? '+' : ''}${v.toFixed(1)}`),
  'fx.filter': (v) => (Math.abs(v - 0.5) < 0.02 ? 'open' : v < 0.5 ? 'darker' : 'thinner'),
  busy: (v) => (Math.abs(v - 0.5) < 0.02 ? 'as written' : v < 0.5 ? 'sparser' : 'more ghosts'),
};

export function buildUI(inst, midi) {
  const painters = new Map(); // path -> function that shows the value
  const learnable = (node, target) => { node.dataset.learn = target; return node; };

  // A control that acts on press and lets go on release, by mouse, touch or keyboard.
  function holdable(node, down, up = () => {}) {
    let held = false;
    const release = () => { if (held) { held = false; node.classList.remove('down'); up(); } };
    node.addEventListener('pointerdown', (e) => {
      if (e.button || learning) return;
      node.setPointerCapture?.(e.pointerId);
      held = true;
      node.classList.add('down');
      const box = node.getBoundingClientRect();
      down(e.pressure && e.pointerType !== 'mouse' ? 0.6 + e.pressure * 0.4 : 0.65 + 0.35 * ((e.clientY - box.top) / box.height)); // lower on the key is louder
    });
    node.addEventListener('pointerup', release);
    node.addEventListener('pointercancel', release);
    node.addEventListener('click', (e) => { if (e.detail === 0 && !learning) { down(0.85); up(); } });
    return node;
  }

  function slider(path, label) {
    const meta = PARAMS[path];
    const input = el('input', { type: 'range', min: meta.min, max: meta.max, step: meta.type === 'int' ? 1 : 0.01 });
    const out = el('output');
    input.addEventListener('input', () => inst.set(path, input.value));
    input.addEventListener('dblclick', () => { if (path === 'fx.tune') inst.set(path, 0); if (path === 'fx.filter' || path === 'busy') inst.set(path, 0.5); });
    painters.set(path, (v) => { input.value = v; out.textContent = (SHOW[path] ?? percent)(v); });
    return learnable(el('label', { className: 'ctl' }, el('span', {}, label ?? meta.label, out), input), path);
  }

  function segment(node, path, labels) {
    const buttons = PARAMS[path].options.map((o) => {
      const b = el('button', { type: 'button', textContent: labels?.[o] ?? o });
      b.addEventListener('click', () => inst.set(path, o));
      node.append(b);
      return [o, b];
    });
    painters.set(path, (v) => buttons.forEach(([o, b]) => b.setAttribute('aria-pressed', o === v)));
  }

  function toggle(node, path) {
    node.addEventListener('click', () => inst.set(path, !inst.get(path)));
    painters.set(path, (v) => node.setAttribute('aria-pressed', v));
    return node;
  }

  function select(node, path, labels) {
    for (const o of PARAMS[path].options) node.append(el('option', { value: o, textContent: labels[o] }));
    node.addEventListener('change', () => { inst.set(path, node.value); node.blur(); });
    painters.set(path, (v) => { node.value = v; });
    return node;
  }

  // ---- header ----------------------------------------------------------------

  let learning = false;
  $('play').addEventListener('click', () => inst.toggle());
  $('demo').addEventListener('click', () => inst.playDemo());
  $('tap').addEventListener('click', () => inst.tap());
  $('tempo').addEventListener('change', (e) => { if (e.target.value) inst.set('tempo', e.target.value); e.target.value = inst.state.tempo; e.target.blur(); });
  painters.set('tempo', (v) => { if (document.activeElement !== $('tempo')) $('tempo').value = v; });
  segment($('metre'), 'metre');
  select($('kit'), 'kit', KITS);
  segment($('landing'), 'landing', { now: 'at once', beat: 'next beat', bar: 'next bar' });
  segment($('swingGrid'), 'swingGrid', { 8: 'Swing 8ths', 16: 'Swing 16ths' });
  toggle($('crash'), 'crash');
  toggle($('latch'), 'latch');

  // ---- groove keys -------------------------------------------------------------

  const keys = [];
  JOB_ORDER.forEach((job, j) => {
    const row = el('div', { className: 'keys' });
    for (let i = j * 3; i < j * 3 + 3; i++) {
      const key = el('button', { type: 'button', className: `key${BLACK.has(i) ? ' black' : ''}` },
        el('span', { className: 'tag', textContent: 'next' }),
        el('b', { textContent: GROOVES[i].name }), el('small', { textContent: GROOVES[i].hint }),
        el('span', { className: 'cap' }, el('span', { textContent: NOTES[i] }), el('span', { textContent: KEY_CAPS[i] })));
      holdable(key, (vel) => inst.pressKey(i, vel), () => inst.releaseKey(i));
      row.append(learnable(key, `act:key:${i}`));
      keys.push(key);
    }
    $('jobs').append(el('div', { className: 'job', data: { job } },
      el('div', { className: 'job-head' }, el('b', { textContent: JOBS[job].name }), el('span', { textContent: JOBS[job].does })), row));
  });

  const rungs = NOTES.map((note, i) => {
    const b = el('button', { type: 'button', className: `small${BLACK.has(i) ? ' black' : ''}` });
    holdable(b, () => inst.setRung(i));
    $('rungs').append(b);
    return b;
  });

  const flashers = new Map(); // action -> nodes to light up
  const flash = (action) => {
    for (const n of flashers.get(action) ?? []) { n.classList.add('hit'); setTimeout(() => n.classList.remove('hit'), 110); }
  };
  const actionButton = (action, className, ...kids) => {
    const b = holdable(el('button', { type: 'button', className }, ...kids), (vel) => inst.action(action, true, vel));
    flashers.set(action, [...(flashers.get(action) ?? []), b]);
    return learnable(b, `act:${action}`);
  };
  TOP.forEach((action, i) => {
    $('top').append(actionButton(action, `small${BLACK.has(i) ? ' black' : ''}`, targetLabel(`act:${action}`),
      el('i', { textContent: `${NOTES[i % 12]}${TOP_CAPS[action] ? `  ·  ${TOP_CAPS[action]}` : ''}` })));
  });
  PAD_ACTIONS.forEach((action, i) => {
    $('pads').append(actionButton(action, 'pad', targetLabel(`act:${action}`), el('small', { textContent: `${i >= 8 ? '⇧ ' : ''}${PAD_CAPS[i % 8]}` })));
  });

  // ---- layers, feel, sound -------------------------------------------------------

  for (const l of LAYERS) {
    const on = learnable(toggle(el('button', { type: 'button', className: 'btn toggle', textContent: LAYER_LABEL[l] }), `${l}.on`), `${l}.on`);
    const sound = select(el('select', { 'aria-label': `${LAYER_LABEL[l]} sound` }), `${l}.sound`, SOUND_LABEL);
    const box = el('div', { className: 'layer' }, el('div', { className: 'layer-head' }, on, sound), slider(`${l}.vol`, 'Level'), slider(`${l}.swing`, 'Takes swing'));
    const paint = painters.get(`${l}.on`);
    painters.set(`${l}.on`, (v) => { paint(v); box.classList.toggle('off', !v); });
    $('layers').append(box);
  }
  for (const p of ['swing', 'busy', 'snap']) $('feel').append(slider(p));
  for (const p of ['fx.volume', 'fx.drive', 'fx.filter', 'fx.room', 'fx.tune']) $('fx').append(slider(p));

  // ---- tension and what is playing --------------------------------------------------

  $('tension').addEventListener('input', (e) => inst.set('tension', e.target.value));
  painters.set('tension', (v) => { $('tension').value = v; paintRungs(); });

  function paintRungs() {
    const ladder = LADDERS[inst.state.metre];
    const now = rungIndex(inst.state.metre, inst.state.tension);
    rungs.forEach((b, i) => {
      const r = ladder[i];
      b.replaceChildren(r ? r.name.replace(/ \((?!3-2).*\)/, '') : '', el('i', { textContent: `${NOTES[i]}  ·  ${RUNG_CAPS[i]}` }));
      b.disabled = !r;
      b.classList.toggle('on', i === now);
      b.setAttribute('aria-pressed', i === now);
    });
    $('tension').setAttribute('aria-valuetext', ladder[now].name);
  }

  function paintGroove() {
    const g = inst.groove;
    document.body.dataset.job = g.job;
    $('jobName').textContent = JOBS[g.job].name;
    $('jobDoes').textContent = JOBS[g.job].does;
    $('rhythmName').textContent = g.rhythm.name;
    $('rhythmNote').textContent = g.rhythm.note;
    $('rhythmFrom').textContent = g.rhythm.from;
    $('grooveName').textContent = `on the ${g.name} groove`;
    keys.forEach((k, i) => {
      k.classList.toggle('on', i === g.slot);
      k.setAttribute('aria-pressed', i === g.slot);
      k.classList.toggle('waiting', inst.pending?.slot === i);
      k.classList.toggle('next1', inst.playing && inst.next[0].slot === i);
      k.classList.toggle('next2', inst.playing && inst.next[1]?.slot === i);
    });
    const signature = JSON.stringify([inst.playing, inst.next.map((n) => [n.slot, n.why])]);
    if ($('next').dataset.sig === signature) return; // leave the buttons alone while they are being clicked
    $('next').dataset.sig = signature;
    $('next').replaceChildren(...(inst.playing ? inst.next : []).map((n) => {
      const b = el('button', { type: 'button', data: { job: n.job } }, el('b', { textContent: `${JOBS[n.job].name}: ${GROOVES[n.slot].name}` }), n.why);
      return holdable(b, (v) => inst.pressKey(n.slot, v), () => inst.releaseKey(n.slot));
    }));
  }

  // ---- looper ---------------------------------------------------------------------------

  const loops = [0, 1, 2].map((i) => {
    const rec = learnable(el('button', { type: 'button', className: 'btn' }), `act:loopRec:${i}`);
    const play = learnable(el('button', { type: 'button', className: 'btn' }), `act:loopPlay:${i}`);
    const clear = el('button', { type: 'button', className: 'btn', textContent: 'Clear' });
    const bar = el('i');
    rec.addEventListener('click', () => inst.loopRec(i));
    play.addEventListener('click', () => inst.loopPlay(i));
    clear.addEventListener('click', () => inst.loopClear(i));
    $('loops').append(el('div', { className: 'loop' }, el('b', { textContent: i + 1 }), rec, play, clear, bar));
    return { rec, play, clear, bar };
  });
  function paintLoops() {
    const L = inst.loop;
    loops.forEach(({ rec, play, clear }, i) => {
      const here = L.slot === i ? L.mode : 'stop';
      const full = L.slots[i].bars > 0;
      rec.textContent = { armed: 'Ready…', rec: 'Finish', play: 'Add', dub: 'Adding' }[here] ?? 'Record';
      rec.classList.toggle('rec', ['armed', 'rec', 'dub'].includes(here));
      play.textContent = here === 'play' || here === 'dub' ? 'Stop' : L.pending === i ? 'Next…' : full ? `Play ${L.slots[i].bars} bar${L.slots[i].bars > 1 ? 's' : ''}` : 'Play';
      play.classList.toggle('live', here === 'play' || here === 'dub');
      play.disabled = !full && here !== 'rec';
      clear.disabled = !full && here === 'stop';
    });
    $('loopHint').textContent = {
      armed: inst.playing ? 'Recording starts at the next bar.' : 'Recording starts with the first thing you play.',
      rec: 'Pads, groove changes, fills and tension are all being kept. Finish rounds up to a whole bar.',
      dub: 'Pads and changes are being added on top.',
    }[L.mode] ?? 'Records pads, groove changes, fills and tension, in whole bars.';
  }

  // ---- play along --------------------------------------------------------------------------

  let view = 'circle';
  for (const b of $('views').children) b.addEventListener('click', () => {
    view = b.dataset.view;
    for (const o of $('views').children) o.setAttribute('aria-pressed', o === b);
    $('circle').hidden = view !== 'circle';
    $('along').hidden = view !== 'along';
  });
  const mine = ALONG_LAYERS.map(({ layer, name }) => {
    const b = el('button', { type: 'button', className: 'btn toggle', textContent: name });
    b.addEventListener('click', () => inst.set(`${layer}.on`, !inst.get(`${layer}.on`)));
    $('leaveOut').append(b);
    return [layer, b];
  });
  const paintMine = () => mine.forEach(([layer, b]) => b.setAttribute('aria-pressed', !inst.get(`${layer}.on`)));

  inst.on('live', ({ voice, say, kit }) => {
    if (!kit) flash(`hit:${voice}`);
    $('fit').textContent = say || (kit ? DRUMS[voice] : '');
  });

  // ---- MIDI and learn --------------------------------------------------------------------------

  for (const [k, p] of Object.entries(PROFILES)) $('profile').append(el('option', { value: k, textContent: p.label }));
  for (const n of [24, 36, 48, 60]) $('base').append(el('option', { value: n, textContent: `C${n / 12 - 1}` }));
  const change = (id, fn) => $(id).addEventListener('change', (e) => { fn(e.target.value); e.target.blur(); });
  change('profile', (v) => midi.setProfile(v));
  change('base', (v) => midi.setBase(+v));
  change('midiOut', (v) => midi.setOutput(v));
  $('midiPill').addEventListener('click', async () => {
    const problem = await midi.connect();
    paintMidi();
    if (problem) { $('midiStatus').textContent = problem; $('midiStatus').closest('details').open = true; $('midiStatus').scrollIntoView({ block: 'center' }); }
  });
  $('learn').addEventListener('click', () => {
    learning = !learning;
    midi.startLearn(null);
    paintMidi();
  });
  document.addEventListener('click', (e) => {
    if (!learning) return;
    const node = e.target.closest?.('[data-learn]');
    if (!node) return;
    e.preventDefault(); e.stopPropagation();
    midi.startLearn(node.dataset.learn);
  }, true);

  // ---- drum kit ----------------------------------------------------------------------------------

  toggle($('kitSound'), 'kitSound');
  $('kitSetup').addEventListener('click', async () => {
    if (midi.kit.setup) return midi.kit.stopSetup();
    if (!midi.access) {
      const problem = await midi.connect();
      if (problem) { $('kitStatus').textContent = problem; return; }
    }
    midi.kit.startSetup();
  });
  $('kitSkip').addEventListener('click', () => midi.kit.nextDrum());
  $('kitReset').addEventListener('click', () => midi.kit.reset());
  $('kitNew').append(el('option', { value: '', textContent: 'choose a drum' }), ...Object.entries(DRUMS).map(([k, v]) => el('option', { value: k, textContent: v })));
  $('kitNew').addEventListener('change', (e) => { if (e.target.value) midi.kit.assign(midi.kit.unknown, e.target.value); e.target.value = ''; e.target.blur(); });

  function paintKit() {
    const { kit } = midi;
    const ports = midi.ports('inputs');
    const kits = ports.filter((p) => midi.roleOf(p) === 'kit').map((p) => p.name);
    const step = kit.setup && SETUP[kit.setup.i];
    const learned = Object.keys(kit.notes).length;
    $('kitStatus').textContent = step ? 'Hit each drum once. The order is below.'
      : kits.length ? `Listening to ${kits.join(', ')}, with ${learned ? 'the drums you set up' : 'General MIDI drum notes'}.`
        : 'No drum kit found yet. Plug it in by USB, press Connect MIDI, then Set up the kit.';
    $('kitSetup').textContent = kit.setup ? 'Stop' : 'Set up the kit';
    $('kitSkip').hidden = !kit.setup;
    $('kitReset').hidden = !!kit.setup || !learned;
    $('kitPrompt').hidden = !step;
    $('kitPrompt').textContent = step ? `${kit.setup.i + 1} of ${SETUP.length}: ${step[1]}. ${kit.setup.note}` : '';
    $('kitUnknown').hidden = kit.unknown === null || !!kit.setup;
    $('kitNote').textContent = kit.unknown;
    $('devices').replaceChildren(...ports.map((p) => {
      const choose = el('select', { 'aria-label': `What ${p.name} is` }, ...Object.entries({ keys: 'Keyboard and pads', kit: 'Drum kit', off: 'Not used' }).map(([value, textContent]) => el('option', { value, textContent })));
      choose.value = midi.roleOf(p);
      choose.addEventListener('change', () => midi.setRole(p, choose.value));
      return el('li', {}, p.name, choose);
    }));
  }

  function paintMidi() {
    paintKit();
    const inputs = midi.ports('inputs').map((p) => p.name);
    $('midiPill').textContent = inputs.length ? inputs.join(', ') : midi.access ? 'No keyboard found' : 'Connect MIDI';
    $('midiPill').dataset.state = inputs.length ? 'on' : 'off';
    $('midiStatus').textContent = inputs.length ? `Listening to ${inputs.join(', ')}.` : midi.access ? 'MIDI is allowed, but nothing is plugged in.' : 'No MIDI connected.';
    $('profile').value = midi.profile;
    $('base').value = midi.base;
    $('midiOut').replaceChildren(el('option', { value: '', textContent: 'Nothing (built-in sound only)' }),
      ...midi.ports('outputs').map((p) => el('option', { value: p.id, textContent: p.name })));
    $('midiOut').value = midi.output ? midi.outputId : '';
    document.body.classList.toggle('learning', learning);
    $('learn').setAttribute('aria-pressed', learning);
    document.querySelectorAll('[data-learn]').forEach((n) => n.classList.toggle('target', learning && n.dataset.learn === midi.learning));
    $('learnHint').textContent = !learning ? 'Turn on Learn, click a control on this page, then move a knob or hit a pad.'
      : midi.learning ? `Now move the control you want for “${targetLabel(midi.learning)}”.` : 'Click any outlined control on this page.';
    const bound = Object.entries(midi.map);
    $('bindCount').textContent = bound.length;
    $('bindings').replaceChildren(...bound.map(([control, target]) => {
      const [kind, a, b] = control.split(':');
      const drop = el('button', { type: 'button', textContent: 'remove' });
      drop.addEventListener('click', () => midi.unbind(control));
      return el('li', {}, `${kind === 'cc' ? `Control ${a}` : `Note ${b}, channel ${a}`}: ${targetLabel(target)}`, drop);
    }));
  }
  midi.onChange = paintMidi;

  // ---- events ----------------------------------------------------------------------------------

  inst.on('change', (path, value) => { painters.get(path)?.(value); if (path === 'metre') paintRungs(); if (path.endsWith('.on')) paintMine(); });
  inst.on('groove', paintGroove);
  inst.on('pending', paintGroove);
  inst.on('loop', paintLoops);
  inst.on('play', (on) => {
    $('play').textContent = on ? 'Stop' : 'Play';
    $('play').setAttribute('aria-pressed', on);
    paintGroove(); paintLoops();
    $('fit').textContent = '';
    if (!on) $('caption').textContent = 'Press Play, or any coloured key.';
    else if (!inst.demo) $('caption').textContent = 'Try the key marked next, or slide the tension up.';
  });
  inst.on('demo', (say) => { $('demo').textContent = inst.demo ? 'Stop demo' : 'Demo'; $('demo').setAttribute('aria-pressed', !!inst.demo); if (say) $('caption').textContent = say; });
  inst.on('land', (slot, home) => { if (home && !inst.demo) $('caption').textContent = 'Landed.'; });
  inst.on('fill', (f) => { if (f) flash(`fill:${f.kind}`); });

  function frame() {
    if (view === 'circle') drawCircle($('circle'), inst);
    else drawLanes($('lanes'), inst);
    $('pullBar').style.transform = `scaleX(${inst.pull()})`;
    const pos = inst.loopPosition();
    loops.forEach(({ bar }, i) => { bar.style.transform = `scaleX(${pos !== null && inst.loop.slot === i ? pos : 0})`; });
    requestAnimationFrame(frame);
  }

  for (const [path, paint] of painters) paint(inst.get(path));
  paintGroove(); paintRungs(); paintLoops(); paintMidi(); paintMine();
  requestAnimationFrame(frame);

}
export { PAD_ACTIONS };
