# Tribes movement reference

`tribes-motion.json` contains inputs and recorded outputs from original DOS PROCESS routines.
`tribes-ballistics.test.mjs` compares the native simulation with every recorded update. The test
uses the original resource readers for graphics/state data and a synthetic solid terrain mask.

Each case defines rectangular terrain, the actor's initial state, an optional assigned skill or
launcher collision, and expected snapshots. Snapshots contain original state IDs alongside semantic
positions, animation phases and motion counters. These records cover movement and initialization;
they do not verify complete gameplay, scene timing or rendering.

The offline generator is `disasm/lemmings-2/reference-motion.py`. It runs the linked PROCESS code
with Unicorn, substituting returns for graphics-bank binding (`7e60`), the empty general object
collision service (`03ef`) and the empty chain service (`9473`). Launcher and trampoline collisions
are explicitly invoked at `05c3` and `063e`. Original source files remain unchanged.

Source SHA-256 values:

- `analysis/process.code.bin`: `98bce8b3fa0b572fe59b2d6d3e860272c913a7a87f7edb88afc3d2adaa5fc1aa`
- `analysis/shared-data.bin`: `1db61f1288caf87f661764c0333ac27d019ddcd09053d3bf38dd0dcf7cdd539b`

To regenerate, install Unicorn in a separate temporary directory, then run:

```sh
PYTHONPATH=/tmp/l2-reference-tools python3 disasm/lemmings-2/reference-motion.py \
    test/fixtures/tribes-motion.json > /tmp/tribes-motion.json
```

Compare the generated records before replacing the fixture, then format with Prettier. The game and
its normal tests have no Unicorn or Python dependency.

Additional records in this directory exercise fan responses (`tribes-wind.json`), independent
projectile motion/headings/rasters/aim (`tribes-projectiles.json`), all three fill-neighbor rule
sets (`tribes-fill.json`), the original chain wave system (`tribes-chains.json`), and 530 retrace
samples of the fan pump (`tribes-fan-pump.json`). Their generators are `reference-wind.py`,
`reference-projectiles.py`, `reference-fill.py` and `reference-chains.py` and
`reference-fan-pump.py` in the same ignored disassembly directory. Chains compare 1,920 updates
across four lengths and three fan settings, including fixed-point link coordinates, velocities, wave
angles and pose history.

Movement currently covers 175 cases and 9,489 snapshots. Some weapon trajectories stop before
entering raster services. Roper fixtures isolate the pedestal stamp on an already solid floor; those
fixtures verify its controller/projectile timing, not the stamp pixels. Transport fixtures hold the
mechanism at a specified animation frame to isolate the actor's path. The native tests require no
DOS execution, Python package or executable asset.

## Frontend text layout

`tribes-text.json` records line text and coordinates from DOS `GAL:2196` for all 120 campaign
titles. `reference-text.py` runs the original formatter and captures its calls to the BOBS text
rasterizer; it does not replace the wrapping or centering logic. The title box is taken from
`INFO.GAL:04bf..04cb`: x=162, y=160, width=140, centered. The frontend test also checks the separate
TIME label at (192,186), from `INFO.GAL:042c..0441`.

The recorded results cover layout, not glyph pixels or an end-to-end screenshot comparison.
Regenerate with:

```sh
PYTHONPATH=/tmp/l2-reference-tools python3 disasm/lemmings-2/reference-text.py \
    test/fixtures/tribes-text.json > /tmp/tribes-text.json
```

The generator checks the shared-data hash above and the GAL code hash
`d821ac82be4142e6f10211425c51f33ab1d4d4783fcd1c153bd89ca5cc4eef40`.

## Amiga audio

`tribes-music.json` records 40,000 original MED interrupts per module (fourteen modules), including
looping and order jumps. Every record contributes to a SHA-256 digest; selected full snapshots make
failures easier to diagnose. The fields are order, next row, block, tick counter, CIA timer period,
then four tracks containing note, instrument index, volume, base period, command, parameter,
portamento target/speed, hardware period and hardware volume.

`tribes-audio-effects.json` records all 54 SoundPlayer triggers: sample ID, original period, volume,
PCM byte length/location and the silent repeat installed on the following interrupt.

The ignored generators are `disasm/lemmings-2/amiga/reference-audio.py` and `reference-effects.py`.
They execute the original relocated 68000 audio routines with an isolated Unicorn installation,
substituting a return only for the raster wait. They check the linked image hash before execution.
The game and its tests contain no CPU emulator. Source module hashes are stored with each music
record; ADF and executable hashes, regeneration steps and analog-model limits are documented in
`doc/lemmings-2-amiga-audio.md`.
