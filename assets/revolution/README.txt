Lemmings Revolution (Windows, 2000)

Run npm run extract-revolution with Node.js, unrar and FFmpeg (libopus, libx264 and AAC). It reads
win/revolution-2000/LEMMINGS.BOX and the patch.box inside Lemmings Revolution Patch/lempatch.exe.
Patched files override CD resources. The installer is never executed.

levelmap.dat contains the original campaign index. Each level bundle contains one LVL followed by
its 24 OUT and 24 INN high-resolution tiles in row order, each prefixed by its 32-bit little-endian
byte length. The browser decodes the game's own bitmap compression after decompressing the bundle.

lemmings.gz contains the release interval table, high-resolution animation records, the small
countdown font, 24 indexed sprite sheets and model textures. lemmings-water.gz and lemmings-acid.gz
contain equivalent data for their respective species, with 26 sheets and their own entrance and exit.
rats.gz contains the enemy animations and 25 indexed sprite sheets.
impact.gz contains BITS.SPR and the original $LEMBITS0.BMP sheet for falls, traps and explosions.
scenery.gz contains shared textures and alpha maps for the four backgrounds, fish and fluid glows,
plus the fire, bubbles and smoke animations. Each LVL contains its scenery meshes and fish schools.

interface.gz contains menu and HUD bitmaps, sprites and the original
level selection mask. The extractor reads the campaign graph, glyph metrics, map markers and
skill poses from the patched executable as data.

Edit menus, messages and level titles in src/games/revolution/locales/<language>.json.
These files were extracted from the original LANGUAGE/*.LTX tables. The extractor leaves your
translations intact. Reload the page to see changes. Use \n for an explicit line break.
To add a language, copy an existing JSON file, edit languageName and the translations, and
append its language code to the locales list in configuration.mjs.

music/ and sounds/ contain the 13 tracks and 60 effects encoded as Ogg Opus. The menu uses
lemming01.opus. Levels loop a random track from lemming02.opus through lemming13.opus.
The extractor converts CREDITS.AVI, FRONTEND.AVI, COMPLETE.AVI, FAILED.AVI and CONGRATS.AVI
to H.264 MP4 with AAC audio where present. Original graphics use credits.mp4 and the interface
bitmaps. Enhanced graphics use src/engines/revolution/assets/ and src/games/revolution/credits.json
for the opening sequence, menu logo, font and status icons.
