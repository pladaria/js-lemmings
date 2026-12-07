# Supporting multiple games

The application selects and runs one game at a time. Lemmings, Oh No! More Lemmings, Xmas 1991/1992
and the full Holiday 1993/1994 releases are playable. Lemmings 2 has a catalog entry but remains
disabled until its original resources and behavior have been verified. Copying assets alone does not
enable a game.

## Ownership

| Location               | Responsibility                                                         |
| ---------------------- | ---------------------------------------------------------------------- |
| `src/app.mjs`          | Game switching, startup cancellation and application lifetime.         |
| `src/catalog.mjs`      | Lightweight game definitions; does not import large tables or engines. |
| `src/launcher/`        | HTML game selector.                                                    |
| `src/platform/`        | Display settings, fixed clock and JSON storage.                        |
| `src/graphics/`        | Drawing surface, palette fades and CRT presentation.                   |
| `src/audio/`           | OPL synthesis, independent of any edition's sound archive.             |
| `src/engines/classic/` | Classic simulation, input, menus, resources and audio sequencing.      |
| `src/games/<id>/`      | Edition metadata, resource layout and extracted data.                  |
| `src/engines/tribes/`  | Reserved for the separate Lemmings 2 implementation.                   |

Use the same game ID for source material: `assets/<id>/`, `dos/<id>/` and `disasm/<id>/`. Original
data remains ignored by Git, except for asset README files. Publishing copies the nested asset
directories, source modules and documentation, without publishing `dos/` or `disasm/`.

## Lifecycle

A catalog entry declares `id`, `title`, `year`, `engine`, `supported` and, when supported, an
asynchronous `load()` function. That function loads the edition's configuration on demand. The
application loads the engine separately through `src/engines/index.mjs`.

An engine implements `new Engine(canvas, options)`, asynchronous `start()` and idempotent
`destroy()`. Options include `definition`, the application-owned CRT `effect`, `onError` and
`onExit` callbacks, edge scrolling and audio volumes. Escape or the exit sign on a game's title
screen calls `onExit` to return to the edition selector. The engine owns its listeners, frame loop,
resource loads and audio playback. It must ignore late resource loads after destruction.

Returning to the selector destroys the engine, releases pointer captures and suspends the CRT
output. The shared display controls and effect survive, so browser settings and fullscreen remain in
place. Load failures are reported through the JavaScript console and return to the selector.
Unimplemented engines are not substituted with the classic engine.

## Game URLs

The selector lives at the deployment root. Each implemented game has a directory URL derived from
its catalog ID, such as `/lemmings/` or `/xmas-1991/`. Selector cards are real links, including
support for opening a game in a new tab. Normal clicks use browser history and the existing engine
lifecycle, so Back and Forward switch games without replacing the shared display. Exiting a title
pushes the selector URL.

`scripts/game-pages.mjs` renders an HTML entry for each supported edition from `index.html`. The
local server serves these entries directly; `publish` writes them as `<id>/index.html` in the
deployment. Static hosting therefore supports direct links and reloads without a catch-all rewrite
or a 404 redirect. The pages select their initial game through `data-game` on the body.

The entry module freezes the HTML base URL before changing history. Modules, icons, styles and
assets continue to resolve at the deployment root, including under the `/js-lemmings/` project path
on GitHub Pages. Adding another supported catalog entry automatically adds its HTML route.

## Classic editions

The classic engine receives an edition configuration explicitly; it imports no particular game's
configuration or extracted tables. Each supported edition's configuration supplies:

- The original asset URL, graphics style IDs and level archive naming.
- Difficulty names and level counts, including numbering across unequal groups.
- The level layout (paired headers or sequential sections), order and access-code seed.
- Menu palettes, offsets, credit messages, cursor patterns and explosion data.
- Music selection, sound-effect IDs and the verified AdLib bank layout.
- Verified mechanical differences and positioned result records, including campaign interludes.

Lemmings and Xmas share the verified MAIN bitmap layout and effect IDs in
`src/engines/classic/assets/layouts.mjs`. Each edition still loads its own resources and extracted
tables. Xmas supplies a sequential four-level campaign, two graphics styles and its three-song AdLib
bank. The sequencer accepts the bank's instrument-command encoding and channel limit; it does not
execute the embedded driver. See [the Xmas notes](xmas-1991.md) for the checked differences.

Oh No! supplies an ordered 100-level campaign, a larger menu font bank, six music voices and its own
completion screen flow. Its SUPERLEMMING flag selects a distinct simulation cadence without changing
the shared rules' update units. See [the Oh No! notes](oh-no-more-lemmings.md).

Holiday 1993 supplies two ratings and 32 sequential levels; Holiday 1994 supplies four ratings and
64 levels. Both use their original positioned result text. The 1994 Hail/Flurry boundary has a
specific interlude, while the final completion resets to level 1. Its AdLib resource uses the Oh No!
dialect, but the game cycles only three songs. See the [1993](holiday-1993.md) and
[1994](holiday-1994.md) notes. Xmas 1992 has its own four-level campaign and save; see
[its notes](xmas-1992.md).

`ClassicCampaign` owns level numbering, and `ProgressStore` validates against that campaign's
bounds. The simulation rules and classic screen geometry still reflect the verified original engine.
Any differences found in another edition must be checked against its binary and covered by focused
regression tests before it is enabled. Shared resource formats do not establish identical mechanics,
timing or audio drivers.

The native engine continues to express gameplay as lemming states, skills, terrain and objects.
Extracted tables contain data only; the engine does not execute DOS code.

## Persistence

Display options use `js-lemmings.settings`, migrating `lemmings.vga.display.v1` when necessary. All
games save progress under `js-lemmings.progress.<id>`. If `js-lemmings.progress.lemmings` is absent,
Lemmings reads its original `lemmings.vga.progress.v1` key and migrates a valid save to the new key.
An existing new key takes precedence. Subsequent writes use only the new key; the old save is left
untouched. Other editions never read the original Lemmings save.

`JsonStore` only handles storage and JSON. Each engine owns the schema and validation of its
progress, allowing Lemmings 2 to use a different model. Fullscreen is never restored automatically.

## Adding an edition

1. Place the original files in matching game directories; do not modify another edition's assets.
2. Add or complete `src/games/<id>/definition.mjs` and its lazily loaded configuration. Keep
   `supported: false` while the implementation is incomplete.
3. Extract the edition's own tables and resource layouts. Do not silently reuse the original
   Lemmings tables, palettes, access codes or AdLib offsets.
4. Verify menus, level order, codes, progression, palettes, audio and gameplay timing. Add tests for
   any actual format or rule differences and run `npm test` and `npm run format:check`.
5. Set `supported: true` and provide `load()` once the edition can run. Register a new engine loader
   only when the edition needs a separate engine.

`npm run extract-tables` regenerates the supported editions' `tables.generated.mjs` files from their
recovered images in `disasm/<id>/`. The extraction scripts copy data only.
