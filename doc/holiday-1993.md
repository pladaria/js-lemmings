# Holiday Lemmings 1993

This port targets the supplied full DOS VGA release, not its four-level demonstration. Its 32 levels
form two groups of 16: Flurry and Blitz. The configuration, tables and original resources belong to
`holiday-1993`; the route is `/holiday-1993/` and progress uses `js-lemmings.progress.holiday-1993`.
No demo assets or tables are used as fallback.

## Campaign and presentation

Loader 0e29 selects successive 2048-byte sections from LEVEL000.DAT through LEVEL003.DAT. There is
no order permutation or paired-header scheme. The final archive contains seven appended duplicate
sections; the original campaign bound is 32 and the port ignores these extras. Flurry starts with
Climbing to the Top!, Blitz with Oogilemming!, and Blitz 16 is The Next Lemeration. The graphics
styles are snow (2) and crystal (1).

The engine sets DS=07e5h. Data offsets are gameplay palette 2618, menu palette 4990, seed 4973
(`AJHLDHBBAD`), menu animation records 49c0, scroller 4a2e, copyright records 4fe8, particle colors
27d8 and particle positions 27e8. Cursors are at 5ae2/5b42. MAIN has seven sections and retains the
classic font, panel and ribbon layout. The menu's two rating bitmaps are selected through the
CS-relative table at image 751c; its six menu signs use image 75be. All are decoded from this
edition's own MAIN.

Result routine 3acd increments the level and tests against 32. Final success keeps the rescued and
needed summary, draws the original completion/promotional records at DS:528a and resets selection to
the start. The next-level prompt comes from image 39bd, with menu prompts at image 3c0d. Continuing
opens Flurry 1's preview; returning to the menu keeps that selection. Failure at Blitz 16 offers a
retry. The unused Mayhem congratulations records are not shown.

Shared skills and update-unit constants match the checked classic implementation. Climber assignment
at 26a2 uses OR, preserving the shrug, unlike the original Lemmings MOV behavior. The state
eligibility checks, builder warning phases, steel/one-way assignment checks and bomb countdown match
the shared rules. The visual and usability improvements remain shared.

## Audio and DOS packaging

ADLIB.DAT is identical to the supplied Xmas banks: 5,494 decoded bytes, three songs with five, five
and three voices, and 18 effects. Native sequencing uses the A0h instrument base and the verified
Xmas offsets. Routine 3b70 cycles the three songs after success; its legacy special-graphic override
is unused by this campaign. No DOS driver executes in the browser.

The executable uses PKLITE 1.15 with a backwards chained XOR on its unpacker. Analysis recovers
101,561 game-image bytes, the 003e:0008 entry and relocation records without executing the program.
The supplied file has 1,531 additional bytes after the compressed trailer; these are preserved as
`vgalemmi.packed-tail.bin` and hashed separately. They do not form VGA game resources.

GREET.DAT is loaded by the VGA engine at 44f4 and drawn at 4472 before the main menu. The native
port preserves this welcome on the original tiled background and font, with CR-separated rows at
16-pixel intervals and a 21-row bound. It appears once per session and accepts any key or mouse
button, touch, or a gamepad button. Returning from gameplay does not repeat it. DOS hardware setup
remains outside the browser presentation.

## Reproduction and checks

Run the edition's `analyze.py`, `analyze-ghidra.py`, `semanticize.py` and `analyze-resources.mjs`
under `disasm/holiday-1993/`. The prior demo analysis is kept separately under `demo-analysis/`; its
hashes and semantic map must not be used with the full image. Reviewed functions have explicit
evidence; structural reading hypotheses retain medium confidence. Semantic export verifies that
renaming can be reversed to the original Ghidra bodies.

Regenerate JS data with `python3 scripts/extract-holiday-1993-tables.py`. Tests load and simulate
all 32 levels, check both styles and rating signs, all code bounds, skill eligibility, all music and
effects, final failure/retry/completion, independent saves and the shared scrolling/fast-forward
controls. Browser verification covers the title, gameplay, AudioWorklet, completion, history and
reload at both the root URL and the GitHub Pages project prefix.
