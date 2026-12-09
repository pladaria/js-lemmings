Original DOS VGA resources for Lemmings 2: The Tribes belong in this directory.
Keep the original subdirectories and use lowercase filenames.
scripts/extract-lemmings-2-tables.py copies the matching data files from dos/lemmings-2.
This includes MUSIC/SBLAST.VOC, copied unchanged to music/sblast.voc for intro sound.
The browser reads its sample table and plays the original mono PCM at each recorded cue.
Executable RKO/EXE modules and native audio drivers are not used by the JavaScript engine.
For Amiga music and effects, run scripts/extract-lemmings-2-amiga-audio.py with the original
three ADF disks in amiga/lemmings-2. It creates audio/*.med and audio/*.8svx from the original
data and generates numeric audio tables; no Amiga executable is shipped to the browser.
Original assets are not included in the repository. The project's GPL license does not apply
to the original game assets, which remain subject to their respective owners' rights.
