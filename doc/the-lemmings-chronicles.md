# The Lemmings Chronicles

The DOS CD release is under `dos/the-lemmings-chronicles`. Offline disassembly and C exports are
under `disasm/the-lemmings-chronicles`. Its separate native engine lives in
`src/engines/chronicles/`. Select it from the library or open `/the-lemmings-chronicles/` directly.
The campaign, named saves, preferences and replays use edition-specific localStorage keys.

`L3CDGUS.EXE` is the primary reference, with `L3CD.EXE` and `INSTALL.EXE` exported for comparison.
The recovery includes EXEPACK decompression, relocation tables and both executable overlays.
Separate Ghidra programs represent the resident image and each mutually exclusive overlay.

Start with the three `ghidra/l3cdgus*-pseudocode-semantic.c.txt` files. Raw pseudocode, assembly,
address/function indexes, reviewed names and evidence remain alongside them. Semantic naming is
partial; unknown functions and Ghidra limitations are explicitly retained.

See the local [analysis guide](../disasm/the-lemmings-chronicles/README.md),
[semantic notes](../disasm/the-lemmings-chronicles/semantic-notes.md) and
[audio findings](../disasm/the-lemmings-chronicles/audio-notes.md) for reproduction and limitations.
As with the other editions, original files and analysis artifacts are ignored by Git.

## Native resource handling

Run `node scripts/extract-chronicles-assets.mjs` to copy the original data into
`assets/the-lemmings-chronicles/` with lowercase names. Source files are preserved. Executables,
native drivers, AdLib banks and the Sound Blaster instrument directory are excluded. Existing CD
Opus files are preserved, and `sources.json` records copied-file hashes.

The current readers cover all 97 level headers, both object-placement layers, all three graphics
styles and six object banks, eleven CMP animation banks, planar RAW pictures, frontend DIN/DEL
pictures, all sixteen PCX screens and the five FLI movies. The campaign contains 90 levels: Classic
1–30, Shadow 101–130 and Egyptian 201–230. The remaining records include the five tutorial
demonstrations.

Level palette assembly follows the original loaders: tribe colors occupy 0–31, style colors 32–239,
and the interface 240–255. DAC palette components retain only their low six bits; some original PAL
bytes have high bits set. The PCX reader retains embedded eight-bit palettes as file data; frontend
presentation uses the sixteen palettes selected from `FPAL.DAT`, masked to six-bit VGA DAC values.

Movies decode incrementally, with their original frame counts, delays, delta updates and palette
changes. Several COPY chunks underreport their lengths by two bytes. The original DOS routine at
overlay 1, `4f60:0bbb`, copies the complete image from the enclosing frame regardless. The native
reader does the same; it does not omit those frames or pad their pixels. Ring frames are excluded
from the movie's logical frame count, as in the FLI header.

Extraction and publication generate a gzip copy of each movie. The published site includes only the
compressed versions. The player requests 512 KiB ranges and feeds them into one
`DecompressionStream` per movie. Servers that return the full file also work. The decoder queues
three seconds of FLI frames and applies each frame's palette changes at playback time. The intro
starts buffering during the logos. Skipping a movie cancels its request. If the buffer runs dry,
both playback and the GUS sequencer pause until the buffer fills or the last frames arrive.

## Simulation work

Lemming motion uses semantic clip origins, pending displacement and queued relative sprite frames.
It preserves reverse record order and the original pose-reuse rule. Some motion clips overlap their
last unused word with the next clip's header; sprite IDs are sixteen bits, as read by the renderer.

Collision regions are 8×2 pixels, separate from the full-resolution graphics. Their terrain, object
and pickup fields have distinct replacement priorities. The native collision code preserves these
priorities and the original four-region column probes.

Falling contact decisions preserve the original floor probes, partial water-entry cases and umbrella
deployment check, including the scan of eighteen collision regions below the lemming.

The native actor controller now handles walking, upward/downward steps, turns, stationary recovery,
ordinary and stationary falls, fatal landings, and umbrella opening, descent and closing. Its
positions, sprites, queued displacement, phase changes, fall counters and umbrella consumption match
67,872 original actor updates across 512 trajectories.

Water entry, swimming, shore clearance, turns, climbing out and drowning match another 37,264
original updates across 200 trajectories. Swimming tools are consumed when turning or climbing out,
including the original failure and recovery sequences when a stack runs out. Entry and death sound
cues retain their original trigger ticks. These traces exclude interactive objects, other tool
actions, enemies and the world clock. Coupled controller coverage is described below.

Placed objects retain their original initial frames, frame delays, pauses between cycles, finite
loop counts and contact-triggered activation. The 779 definitions from all six style banks match the
original initializer, and 18,560 animation updates match its pause and completion rules. Triggered
animations with reusable modes reset their loop count; one-shot modes retain their final image. The
contact controller now also preserves all ten style contact IDs, rear-foot alignment, settling
before narrow triggers, busy-object rejection and reusable activation. Another 4,608 original
contact calls and 3,048 reaction updates verify these decisions and their animation clips. The exit
waits for its own door animation before shrinking the lemming; rescue is recorded during actor
cleanup. A coupled reference runs original actor and object routines together for another 18,198
updates, covering all twelve contact-object definitions, both facings, busy/idle states and
walking/resting/transition/block-command entry. Raster output and removal counters are separate.
Style SFX tables supply per-frame object cues; 680 original lookup calls verify their selection.

Initial scenes assemble all 97 levels in original placement order. Landscape composition preserves
the original terrain, object and pickup overlap predicates. Dense graphics skip block zero, whereas
an explicit sparse entry for block zero paints black. Palette index zero alone does not determine
whether a block is transparent. FRL marker order is retained for entrance, placed lemming and enemy
creation; their actual cell coordinates supply spawn positions rather than the placeholder object's
corner.

Native tool stacks preserve the original starting quantities, consumption and 255-use merge cap.
Ground inventory preserves stack order, reservation ownership, incompatible-tool rejection and
overlapping pickup collision columns. Pickup scheduling and actor animations match 54,080 original
updates across 640 trajectories covering all ten tools, walls, steps and loss of support. Collection
occurs at the original animation frame. A new ground stack precedes older stacks; lookup stops at
the first unreserved stack, even when its kind is incompatible. Scene inventory reports dirty
regions. Dynamic landscape redraw and pickup feedback are integrated in the native scene; full
raster equivalence remains unverified.

The native level clock matches 38,800 original updates, including pause, warning cues, timeout
eligibility and learner-mode restart. Clock pickups remove one elapsed minute, stopping at zero and
preserving the fractional second. Edge clipping and boundary thresholds match 1,728 original calls;
coupled trajectories also exercise boundary removal and pool cleanup.

Blocker support/balance decisions match 12,288 original calls. Deferred blocker fields preserve
their eight-update delay, repeated requests, clipping, removal order and both queue capacity modes,
matching 2,000 original updates. The actor handles logical blocker commands, startup, looping,
balance, release, cancellation and loss of support; another 20,160 original updates across 168
trajectories verify its phases and fields together. Clearance checks match 294 original calls,
including the original facing asymmetry. Browser action selection is integrated through gameplay
input.

Terrain additions, removals and crumbling support share the original deferred queue with blockers.
They retain separate eight-update countdowns, steel checks, built-material flags, duplicate records
and swap removal. Five pixel-fade patterns preserve the original selection order. The fade captures
its background block when queued; the final redraw resolves the background again. Another 8,952
original updates verify collision changes and selected pixels using synthetic block colors. These
checks substitute background lookup and EMS raster output; they do not prove full dynamic raster
equivalence.

Continuing construction supports upward, level, downward and vertical paths. Its actor motion,
clearance, brick consumption, placement frames, exhaustion and collision changes match 21,458
original updates across 120 trajectories. Secondary effect positions, clip selection and trigger
ticks are recorded too; the native effect pool and indexed renderer consume these clips. Five
action-column rules match 2,400 original calls, and construction clearance matches another 960. The
trajectory fixtures start at existing construction boundaries; that fixture excludes initial
use-tool selection and direction input.

Logical brick USE commands now settle the lemming, preview a direction and start construction after
confirmation. Original preview sprites, facing changes, interruption boundaries and cancelled or
blocked requests match 172,800 additional updates across 1,080 trajectories. Cases include walking,
turning, blocking, falling, existing construction, empty hands, all eight direction previews and no
direction. Both original confirmation paths are retained: one preserves facing, while the other
turns first and clears the directional action after applying facing. These checks exclude browser
hit testing, selection-panel rendering and interactions with nearby ground pickups.

Spade excavation supports upward, level, downward and vertical paths. Its stroke frames, cleared
terrain, tool consumption, exhaustion, water contacts and recovery match 33,536 original updates
across 192 trajectories. Deep falls retain the separate original digging death animation. These
checks include steel and crumbling ground and hash the complete collision grid after every update.
They exclude rendered landscape pixels, creatures, interactive objects and actor-removal cleanup.
Spade USE, direction confirmation, cancellation and interruption at the original digging recovery
boundaries match another 241,920 updates across 1,512 trajectories. Browser hit testing, panel
rendering and nearby ground pickups are outside these selection checks.

Ground-tool physics preserves the separate moving and stationary groups. Released tools become
collectible on landing, retain their stack order, react to lost support and disappear when
submerged. A further 10,200 original updates verify positions, group membership, collision fields
and water sound cues. Raster output, object-pool cleanup and the actor's drop-command animation are
excluded from these isolated references. The native scene and simulation integrate pickup redraw and
initial world scheduling.

Logical DROP commands preserve both original release animations, their intermediate clips, the
release frame and the separate airborne tool effect. Another 60,480 original updates across 504
trajectories verify all ten tool kinds, cancellation and commands issued while walking, resting,
turning, blocking, falling, constructing or digging. The original ground-tool update runs after the
actor update. These references include later collection of a released tool, collision-grid changes
and secondary effect requests. Browser input and indexed rendering are integrated separately. These
references supply the world support-change flag, so they do not prove its coupled scheduling.

Sucker climbing matches 69,120 original actor updates across 384 trajectories, including grip,
ceiling collisions, top-edge clearance and exhaustion. Shimmy matches 109,747 updates across 720
trajectories, including initial grip height, phase changes, crumbling ceilings and falling into
water. Hadoken activation matches 18,100 updates across 120 trajectories; bombs and grenades add
18,200 and 18,100 activation updates. These include original release frames, consumption, sound cues
and secondary animation requests. These references isolate actor logic from coupled creature
contacts and rendered output; browser input and rendering are integrated separately.

Manual jumps match 37,865 updates across 220 trajectories, covering every original jump phase, late
wall impacts, all six phase-specific landings, blocked takeoff and crumbling blocker support. Motion
comes from the original clips, with clearance checks at their original boundaries.

UMBRELLA, CLOCK and SWIM USE commands retain their original passive behavior, matching 18,668,
18,100 and 21,032 updates. TURN matches 61,680 updates, including interruption of construction,
digging, climbing, swimming and jumps at the original recovery boundaries.

Enemy reactions add 31,446 actor updates across 312 trajectories: hypnosis, changed walking sprites,
forced turns, grabbing, capture and each tribe's death sequence. Grabbed and dying actors continue
to fall during their animation and disappear at the original water-contact tick. Hypnosis indicator
requests retain their original clip boundaries and render through the secondary effect pool.

The native projectile pool preserves its twenty-item capacity and update order. Hadoken motion and
wall impacts match 157,500 original updates; planted bombs and grenades add 14,375 and 114,240.
These verify complete collision-grid changes, steel-aware craters, fuse and explosion phases,
grenade damping/bounces, water removal and sound cues. These projectile fixtures isolate motion; the
simulation connects actor and creature damage through separately verified blast/hit routines.

Terrain redraw now resolves original pickup/object blocks. Current-frame lookup falls back to frame
zero, matching 4,231 original queries across all six style banks. Pickup-support invalidation
matches 192 original redraw cases. Object references begin at one, as in resident a7ef/a814;
reference zero means no object. Native scene checks exercise excavation and collection against real
graphics from all three styles. Full dynamic raster equivalence is not established by these
component fixtures; original world scheduling is checked separately.

The release scheduler preserves its initial delay, interval, rotating entrance order and alternating
facing. Another 288 scenarios verify 13,824 original release ticks and newborn actor initialization.
The secondary effect pool plays incremental offsets, retains allocation order and frees slots after
the final visible tick; 116 original construction/tool clips verify its playback and dimensions.

All four initialized creature kinds now have native controllers. Their decisions cover patrol,
headroom and support, target selection, distraction by tool users, hypnosis, grabbing, capture,
water, retraction and eight burrowing phases. A further 12,720 original decisions verify these
rules. All 107 animation poses match 1,764 frames; 30,720 complete creature updates verify motion,
hits, death, removal and deferred excavation, including full collision-grid hashes. These checks
keep actors stationary or absent; moving actors are covered by the coupled references below.

Creature boundary probes retain defined original results. Comparisons exclude out-of-map memory
reads and an uninitialized local in the original support-depth helper. Original target selection
also reads a pickup-pose guard from an unrelated actor-pool slot; current target fixtures keep that
guard clear. These cases are not evidence of full boundary or pool-alias fidelity.

The native simulation now assembles terrain, inventory, release, actors, creatures, secondary
motion, projectiles, clock and object animations in the original gameplay order. Cleanup resolves
reserved tools, clears enemy targets and updates active/rescued counts. Bomb and Hadoken damage
matches 29,136 original decisions, including per-creature hitboxes, unsigned bounds and delayed
actor removal. Nuke activation and sound queuing use the same world update boundary. The ending
controller matches 9,216 original eligibility checks for population exhaustion, nuke and timeout,
plus 216 palette-channel decisions. It preserves delayed transition and six-unit color fading;
frontend result routing is described below.

The indexed world renderer now composes landscape and original sprite banks in the original draw
order, including the selected actor's AUX color remap, sprite masks and submerged projectile crop.
The scene and renderer run the first 180 updates of all 97 level records (17,460 updates) without
missing sprites. This is a resource/integration smoke check, not original raster equivalence.
Frontend, campaign and browser audio integration are covered below. The TPANL reader now separates
command deltas from planar pictures, matching 2,472 original VGA drawings across all three tribes
and all four horizontal pixel alignments. Button pictures store forty pixels per row but display
thirty-four through the original opaque planar copy; numeric glyphs retain transparent zeroes. The
panel retains accumulated delta pixels between updates. Another 31,680 complete panel frames match
the original across all tribes, actions and tools, including pause, fast forward and quantity
changes. These raster checks exclude the clock, nuke and collapsed-toolbar transition. The browser
scheduler uses the original three-retrace normal cadence and one-retrace fast forward. The level
clock's twenty-update second remains separate from the VGA wall-clock timebase.

Toolbar animation matches 52,800 original updates, including selected actions, held-tool previews,
pause and fast forward. Action assignment retains the original pose masks and global pending-tool
interlock, verified against 4,020 original permission calls. Another 66,000 actor updates cover all
five toolbar actions and all ten tools, assigned before or during a motion clip. Directional tools
keep the interlock through their direction selector; other tools release it when their request
resolves. Further comparisons cover 29,120 overlapping-actor selections, 1,920 toolbar coordinates,
15,750 pointer-direction vectors, 640 initial tool suggestions and 5,900 tool-display transitions.
Initial suggestions use a cleared preceding clearance result; they do not prove all shared-result
interactions in a fully coupled level.

`ChroniclesLevelSession` now combines native simulation, logical input, viewport, toolbar and cursor
into a 320x200 indexed image. Input runs after the old clock/release state and before actor
movement; direction preview runs after actors, as in the original loop. Confirmation retains the
original permission-dependent facing behavior. Browser adaptation handles pointer capture, CRT
coordinate conversion, wheel/trackpad scrolling, middle-button drag and two-finger drag. The first
finger keeps its immediate assignment. The drag controller is shared with Lemmings 2. Original F1–F5
selection, Z/X cycling, Enter fast forward and P/backquote pause are connected. Repeated rendering
does not advance physics or panel animations. `ChroniclesGame` now connects native menus, levels,
result presentation and campaign persistence in one browser lifetime, with shared CRT presentation
and pointer/scroll adapters. Integration tests exercise menu navigation, resolution changes, held
fast forward, level exit, result handoff, practice mode and cleanup. The catalog enables the edition
and automatically exposes its direct route and published HTML page.

Result presentation now uses the original success/failure PCX backgrounds and small FONT glyphs. The
font retains transparent zeroes, bottom anchoring and original edge clipping, matching 1,230
original raster calls. Another 1,512 result layouts and 21 tribe-completion layouts preserve exact
text, centering, line positions, reason precedence, learner messages and the fifty-survivor target.
The native result flow now sequences these screens and the original tribe/ending FLI movies,
matching 288 original routes and 72 result-eligibility branches. The result screen waits 108 BIOS
ticks or fresh input; tribe completion waits for input. Movies retain their own frame durations.
Campaign updates belong after this presentation, matching the original frontend entry. Another 108
original movie-wait cases confirm interruption by any key or mouse press. Completion art retains the
mode-13h 320x200 viewport over its taller PCX; larger frontend glyphs remain separate.

The campaign model retains twenty starting lemmings per tribe and thirty survivor records per tribe.
Results add rescued and still-unreleased lemmings when at least one lemming survived. The native
population counters match 3,136 original updates, including the active limit, rescue limit,
placed-actor distinction, nuke gates and byte wrapping. Ordinary levels keep the better count, while
each tribe's final level keeps the latest positive count even when it is lower. Forty-eight original
eligibility branches distinguish Adults/Kids from learner mode: Adults excludes learner and replay
results, whereas Kids permits them. These options must not be collapsed into one flag.

The native frontend connects the animated ARK title, VGA/SVGA island maps, tribe progress maps,
options and eight named saves to a level-selection callback. Title departures retain their original
DEL indices, waypoints and sound cues across 73 frames; another 105 original updates verify idle
figures. The three map counters retain their positions and color quirks, including the original
branch that displays nine survivors as 100. Original polygon edge rounding, including exclusion of
x=0, matches 16,908 original classifications. The native menu font decodes CLASIC08.FGF proportional
metrics and monochrome glyphs; original font loading and layout verify baseline and alignment.

`ChroniclesProgress` persists the active campaign and eight independent named snapshots under
`js-lemmings.progress.the-lemmings-chronicles`. Names accept seventeen printable ASCII characters;
saving/loading copies the campaign rather than sharing its mutable arrays. The original slot data
contains a present byte, 41 bytes for the name and 93 population/result bytes. The browser stores
semantic JSON, not DOS file bytes. Preferences use
`js-lemmings.preferences.the-lemmings-chronicles`; OK persists, Cancel restores and Reset keeps the
options sheet open. The seven-value slider controls DOS pointer sensitivity, not game speed.

Frontend component tests exercise original resources and navigation through both map resolutions,
tribe selection, population handoff, options and save-name entry. They do not establish complete
browser fidelity. The native REP reader/recorder now converts original records to semantic commands:
actor actions, direction choices, toolbar/world clicks, keys, unreleased population and tutorial
messages. The original five demonstration files round-trip unchanged. Scheduling matches 2,443
original reads, including simultaneous/overdue input, unsigned timestamps and EMS page boundaries;
another 32 original cases verify the pause, suspension and single-step clock gates. Native replay
data uses no EMS pages or CPU state.

Tutorial rendering is connected to native level sessions. All 31 original messages match the DOS FGF
glyphs, centering, box geometry and palette indices, and remain visible for 46 unpaused updates.
Resources load the five REP/TXT pairs independently from the practice level. Repainting does not
advance the message timer. All five original demonstrations now execute their commands and all
messages in native level sessions, then return to the title without changing campaign progress.

The frontend draws the original CURS images at their original hotspot, including the larger SVGA map
cursor and hiding during the title exit departure. Seventy-two original calls verify frame selection
and coordinates across both video pages. The native browser loop uses three mode-13h retraces per
normal update and one during fast forward; menu presentation uses the original 320x240 mode's
525-line timing. Results retain an independent BIOS-tick clock and movies their own FLI timebase.

Live and recorded input now share semantic command execution, matching 1,504 unchanged original
input-handler cases. Cancelling tool direction retains the original previous confirmation flag,
including across levels. Mouse-down captures the actor and action before the next update, matching
the original interrupt queue; moving the pointer cannot redirect a pending click. Normal input
admits one actionable command per update, while playback dispatches every due event in order.

The R key restarts the current recording. Its terminal R ends playback instead of creating an
infinite restart. Forty-four original queue/recorder cases verify takeover, EOF, R, non-interrupting
pause/speed controls, Kids/Adults and attract cancellation. Playback loaded from disk starts in
learner mode for Kids; an in-memory R restart resets that flag until playback ends or the player
takes over. Adults and replay-origin progress eligibility remain separate.

Replay storage uses `js-lemmings.replays.the-lemmings-chronicles`, independently indexed by named
save slot, Kids/Adults and tribe level. The tribe map saves the last run after a named game is
loaded or saved; right-clicking a level loads its stored replay. Original unavailable/overwrite
dialogs retain their boxes, FGF text, pressed SAVE art and Y/N policy, matching twelve original
render/input cases. Dialogs freeze the underlying map. They do not use browser dialogs or DOS file
storage.

Title attract mode retains the original strict whole-second timeout of more than 180 seconds and its
initial demonstration index of 995: the first automatic selection is 996, wrapping from 999 to 995.
Any recorded live input interrupts a demonstration. Ordinary mouse motion does not reset the title
timer. The level-music caller is now verified: resident c486 passes the loaded level file ID and
style word to b5fa, matching original selections for all 97 shipped levels.

Original hover outlines, replay/learner status images, menu/result fades and tribe-path
rasterization are integrated. Audio connects original CD tracks, GUS instruments and PCM effects to
the browser host. Coupled controller and browser checks supplement the isolated subsystem
references; they do not claim exhaustive playthroughs of every campaign solution.

The fixed gameplay badge uses POINTER.RAW images 6/7 for replay and 8 for learner mode at 300,2.
Replay changes image every ten VGA retraces, independently of pause, fast forward and simulation
updates. The original two-retrace show delay and persistent blink countdown are retained. Kids keeps
the learner badge after playback; Adults hides it.

Title and island highlights use the first half of each original FRONT DAT coordinate list. Title
characters use palette index 255; other title controls use 232. Island maps alternate 61/49, but
visible flashing also depends on the original two-page capture/show/restore cycle. Coupled native
input/render checks match 323 original title/VGA/SVGA frames, including movement between controls
and empty space. Tribe paths match 232 original line rasters, including all 90 path segments,
reversed endpoints, midpoint ties and clipped lines.

The first Ghidra export stops at two unresolved computed jumps in the actor controller. The offline
`ReviewChronicles.java` script supplies the destinations from the original tables at `3f92:72b6` and
`3f92:73ea`, expanding the recovered body from 5,032 to 13,739 bytes. The additional export is
`ghidra/l3cdgus-overlay2-actor-resolved.c.txt`; `*-actor-tables.tsv` maps its destination labels
back to the 154 original pose IDs. This improves the analysis; it is not executable game logic.

`ReviewChroniclesMotion.java` also annotates the motion appender's DI argument and the column
probe's register arguments. Its separate `*-actor-motion-resolved.c.txt` export retains the clip
offsets that the first decompilation discarded. Assembly remains necessary: register return values
can include effects omitted from C, such as the final-frame choice in the trap completion callback.

## Startup and palette transitions

The native startup retains the original PSY, DMA and LOGO order in VGA 320x240 or, when the SVGA
preference is enabled, 640x480. Original drawing/display page choices, palette IDs, BIOS waits of
28/35/35 ticks and input interruption match 32 original routes. Interruption during a logo wait
fades that screen out and skips all remaining logos and the intro. Blocking palette passes admit no
input, matching the original call structure.

Uninterrupted logos start `INTRO.FLI` in 320x200 with forced GUS cue 110. Movie frame durations and
fresh key/mouse interruption use the existing FLI decoder and original input policy. Startup runs
once per browser engine lifetime; returning from a level does not replay it. Browser edition
selection supplies audio activation where supported; otherwise playback starts with a canvas
interaction, as required by the browser.

Both frontend fade routines now match every DAC upload across all sixteen original palettes. Fade in
increments each RGB component by up to two units per pass; fade out decrements every nonzero
component by one. The final unchanged pass is retained. DOS executes these fades without a retrace
delay, so duration depends on its CPU. The browser presents their palette passes at its frontend
cadence; BIOS waits and movie timing remain independent.

Full menu changes fade the previous scene out and the new scene in; options and save sheets return
to the title without fading. Twenty-eight original scene-entry routes verify this policy. Animation
and input stay frozen through palette passes. Result and tribe-completion screens use the same
original fade routines before their BIOS wait or fresh-input prompt. All 288 original result routes
verify palette order as well as artwork, music and movies. Music starts after the result fade-in;
extra clicks during a fade cannot skip the following screen.

## Audio

The native readers decode all nine HMIMIDIR songs, 92 original GUS patch files (93 waveforms) and
the 40 indexed effects. The native backend streams the supplied Opus CD tracks and synthesizes HMI
cues with their per-song GUS patches. `audio.musicSource` in the edition configuration selects
`"gus"` (default) or `"cd"`. IDs above 100 force GUS in both modes. Music/effects gains are separate
0–1 values, initially 1. Browser playback unlocks on a user gesture, uses AudioWorklet with an HTTP
ScriptProcessor fallback, suspends while hidden and releases its context when leaving the game.

DOS uses the 120 Hz timer specified in each HMI header. By default, `audio.matchCdTempo` adjusts the
GUS sequencer clock for cues 2–9 using the corresponding CD tempos. Set it to `false` for DOS
timing. Forced GUS cues, sample pitch and sound effects are unaffected.

Event ordering, the simultaneous global loop jump and saved instrument/controller restoration match
72,690 original events across all nine songs. The original signed-delay quirk is retained: TUNE005's
35,306-tick gap is sign-extended into its unsigned timer, so its loop marker is not reached during
ordinary playback. This is distinct from the mathematical deltas retained by the data reader.

Native GUS voices retain sample key ranges, per-note pitch quantization, logarithmic velocity and
channel volume, six envelope phases, sustain/release tails and stereo panning. A 480-case original
driver reference checks sample eligibility and initial voice parameters; active cases also check
release parameters when gain is nonzero. The 32-voice configuration reserves voices 0 and 1 for the
digital stream; allocation prefers released notes before older held notes. GF1 ramp-rate, volume
conversion and panning use DOSBox Staging as a hardware reference. These checks do not prove
sample-for-sample equivalence with a physical card. The digital HMI mixer is checked independently.

The supplied TUNE009 configuration comments out percussion 76 and 77 and supplies neither patch. The
native bank does not invent replacement samples for those notes. All shipped samples have no
tremolo/vibrato metadata; the native renderer currently covers the articulation used by this bank.

Effects are unsigned eight-bit mono PCM. The digital initialization at resident `0000:d412` passes
16,000 Hz to the driver. Index lengths are rounded up to four bytes for storage offsets, while
playback uses the original length minus 100. All 40 audible spans fit within the supplied RAW file
without padding, despite the mismatch between the sum of index values and the file length. Effect
requests keep only the last valid ID per update; starting it replaces the previous PCM voice. Muting
effects suppresses new requests and lets the active sample finish. The GUS digital device E023h
selects the optimized TR8MX mixer 100Ah, rather than TR8M 1000h. Its original code generator and
emitted mixing routine preserve every unsigned byte at the game's submitted volume `3fffh` and
default master `7fffh`; unity native PCM gain reproduces that output. Twenty-one gain combinations
exercise all 256 input byte values. This verifies digital amplitude, not analog hardware levels.

The GUS executable also selects HMI music for cues that bypass CD playback. CD audio alone therefore
does not cover the original soundtrack; those cues use the supplied GUS patches.

Run `node scripts/convert-chronicles-cd-audio.mjs` to generate the eight CD music assets under
`assets/the-lemmings-chronicles/cd-audio/`. This requires FFmpeg with libopus and defaults to 192
kb/s stereo VBR; `--bitrate` changes the target in kb/s. The original WAVs are preserved. The
generated `.opus` files use Ogg containers, and `sources.json` records settings and hashes.

## Verification

The Chronicles tests compare PCX pixels and palettes with Pillow, movie samples with FFmpeg, 48
motion appends with the original DOS routine, 140 collision updates with its original field writer,
1,728 column probes, 33 falling decisions, 2,760 walking decisions, 222 landscape overlap decisions,
3,176 water decisions, 1,218,874 actor updates, 18,560 object animation ticks and 1,080 campaign
updates with the original routines. Further references cover 1,800 inventory queries, 3,456 pickup
decisions, 38,800 clock updates, 1,728 boundary checks, 12,288 blocker decisions and 2,000 deferred
blocker updates, plus 294 blocker clearance calls. The full native scene also loads, simulates and
renders all 97 shipped level records.

Coupled references add 69,120 original updates across 288 scenes: all four enemy kinds, both
facings, three tribes, approaching/following/crowded actors, walls, water and crumbling support.
Every actor, creature and secondary effect frame contributes to the trajectory digest; complete
collision grids and sound sequences are compared too. Capture interrupts select frame zero of the
old actor queue immediately, matching the original renderer. Thirty-two original main-loop
iterations independently verify clock/release before input, pause/inhibit changes, nuke and world
subsystem ordering. These controlled scenes do not claim exhaustive coverage of every possible
player action.

Chromium checks cover the real selector, original menus, active gameplay, CRT, pause, campaign
persistence, progress cards, switching to another engine, direct URLs, reload and Back/Forward at
both `/` and `/js-lemmings/`. Audio checks exercise GUS AudioWorklet output, CD Opus playback and
context cleanup. Browser checks establish integration; original raster and physics comparisons use
the independent offline references described above.

The optional offline reference generators are `reference-media.py`, `reference-motion.py`,
`reference-collision.py`, `reference-probes.py`, `reference-falling.py`, `reference-walking.py`,
`reference-controller.py`, `reference-objects.py`, `reference-landscape.py` and
`reference-campaign.py`, `reference-water.py` and `reference-water-controller.py` in the analysis
directory. Simulation references require Unicorn; the browser and normal JavaScript tests never
execute DOS instructions. The walking/controller compactors produce digest fixtures from the full
reference output, retaining selected complete snapshots for diagnostics.

Regenerate the coupled fixtures with `reference-coupled-world.py`, the subsystem-order fixture with
`reference-world-order.py`, and digital gain with `reference-hmi-effects.py`. The first retains
selected complete frames and SHA-256 digests of all frames and terrain; `CHRONICLES_DEBUG_CASE=<n>`
exports every frame of one case under `/tmp/` for diagnosis without replacing the normal fixture.
The audio analyzer's `--only hmi-mixer` target extracts the device-selected 100Ah mixer.

Inventory, pickup, clock, boundary and blocker references have corresponding `reference-*.py`
generators there. `compact-pickup-controller-reference.py` retains every actor frame in a digest and
selected snapshots for diagnostics. Pickup traces suppress specified raster/cache services while
preserving actor, inventory, collision, clock and secondary-animation allocation instructions; their
metadata lists those substitutions. They do not verify rendered pickup feedback.

Resource handling adapts [lem3edit](https://github.com/kieranmillar/lem3edit), by Carl Reinke and
Kieran Millar, under GPL-2.0-or-later; the JavaScript adaptation uses this project's
GPL-3.0-or-later license. Other format references include
[CompuPhase's FLIC documentation](https://www.compuphase.com/flic.htm) and the original Gravis
UltraSound toolkit's patch-format definitions. Original binaries and resource behavior remain the
primary reference.
