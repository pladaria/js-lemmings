# Lemmings 2 Amiga audio investigation

The supplied original three-disk set contains fourteen MED/OctaMED MMD0 music modules and 54 8SVX
effects. Both use signed eight-bit PCM samples. Every music pattern has four tracks and every
instrument found has PCM type 0; none requires a synthesizer instrument interpreter.

The native JavaScript MED/PCM player supplies level and menu audio while graphics and gameplay
remain based on the DOS VGA edition. No Amiga executable or CPU interpreter is shipped to the
browser. The intro uses original DOS Sound Blaster samples, as described below. Sampled audio offers
a different sound from AdLib; this does not establish an objective quality ranking.

## Sources and reproducibility

All artifacts and extraction scripts are in `disasm/lemmings-2/amiga/`, which is ignored by Git. Its
README documents the commands. Original disk images remain unchanged in `amiga/lemmings-2/`. The
three primary image SHA-256 values, in disk order, are:

```text
0a634a5a8b36206a6478fda5218653acf6523e534372c670c56f78b607163508
2c7bd93ed2c1bad612e83c5e2c749861419673139b32d1d7b2e2013c6e0007a0
de1a9ef4aef4e46b5dd5f9899aaa84d0f6a9f00b72da1b9bafc0c724afcb917b
```

The tools validate OFS checksums, file hashes, RNC1 packed/unpacked CRCs, and reversible HUNK
relocation. The primary set yields 90 resources and four executables: two loaders, intro and game.
Ghidra exports assembly and automatic C; a separate copy gives semantic names to 59 audio functions.
The twelve supplied images were inventoried. Two alternate crack variants have invalid OFS blocks;
they are excluded from the primary analysis. See `adf-inventory.json` for the precise failures.

All addresses below use the synthetic relocated main-game image at base `0x10000`, documented in
`analysis/game.json`. They are stable analysis labels, not fixed original load addresses. Consult
assembly for register arguments; automatic C is not reliable for these calling conventions. Ghidra
fails to decompile three inferred functions, including MED's main tick dispatcher. Its assembly is
available; the analysis does not claim complete or compilable C recovery.

## Music resources

| Resource                | Use       | Initial tempo | Ticks per row |
| ----------------------- | --------- | ------------- | ------------- |
| `disk-01/Maintune`      | Main tune | 189           | 9             |
| `disk-00/endtune`       | Ending    | 110           | 11            |
| `disk-03/beach/tune`    | Beach     | 42            | 6             |
| `disk-03/cavelem/tune`  | Cave      | 28            | 6             |
| `disk-03/circus/tune`   | Circus    | 85            | 6             |
| `disk-03/classic/tune`  | Classic   | 89            | 10            |
| `disk-03/egyptian/tune` | Egyptian  | 116           | 12            |
| `disk-03/highland/tune` | Highland  | 59            | 6             |
| `disk-03/medieval/tune` | Medieval  | 118           | 11            |
| `disk-03/outdoor/tune`  | Outdoor   | 40            | 6             |
| `disk-03/polar/tune`    | Polar     | 65            | 6             |
| `disk-03/shadow/tune`   | Shadow    | 60            | 6             |
| `disk-03/space/tune`    | Space     | 62            | 11            |
| `disk-03/sports/tune`   | Sports    | 111           | 11            |

`audio-modules.json` records block/order counts, instruments, loop lengths, transpositions and all
command parameters. `1194c` loads the tribe's `tune` and calls the MED relocator. `262d4` loads
`maintune` and starts it; `27242` loads `endtune`, with playback at `276de`. Precise synchronization
with every presentation scene still needs a playback trace before integration.

The game's MED replay code is the reference, rather than a generic MOD player:

| Address | Semantic role                        |
| ------- | ------------------------------------ |
| `25dd8` | Relocate module offsets              |
| `25b02` | Initialize MED                       |
| `25b2a` | Start song                           |
| `25b96` | Stop song                            |
| `25460` | Timer tick, row decode and effects   |
| `250d0` | Prepare note/sample/loop/period      |
| `251f8` | Enable pending DMA and restore loops |
| `259b2` | Set legacy tempo                     |
| `259f2` | Resolve instrument sample            |
| `25a92` | Initialize track volumes             |

The actual modules use commands `0`, `1`, `2`, `3`, `9`, `B`, `C` and `F`, including arpeggio,
slides, portamento, order jumps, volume and tempo. Preserve these specific MED behaviors:

- `2560c`: command `9xx` changes ticks per row. It is not MOD's sample-offset command.
- `255e2`: `Cxx` decodes decimal digits unless song flag `0x10` selects hexadecimal volume. The
  supplied songs use decimal volume; `C64` means 64, not hexadecimal 100.
- `2554a`: ordinary `Fxx` changes legacy tempo. Extended values have separate behavior; inspect the
  original branches rather than applying modern tracker BPM/speed conventions.
- `259b2`: tempo values above ten divide constant `470000` by tempo to obtain the CIA period in the
  PAL configuration; values one through ten use the original lookup table. The code substitutes
  `474326` when Exec's power-supply-frequency field is not 50.
- `25460`: a timer tick advances the row counter; row parsing and per-tick effects are separate.
  `25630` implements an order jump through the sequence state, not a raw block-number jump.
- `251ae`: DMA startup includes two raster-line waits, before enable and before installing loops.

The module header contains offsets to song, blocks, samples and extension data. A JS reader should
follow them with bounds checks, retain immutable module bytes, and represent orders, rows,
instruments and channel state directly. The original in-place pointer relocation is unnecessary.

## Effects and SoundPlayer

The executable identifies its effect player as `SoundPlayer V4.09`, Scott Johnston, 26 March 1991.
Three packed files contain concatenated `FORM 8SVX` samples:

| Bank                           | Count | Original sample IDs |
| ------------------------------ | ----- | ------------------- |
| `disk-01/soundfx/l2basicfx`    | 17    | 1–17                |
| `disk-01/soundfx/L2ExtendedFX` | 33    | 20–52               |
| `disk-03/l2extendedfx2`        | 4     | 54–57               |

All 54 samples are uncompressed, single-octave PCM. Their VHDR repeat lengths are zero.
`audio-effects.json` matches every FORM offset against original tables `485ac`, `485f4` and `4867c`.
It also records sample names, PCM locations, nominal sample rates and the game's pitch selection
from table `48690`. Award samples 54–57 are bronze, silver, gold and talisman strings.

| Address | Semantic role                             |
| ------- | ----------------------------------------- |
| `105fa` | Submit the game's pending effect          |
| `238f6` | Bind basic and extended sample lists      |
| `2391c` | Bind award sample list                    |
| `2396a` | Eighteen-entry SoundPlayer API jump table |
| `23ad2` | Parse and bind one 8SVX sample            |
| `23cb2` | Trigger packed sample/note/volume/mask    |
| `23d0e` | Stop selected channels                    |
| `23e5c` | SoundPlayer timer update                  |
| `24000` | Prepare notes using original period table |

`105fa` submits `0x3fSSNN08`: volume 63, sample ID SS, note NN, channel mask 8. This selects Paula
channel 3. It skips IDs 20 and higher when the extended-memory bank is unavailable. The note-to-
period table starts at `24432`; use its actual values, not an approximate equal-tempered formula.

The VHDR sample rate is metadata, not necessarily the actual playback rate. For example, sample 1
has nominal rate 10054 Hz, but the game selects note 22, period 302. A faithful implementation must
apply that period. Paula's PAL sample clock is 3546895 Hz; sample rate is clock divided by period.
Channels 0/3 route left and 1/2 right in the original hardware.
[Commodore hardware manual](https://www.theflatnet.de/pub/cbm/amiga/AmigaDevDocs/hard_5.html)

`10db4` dispatches CIA-A timer A to SoundPlayer (`10f16`) and timer B to MED (`10f22`). SoundPlayer
initializes timer A to `0xffff`; sequence selection can change it. Its sequence rows contain four
three-byte track cells, with an internal six-interrupt row counter. Direct sample requests prepare
pending playback immediately; the timer commits the hardware start. This is independent of the
browser's render cadence and of sample resampling.

MED and SoundPlayer address the same four Paula channels. The native player shares these voices: an
effect stops channel 3 and waits for the SoundPlayer timer to start its pending PCM. Later MED notes
and period/volume writes can replace or modify that channel. New effects replace previous pending
requests. SoundPlayer restores its repeat pointer on the following timer update. These rules
preserve channel sharing rather than adding independent effect voices.

SoundPlayer's separate bytecoded sequence programs are not required for these direct level/menu
triggers and remain unimplemented. The intro uses a different player, described below.

## Intro audio: Amiga and DOS

The Amiga intro has its own PCM sequencer, separate from both MED and the game's SoundPlayer. It
loads nine raw sample banks from disk 1: `Data/set1-9`, `set2`, `set2-6`, `set2-9`, `set3-5`,
`set4`, `set5`, `set6` and `set8`. These are additional resources, not the fourteen music modules or
the 54 direct game effects already extracted for the browser.

In `analysis/intro.linked.bin` / `ghidra/intro.asm` (intro image addresses, not main-game
addresses):

- `13a56` loads the current scene's banks and selects its sound sequence.
- `1463c` interprets sound commands: start a sample once or loop it, change channel volume or pitch,
  wait a relative interval, or wait for a scene animation counter.
- `14718` programs a Paula channel; `14774` commits pending DMA starts on a vertical blank.
- `147a6` replaces completed one-shot samples with a silent repeat buffer.
- `13af2` stops scene audio and releases its sample banks.

Thus the intro's soundtrack is assembled from timed samples and loops. It does not start a MED
background song alongside the normal game effects. Identifying which samples supply ambience,
musical material or individual actions still requires decoding and auditioning these banks.

DOS also synchronizes audio with animation. `L2:0785` stops ordinary music, initializes the intro
driver and runs eight GAL chapters. Their `IntroPlayFX` calls (`L2:465d`) select sampled effects
from the Sound Blaster bank, or intro-specific synthesized effects through `INTROAD`, `INTROBP`,
`INTROTY` or `INTRORL`, depending on the selected hardware. Cue 79 is explicitly skipped by the
sampled path; cue IDs therefore cannot all be treated as sample indexes.

The native DOS VGA cinematic data preserves 187 such calls across eight chapters, using 22 distinct
cue IDs. `TribesIntroScene.presentFrame()` dispatches them through `playIntroEffect()`. The port
uses the original DOS Sound Blaster samples for this sequence. The Amiga intro player remains
research material and is not used by the browser.

`scripts/extract-lemmings-2-tables.py` copies `MUSIC/SBLAST.VOC` unchanged to
`assets/lemmings-2/music/sblast.voc`. Despite its extension, this is a 512-byte offset table
followed by individual Creative Voice files. `audio/intro.mjs` reads entries 54..78 at runtime,
validates their bounds and exposes the unsigned mono eight-bit PCM and DSP time constants. All 25
entries use an uncompressed type-1 sound block. Other samples in the bank are unused by this player.

`L2:467d` passes DX=0100h to the driver: use each VOC's own pitch and play it once. `SBLAST:014d`
stops the previous sound immediately, reads the first sound block, sets DSP command 40h's time
constant and starts single-cycle DMA. Playback rate is `1,000,000 / (256 - timeConstant)`; the intro
entries range from approximately 5.03 to 16.13 kHz. No common rounded sample rate, additional
voices, repeat, or Paula panning/filter is applied to DOS intro samples. Cue 79 leaves the active
sample running. Mono output is sent equally to both speakers and uses the effects gain/preference.
Entering or leaving the intro silences audio, including a queued cue awaiting browser startup.

`test/fixtures/tribes-intro-audio.json` captures all 25 lengths, time constants, repeat counts and
PCM hashes through the original Sound Blaster driver. Regenerate it with the ignored offline tool:

```sh
PYTHONPATH=/tmp/l2-reference-tools python3 disasm/lemmings-2/reference-intro-audio.py
```

Tests compare those original parameters and sample bytes, render every sample at 44.1/48 kHz, check
single-voice replacement and cue 79, gains, mute, completion, buffer boundaries, malformed
resources, browser startup, HTTP fallback and exit/replay cleanup. These checks do not constitute an
acoustic comparison with a physical Sound Blaster card or a subjective listening test.

## Native JS implementation

Run the standalone extraction script from the repository root:

```sh
python3 scripts/extract-lemmings-2-amiga-audio.py
npx prettier --write src/games/lemmings-2/audio-data.generated.mjs
```

It identifies the original three ADF images by SHA-256, validates OFS and RNC data, and writes
fourteen expanded `.med` modules and three `.8svx` banks to `assets/lemmings-2/audio/`. A source
manifest accompanies them. The generated JS contains only original numeric period/tempo/pitch
tables. Original assets remain ignored on main; the normal publish command includes local assets.

`audio/resources.mjs` reads bounded immutable data. `audio/med.mjs` expresses MED rows, channels,
notes and effects directly. `audio/player.mjs` schedules both timers on the sample clock, so pause,
fast-forward, render cadence and audio buffer size do not alter musical tempo. `audio/mixer.mjs`
renders shared PCM voices with fractional positions, original stereo routing and delayed DMA
startup/loop changes. Fixed and switchable low-pass filters approximate the analog output; this is
not a cycle-exact analog hardware model.

`audio.mjs` owns browser startup, cancellation, gain settings and preferences. AudioWorklet provides
the normal stereo output. An equivalent ScriptProcessor fallback supports local-IP HTTP contexts
where AudioWorklet is unavailable. Browsers may require a click or key before sound starts.
Music/effects preferences use the existing localStorage data. This edition's `configuration.mjs`
sets `audio.musicVolume` and `audio.effectsVolume`; these override `LemmingsApp` gains. Omitted
gains inherit the app values. Leaving the edition closes its audio context.

The main tune plays on the initial title/menu visit, and stops when a menu action is accepted,
matching Amiga `1004c` and `1d764..1d8ba`. Returning to the menu does not restart that startup tune.
Other menus use confirmation sample 52. Level music starts with the entrance sequence and uses the
matching tribe; the cave entrance selects effect 25 instead of the common effect 8. Results and
talisman pieces use the medal fanfares; the new piece sounds after landing. A completed campaign's
map plays talisman strings (57), holds seventy further presentation updates, then advances to the
ending. The ARK/credit ending uses `endtune`. The intro switches to the separate DOS Sound Blaster
player described above, then stops it before returning to the menu.

## Validation and limits

`test/fixtures/tribes-music.json` records original replay state for 40,000 interrupts per song,
560,000 total, covering pattern transitions and looping. Native tests compare every recorded tick
through hashes plus sampled state snapshots: order, row, block, counter, CIA period, note,
instrument, volume, period, command, portamento target/speed and hardware period/volume writes.
`tribes-audio-effects.json` compares all 54 SoundPlayer triggers, including sample location, length,
note period, volume and the final silent repeat. The ignored offline generators are
`reference-audio.py` and `reference-effects.py`; only they require Unicorn. Normal tests do not
execute original code or require Python.

Additional tests render every song/effect, check stereo routing, independent gains, preference
changes, effect replacement, buffer-boundary invariance, malformed input, browser startup and the
HTTP fallback. These are control-state and PCM checks, not a bit-identical comparison against a
recorded physical Amiga, or an end-to-end replay of every possible concurrent game sound.

Classic music instrument 13 has an original loop extending one word past its sample. The reader
preserves the loop dimensions with a zero guard word when it reaches the end of the module;
arbitrary bytes beyond the original Amiga allocation cannot be recovered from the module file.

## References and credits

The game executable and resources are the primary behavioral evidence. Embedded credits name Raymond
Usher, Brian Johnston and David Whittaker for music, Alasdair Houston for effects, and Scott
Johnston for SoundPlayer. Ghidra produced the static assembly and automatic pseudocode.

Format and algorithm references consulted:

- [Laurent Clévy's ADF/OFS description](https://adflib.github.io/FAQ/adf_info.html).
- [ScummVM RNC decoder][rnc], consulted while building the independent offline decoder and CRC
  checks.
- [Teijo Kinnunen's MED format specification][med], `MMD_FileFormat.doc` in the linked directory.
- [libxmp MED loader](https://github.com/libxmp/libxmp/blob/master/src/loaders/mmd1_load.c) for
  cross-checking format fields.
- [Commodore audio hardware manual][paula].

[rnc]: https://github.com/scummvm/scummvm/blob/master/common/compression/rnc_deco.cpp
[med]: https://github.com/dv1/ion_player/tree/master/extern/uade-2.13/amigasrc/players/med
[paula]: https://www.theflatnet.de/pub/cbm/amiga/AmigaDevDocs/hard_5.html
