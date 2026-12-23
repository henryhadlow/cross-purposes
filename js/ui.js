// The page: builds the controls, keeps them in step with the instrument and
// draws the display.

import { PARAMS, LAYERS, KITS, PHRASE } from './engine.js';
import { JOBS, JOB_ORDER, jobOf, GROOVES, LADDERS, rungIndex } from './rhythm.js';
import { VOICES } from './drums.js';
import { PROFILES, targetLabel } from './midi.js';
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
// The page is laid out like a computer keyboard, a row for each kind of thing.
// Codes name places on the keyboard, so the rows hold on any layout.
const row = (codes, caps) => codes.split(' ').map((code, i) => ({ code, cap: caps[i] }));
export const ROWS = {
  rungs: row('Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal', '1234567890-='),
  grooves: row('KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight', 'QWERTYUIOP[]'),
  drums: row('KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote', "ASDFGHJKL;'"),
  fills: row('KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma', 'ZXCVBNM,'),
};
const hits = (s) => s.split(' ').map((v) => `hit:${v}`);
export const DRUM_SETS = [
  hits('kick snare hatC hatO clap rim tomL tomM tomH crash ride'),
  hits('congaL congaH slap bongoL bongoH timbL timbH cowbell clave tamb shaker'),
];
export const FILL_ACTIONS = ['fill:short', 'fill:long', 'fill:bar', 'fill:roll', 'fill:land', 'loopRec:0', 'loopPlay:0', 'tap'];
const METRE_FEEL = { '4/4': 'four square', '3/4': 'a waltz', '12/8': 'rolling threes', '7/8': 'one short of eight' };
const LAYER_LABEL = { low: 'Low', back: 'Backbeat', hats: 'Hats', bell: 'Bell', shaker: 'Shaker' };
const SOUND_LABEL = { ...Object.fromEntries(Object.entries(VOICES).map(([k, v]) => [k, v[0]])), hat: 'Hat' };
const percent = (v) => `${Math.round(v * 100)}`;
const SHOW = {
  'fx.tune': (v) => (Math.abs(v) < 0.05 ? '0' : `${v > 0 ? '+' : ''}${v.toFixed(1)}`),
  'fx.filter': (v) => (Math.abs(v - 0.5) < 0.02 ? 'open' : v < 0.5 ? 'darker' : 'thinner'),
  busy: (v) => (Math.abs(v - 0.5) < 0.02 ? 'as written' : v < 0.5 ? 'sparser' : 'more ghosts'),
};

const FIGURES = { Two: 2, two: 2, Three: 3, three: 3, Four: 4, four: 4, Five: 5, five: 5 };
const shortName = (name) => {
  const s = name.replace(/ \(.*\)| in 12\/8/, '');
  return / against /.test(s) ? s.replace(/\w+/g, (w) => FIGURES[w] ?? w) : s;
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
  holdable($('tap'), () => inst.tap());
  $('slower').addEventListener('click', () => inst.set('tempo', inst.state.tempo - 2));
  $('faster').addEventListener('click', () => inst.set('tempo', inst.state.tempo + 2));
  $('tempo').addEventListener('change', (e) => { if (e.target.value) inst.set('tempo', e.target.value); e.target.value = inst.state.tempo; e.target.blur(); });
  painters.set('tempo', (v) => { if (document.activeElement !== $('tempo')) $('tempo').value = v; });
  segment($('metre'), 'metre');
  for (const b of $('metre').children) b.append(el('small', { textContent: METRE_FEEL[b.textContent] }));
  select($('kit'), 'kit', KITS);
  segment($('landing'), 'landing', { now: 'at once', beat: 'next beat', bar: 'next bar', bar4: 'next 4', bar8: 'next 8' });
  $('landing').children[3].title = 'Waits for the next group of four bars';
  $('landing').children[4].title = 'Waits for the next group of eight bars';
  const dots = Array.from({ length: PHRASE }, () => el('i'));
  $('phrase').append(...dots);
  segment($('swingGrid'), 'swingGrid', { 8: 'Swing 8ths', 16: 'Swing 16ths' });
  toggle($('crash'), 'crash');
  toggle($('latch'), 'latch');

  // ---- groove keys -------------------------------------------------------------

  const cap = (text) => el('kbd', { className: 'cap', textContent: text, 'aria-hidden': 'true' });
  const keys = [];
  JOB_ORDER.forEach((job, j) => {
    const group = el('div', { className: 'job-keys' });
    for (let i = j * 3; i < j * 3 + 3; i++) {
      const key = el('button', { type: 'button', className: 'key groove' },
        el('span', { className: 'top' }, cap(ROWS.grooves[i].cap), el('span', { className: 'tag' })),
        el('b', { textContent: GROOVES[i].name }), el('small', { textContent: GROOVES[i].hint }));
      holdable(key, (vel) => inst.pressKey(i, vel), () => inst.releaseKey(i));
      group.append(learnable(key, `act:key:${i}`));
      keys.push(key);
    }
    $('jobs').append(el('div', { className: 'job', data: { job } },
      el('div', { className: 'job-head' }, el('b', { textContent: JOBS[job].name }), el('span', { textContent: JOBS[job].does })), group));
  });

  const rungs = ROWS.rungs.map(({ cap: c }, i) => {
    const name = el('b');
    const b = el('button', { type: 'button', className: 'key rung' }, cap(c), name);
    holdable(b, () => inst.setRung(i));
    b.classList.toggle('end', i === 11);
    $('rungs').append(b);
    return { b, name };
  });

  const flashers = new Map(); // action -> nodes to light up
  const flash = (action) => {
    for (const n of flashers.get(action) ?? []) { n.classList.add('hit'); setTimeout(() => n.classList.remove('hit'), 110); }
  };
  const actionKey = (action, c) => {
    const name = el('b', { textContent: targetLabel(`act:${action}`).replace('Tambourine', 'Tamb') });
    const b = holdable(el('button', { type: 'button', className: 'key' }, cap(c), name), (vel) => inst.action(action, true, vel));
    flashers.set(action, [b]);
    return { b: learnable(b, `act:${action}`), name };
  };

  // Two sets of drums share the home row. Shift shows the other one for as
  // long as it is held, so the page always shows what the keys will play.
  const drumKeys = DRUM_SETS.map((set) => set.map((action, i) => actionKey(action, ROWS.drums[i].cap).b));
  drumKeys.flat().forEach((b) => $('drums').append(b));
  drumKeys.forEach((set) => set.at(-1).classList.add('end'));
  let drumSet = 0;
  let shifted = false;
  const shownSet = () => (shifted ? 1 - drumSet : drumSet);
  function paintDrums() {
    drumKeys.forEach((set, n) => set.forEach((b) => { b.hidden = n !== shownSet(); }));
    $('swap').replaceChildren(el('b', { textContent: shownSet() ? 'Hand drums' : 'Drums' }), el('span', {}, cap('Shift'), shownSet() ? ' drum kit' : ' hand drums'));
    $('swap').setAttribute('aria-label', shownSet() ? 'Show the drum kit' : 'Show the hand drums');
  }
  $('swap').addEventListener('click', () => { drumSet = 1 - drumSet; paintDrums(); });
  paintDrums();

  // Tap has its key too, but sits beside the tempo.
  const fillKeys = Object.fromEntries(FILL_ACTIONS.filter((a) => a !== 'tap').map((action, i) => {
    const key = actionKey(action, ROWS.fills[i].cap);
    $('fills').append(key.b);
    return [action, key];
  }));
  for (const a of ['loopRec:0', 'loopPlay:0']) fillKeys[a].b.dataset.role = 'loop';
  const space = el('b');
  const spaceKey = el('button', { type: 'button', className: 'key space end', data: { role: 'time' } }, cap('Space'), space);
  spaceKey.addEventListener('click', () => inst.toggle());
  $('fills').append(learnable(spaceKey, 'act:play'));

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
    rungs.forEach(({ b, name }, i) => {
      const r = ladder[i];
      name.textContent = r ? shortName(r.name) : '';
      b.style.setProperty('--t', r ? i / (ladder.length - 1) : 0);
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
      const at = inst.playing ? inst.next.findIndex((n) => n.slot === i) : -1;
      k.classList.toggle('next1', at === 0);
      k.classList.toggle('next2', at === 1);
      k.querySelector('.tag').textContent = ['next', 'alt'][at] ?? '';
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
    const { rec, play } = loops[0]; // the N and M keys show the same thing
    const recKey = fillKeys['loopRec:0'];
    const playKey = fillKeys['loopPlay:0'];
    recKey.name.textContent = rec.textContent === 'Record' ? 'Record loop' : rec.textContent;
    recKey.b.classList.toggle('rec', rec.classList.contains('rec'));
    playKey.name.textContent = play.textContent === 'Play' ? 'Play loop' : play.textContent === 'Stop' ? 'Stop loop' : play.textContent;
    playKey.b.classList.toggle('live', play.classList.contains('live'));
    playKey.b.disabled = play.disabled;
    $('loopHint').textContent = {
      armed: inst.playing ? 'Recording starts at the next bar.' : 'Recording starts with the first thing you play.',
      rec: 'Drums, groove changes, fills and tension are all being kept. Finish rounds up to a whole bar.',
      dub: 'Drums and changes are being added on top.',
    }[L.mode] ?? 'Records drums, groove changes, fills and tension, in whole bars.';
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
    space.textContent = $('play').textContent;
    $('play').setAttribute('aria-pressed', on);
    paintGroove(); paintLoops();
    $('fit').textContent = '';
    if (!on) $('caption').textContent = 'Press Play, or any coloured key.';
    else if (!inst.demo) $('caption').textContent = 'Now try the key marked next.';
  });
  inst.on('demo', (say) => { $('demo').textContent = inst.demo ? 'Stop demo' : 'Demo'; $('demo').setAttribute('aria-pressed', !!inst.demo); if (say) $('caption').textContent = say; });
  inst.on('land', (slot, home) => { if (home && !inst.demo) $('caption').textContent = 'Landed.'; });
  inst.on('fill', (f) => { if (f) flash(`fill:${f.kind}`); });

  function frame() {
    if (view === 'circle') drawCircle($('circle'), inst);
    else drawLanes($('lanes'), inst);
    $('pullBar').style.transform = `scaleX(${inst.pull()})`;
    const heard = inst.playing ? inst.position().bar % PHRASE : -1;
    const due = inst.pending ? inst.pending.bar % PHRASE : -1;
    dots.forEach((d, i) => {
      d.className = i === heard ? 'here' : i < heard ? 'done' : '';
      if (i === due) { d.classList.add('due'); d.dataset.job = jobOf(inst.pending.slot); }
      else delete d.dataset.job;
    });
    const pos = inst.loopPosition();
    loops.forEach(({ bar }, i) => { bar.style.transform = `scaleX(${pos !== null && inst.loop.slot === i ? pos : 0})`; });
    requestAnimationFrame(frame);
  }

  for (const [path, paint] of painters) paint(inst.get(path));
  space.textContent = 'Play';
  paintGroove(); paintRungs(); paintLoops(); paintMidi(); paintMine();
  requestAnimationFrame(frame);

  return {
    setShift(on) { if (on !== shifted) { shifted = on; paintDrums(); } },
    drumAction: (i) => DRUM_SETS[shownSet()][i],
  };
}
