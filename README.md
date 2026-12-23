# Cross Purposes

A rhythm instrument that runs in the browser. Each key plays a whole groove,
chosen by the job it does: **settle** on the beat, **push** into the next bar,
**pull** against the beat, or **break** it open. A tension knob moves the
rhythm underneath from a plain pulse, through tresillo and clave, to three
against four. The page names what you are hearing and shows where it wants to
land.

It works with a mouse, a touch screen, the computer keyboard or a USB MIDI
controller (it is laid out for an Arturia MiniLab 37), and it can play other
drum machines over MIDI.

## Run it

There is nothing to build or install.

```bash
python3 -m http.server 8104
```

Then open <http://localhost:8104>. Opening `index.html` straight from disk does
not work, because browsers will not load JavaScript modules from `file://`.

```bash
npm test
```

runs the tests (Node 20 or later, no dependencies). It is a folder of plain
files with relative paths, so GitHub Pages can serve it as it is.

## Play it

1. Press **Demo** for 50 seconds of everything it does, or press any groove key.
2. Press the key marked **next**. The change waits for the bar line.
3. Slide **Tension** up while it plays. The bell, and whichever drums follow
   it, move one named rhythm at a time.
4. When it feels stretched, press a teal key. It lands on the one with a crash.

**Changes land** sets when a new groove comes in: at once, on the next beat, at
the next bar, or at the next group of 4 or 8 bars. A key pressed just after the
line counts as on it.

The eight dots under the circle count the bars from when you pressed Play, in two
fours. A ring in the groove's colour shows the bar it will come in on. To make
the most of a long wait, choose *next 8*, press a groove, then play a fill in the
last bar.

### The keys on the page

The page is laid out like a computer keyboard, one row for each kind of thing,
and each kind has its own colour. Pale colour
means ready and full colour means playing; the rhythm and time signature in use
are black. The letter in the corner of a key is the one to press, or click it: lower down on the key is louder.

| Row | Does | Colour |
|---|---|---|
| Numbers | The rhythm, plainest first. Above them are the time signature, because each one has its own set, and the tempo | From teal to red along the bottom edge, like the tension slider |
| Q to ] | The twelve grooves | One for each job, below |
| A to ' | Drums. *Hand drums*, or holding Shift, swaps the set | Brown |
| Z to B | Fills | Plum |
| N, M | Loop 1 | Slate |
| Space | Play or stop | Sand |
| Comma | Tap tempo, shown beside the tempo | Cream |

### The twelve grooves

| Job | Keys | Grooves |
|---|---|---|
| Settle (teal) | Q, W, E | *Floor*, *Backbeat*, *Soft feet* |
| Push (yellow) | R, T, Y | *Shell*, *Drive*, *Lift* |
| Pull (red) | U, I, O | *Under*, *Across*, *Late* |
| Break (blue) | P, [, ] | *Stop-time*, *Drop*, *Half-time* |

Every groove is written out for 4/4, 3/4, 12/8 and 7/8.

### The circle

Twelve o'clock is the one and the hand goes round once a bar. The filled shape
is the rhythm on the knob and the plain outline is the beat, so three against
four is a triangle crossing a square. The rings, from the outside in, are bell,
hats, shaker, backbeat and low. Dashed arrows run from a hit to the stronger
beat it skipped. The red wedge at the top grows as the pull towards the one
gets stronger.

### Layers

Low, Backbeat, Hats, Bell and Shaker each have a switch, a sound, a level and
an amount of swing. They follow the knob in different ways depending on the
groove: in *Under* the low drum plays the knob's rhythm, in *Drive* it adds the
hits it is missing, in *Late* the hats leave gaps for it, and in *Stop-time*
everyone plays it together. Cross-rhythms are never swung, so they stay even.
12/8 ignores swing, because it already has its lilt.

### Drums, fills and looper

- **Drums** play single hits on top. **Snap hits** holds back a hit that is
  slightly early. A late hit sounds straight away, and is only tidied up on the
  loop.
- **Fills** run to the end of the bar, lean on the knob's rhythm and end with a
  crash on the one.
- **Looper**: three loops that keep drums, groove changes, fills and tension, in
  whole bars. Record, play, Finish. *Add* layers more on top.

### Play along

The other view shows hats, snare and kick as three lanes with the count
underneath. Choose which part **you play** and its marks go hollow and silent.
Play the drum keys or an electronic drum kit, and your hits are marked on the lanes.

### Kits

*Studio* is a drum kit, *Machine* leans towards a Roland TR-808, *Street* is
higher and woodier, and *Dust* is short and worn. Every sound is worked out in
code; there are no samples.

*Machine* is an approximation, not a model of the circuit, and it has not been
compared with a real one. The kick follows a published analysis [7]: about 6 ms
at more than an octave up, then a long tone that sinks to 49.5 Hz. The pitches
of the snare [8], toms, congas, rim, clave and cowbell [9] are published too.
How long each sound lasts, the clap, the filtering of the hats and cymbal, and
the balance between them are judgement. The 808 has no ride, block, tambourine,
bongos, timbales or slap, so those are the same as in *Studio*.

## On a phone or tablet

It works by touch, without MIDI on an iPhone or iPad. The first tap switches the
sound on, when you lift your finger. It asks the phone to play even with the
silent switch on, which needs a recent version of iOS. **The fix for sound on
iPhones has not been tried on a real one.**

## Computer keyboard

The rows above are the main thing. The keys go by where they sit, so on a
keyboard that is not British or American the printed letters may differ.

| Keys | Does |
|---|---|
| 1 to = | The rhythm |
| Q to ] | The twelve grooves |
| A S D F G H J K L ; ' | Kick, snare, hat, open hat, clap, rim, low, mid and high tom, crash, ride |
| The same with Shift | Low and high conga, slap, low and high bongo, low and high timbale, cowbell, clave, tambourine, shaker |
| Z X C V B | Fills: one beat, half bar, whole bar, snare build, crash |
| N, M | Record, or play, loop 1 |
| , | Tap tempo |
| ← → | Less or more tension |
| ↑ ↓ | Tempo |
| Space | Play or stop |
| Esc | Stop everything |

## Arturia MiniLab 37

Plug it in, press **Connect MIDI** and allow access. Chrome, Edge and Firefox
on a computer can do this; Safari, iPhones and iPads cannot.

| On the keyboard | Does |
|---|---|
| Bottom octave, C2 to B2 | The rhythm on the knob, plainest first |
| Middle octave, C3 to B3 | The twelve grooves, in the same order as on the page |
| Top octave, C4 to C5 | White keys: hand drums. Black keys: fills |
| Pads, bank 1 (notes 36 to 43, channel 10) | Kick, snare, hat, open hat, rim, clap, low tom, crash |
| Pads, bank 2 (notes 44 to 51) | High tom, ride, cowbell, tambourine, one-beat fill, whole-bar fill, loop 1 record, loop 1 play |
| Mod strip (CC 1) | Tension |
| Pitch strip | Bends the drums |
| Knobs 1 to 8 (CC 74, 71, 76, 77, 93, 18, 19, 16) | Busy, swing, filter, drive, room, tune, snap, tempo |
| Faders 1 to 4 (CC 82, 83, 85, 17) | Low, backbeat, hats, bell |

**None of this has been tried on the real keyboard.** The pad notes, knobs,
faders and strips are the factory settings of the MiniLab 3, which the 37 is
reported to share. If something is off, open *Controller and MIDI*, turn on
**Learn**, click a control on the page and move the knob or pad you want for
it. *Lowest key* fixes a keyboard that starts on another octave. Assignments
are remembered in the browser.

**MIDI out.** *Send drums to* plays another drum machine: General MIDI drum
notes on channel 10. Not yet tried with real hardware.

## Electronic drum kit

Someone can play a MIDI drum kit over the grooves while the MiniLab is plugged
in too. Connect the kit by USB, press **Connect MIDI**, open *Electronic drum
kit* and press **Set up the kit**. It asks you to hit each drum once, and
remembers the answers in the browser. Skip any drum you do not have. Without
the setup it expects General MIDI drum notes, on any channel.

- **On the circle**, each hit is a ring that stays for about a bar. Green is
  with the groove; blue is ahead of it, behind it or a beat of your own. A line
  underneath says which. There is no score. The play-along view marks the same
  hits on its lanes.
- **Sound**: the kit makes its own, so the page stays silent for kit hits. *Play
  kit sounds here too* turns them on.
- **Two devices**: the page goes by which device a message came from, not its
  notes, so kit hits never reach the pads, the keys, Learn, the looper or MIDI
  out. It works out which is which from their names. If it guesses wrong, change
  it in the list under the setup button.
- **Drums that send several notes** (a rim, a cymbal edge) count once. A note it
  does not know asks you which drum it is.
- **Hi-hat pedal**: read from CC 4. If open and closed hats send the same note,
  the setup learns which way round the pedal works.

**This has not been tried with a real kit.** It is tested with simulated
devices sending MIDI messages through the same code. Over Bluetooth, or with a
slow audio output, hits may show later than you played them.

## How it works

### Tension

The model follows Longuet-Higgins and Lee (1984). Every step of the bar has a
weight: the one is strongest, then the half bar, then the other beats, then the
steps between. A hit that is followed by silence on a stronger step is a
syncopation, scored by the difference between the two weights, and the stronger
step is where it wants to land. A hit that falls between the steps, as in a
cross-rhythm, counts as weaker than any step.

A groove's tension is its score per hit, averaged over the layers. Tension also
builds up from bar to bar until a settled groove pays it back. The **next** mark
weighs the two: at rest it suggests pushing or pulling, and the more tension is
owed the more it suggests settling. Within that job it picks the key that
changes the fewest hits, as a pianist picks the nearest chord. It is a simple
model of the usual moves, not a rule.

### The rhythms on the knob

`x` is a hit. In 4/4 and 7/8 a step is a sixteenth note, in 12/8 an eighth.

| Rhythm | Pattern | From | Source |
|---|---|---|---|
| Habanera | `x..xx.x.x..xx.x.` | Cuban contradanza | [4], described as tresillo plus the main beats |
| Shiko | `x...x.x...x.x...` | West Africa | [1] |
| Tresillo | `x..x..x.` twice | Sub-Saharan Africa, Cuba | [2], [4] |
| Son clave, 3-2 | `x..x..x...x.x...` | Cuba | [1], [3] |
| Rumba clave, 3-2 | `x..x...x..x.x...` | Cuba | [1], [3] |
| Gahu bell | `x..x..x...x...x.` | Ewe people, Ghana | [1], [5] |
| Bossa nova | `x..x..x...x..x..` | Brazil | [1], [2] |
| Soukous | `x..x..x...xx....` | Central Africa | [1] |
| Standard bell | `x.x.xx.x.x.x` | West Africa; bembé in Cuba | [5] |
| Son clave in 12/8 | `x.x.x..x.x..` | Cuba, West Africa | [3] |
| Rumba clave in 12/8 | `x.x..x.x.x..` | Cuba | [3] |
| Venda clapping | `x..x.x..x.x.` | Venda people, South Africa | [2] |
| Ruchenitza | `x...x...x.....`, `x...x...x...x.` | Bulgaria | [2] |
| Nawakhat | `x...x.x...x.x.` | Arab music | [2] |
| Cáscara, on the *Shell* key's hats in 4/4 | `x.xx.x.xx.x.xx.x` | Cuba, played on the shell of the timbales | [6] |

The rest are common patterns, plain cross-rhythms worked out by dividing the
bar evenly, or, where the page says so, made for this instrument.

A few cautions. These patterns belong to living traditions with their own
instruments, dances and feel, and a bar of hits on a grid is only an outline.
"Bossa nova clave" is a borrowed name: Brazilian musicians do not generally
treat the pattern as a clave. Names and spellings vary from source to source.

1. Godfried Toussaint, [A Mathematical Analysis of African, Brazilian, and Cuban Clave Rhythms](https://archive.bridgesmathart.org/2002/bridges2002-157.html), Bridges, 2002. Its published syncopation scores for shiko, son, rumba and bossa nova are also used to test the tension model.
2. Godfried Toussaint, [The Euclidean Algorithm Generates Traditional Musical Rhythms](https://cgm.cs.mcgill.ca/~godfried/publications/banff.pdf), Bridges, 2005.
3. Wikipedia, [Clave (rhythm)](https://en.wikipedia.org/wiki/Clave_(rhythm)).
4. Wikipedia, [Tresillo (rhythm)](https://en.wikipedia.org/wiki/Tresillo_(rhythm)).
5. Wikipedia, [Bell pattern](https://en.wikipedia.org/wiki/Bell_pattern).
6. Smithsonian Folkways, [Braiding Rhythms](https://folkways-media.si.edu/docs/lesson_plans/FLP10117_braiding_rhythms.pdf), lesson plan.
7. Kurt James Werner, Jonathan Abel and Julius Smith, [A Physically-Informed, Circuit-Bendable, Digital Model of the Roland TR-808 Bass Drum Circuit](https://dafx14.fau.de/papers/dafx14_kurt_james_werner_a_physically_informed,_ci.pdf), DAFx, 2014.
8. Norgatronics, [808 Snare: Mutations](https://norgatronics.blogspot.com/2021/11/808-snare-mutations.html). The later version of the circuit, 173 and 336 Hz.
9. 0b5vr, [TR-808](https://scrapbox.io/0b5vr/TR-808), notes in Japanese.

### Timing

A clock in a background worker wakes the scheduler every 25 ms. It hands each
hit to Web Audio up to 100 ms early with the exact time to play it, so a late
wake-up is not heard. A tempo change pivots on the last step already handed
over, so no hit is doubled, dropped or squeezed.

## Code

| File | Contents |
|---|---|
| `js/rhythm.js` | Metres, named rhythms, grooves, the tension model, next hints, fills, swing. Pure functions. |
| `js/engine.js` | The instrument: settings, scheduler, landing, live hits, looper, demo. No browser APIs. |
| `js/drums.js` | The drum sounds, sample by sample. Pure functions. |
| `js/audio.js` | Web Audio playback and effects. |
| `js/midi.js` | MIDI in and out, mappings, Learn. |
| `js/kit.js` | The electronic drum kit: notes, pedal, setup, and how a live hit fits the groove. |
| `js/circle.js`, `js/along.js` | The two displays. |
| `js/ui.js`, `js/main.js` | The page and its wiring. |

`window.crossPurposes` in the browser console gives you the instrument, sound
and MIDI objects.
