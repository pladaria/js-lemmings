# Holiday Lemmings 1994

The full DOS VGA release contains 64 sequential levels in four ratings of 16: Frost, Hail, Flurry
and Blitz. Frost and Hail are the new 1994 campaign; Flurry and Blitz are the complete 1993
campaign. The route is `/holiday-1994/`, assets belong to `assets/holiday-1994/` and progress uses
`js-lemmings.progress.holiday-1994`. The 1993 save is kept independent.

## Resources and data

LEVEL000.DAT through LEVEL003.DAT contain the new levels, starting with Chains of Command and ending
with Peak of Performance. LEVEL004.DAT through LEVEL007.DAT match the four 1993 level archives byte
for byte. The seven appended duplicate sections in the last archive are outside the original
64-level campaign bound and are ignored. Styles 1 and 2 provide crystal and snow graphics. No level
uses the special-graphic or SUPERLEMMING header flags.

The recovered image sets DS=07e7h. Its gameplay palette is at 263e, menu palette at 49b6, particle
colors/coordinates at 27fe/280e, cursors at 5b3c/5b9c, animation records at 49e6 and scroller at
4a54. The code seed at 4999 is `AJPLDHBBCD`, distinct from the 1993 seed. MAIN retains seven
sections and the classic font, ribbon and panel layout. The four rating signs use image table 7540;
the six menu signs use image table 75e2. Copyright records begin at DS:4f12.

## Results and campaign boundaries

Routine 3ade draws the original results summary at y=16/48/64. Completing Hail 16 selects level 32
and draws the special records at DS:51b4, promoting the 1993 bonus levels. The next access code
remains at y=224/240; the input-specific next/retry and menu prompts remain at y=288/304.
Continuation previews Flurry 1 and returning to the title retains that selection.

The branch tests the selected level index after either success or failure. Consequently, the same
interlude appears again when Flurry 1 fails, alongside the retry prompt and without a next-level
code. This original quirk is preserved. Success on Flurry 1 advances normally to Flurry 2.

Success on Blitz 16 instead draws the final records at DS:52e0 inside results and resets selection
to Frost 1. Continuing previews that level. The unused Mayhem congratulations screen is not shown.
Positioned record byte 2 controls glyph copying, not text color: zero uses the third glyph plane as
a mask; nonzero copies all three planes opaquely. The interlude uses the opaque mode. Spaces are
skipped in both modes, matching font routine 7406 and record routine 4174.

## Mechanics and audio

The checked state routines retain the classic rules and update-unit constants. Climber assignment
ORs the ability bit, preserving a shrug as in Xmas and Holiday 1993. The native engine shares skill
eligibility, builder warning/restart timing, steel/one-way checks, bomb countdowns and object
interactions. Browser improvements remain shared, including CRT presentation, audio volumes,
scrolling/dragging, release-rate repetition and fast forward.

ADLIB.DAT expands to 11,064 bytes identical to the supplied Oh No! driver/resource image. It
contains six songs with six voices each and 18 effects. The native profile therefore uses the
verified A0h instrument base, exact 88h volume command, shallow modulation and effect-instrument
boundary at channel 6. Routine 3b90 in this game's executable cycles only songs 1, 2 and 3. All six
songs decode correctly, but normal campaign play preserves that original three-song cycle.

The supplied PKLITE 1.15 header has an obscured identification string. The analysis validates the
version and XOR-unpacker prologue, recovers 101,689 bytes, preserves relocations and records this
header difference without modifying the source executable. The recovered entry is 003e:0008.

GREET.DAT is loaded by the VGA engine at 4518 and drawn at 4496 as a welcome before the main menu.
Its message explains the Frost/Hail and Flurry/Blitz split. The original text, row spacing, tiled
background and font are preserved inside the canvas. It appears once per session and continues on
any key or mouse button, touch or gamepad button. DOS loading/farewell console text and hardware
selection remain outside the browser presentation.

## Reproduction and verification

Run `analyze.py`, `analyze-ghidra.py`, `semanticize.py` and `analyze-resources.mjs` in
`disasm/holiday-1994/`, then `python3 scripts/extract-holiday-1994-tables.py`. The semantic exporter
accepts Ghidra's segmented `003e:0008` entry header and verifies reversible renaming of raw bodies.
Reviewed boundary, font and assignment routines have explicit evidence; structural hypotheses remain
marked medium confidence. Resource manifests record original hashes and decoded block sizes.

Tests simulate all 64 levels, verify both styles, four rating signs, code limits, independent saves,
all song/effect data, skill assignments, the Hail/Flurry interlude including its failure path, and
final completion/retry behavior. Browser checks cover AudioWorklet, gameplay, scrolling, campaign
boundaries, completion, history, reload and deployment under the GitHub Pages project prefix.
