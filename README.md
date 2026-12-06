# JS Lemmings

A native JavaScript port of the original DOS Lemmings game, using the original VGA assets. Progress
and settings are saved locally in the browser using `localStorage`.

The engine is developed from the original game's disassembly, with the aim of preserving its
mechanics and timing. Music and sound effects use the original AdLib data, sequenced and synthesized
in JavaScript through an
[AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet).

Try it at https://pladaria.github.io/js-lemmings/

## Improvements

Improvements over the original DOS game include:

- Optional **CRT effect** in the display menu, based on Serenity. The effect includes the cursor and
  maps mouse/touch coordinates to the curved image. It is off by default and preferences are saved
  locally. Presentation uses WebGL while the engine still renders with Canvas 2D.
- The [Serenity preset](src/graphics/shaders/serenity-preset.mjs) uses the supplied scanline, color,
  RGB shift, vignette and curvature settings, with bloom and flicker disabled. Scanline count
  follows the image's vertical resolution: 200 during gameplay and 350 in menus. The CRT effect
  always uses smoothing with linear texture filtering.
- The gear button opens display options: optional 4:3 aspect ratio (on by default) and integer
  scaling (off by default). Integer scaling uses the largest whole horizontal scale that fits the
  window; smaller windows fall back to fitting the image. Preferences are saved locally.
- The display menu's Full screen option toggles browser fullscreen mode. The checkbox follows the
  browser's actual fullscreen state, including when leaving it with Escape.
- Horizontal scrolling with the mouse wheel: wheel up moves the level left, and wheel down moves it
  right.
- Drag the minimap's viewport rectangle with the left mouse button to scroll through the level.
- Scrolling at the screen edges is disabled by default (can be enabled setting `edgeScroll` to
  `true` in `LemmingsApp`).
- `LemmingsApp` accepts independent music and effects volumes, from `0` (muted) to `1` (full
  volume). By default, music is 0.5 and effects 1.0.

## Run locally

Place the original DOS VGA data files in `assets/`; these files are not included in the repository.

From the repository root, start the local server:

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

The command copies the site and local assets into a temporary directory, publishes them to the
`gh-pages` branch on `origin`, and removes the temporary directory. Assets remain excluded from
`main`, but are included in the published branch. A `.nojekyll` file disables Jekyll processing.

After the first publish, open the repository's **Settings > Pages**, choose **Deploy from a
branch**, and select **gh-pages** with **/ (root)**. The site will be available at
<https://pladaria.github.io/js-lemmings/>.

## Controls

### Main menu

| Control            | Action                                                |
| ------------------ | ----------------------------------------------------- |
| F1, Space or Enter | Open the selected level's preview.                    |
| F2                 | Enter an access code.                                 |
| F3                 | Cycle audio: off, effects only, music and effects.    |
| F4                 | Choose Mouse (1), Joystick (2) or Keyboard (3) input. |
| Right arrow or +   | Select the next difficulty rating.                    |
| Left arrow or -    | Select the previous difficulty rating.                |
| Escape             | Exit to the closing screen.                           |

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
| Shift              | Restrict selection to walkers while held.                        |
| Left / right arrow | Restrict selection to lemmings facing that direction while held. |
| F11 or P           | Pause or resume.                                                 |
| F12 twice quickly  | Nuke the level.                                                  |
| Escape             | End the level and show results.                                  |

The toolbar also provides release-rate, pause and nuke buttons. Double-click the nuke button to
activate it.

## License

Copyright (C) 2026 Pedro Ladaria.

Original code written for this port is free software under the GNU General Public License, version 3
or any later version (`GPL-3.0-or-later`). You may redistribute and modify it under those terms. It
is provided without any warranty; see [LICENSE](LICENSE) for the full text.

This license does not grant rights to the original Lemmings game, binaries, disassembly, graphics,
levels, music, sound effects or extracted game data, including the contents of
`src/assets/tables.generated.mjs`. These materials remain subject to their respective owners'
rights; original game assets must be supplied separately.

Third-party materials retain their own rights and licenses. The Google Material settings icon is
distributed under [Apache 2.0](src/ui/icons/LICENSE.txt). The DOS arrow pattern comes from the
Microsoft manual cited below and is not relicensed by this project. Tools and projects consulted as
references are acknowledged below; their licenses are not replaced by this project's license.

## Credits and acknowledgements

- **DMA Design and Psygnosis** for the original Lemmings game.
- [Serenity Shader](https://github.com/gingerbeardman/webgl-crt-shader) by Matt Sephton
  (@gingerbeardman), for the CRT fragment shader. Its original
  [MIT license](src/graphics/shaders/serenity.LICENSE.txt) is included alongside the shader.
- [Google Material Icons](https://github.com/google/material-design-icons) for the settings SVG,
  distributed under the Apache 2.0 license (included alongside the icon).
- [Ghidra](https://github.com/NationalSecurityAgency/ghidra) for analysis of the original
  executable.
- [Ralf Brown's VGA register reference](https://fd.lod.bz/rbil/ports/video/p03ce03cf.html) for the
  original cursor's mask and color compositing rules.
- [Microsoft Mouse Programmer's Reference (1991), p. 92, Figure 6-3](https://bitsavers.trailing-edge.com/pdf/microsoft/mouse/Microsoft_-_Microsoft_Mouse_Programmers_Reference_2nd_1991.pdf#page=103)
  for the exact default DOS graphics arrow bitmap and hotspot used outside gameplay.
- [Nuked-OPL3](https://github.com/nukeykt/Nuked-OPL3) by Nuke.YKT and
  [nuked](https://github.com/konsumer/nuked) by konsumer for OPL implementation references and
  research.
- [Yamaha OPL2 reference](https://saxxonpike.github.io/TechDocs/oplref.html) and
  [Cosmodoc's AdLib documentation](https://cosmodoc.org/topics/adlib-functions/) for FM synthesis
  and register documentation.
- [VorticonCmdr's Lemmings AdLib format notes](https://github.com/VorticonCmdr/lemmings/blob/main/docs/SOUND_FORMAT_ADLIB.md)
  for additional resource format reference, checked against the original driver.
