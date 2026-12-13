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

## Chronicles resource and simulation references

`chronicles-media.json` records independent Pillow PCX hashes and FFmpeg movie-frame hashes. The
offline movie reference corrects COPY chunk length fields in temporary copies: some originals
declare two bytes less than their full image, which the DOS player nevertheless copies. No source
movie is changed. The native tests decode all five movies through their last logical frames.

`chronicles-motion.json` records 48 calls to the original motion appender at overlay 2, `2f92:7abf`.
Only its EMS mapping call is replaced, with the original data already mapped. Cases include queued
clips, repeated poses and overlapping final motion slots.

`chronicles-collision.json` records 140 original resident `0000:5dfc` field merges.
`chronicles-probes.json` records a digest of 1,728 original `2f92:7597` column probes and selected
examples, covering all twelve predicates and every four-region occupancy pattern. These routines use
pre-mapped collision rows; their instructions are unmodified. Source hashes are included.

`chronicles-falling.json` records 33 calls to the original falling decision helper at `2f92:d181`,
including its original collision probes and umbrella clearance scan. Cases cover partial water
entry, landing distances, the deployment threshold and sufficient/insufficient clearance.

`chronicles-walking.json` records a digest of 2,760 original `2f92:c91a` decisions over steps,
walls, loss of support and seeded collision patterns. Its geometry generator is independent of the
game's random generator. It excludes interactive objects and changing terrain.

`chronicles-controller.json` records 67,872 complete actor updates at `2f92:3cb4`, across 512
trajectories. Cases cover walking, stairs, walls, tight passages, stationary transitions, falls,
fatal landings and umbrella opening/descent/closing with a valid carried tool. Every snapshot
contributes to a digest; selected snapshots retain signed positions, displacement, pose, sprite,
phase, counters, remaining frames and inventory. Only EMS mapping is replaced, with original motion
data pre-mapped. Other tool actions, enemies and interactive objects are outside this fixture's
coverage.

`chronicles-water.json` records 3,176 calls to `2f92:d314`, including tool lookup and the original
column probes. Cases cover surface and submerged contact, available/exhausted tools, walls, headroom
and seeded collision patterns. The original routines execute without substitutions.

`chronicles-water-controller.json` adds 37,264 complete actor updates across 200 water trajectories.
Cases cover ordinary/stationary water entry, swimming, bank heights, turns, climbing out, tool
consumption and drowning. It records exact sound cue IDs and trigger ticks as well as actor state;
it does not verify audible rendering. Only EMS mapping is replaced with pre-mapped original motion
data. Boundary removal, interactive objects and other tool actions are outside this fixture.

`chronicles-inventory.json` covers 1,800 unchanged original lookups/reservations at resident
`f8dc`/`f45f`, including stack order, excluded nodes and incompatible held tools.
`chronicles-pickups.json` covers 3,456 calls to overlay 2:`ccd8`, retaining original collision
probes and inventory lookup to verify settling and reservation timing.

`chronicles-pickup-controller.json` records 54,080 actor updates across 640 trajectories, including
all ten tools, walls, steps, unsupported feet and clock consumption. Raster/cache services `4a22`,
`67a1`, `6747`, `20e0`, `1214`, `2144` and `8117` return without output; EMS motion mapping is
replaced with pre-mapped data. INT 3f dispatches original overlay 2:`2385`. Actor, inventory,
collision, clock-pickup and secondary-animation allocation instructions execute unchanged. These
traces exclude rendered secondary feedback and stop before bottom-boundary removal.

`chronicles-clock.json` covers 38,800 updates at resident `8bd9`, initialization at `8bae` and eight
clock rewinds at `8b5d`. Raster services and music-stop output return without output; sound cues are
observed, and INT 3f dispatches original timeout eligibility at overlay 2:`1c70`. Pause, learner
mode, warnings and accepted/rejected timeout state are included. Logical clock updates do not
establish wall-clock gameplay cadence.

`chronicles-boundaries.json` covers 1,728 unchanged calls to overlay 2:`7b54`, including direction,
sprite size, clipping state, death thresholds and sound counts. It isolates boundary decisions from
actor removal and inventory cleanup.

`chronicles-blocking.json` covers 12,288 unchanged blocker support decisions at overlay 2:`d5d7`,
excluding temporary terrain contact effects. `chronicles-blocker-fields.json` covers 2,000 deferred
region updates, including clipped areas, repeated changes and both queue capacity modes. Only
resident `63dc` returns with collision memory already mapped. Terrain-changing operations and the
full blocker actor action are outside that fixture.

`chronicles-blocker-controller.json` adds 20,160 actor updates across 168 trajectories, executing
the original deferred-region processor before the actor controller. It covers startup, looping,
one-foot balance, release, loss of support and phase-dependent transitions. EMS mapping returns with
collision and motion bytes pre-mapped; other instructions execute unchanged. Logical blocker
commands are injected at ticks zero and ninety in command cases, testing activation/cancellation at
the original animation boundaries. Browser input selection, interactive objects, temporary terrain
and rendered pixels are outside this fixture.

`chronicles-blocker-assignment.json` records 294 unchanged calls to `8424`, including original
contact processing and clearance probes, with no interactive objects. It preserves the final
column's original facing asymmetry. The original result is observed as a boolean; processor flags
are not part of the JavaScript engine.

`chronicles-terrain.json` records 8,952 updates across 373 mixed terrain/blocker scenarios. Original
queueing, clipping, steel checks, countdowns, crumbling contact and swap removal execute unchanged.
Resident `4906` selects its original pixel offsets; raster services record full-block or pixel
writes with synthetic colors. `f2f8`/`ad2c` return deterministic background blocks, so changing
backgrounds distinguish captured fade tiles from final redraw lookup. Collision/style rows are
pre-mapped; cache services return. The fixture excludes real background lookup and EMS addressing.
Regenerate with `reference-terrain.py` in the ignored Chronicles disassembly directory.

`chronicles-action-columns.json` records 2,400 unchanged calls to `886a` and 960 construction calls
to `c246`. Five action-column predicates and four construction slopes cover seeded collision fields,
steel, water, pending regions and clipping. Each call starts the shared result flag at zero and the
fall counter at seven. Regenerate with `reference-action-columns.py` in the same directory.

`chronicles-builder-controller.json` adds 21,458 actor updates across 120 construction trajectories.
The original deferred queue, actor controller and secondary-animation updates execute in world
order. Cases start at existing construction boundaries, with valid brick stacks, both directions,
four slopes, varying quantities, walls, ceilings, gaps and water. Every actor snapshot and complete
collision grid contributes to digests. Raster/cache services return; collision/motion banks are
pre-mapped. Secondary clip requests are recorded, not rendered. Initial use-tool selection,
direction input, interactive objects, creatures and actor-removal cleanup are outside this fixture.
Regenerate with `reference-builder-controller.py`, then `compact-builder-controller-reference.py`.

`chronicles-tool-selection.json` adds 172,800 updates across 1,080 brick USE trajectories. Cases
start walking, stationary, turning, blocking, falling, building or empty-handed, with walls, flat
ground or gaps. They preview all eight directions or none, then confirm from pose 77 when reached.
Both original confirmation paths are recorded, including their different facing/action behavior.
Motion, inventory, deferred terrain and secondary-animation allocation/update execute unchanged;
raster/cache services return and banks are pre-mapped, as in the construction reference. The three
observed selection values are fixture serialization, not runtime processor state. Source hashes are
included. The fixture excludes browser hit testing, panel rendering, other tools, nearby pickups,
creatures and interactive objects. Regenerate with `reference-tool-selection.py`, followed by
`compact-tool-selection-reference.py` in the ignored Chronicles disassembly directory.

`chronicles-digging-controller.json` records 33,536 actor updates across 192 trajectories. Original
queue processing, digging decisions, motion, inventory, terrain mutations and secondary-animation
updates execute unchanged from a valid digging entry boundary. Both facings, four slopes, three
quantities and eight geometries cover exhaustion, steel, crumbling ground, water, supported upward
excavation and deep falls. Every actor snapshot and complete collision grid contributes to digests;
selected snapshots retain full values. Metadata identifies substituted raster/cache services and
source hashes. Initial direction selection, raster output, creatures, interactive objects and
actor-removal cleanup are excluded. Regenerate with `reference-digging-controller.py`, followed by
`compact-digging-controller-reference.py` in the ignored Chronicles analysis directory.

`chronicles-spade-selection.json` adds 241,920 updates across 1,512 spade USE trajectories. These
extend the brick selection scenarios to ongoing excavation in all four directions. Cases verify
settling, original preview clips, both confirmation paths, cancellation, blocked choices and safe
interruption boundaries. All actor snapshots contribute to digests; effects and secondary requests
are retained. Source hashes and raster/cache substitutions follow the other controller references.
Browser hit testing, panel pixels, nearby pickups, other tools, creatures and interactive objects
remain outside this fixture. Regenerate with `reference-spade-selection.py`, followed by
`compact-spade-selection-reference.py` in the same ignored analysis directory.

`chronicles-ground-tools.json` covers 10,200 original updates across 120 inventory trajectories.
Moving, released, stacked, overlapping, unsupported and reserved groups run on floor, gaps, water,
partial water and steel, with gravity and pause variations. The resident group lists, support and
water probes, collision writes and optional `f940` drop run unchanged. Raster services return,
visibility reports visible, background redraw returns and object deletion records removal without
object-pool cleanup. Per-update tool coordinates, removal state, moving/stationary group order and
the entire collision grid contribute to digests; sound triggers are retained. The actor drop
command, initial level scheduling, real raster output and interactive objects are outside coverage.
Regenerate with `reference-ground-tools.py` and `compact-ground-tools-reference.py`.

`chronicles-drop-controller.json` adds 60,480 actor/inventory updates across 504 DROP trajectories.
All ten carried-tool kinds and empty hands cover walking, resting, turning, blocking and falling;
construction and digging cases carry their valid tool kinds. Flat ground, walls, steps and gaps
exercise release selection, cancellation, full recovery chains, subsequent collection and the
original ground-tool processing order. Actor fields, previous-pickup presence, the tool's position
and held/moving/stationary/removed state, and the full collision grid contribute to digests. Sound
cues and secondary clip requests are retained. The reference runs `2625/3cb4/8c12`, then resident
`f8be`, substituting raster/cache output and object-pool cleanup as documented in its metadata.
`supportChanges` records the original world flag before inventory updates, isolating its scheduling
from this fixture. Clock callbacks are exercised without comparing the clock state, which has its
own reference. Rendering, input hit testing, creatures, interactive objects and final actor removal
are excluded. Regenerate with `reference-drop-controller.py`, followed by
`compact-drop-controller-reference.py` in the ignored Chronicles analysis directory.

`chronicles-climbing-controller.json`, `chronicles-shimmy-controller.json` and
`chronicles-attack-controller.json` add 69,120, 109,747 and 18,100 original actor updates. They
cover sucker grip/exhaustion, ceiling traversal/crumbling/water and Hadoken activation.
`chronicles-bomb-use-controller.json` and `chronicles-grenade-use-controller.json` add 18,200 and
18,100 updates for placement/throwing, exact consumption frames and secondary animation requests.
`chronicles-jump-controller.json` covers 37,865 updates and every jump/landing/obstruction phase.
The corresponding `reference-*-controller.py` and `compact-*-controller-reference.py` scripts
regenerate full traces and compact digests. Raster output, creatures, interactive objects and final
actor removal remain excluded, as specified by fixture metadata.

`chronicles-hadoken.json`, `chronicles-bombs.json` and `chronicles-grenades.json` record 157,500,
14,375 and 114,240 original projectile updates. Capacity, animation, movement, collision response,
fuses, water removal, sound cues and steel-aware craters execute unchanged, with empty actor and
creature lists. Every projectile snapshot contributes to a digest; explosive fixtures also hash the
complete collision grid after every update. Raster output and pickup support invalidation are
excluded. Regenerate with `reference-hadoken.py`, `reference-bombs.py`, `reference-grenades.py` and
their corresponding compactors in the ignored analysis directory.

`chronicles-background-blocks.json` records 4,231 unchanged resident 59e0 queries over all six
OBJ/FRL banks, including fallback to frame zero. `chronicles-support-redraw.json` records 192 calls
to overlay 2:23f3 with raster services suppressed, checking support invalidation for pickups above
the erased region, map boundaries and already-set flags. Object-instance routing and displayed
pixels are outside these fixtures. Regenerate with `reference-background-blocks.py` and
`reference-support-redraw.py`.

`chronicles-umbrella-use-controller.json`, `chronicles-clock-use-controller.json` and
`chronicles-swim-use-controller.json` cover 18,668, 18,100 and 21,032 passive tool USE updates.
`chronicles-turn-controller.json` adds 61,680 TURN updates, including interruptions at construction,
digging, climbing, jumping and water recovery boundaries. Corresponding reference generators and
compactors retain complete trace digests and selected diagnostic snapshots.

`chronicles-release.json` covers 13,824 release ticks across 288 delay, entrance, population-limit
and pause-gate scenarios, including newborn actor records. `chronicles-motion-effects.json` covers
116 secondary construction/tool clips with incremental playback, wrapping and final-slot cleanup.
Regenerate with `reference-release-and-effects.py` in the ignored analysis directory.

`chronicles-creature-motion.json` covers all 107 creature poses, 321 scenarios and 1,764 frames.
`chronicles-creature-probes.json` checks 20,160 original helper calls, retaining 26,268 defined
scalar results. Null fields identify out-of-map reads and uninitialized original locals, excluded
from native comparisons. The corresponding `reference-creature-motion.py` and
`reference-creature-probes.py` scripts produce the source traces.

`chronicles-hypnotist.json`, `chronicles-weasel.json`, `chronicles-shadow.json` and
`chronicles-burrower.json` cover 704, 5,400, 4,320 and 2,296 original enemy decisions. Collision and
target routines execute unchanged; sound and selected terrain/blocker requests are recorded as
specified by each fixture. Original target selection's unrelated actor-pool pickup guard is kept
clear. These fixtures do not establish fidelity for that alias or undefined boundary reads.

`chronicles-creature-controller.json` verifies 32 initialization records and 30,720 creature
updates, including original motion, behavior, hit/death and removal. Deferred excavation runs
unchanged; every collision grid contributes to its terrain digest. Actors are absent and
raster/cache services are substituted as listed in metadata. Regenerate with
`reference-creature-controller.py`.

`chronicles-reactions-controller.json` adds 31,446 actor updates across 312 hypnosis, grabbing,
capture and tribe-specific death trajectories. Original actor, collision and secondary animation
code executes; enemies remain absent and the hypnosis timer is fixed. `terminalTick` separately
checks immediate semantic removal, excluding freed actor storage from frame digests. Regenerate with
`reference-reactions-controller.py` and `compact-reactions-controller-reference.py`.

`chronicles-objects.json` covers all 779 OBJ definitions and 18,560 original animation updates. The
initializer at `2f92:2bee` and animator at resident `0000:6286` execute unchanged. INT 3f dispatches
the original overlay callback at `2f92:3b32`; per-frame audio cue input is disabled. Cases include
pause/suspension, startup delays, finite cycles and trigger reactivation.

`chronicles-landscape.json` records 222 original `0000:5edc` graphics overlap decisions, with
pre-mapped collision rows and no replaced instructions.

`chronicles-campaign.json` records the reset at `0000:f0fe` and 1,080 updates at overlay 1,
`2f92:ade8`, including the original survivor counter. It covers the twenty starting lemmings per
tribe, unreleased survivors, byte wrapping, unchanged failures and final-level overwrites. Frontend
eligibility checks and named save profiles are outside this fixture's coverage.

Generators are the `reference-*.py` scripts, including the campaign and water generators, under
`disasm/the-lemmings-chronicles/`. They write full reference JSON files under `/tmp/`; walking and
controller compactors (including `compact-water-controller-reference.py`) produce smaller fixtures.
Compare regenerated outputs before replacing fixtures. Unicorn is an optional dependency of offline
analysis only. These records do not verify complete gameplay or browser integration.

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

`chronicles-population.json` checks 3,136 original counter updates. It distinguishes unreleased
population from placed extras and verifies rescue limits, zero assignments, nuke gates and byte
wrapping. The original ending-eligibility callback is skipped; level completion is not checked.
Regenerate with `reference-population.py` in the ignored analysis directory.

`chronicles-object-contacts.json` records 4,608 unchanged c6f2/3b52/3aa8 calls against original
object definitions. It covers permitted motion categories, rear-foot alignment, mismatching instance
references, busy/idle/spent triggers and BLOCK fallback. Raster/cache activation is recorded without
drawing. `chronicles-object-reactions.json` verifies 3,048 actor updates for all ten contact IDs,
including exit-door readiness, exact clips and chained trap reactions. Its door countdown is
supplied explicitly; actor cleanup and rendering are excluded.

`chronicles-contact-controller.json` runs original 3cb4/8c12 actor/secondary updates followed by
resident 6286 object animation with its original 3b32 callback. The 192 scenarios and 18,198 updates
cover all twelve trigger definitions, both facings, four entry states and idle/busy animations.
Original FRL cells are stamped over synthetic flat support. Object-frame audio is disabled; actor
cues remain. `chronicles-object-audio.json` separately verifies 680 original 6258 sound lookups
against the three unchanged style SFX banks. Corresponding `reference-object-contacts.py`,
`reference-object-reactions.py`, `reference-contact-controller.py` and `reference-object-audio.py`
scripts regenerate these fixtures. No reference executes in the JavaScript runtime.

`chronicles-damage.json` records 29,136 original e103/e16f/e284 decisions for explosive actor and
creature damage and Hadoken hits. It retains original inclusive/exclusive and unsigned bounds,
per-creature sizes and the sentinel-width branch in e284. The native actor-removal marker is delayed
until its next update. Regenerate with `reference-damage.py` in the ignored analysis directory.

`chronicles-panel.json` records 2,472 original resident 1214 command-delta, 0d22 opaque-picture and
0f77 transparent-glyph drawings from all three TPANL banks. The oracle captures VGA plane masks and
byte writes in a 360x240 synthetic framebuffer at all four horizontal alignments. It compares all
206 entries per tribe, including empty deltas, 34x38 visible buttons stored with 40-pixel rows, and
8x7 glyphs. It excludes toolbar layout or the actual visible resolution. Regenerate with
`reference-panel.py`.

`chronicles-ending.json` records 9,216 original overlay 2:1c70 eligibility checks and 216 1ef0
palette-channel decisions. Inputs cover the enable/inhibit gates, empty/stopped population, nuke,
timeout, learner mode and existing transition state. Palette comparisons retain the original
blue/green/red tie preference. Full countdown and multi-color fade composition are verified in
native integration tests; frontend result routing remains outside this fixture. Regenerate with
`reference-ending.py`.

`chronicles-toolbar-animation.json` records 52,800 original resident 8aea/88bc updates. It covers
all five action clips, all ten tool previews, pause, fast forward and disabled panel updates. Hover
lookup is suppressed to keep each supplied tool fixed; raster calls are recorded rather than drawn.
Regenerate with `reference-toolbar-animation.py`.

`chronicles-input-actions.json` records 4,020 unchanged overlay 2:86f8 permission calls across all
153 initialized poses. Cases include queued requests, commands, hypnosis and global pending-tool
ownership. `chronicles-input-controller.json` adds 660 trajectories and 66,000 original actor
updates, assigning through that permission routine and the original request table at DS:48fe. It
covers all five actions, all ten tools and empty hands, both facings, three initial states and
requests at motion boundaries or mid-clip. It records pending selection ownership through direction
confirmation. Raster services return without output; moving creatures, interactive objects, browser
hit testing and final actor cleanup are excluded. Regenerate with `reference-input-actions.py` and
`reference-input-controller.py` in the ignored Chronicles analysis directory.

`chronicles-ui-input.json` records 29,120 original resident 22ed/2282 actor selections, including
sticky overlap searches, empty-hand priority and off-pointer cycle fallback. Another 1,920 panel
coordinates run overlay 2:16a3 with dispatch callbacks recorded. The 84df helper supplies 15,750
pointer directions; 640 bfc4 calls verify initial construction/digging suggestions with a cleared
preceding clearance result. Pointer input is supplied at 1451; collision mapping returns with
original rows already mapped. Fully coupled shared-clearance state is outside these suggestion
checks. Regenerate with `reference-ui-input.py`.

`chronicles-tool-display.json` records 5,900 original 8504/87ab transitions, covering replacement,
quantity refresh, pressed/unpressed pictures, immediate clearing, expiry and USE-animation restart.
Raster calls return without output; hover-source priority is outside the fixture. Regenerate with
`reference-tool-display.py`.

`chronicles-toolbar-raster.json` records 31,680 complete panel images across 660 sequences from all
three tribes. Original 82e2/87ab selection setup, 8504 quantities, 8aea/88bc animation and
1214/0d22/0f77 raster routines execute with captured VGA byte writes. 8117 panel copies use
independently decoded PAN/PANX pixels. The virtual 360-pixel stride is preserved; hashes cover the
visible 320x40 panel. Hover lookup and cursor-preservation services return without output. Cases
include accumulated animation deltas, all tools, pause, fast forward and quantity-width changes.
Clock, nuke and collapsed-toolbar transitions are excluded. Regenerate with
`reference-toolbar-raster.py`.

`chronicles-result-font.json` records 1,230 unchanged library 0fcd:12cc raster calls with original
FONT data and the glyph IDs selected by overlay 1:0718. Its 256-color dispatch writes directly to
linear VGA memory. Cases cover small glyphs, bottom anchoring, transparent zeroes and all four
clipping edges. Uppercase samples preserve the original eight-row/eight-column read of a larger font
record. Regenerate with `reference-result-font.py`.

`chronicles-result-layout.json` records 1,512 result layouts and 21 tribe-completion layouts.
Original 08da tribe/level decoding, 095a/0ac0 messages, 07cc/07f7 centering and runtime
sprintf/strlen execute unchanged; 0792 glyph output is observed rather than drawn. Cases cover all
tribes, counts, prior populations, nuke/timeout/population reasons and learner mode. Result
eligibility, screen transition timing and later campaign/ending routing are outside these checks.
Regenerate with `reference-result-layout.py`.

`chronicles-title.json` observes 105 original idle title updates and 73 departure frames across all
five animated exits. Original allocation/graphics/audio/wait services are replaced by host
callbacks; the animation and transition instructions execute unchanged. It verifies DEL frame
indices, drawing order, waypoints and sound IDs, not VGA page restoration or wall-clock cadence.
Regenerate with `reference-frontend-title.py`.

`chronicles-hit-regions.json` records 16,908 original 0fcd:4883 point classifications over title,
island and tribe polygons. Samples include vertices, neighboring pixels and regular interior/edge
grids. The original rounds scanline edges upward and excludes x=0. Regenerate with
`reference-frontend-regions.py`.

`chronicles-menu-font.json` runs the original CLASIC08.FGF loader and proportional text layout. Host
DOS file I/O supplies the original file and allocation; glyph dispatch is observed before hardware
drawing. Cases cover mixed case, digits, punctuation, proportional advances and three alignment
combinations. Regenerate with `reference-menu-font.py`.

`chronicles-map-counters.json` observes 72 original level/survivor counter compositions, including
single-digit color choices and the count-nine branch shared with 100. `chronicles-options.json`
observes all sixteen option combinations and seven pointer-sensitivity slider positions. Both retain
original DEL indices, positions, dimensions and drawing order. Regenerate with
`reference-frontend-controls.py`.

`chronicles-result-eligibility.json` records 48 unchanged ade8/86c1 calls covering all three tribes,
first/final levels and every Adults/Kids, learner and replay combination. Eligibility is independent
from the existing campaign best-count tests. Regenerate with `reference-result-eligibility.py`.

`chronicles-replay.json` records unchanged DOS resident replay scheduling and writing, plus the
original input-clock gates. It covers the five bundled demonstrations, simultaneous and overdue
commands, unsigned timestamps, exhaustion and the 2,048-record EMS page boundary. Only offline
reference generation uses the original memory layout; runtime replay state is semantic JavaScript.

`chronicles-tutorial.json` records all 31 lines from the original five tutorial TXT files, including
FGF glyph dispatch, text-box geometry, palette indices and pause/suspension countdown behavior. The
native tests reconstruct the indexed image from the original drawing requests.

`chronicles-result-flow.json` records 288 original presentation routes and 72 eligibility branches:
success/failure art, BIOS-tick waiting, tribe completion, tribe-specific movies and the all-islands
ending. Original text and completion-flag logic execute; only resource, hardware and audio/video
boundaries are stubbed. Campaign records are read before applying the current level result.

`chronicles-movie-input.json` records 108 original FLI wait calls with keyboard/mouse input and
unsigned deadlines. Keyboard events are consumed before checking the mouse; either input aborts the
movie. The native result flow accepts fresh input during movies as well as result screens.

`chronicles-frontend-cursor.json` records 72 unchanged original CURS render calls on the title, exit
departure and VGA/SVGA maps, including both video pages. The native frontend retains DEL indices,
dimensions, bottom anchoring and the original mouse hotspot.

`chronicles-replay-dispatch.json` records 1,504 original semantic command executions and eight
additional direction-cancellation cases. Original pause, toolbar, nuke, actor eligibility,
population and result-baseline handlers execute; graphics and recorder cursor boundaries are
observed. Cancellation preserves the previous confirmation's facing flag.

`chronicles-replay-control.json` records 44 unchanged original input-queue/recorder transitions:
takeover, non-interrupting controls, live R, terminal R, EOF, attract playback and Adults/Kids.
Mouse-interrupt snapshots also verify that a later pointer move cannot redirect a queued click.

`chronicles-replay-dialog.json` records twelve original replay-save dialogs, including pressed CONT
art, box geometry, FGF glyph dispatch and keyboard decisions. Unknown keys and Escape precede Y/N in
overwrite cases, verifying the original modal policy.

`chronicles-level-music.json` records the resident b5fa selector for all 97 shipped level headers.
The original c486 caller passes the level file ID and the graphics-style word at header offset 10.

`chronicles-hmi-sequencer.json` records original HMI scheduler output digests for all nine songs,
including a loop boundary and TUNE005's signed-delay behavior. The offline generator intercepts the
GUS MIDI callback before channel remapping and volume scaling; synthesis is checked separately.

`chronicles-gus-voices.json` records 480 original GUS driver note-initialization cases with original
patch metadata, 32 active voices and default master volume. Captured GF1 writes and voice fields
cover pitch, gain, pan and envelope setup. Release checks use fixed hardware volume readback and
exclude zero gain; they do not simulate hardware envelope progression or waveform rendering.

`chronicles-startup.json` records 32 unchanged original startup routes: VGA/SVGA capability and
preference combinations, three logos, palette selections, BIOS waits and interruption. The graphics
library and waits are observed rather than rasterized by this routing oracle.

`chronicles-frontend-fades.json` hashes every original palette upload from both blocking frontend
fade routines, using all sixteen FPAL palettes. The offline generator reads the actual DAC-upload
pointer; synthetic Ghidra segment biases are not runtime addresses. Palette progression is verified;
these CPU-bound routines have no fixed retrace duration in DOS.

`chronicles-status-badge.json` observes eight original replay/learner/editor traces through resident
166a/17cf/1813/1eed/1ec3. VGA capture/drawing are substituted; initialization, eligibility, the show
delay, image changes, persistent countdown and playback completion execute unchanged.

`chronicles-frontend-outlines.json` observes all sixteen title/VGA/SVGA FRONT DAT outline rasters
and their original colors. `chronicles-outline-cadence.json` couples original hover input with
rendering for 323 updates across both display pages, including movement between controls and empty
space. Hint artwork is excluded from that outline-only trace. Regenerate with
`reference-frontend-outlines.py` and `reference-outline-cadence.py`.

`chronicles-map-lines.json` reconstructs indexed pixels from original mode-16h planar line output.
Its 232 cases include all ninety tribe path segments, reversed copies, midpoint ties and clipping.
Only VGA port writes and video stores are observed; line clipping and raster instructions execute
unchanged. Regenerate with `reference-map-lines.py`.

`chronicles-menu-transitions.json` observes palette calls for 28 original title/island/tribe scene
entries. Options and save-sheet return preserve the title palette. Result routing fixtures also
retain every fade-in palette index and fade-out call, independently of their existing content and
music observations.

`chronicles-coupled-world.json` compares 288 moving-actor/enemy scenes over 69,120 original updates,
including all four creatures, both facings, three tribes, walls, water and crumbling support.
Digests include every actor, creature and secondary effect snapshot and every collision-grid byte;
selected frames and all sound calls remain inspectable. This checks interactions and cleanup, not
complete level solutions. `chronicles-world-order.json` independently observes 32 original main-loop
iterations with pause/inhibit changes during input. Hardware and rendering services are excluded.

`chronicles-hmi-effects.json` executes the original TR8MX code generator and generated digital mixer
against all 256 byte values at 21 volume/master combinations. The GUS digital device selects mixer
100Ah. The fixture establishes unsigned PCM passthrough at the game's 3fffh effect gain and 7fffh
master; it does not measure an analog card's output.
