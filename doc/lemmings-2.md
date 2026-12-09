# Lemmings 2 VGA port

Lemmings 2 uses the separate native `tribes` engine and is available from the game selector or
`/lemmings-2/`. Its 320x200 Canvas2D display uses the original DOS VGA resources. No DOS
instructions, segmented memory, register context or executable modules run in the browser. Levels
and menus use the original Amiga MED music and PCM effects; the intro uses DOS Sound Blaster PCM.
Classic usability additions include pixel-level panning with the middle mouse button or two fingers,
and horizontal wheel scrolling, falling back to vertical for levels without horizontal travel. The
shared display settings and CRT effect are available.

Trackpad scrolling moves both axes using the gesture distance, with subpixel accumulation and
scaling to the displayed canvas. Detection is experimental: an event with no horizontal delta and an
integer vertical delta whose absolute value exceeds 100 uses the mouse-wheel behavior; other events
use two-axis trackpad scrolling. Ctrl-wheel/pinch zoom events are ignored by map scrolling.

Both engines use the shared `src/platform/wheel-scroll.mjs` controller, with trackpad sensitivity
set to 0.75. Classic levels use its horizontal axis; Lemmings 2 supports both axes.

## Implemented components

- `assets/`: bounded GSCM expansion, FORM chunks, VGA planes, sprite runs and animation lists,
  terrain blocks, object definitions, level headers, frontend palette/text records and ARK.ANM.
  Sprite masks distinguish transparency from opaque black. Frame offsets are added to the animation
  origin, as in VGA:1f33. Frontend palette records can replace only 32 colors and can contain
  targets above 63; retain these until the final six-bit DAC projection.
- `terrain.mjs`, `objects.mjs`, `world.mjs`: separate indexed pixels, collision pixels and cell
  metadata, object expansion and fresh restart data. Destruction preserves scenery and protected
  steel, including the original restoration of a whole steel cell's collision mask. The countdown
  uses 15 simulation updates per displayed second (L2:0694).
- `graphics/`: indexed composition, gameplay palette preparation and DAC fades. VGA:3569 installs
  colors 128..147; VGA:3433 mirrors the first 16 style colors into 148..163 and swaps 149/150.
  Lemming graphics use original LMxx frames, all sixteen optimized walking poses, permanent-skill
  colors, bomb digits and the Classic explosion flash and particle frames. The offline extractor
  recovers the walking artwork from VGA's literal pixel writes; its output is bitmap data only.
- `simulation.mjs`, `lemming.mjs`, `states/`: semantic actors and state transitions, original skill
  permissions, native handlers for all 52 skill IDs, including the Classic skills, builders,
  excavators, swimmers, wall/ice movement, rolling, skiing, pole vaulting, Super Lemming and roping,
  falling/recovery, deaths and rescue animations. Hatch opening, release intervals, pause,
  three-step fast-forward, bomb timers, nuke and end-of-population checks follow their separate
  original update phases. Unsupported skills, states and object interactions raise
  `UnportedTribesBehavior`; they must never acquire approximate or silently idle fallback behavior.
- `physics/`: original integer launch speeds, drag and gravity phase counters, vertical/horizontal
  terrain traversal and separate head/foot responses. Launchers honor absolute/relative facing,
  continuous enablement and one-shot rearming. Trampolines vary their impulse across a cell and
  reject actors until their animation finishes. Fans use the original fixed-point response tables.
  Shared projectile slots, aimed paths, arrow/spear embedding, rope trails, three fill materials,
  teleporters, valves, springs, outlets, suction pipes and grabbers have native implementations.
  Five wave-driven chains retain their original pose history, fan response, catch rectangles and
  per-link release behavior.
- `selection.mjs`, `random.mjs`: inclusive original hit rectangles, priority buckets and the
  original random stream, including its initial seed and persistence across restarts. The browser
  engine shares that stream across worlds. Selection preserves PROCESS:bb30's reuse of the Y
  comparison value after a hit; do not replace it with a conventional sort of overlapping actors.
- `progress.mjs`: twelve independent campaigns, survivor carryover and eight named snapshots in
  `js-lemmings.progress.lemmings-2`; preferences in `js-lemmings.preferences.lemmings-2`. Original
  Lemmings storage and its legacy migration are untouched. Results replace the saved count and medal
  only when the count improves and the result is accepted (L2:0c8d). Escape on results skips
  recording.

## Simulation evidence

| Rules                                           | Original code                        |
| ----------------------------------------------- | ------------------------------------ |
| Hatches and release                             | PROCESS:00ed..0252                   |
| Actor updates and collisions                    | PROCESS:0253..085e                   |
| Classic blockers and steel                      | PROCESS:0997..0a36, 381a, 3835       |
| Walking and falling                             | PROCESS:4e0a, 4e7f, 7419, 3754       |
| Building, shrug and recovery                    | PROCESS:5c15, 3c05, 3c1f, 7584       |
| Digging, climbing, bashing, mining and floating | PROCESS:5b97, 403e, 5cb1, 5dbc, 5e69 |
| Stacking and platforming                        | PROCESS:6b41, 6c06, 8390, 8404       |
| Jumping and running                             | PROCESS:4f11, 5059, 7eaa, 7eff       |
| Hopper anticipation and flight                  | PROCESS:53dc, 5414, 7ffa, 8b4f       |
| Launch motion and collision paths               | PROCESS:3a79, 3ad9, 7488, b8b3, b903 |
| Launchers and trampolines                       | PROCESS:05c3, 063e; L2:3fe6, 4001    |
| Classic bombs and explosions                    | PROCESS:824a, 0a53, 5fcc             |
| State and skill initialization                  | PROCESS:7bd8..8b95, ba2b             |
| Object updates and animation                    | L2:3e4e, VGA:0938                    |
| Main-loop ordering and completion               | L2:03ea..059a                        |
| Visible map origin                              | L2:14b2; VGA:2e25, 456c              |
| Scrolling                                       | L2:38f5, 39c2, 3a72, 3ade            |

The permission masks are little-endian words in reversed skill-group order. Do not index their bytes
as a conventional increasing bitset. Permanent skills preserve the current action and animation.
Stackers turn within one animation; platformers have a distinct opening and can resume directly in
the repeat section from their own shrug. Excavation probes and movement are intentionally asymmetric
where the original is asymmetric. Basher frame 21 does not repeat frame five's empty-wall test.

Level bounds are not the allocated bitmap dimensions. Removal compares X against `left+16` and
`right+336`, and Y against `top+16` and `bottom+184`. The visible terrain starts at the level camera
plus `(16,16)`, excluding its border. The original collision mask ends at `bottom+176`. Keep those
different bounds distinct. Original scrolling advances eight pixels within the header limits.

Bomb counters advance after the physics passes, once per presentation update, by one or three. Nuke
arms one active lemming per physics pass. Classic explosions cut terrain on frame 15, show their
flash on frame 16, draw 52 stored particle frames on frames 17..68, then remove the actor at
frame 69. The inactive count is accumulated while visiting actors, before bomb expiry, preserving
the original ordering. Attractors consume the original random stream before normal collision point
matching.

Focused tests cover these rules and rendered pixel samples. An integration smoke test runs each of
the ten original Classic levels, without assigning skills, until its completion condition. This
checks the exercised paths; it is not evidence that every skill combination, other tribe, or
complete gameplay matches DOS yet.

## DOS movement comparisons

`test/fixtures/tribes-motion.json` records 9,489 snapshots from 175 cases run against the original
PROCESS code. JavaScript tests compare position, facing, animation phase, fall distance, velocity
and acceleration timers at every update. Cases cover left/right jumps, running, ledges, ceilings,
wall rebounds, repeated hopping, blocked takeoff, launcher gating and trampoline impulses, wall/ice/
water movement, shimmying, magnetic movement, wind-driven flight, weapons, rolling, skiing, pole
vaulting, Super Lemming, roping, suction pipes and grabbers. Additional fixtures cover 144 fan
responses, projectile motion/heading/raster/aim rules, 192 fill-neighbor cases and 1,920 chain
updates.

A campaign smoke run visits all 120 levels without assigned skills. Another manual smoke run has
exercised 642 style/skill/facing combinations, updating and drawing the actor for up to 300 ticks.
These checks found and corrected the laser beam's separate visual bank, pending-trap walking
rendering, and the teleporter's blank arrival frame. They are path coverage, not DOS comparisons of
complete levels.

`reference-motion.py` in the ignored disassembly directory generates those records using an offline
Unicorn installation. The reference isolates graphics-bank binding, empty object collision and empty
chain lookup. It checks the movement routines and explicitly invoked launcher/trampoline collisions;
it does not establish full object, rendering or game-loop fidelity. Normal JavaScript tests read the
recorded JSON and require no reference tool. See [the fixture notes](../test/fixtures/README.md) for
source hashes and regeneration.

Walking and running replace only a turn counter in the original working values. A blocked jump can
therefore retain values from a previous action. `retainActionMomentum` preserves those specific
transitions through semantic action counters and motion fields. Hopper assignment rejects a low
ceiling without consuming stock; jumping instead enters the forced-airborne state. Running checks
object collisions between its two steps, and a short forced landing still stuns the actor.

The fan's winding/unwinding controller is ported separately from wind forces. Its nine strength
levels and pause/resume phase tables match 530 DOS input samples. Targeting uses a newly pressed
left-button edge (`pointer.leftPressed`), while fan winding uses the held button. The browser
frontend preserves that input distinction.

Interface readers now cover the original 54 icons, 26 panel sprites, 18 pointers, 8x8 gameplay font,
16x11 proportional frontend font and original scene art/palette/text resources. These readers feed
native scene controllers. `selection-screens.mjs` contains MENU.GAL's inclusive hit rectangles and
MAP.GAL's angular sectors.

The GAL analysis listing now distinguishes register operands in arithmetic and comparisons. Earlier
listings printed encoded operands as immediate numbers, which was misleading; regenerate them with
`node disasm/lemmings-2/describe-gal.mjs` before using them to port scene logic.

`scripts/extract-lemmings-2-tables.py` extracts data tables and copies 206 original DAT/IFF/GAL/ANM
files into `assets/lemmings-2`, checking each copied hash. DOS sources remain in place. The copied
assets are ignored, apart from their README. Run:

```sh
python3 scripts/extract-lemmings-2-tables.py
npx prettier --write src/games/lemmings-2/tables.generated.mjs
node --test test/tribes-*.test.mjs
```

## Frontend and browser lifecycle

`game.mjs` owns loading, cancellation, input listeners, presentation and scene transitions. It uses
70.0863 retraces per second and four retraces per gameplay update, following mode 13h timing and
L2:03ea. Fan winding samples every retrace; the countdown independently divides physics updates by
fifteen. Fast-forward runs three physics passes. Keyboard pause/fast-forward requests and panel
clicks occur between physics and presentation timers. Gameplay continues during outgoing palette
fades, including late rescues. Restart restores terrain, objects, stock and time while retaining the
shared random stream.

ARK waits four retraces for its first display, completes its palette loop without an additional
retrace wait, plays 99 deltas at four retraces each, then holds the last frame for seventy retraces.

Native controllers cover the title menu, tribe map, preferences, joystick calibration, eight
load/save slots, practice selection, briefing, results and talisman awards. Campaign completion
requires all 120 records; twelve gold tribe pieces and at least thirty final survivors per tribe
select ARK.ANM and the five credit chapters. Otherwise the original alternate ending is shown.
`end.gal` and `end0.gal` are unused by this edition's completion dispatch table (L2:0c58).

The eight intro scenes use fixed artwork poses captured offline from the original presentation
routines: sprite/frame positions, clipping rectangles, text placement, permanent paint, palette
samples and synchronized sound cues. `cinematics.generated.mjs` contains animation data, with
separate color/monochrome palette sequences. It contains no scene instructions or executable code
from DOS. The browser replays the artwork without an interpreter. Interactive scenes and all
gameplay rules remain native JavaScript.

The intro's Sound Blaster player reads the original `music/sblast.voc` bank, uses each sample's DSP
time constant and replaces the single mono voice on each valid cue. Cue 79 is ignored, matching DOS.
These sounds use the effects setting and gain; leaving the intro stops playback. The resource
extractor copies the original bank without modifying it. See the audio notes for driver comparisons.

To regenerate intro artwork data after preparing the ignored disassembly and an isolated Unicorn
installation:

```sh
PYTHONPATH=/tmp/l2-reference-tools node scripts/extract-lemmings-2-cinematics.mjs
npx prettier --write src/games/lemmings-2/cinematics.generated.mjs
```

The recorder checks GAL and shared-data hashes before execution. It isolates rendering and sound
services; this capture is not an end-to-end VGA hardware comparison. Eight chapter boundaries and
14,443 retraces are covered by the native tests. Background inheritance keeps permanent paint and
excludes temporary captions.

## Controls

Use the original menu buttons with the mouse. Escape returns from the title to edition selection.
Select a skill and click a lemming to assign it. Some skills then use another click to aim/fire.

| Control                    | Action                                                     |
| -------------------------- | ---------------------------------------------------------- |
| F1–F8                      | Select one of the eight skills in the panel.               |
| Z / X                      | Select the previous / next available skill.                |
| Space                      | Select or leave the fan; hold the left button to wind it.  |
| P                          | Pause or resume.                                           |
| Enter                      | Toggle the original three-step fast-forward.               |
| Right mouse held           | Activate the FF button; releasing it turns FF off.         |
| S                          | Toggle vertical mouse-edge scrolling.                      |
| Arrow keys / screen edges  | Scroll within the level header's limits.                   |
| Middle mouse / two fingers | Drag the level horizontally and vertically.                |
| Mouse wheel                | Scroll horizontally, or vertically if horizontal is fixed. |
| Trackpad                   | Scroll both axes with a two-finger gesture.                |
| Escape during gameplay     | Restart the current level.                                 |

Click the panel's nuke button twice within thirty presentation updates to end a level early. The
first touch still assigns the selected skill; begin a two-finger pan away from lemmings to avoid
assigning one. Panning and wheel scrolling also work while paused. Practice offers the original four
maps, up to eight distinct skills and twenty uses per selected skill. It never writes campaign
results. Save names support insertion, deletion and twenty characters; Enter or Escape ends name
editing.

Right-button release turns fast-forward off even if it was already enabled from the toolbar or Enter
before the button was held.

Wheel scrolling compares the full horizontal and vertical camera ranges. Equal ranges use the
horizontal axis, and reaching an edge keeps the same axis selected.

## Validation scope

The selected button's original three-color border cycles every four VGA retraces, independently of
pause and fast-forward (`L2:0650..066b`, `VGA:36f6`). Both fade palette buffers rotate entries
145..147; the original border artwork is unchanged. Input tests cover pixel panning, touch
centroids, the first touch's retained assignment, pointer cancellation and camera bounds.

Automated checks cover every original resource bank, all 124 campaign/practice maps, selected DOS
movement/physics comparisons, native frontend composition, complete intro playback, input phase
ordering, endings, save restoration and cancellation. Browser smoke tests cover resource loading,
menu-to-game transitions, simulation and localStorage persistence. Manual smoke runs additionally
visit all 120 campaign levels and exercise 642 style/skill/facing combinations.

These checks do not constitute a solution replay or a pixel-by-pixel DOS comparison of every level,
skill combination and interactive scene. Keep expanding differential coverage when changing those
rules, especially chain attachment/release, dynamic aiming, terrain changes and cross-skill
transitions. Do not treat successful loading or absence of exceptions as proof of full fidelity.

Briefing title wrapping and coordinates are compared against the original DOS GAL formatter for all
120 campaign titles. The title box begins at (162,160), spans 140 pixels, and centers each line by
subtracting its measured width before halving the remainder. The TIME label is at (192,186). These
records isolate text layout from rasterization; they do not verify complete briefing pixels.

Intro text is checked separately in `test/fixtures/tribes-intro-text.json`: all 46 text blocks use
the original DOS GAL formatter's line positions and spacing. Leading spaces are layout data and must
be retained. Narration captions start at Y=188 in `dayvill` and Y=190 in `talisman`, `catast` and
`talis2`; these low positions are present in DOS. The color and monochrome text composition tests
use the original line layouts, font and palette offsets, including clipping at the bottom of the
320x200 surface. They do not compare a complete hardware-rendered DOS frame.

Regenerate the intro text records with the ignored offline formatter tool:

```sh
PYTHONPATH=/tmp/l2-reference-tools node disasm/lemmings-2/reference-intro-text.mjs
npx prettier --write test/fixtures/tribes-intro-text.json
```

The [Amiga audio notes](lemmings-2-amiga-audio.md) document extraction, native playback, original
replay routines, differential tests and validation limits.

The ignored `disasm/lemmings-2/ghidra/port-handlers-pseudocode.c.txt` adds indirect state and chunk
handlers missed by the first analysis. It is generated by `analyze-port.py` in a temporary Ghidra
project; the original raw and semantic exports are preserved. Consult assembly for register
arguments, flags and shared tails that Ghidra loses. `describe-gal.mjs` produces static scene
listings for manual analysis. The imported `fLeavingIce` address remains unresolved. Its three
original accesses establish a one-shot ice-entry gate, now expressed as `skipIceCollision`. The
offline oracle binds the import to an isolated byte; it does not invent a game address.
