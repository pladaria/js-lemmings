# Oh No! More Lemmings

The DOS VGA edition uses the shared native classic engine, with its own configuration and tables in
`src/games/oh-no-more-lemmings/` and original resources in `assets/oh-no-more-lemmings/`. The
recovered executable and semantic C are analysis inputs; the browser executes JavaScript rules.

## Campaign and resources

The campaign has five ratings of 20 levels: Tame, Crazy, Wild, Wicked and Havoc. Its order table is
at DS:56d2 in the recovered image, with one-based indices into DLVEL000.DAT through DLVEL012.DAT.
Routine 16ea subtracts one, divides by eight to choose the archive and selects a complete 2048-byte
section. It does not apply the original Lemmings paired-header scheme. Tame begins with archive
section 80, not section zero.

The four styles are rock, brick, bubble and snow (GROUND/VGAGR IDs 0 through 3). The port reads this
edition's sprites, terrain, objects, palettes, toolbar and menu data. MAIN has 13 sections; the
sprite stream is shared by the following resource groups. The compatible VGA panel is section six.

The fifth difficulty sign occupies space previously used by the menu font. The font starts at 15f8ch
in the combined menu buffer, so the buffer grows to 18400h bytes. The ribbon and crank positions
remain compatible with the existing decoder. The rating table is at image offset 7d11h. The code
seed at DS:4966 is `AHPTDHBBAD`; code validation is bounded to 100 logical levels.

## SUPERLEMMING

Wicked 2, titled `Inroducing SUPERLEMMING` in the supplied files, sets the final level-header word
to FFFFh. It is the only level in this campaign with that flag. Loader 16ea copies the low byte to
DS:002a. Pacing routine 14b9 bypasses its normal timer wait when the flag is FFh; page presentation
at 7e88 remains synchronized to VGA vertical retrace.

The native port runs this mode at 70 updates per second, independently of browser refresh rate. It
retains the 17-update displayed-second countdown and ordinary skill/animation timing in update
units. Pause still freezes simulation. Holding fast forward never slows a SUPERLEMMING level down to
the enhancement's ordinary 60-update rate. Music and effects retain their independent sample clock.

## Ending

After Havoc 20 succeeds, the original code branches from 438c to 428d and displays the ending
directly. The port follows that screen flow, using the records at DS:53be, including the message
about the Lemmings saga continuing later. The continuation prompt comes from the original
mouse/joystick/keyboard record table at image offset 420fh. Continuing returns to the title, and the
saved campaign selection wraps to the first level while retaining completion records.

## AdLib

ADLIB.DAT expands to 11,064 bytes and contains six songs, each with six music channels. The native
sequencer supports this bank's A0h instrument-command base, exact 88h volume command and shallow
AM/vibrato setting (BDh = 0). Other supported editions retain their own dialect and modulation.

| Table                 | Offset        |
| --------------------- | ------------- |
| Music data base       | 0a7ch         |
| Song pointers         | 0a7ah         |
| Effect instruments    | 29a4h         |
| Effect pointers       | 2aa4h         |
| Volume levels         | 07b5h         |
| Pitch frequencies     | 0835h         |
| Pitch octaves / notes | 09b5h / 0a15h |

The effect allocator searches channels 8 through 5, so with six music voices playing it has three
available effect voices and queues another request until one becomes free. Independent volume gains
follow each channel's music/effect role, including the fifth and sixth music voices. The driver's
instrument-bank boundary is channel 6: if channel 5 becomes an effect voice, it still uses the
retained music instrument table. This bank selection is preserved separately from mixing.

## Integration and verification

The game uses `/oh-no-more-lemmings/` and stores progress in
`js-lemmings.progress.oh-no-more-lemmings`. It does not read another edition's progress. The shared
engine retains wheel/middle-button/two-finger scrolling, minimap dragging, release-rate repetition,
optional edge scrolling, fast forward, volume settings and CRT presentation.

Tests cover all 100 levels, four styles, five rating signs, code bounds, SUPERLEMMING scheduling,
six looping songs, 18 effects, volume mixing, completion and persistence. Browser checks cover
direct loading, gameplay, AudioWorklet, controls, ending, reload, history and the Pages project
prefix.

Regenerate tables with `python3 scripts/extract-oh-no-more-lemmings-tables.py` or use
`npm run extract-tables` for all supported editions. Analysis and regeneration commands are recorded
under `disasm/oh-no-more-lemmings/`.
