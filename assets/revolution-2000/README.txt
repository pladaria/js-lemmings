Lemmings Revolution (Windows, 2000)

Run npm run extract-revolution with Node.js and unrar installed. The extractor reads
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
