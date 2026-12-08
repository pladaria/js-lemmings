# JS Lemmings

<div style="text-align: center;">
<img src="doc/level1.png" alt="Level 1 screenshot" />
</div>

A native JavaScript port of DOS Lemmings Games Series, using each game's original VGA assets and
audio data. Progress and settings are saved locally in the browser using `localStorage`.

Ported games so far:

- Lemmings (1991)
- Oh No! More Lemmings (1991)
- Xmas Lemmings 1991 (1991)
- Xmas Lemmings 1992 (1992)
- Holiday Lemmings 1993 (1993)
- Holiday Lemmings 1994 (1994)
- Lemmings 2: The Tribes (1993)

The engine is developed from the original game's disassembly, with the aim of preserving its
mechanics and timing. In the classic editions, music and sound effects use the original AdLib data,
sequenced and synthesized in JavaScript through an
[AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet). Lemmings 2 uses the
Amiga version's MED music and sampled effects for levels and menus, played in native JavaScript. Its
intro audio is deferred.

Try it at https://pladaria.github.io/js-lemmings/

## Improvements

The classic editions share these improvements over the original DOS releases:

- During gameplay, hold the right mouse button to fast-forward (~3X).
- Scroll the level using the middle mouse button or two fingers on a touchscreen.
- Scroll the level by dragging the minimap's viewport rectangle with the left mouse button.
- Scroll the level with the mouse wheel: wheel up moves left, and wheel down moves right.
- Scrolling at the screen edges is disabled by default (can be enabled setting `edgeScroll` to
  `true` in `LemmingsApp`).
- Hold the toolbar's minus or plus button to repeat release-rate changes after a short initial
  delay.
- Independent music and effects volumes, from `0` (muted) to `1` (full volume). By default, music is
  0.5 and effects 1.0 (can be changed in `LemmingsApp`).
- Optional **CRT effect**, also available in Lemmings 2.

## Run locally

Place the original DOS VGA data files in the matching game directory; Use lowercase filenames.

| Game                   | Asset directory               |
| ---------------------- | ----------------------------- |
| Lemmings               | `assets/lemmings/`            |
| Oh No! More Lemmings   | `assets/oh-no-more-lemmings/` |
| Xmas Lemmings 1991     | `assets/xmas-1991/`           |
| Xmas Lemmings 1992     | `assets/xmas-1992/`           |
| Holiday Lemmings 1993  | `assets/holiday-1993/`        |
| Holiday Lemmings 1994  | `assets/holiday-1994/`        |
| Lemmings 2: The Tribes | `assets/lemmings-2/`          |

From the repository root, start the local server (no npm dependencies required):

```sh
npm start
```

Open <http://localhost:8000/> in your browser. Stop the server with Ctrl+C.

The server listens on all network interfaces. From another device on the same network, open
`http://<your-computer-ip>:8000/`.

To use another port, run `PORT=8080 npm start` and open <http://localhost:8080/>.

## Publishing

To publish to GitHub Pages from your local checkout:

```sh
npm run publish
```

The command publishes the site and local assets to the `gh-pages` branch on `origin`. Assets remain
excluded from `main`.

After the first publish, open the repository's **Settings > Pages**, choose **Deploy from a
branch**, and select **gh-pages** with **/ (root)**. The site will be available at
<https://pladaria.github.io/js-lemmings/>.

## Controls

The controls below apply to the classic editions. See
[Lemmings 2 controls](doc/lemmings-2.md#controls) for The Tribes.

### Main menu

| Control            | Action                                                |
| ------------------ | ----------------------------------------------------- |
| F1, Space or Enter | Open the selected level's preview.                    |
| F2                 | Enter an access code.                                 |
| F3                 | Cycle audio: off, effects only, music and effects.    |
| F4                 | Choose Mouse (1), Joystick (2) or Keyboard (3) input. |
| Right arrow or +   | Select the next difficulty rating.                    |
| Left arrow or -    | Select the previous difficulty rating.                |
| Escape             | Return to the game selector.                          |

Menu buttons can also be clicked. In the access-code screen, type the ten-letter code and press
Enter to validate it. Press Enter again to return to the menu with that level selected. Backspace or
Delete removes the last letter; Escape returns to the menu.

### Level preview and results

In the preview, press Space or Enter, or click the left mouse button, to start. Escape or the right
mouse button returns to the menu.

On the results screen, Space or the left mouse button advances after success or retries after
failure. Enter, Escape or the right mouse button returns to the menu.

### Gameplay

Click a skill in the toolbar, then click a lemming to assign it. Click the minimap to move the
viewport, or scroll with the mouse wheel: wheel up moves left, and wheel down moves right.

| Control            | Action                                                           |
| ------------------ | ---------------------------------------------------------------- |
| F1 / F2            | Decrease / increase release rate.                                |
| F3                 | Select Climber.                                                  |
| F4                 | Select Floater.                                                  |
| F5                 | Select Bomber.                                                   |
| F6                 | Select Blocker.                                                  |
| F7                 | Select Builder.                                                  |
| F8                 | Select Basher.                                                   |
| F9                 | Select Miner.                                                    |
| F10                | Select Digger.                                                   |
| Z / X              | Select the previous / next skill.                                |
| Space              | Assign the selected skill to the lemming under the cursor.       |
| Right mouse held   | Run at 60 simulation updates per second until released.          |
| Shift              | Restrict selection to walkers while held.                        |
| Left / right arrow | Restrict selection to lemmings facing that direction while held. |
| F11 or P           | Pause or resume.                                                 |
| F12 twice quickly  | Nuke the level.                                                  |
| Escape             | End the level and show results.                                  |

The toolbar also provides release-rate, pause and nuke buttons. Double-click the nuke button to
activate it. Hold minus or plus to change the release rate repeatedly.

## License

Copyright (C) 2026 Pedro Ladaria.

Original code written for this port is free software under the GNU General Public License, version 3
or any later version (`GPL-3.0-or-later`). You may redistribute and modify it under those terms. It
is provided without any warranty; see [LICENSE](LICENSE) for the full text.

This license does not grant rights to the original Lemmings game, binaries, disassembly, graphics,
levels, music, sound effects or extracted game data, including the contents of
`src/games/*/tables.generated.mjs`. These materials remain subject to their respective owners'
rights; original game assets must be supplied separately.

Third-party materials retain their own rights and licenses. The Google Material settings icon is
distributed under [Apache 2.0](src/ui/icons/LICENSE.txt). The DOS arrow pattern comes from the
Microsoft manual cited below and is not relicensed by this project. Tools and projects consulted as
references are acknowledged below; their licenses are not replaced by this project's license.

## Credits and acknowledgements

- **DMA Design and Psygnosis** for the original Lemmings game.
- [Ghidra](https://github.com/NationalSecurityAgency/ghidra) for analysis of the original
  executable.
- [Nuked-OPL3](https://github.com/nukeykt/Nuked-OPL3) by Nuke.YKT and
  [nuked](https://github.com/konsumer/nuked) by konsumer for OPL implementation references and
  research.
- [Yamaha OPL2 reference](https://saxxonpike.github.io/TechDocs/oplref.html) and
  [Cosmodoc's AdLib documentation](https://cosmodoc.org/topics/adlib-functions/) for FM synthesis
  and register documentation.
- [VorticonCmdr's Lemmings AdLib format notes](https://github.com/VorticonCmdr/lemmings/blob/main/docs/SOUND_FORMAT_ADLIB.md)
  for additional resource format reference, checked against the original driver.
- [Serenity Shader](https://github.com/gingerbeardman/webgl-crt-shader) by Matt Sephton
  (@gingerbeardman), for the CRT fragment shader.
- [Google Material Icons](https://github.com/google/material-design-icons) for the settings SVG,
  distributed under the Apache 2.0 license (included alongside the icon).
