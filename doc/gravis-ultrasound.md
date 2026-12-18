# Gravis UltraSound synthesis in The Lemmings Chronicles

There's a small music synthesizer inside the JavaScript port of _The Lemmings Chronicles_. The
[core of it](../src/engines/chronicles/audio/synth.mjs) fits in about 300 lines of JavaScript. It
can play all nine of the game's Gravis UltraSound (GUS) songs using the original instruments.

One of my favorite things about this implementation is how much of the sound comes down to little
details in the DOS driver. Even the order in which you round two divisions can change the pitch of a
note.

## 1. The game comes with its own instruments

The UltraSound plays recordings of individual sounds at different speeds to produce different notes.
Gravis called the files containing these recordings and their playback settings _patches_.

Here's what we found in the game's `AUDIO/GRAVIS` directory.

- **92 `.PAT` files** containing 93 separate recordings.
- **2,086,974 bytes** of uncompressed audio, all unsigned 8-bit PCM.
- Only **four recordings** with a section that loops while the note plays.

So which instrument has two recordings? It's `9_27.PAT`, and you can hear both of them in the first
Shadow level.

| DOS playback time | MIDI note | Recording | Original sample rate | Playback rate |
| ----------------- | --------: | --------- | -------------------: | ------------: |
| 0:00              |        48 | `9_27_c2` |            12,000 Hz |     12,021 Hz |
| 1:24              |        84 | `9_27_c6` |            23,999 Hz |     11,983 Hz |

Those notes are **three octaves apart**, yet the synthesizer reads both recordings at almost exactly
the same speed. The trick is that the second recording already contains a much higher note. Playing
it at roughly half its original speed brings it down an octave.

## 2. The browser plays the score in real time

Each song has its own instrument assignments. For example, program 26 in the Shadow music and
program 1 in the intro both select that same `9_27.PAT` file.

Here's how the three file formats work together for the first Shadow level.

```text
TUNE006.HMI     When to play each note, how hard to play it and when to release it
     ↓
TUNE006.INI     Which patch to use for each instrument and percussion key
     ↓
  *.PAT         Recorded audio, tuning, key ranges, loop points and envelopes
     ↓
JavaScript      Select a recording, adjust its pitch and mix the voices in stereo
     ↓
AudioWorklet    Send the audio to the browser
```

All nine HMI files ask for **120 ticks per second**. At a browser output rate of 48 kHz, that's
exactly 400 stereo frames per tick. The [audio player](../src/engines/chronicles/audio/player.mjs)
counts those frames independently of the game loop, so fast-forwarding leaves the music alone.

Listen to the second Egyptian level and you can hear why we adjust that clock. The drum part is a
single recording, `E1LOOP.PAT`, that lasts 3.09 seconds. The DOS game triggers it every 434 or 435
ticks, about 3.62 seconds apart. That leaves half a second of silence after each drum pattern. On
the CD the pattern repeats every 3.10 seconds.

We [measured the repetition intervals](../src/engines/chronicles/audio/music.mjs) in both versions
of each level and menu theme. The port uses their ratio to adjust the sequencer clock while the
instruments keep their original pitch. The intro and other forced GUS cues keep their DOS timing.
Set `audio.matchCdTempo` to `false` in the
[Chronicles configuration](../src/games/the-lemmings-chronicles/configuration.mjs) to hear the
original timing throughout the game.

One very browser-specific detail turned up in the title music. Eight percussion filenames contain a
musical sharp, as in `p_f#2.pat`. In the INI file, a leading `#` marks a comment. In a URL, a `#`
starts a fragment. Get either rule wrong and the name gets cut off at `p_f`. The
[resource loader](../src/engines/chronicles/assets/repository.mjs) requests `p_f%232.pat`.

## 3. More voices meant a lower mixing rate

The GF1 chip in the UltraSound had a fixed amount of time to spend updating voices. Configuring more
voices reduced the mixing rate for all of them, even if only one note was playing.

| Configured voices | GF1 mixing rate |
| ----------------: | --------------: |
|                14 |       44,100 Hz |
|                16 |    38,587.50 Hz |
|                20 |       30,870 Hz |
|                24 |       25,725 Hz |
|                28 |       22,050 Hz |
|                32 |    19,293.75 Hz |

The game's configuration for a card with 1 MB of RAM actually asks for **44 voices**. The driver
caps that at 32 and reserves voices 0 and 1 for digital audio. That leaves **30 voices for music**.

When all 30 are busy, a new note can steal a voice. The driver prefers a note that's already been
released and is still fading out. If several voices have the same priority, the oldest goes first.

## 4. We use two slightly different sample rates for the same chip

You'll find both of these constants near the top of the synthesizer.

```js
const GUS_SAMPLE_RATE = (44100 * 14) / GUS_VOICES;
const DRIVER_SAMPLE_RATE = 19293;
```

The first works out to 19,293.75 Hz. The second comes from the DOS driver's integer rate table. We
use the integer value to calculate the pitch setting the driver would send to the GF1, then the
fractional rate to work out how quickly the chip would advance through the recording.

Take the first note from the table above. The driver calculates a pitch increment of **319**, in
units of 1/512 of a sample. Multiply that by the GF1 rate and you get the slightly unexpected
playback rate we saw earlier.

```text
319 ÷ 512 × 19,293.75 = 12,020.91 samples per second
```

The [frequency, pitch bend and velocity tables][tables] come straight from the original driver. The
JavaScript code also rounds the intermediate results at the same points as the DOS code.

## 5. Each note has a six-stage volume envelope

If you've used a synthesizer, you're probably familiar with ADSR, the four stages of attack, decay,
sustain and release. A Gravis patch provides **six target volumes and six rates** per recording. The
first three stages can play while the key is held. Releasing the key starts the last three, unless
the sustain pedal is down.

Each rate fits in a single byte. The bottom six bits specify the step size. The top two bits select
a divisor of 1, 8, 64 or 512. That gives the chip a wide range of speeds with very little data.

The patch we've been following uses both `0x3F` and `0xC1`. The first advances by 63 units per
update. The second advances by 1/512 of a unit. **That's a factor of 32,256** between two rates in
the same instrument.

The synthesizer also handles logarithmic volume, 16 stereo pan positions and linear interpolation
between samples. We used [DOSBox Staging's GF1 implementation][gf1] as a reference for the volume,
panning and envelope calculations.

## 6. One of the Shadow songs takes 414 days to loop

There's a curious bug in the original HMI player. In `TUNE005.HMI`, one track releases a note at
tick 22,351. The next event on that track tells the whole song to loop at tick 57,657.

The gap is 35,306 ticks. At 120 ticks per second, that's about 4 minutes and 54 seconds. But 35,306
is just large enough to overflow a signed 16-bit integer.

| How the driver reads the delay |         Value |
| ------------------------------ | ------------: |
| Original delay                 |        35,306 |
| Signed 16-bit integer          |       −30,230 |
| Unsigned 32-bit timer          | 4,294,937,066 |
| Time until the loop command    |   414.25 days |

That explains this rather odd line in the
[sequencer](../src/engines/chronicles/audio/sequencer.mjs).

```js
return ((delta << 16) >> 16) >>> 0;
```

The first two shifts reproduce the sign extension. The last one converts the result to an unsigned
32-bit integer. The [file reader](../src/engines/chronicles/audio/hmi.mjs) still returns 35,306. The
bug only kicks in during playback, just as it did in DOS.

## 7. Even CD mode uses the GUS

Every campaign level has both a CD track and a Gravis arrangement. The port plays the Gravis version
by default. Switch to CD mode and you'll hear the Opus recordings on the title screen and in the
levels. The intro, results screen and movies still use the synthesizer.

| Where           | CD mode           | GUS mode          |
| --------------- | ----------------- | ----------------- |
| Intro           | TUNE010           | TUNE010           |
| Title screen    | CD 09             | TUNE009           |
| Classic levels  | CD 02–04          | TUNE002–004       |
| Shadow levels   | CD 05–06          | TUNE005–006       |
| Egyptian levels | CD 07–08          | TUNE007–008       |
| Level results   | TUNE009           | TUNE009           |
| Tribe movies    | TUNE004, 006, 007 | TUNE004, 006, 007 |
| Final movie     | TUNE003           | TUNE003           |

The [music selector](../src/engines/chronicles/audio/music.mjs) has a neat shortcut for this.
Request song 9 and you get the title music from the selected source. Request **109** and you always
get the Gravis version. That's how the results screen plays the synthesized arrangement of the title
music even when you heard the CD recording in the menu.

To try the CD soundtrack, set `musicSource` to `"cd"` in the
[Chronicles configuration](../src/games/the-lemmings-chronicles/configuration.mjs) and reload.

## 8. We could test the driver without owning a Gravis UltraSound

During development we used Unicorn to run individual routines from the DOS executable and its sound
drivers. We recorded the MIDI events and the values the driver wrote to the sound card, then
compared them with the JavaScript implementation. The browser only needs the original game data and
the JavaScript player.

- [72,690 musical events](../test/chronicles-hmi-sequencer.test.mjs) across all nine songs,
  including tick positions, event order and loop transitions.
- [480 voice setup cases](../test/chronicles-gus.test.mjs) covering sample selection, pitch, volume,
  panning and envelope settings, with release checks for eligible notes.
- [21 digital mixer settings](../test/chronicles-audio-data.test.mjs), each tested with all 256
  possible values of an 8-bit sample.

The mixer test settled a question about the 40 sound effects. The game requests a volume of `0x3FFF`
with a master volume of `0x7FFF`. You might expect the effects to play at half amplitude. The
optimized mono mixer selected by the Gravis driver actually copied **every byte unchanged**. That's
why the port plays those 16 kHz effects at full amplitude by default.

These comparisons tell us what the DOS driver asked the GF1 to do. The port mixes directly at the
browser's output rate, and we haven't compared the final waveform sample by sample with a physical
UltraSound card.

[tables]: ../scripts/extract-chronicles-audio-tables.mjs
[gf1]: https://github.com/dosbox-staging/dosbox-staging/blob/main/src/hardware/audio/gus.cpp
