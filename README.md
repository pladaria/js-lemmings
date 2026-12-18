# JS Lemmings

<div style="text-align: center;">
<img src="doc/level1.png" alt="Level 1 screenshot" />
</div>

Native JavaScript ports of the Lemmings Games Series, using the original graphics and audio assets.
Progress and settings are saved locally in the browser using `localStorage`.

Ported games so far:

- Lemmings (1991, DOS)
- Oh No! More Lemmings (1991, DOS)
- Xmas Lemmings 1991 (1991, DOS)
- Xmas Lemmings 1992 (1992, DOS)
- Holiday Lemmings 1993 (1993, DOS)
- Holiday Lemmings 1994 (1994, DOS)
- Lemmings 2: The Tribes (1993, DOS) - using
  [Commodore Amiga](https://en.wikipedia.org/wiki/Amiga_Original_Chip_Set#Paula) music and effects
- The Lemmings Chronicles (1994, DOS) - using
  [Gravis UltraSound synthesis](doc/gravis-ultrasound.md)
- [Lemmings Revolution](https://pladaria.github.io/js-lemmings/revolution/) (2000, Windows)

The engine is developed from the original game's disassembly, with the aim of preserving its
mechanics and timing.

👉 Try it at https://pladaria.github.io/js-lemmings/

## Enhancements to the original games

**All games**

- Improved mouse, trackpad and touchscreen controls.
- Hold the right mouse button during gameplay to fast-forward.
- Optional CRT effect for all 2D games.

**Lemmings 2: The Tribes**

- Original [Commodore Amiga](https://en.wikipedia.org/wiki/Amiga_500) music and sound effects for
  gameplay and menus, reproducing the
  [Paula](https://en.wikipedia.org/wiki/Amiga_Original_Chip_Set#Paula) chip's sampled stereo sound.

**The Lemmings Chronicles**

- With **Use Tool** selected, drag from a lemming and release to build or dig in that direction. The
  original two-click controls still work.
- Gravis UltraSound music in the main menu and levels now matches the tempo of the original CD
  soundtrack.

**Lemmings Revolution**

- Switch between the original 4:3 aspect ratio and 16:9 widescreen in the gear menu.
- High-resolution rendering for both the 3D world and the user interface.
- Revised translations for menus, tutorials and in-game messages in all five languages.
- Enhanced graphics which include a more detailed level selection map, a sharper menu logo, clearer
  text and HUD icons, and opening credits rendered in real time.

## Run locally

Follow the `README.txt` in each asset directory

| Game                    | Asset directory                   |
| ----------------------- | --------------------------------- |
| Lemmings                | `assets/lemmings/`                |
| Oh No! More Lemmings    | `assets/oh-no-more-lemmings/`     |
| Xmas Lemmings 1991      | `assets/xmas-1991/`               |
| Xmas Lemmings 1992      | `assets/xmas-1992/`               |
| Holiday Lemmings 1993   | `assets/holiday-1993/`            |
| Holiday Lemmings 1994   | `assets/holiday-1994/`            |
| Lemmings 2: The Tribes  | `assets/lemmings-2/`              |
| The Lemmings Chronicles | `assets/the-lemmings-chronicles/` |
| Lemmings Revolution     | `assets/revolution/`              |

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

## Controls

Gameplay keys are listed below. See [Lemmings 2 controls](doc/lemmings-2.md#controls) for more
details.

### Gameplay

**Classic editions**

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
| Right mouse held   | Fast-forward.                                                    |
| Shift              | Restrict selection to walkers while held.                        |
| Left / right arrow | Restrict selection to lemmings facing that direction while held. |
| F11 or P           | Pause or resume.                                                 |
| F12 twice quickly  | Nuke the level.                                                  |
| Escape             | End the level and show results.                                  |

The toolbar also provides release-rate, pause and nuke buttons. Double-click the nuke button to
activate it. Hold minus or plus to change the release rate repeatedly.

**Lemmings 2: The Tribes**

Click a skill, then a lemming to assign it. Some skills require another click to aim or fire. While
paused, you can scroll freely. Clicking the playfield has no effect.

| Key              | Action                                      |
| ---------------- | ------------------------------------------- |
| F1–F8            | Select a skill slot in the toolbar.         |
| Z / X            | Select the previous / next available skill. |
| Space            | Select or leave the fan.                    |
| P                | Pause or resume.                            |
| Enter            | Toggle fast-forward.                        |
| Right mouse held | Fast-forward.                               |
| S                | Toggle vertical mouse-edge scrolling.       |
| Arrow keys       | Scroll the level.                           |
| Escape           | Restart the current level.                  |

With the fan selected, hold the left mouse button to wind it. Double-click the toolbar's nuke button
to end the level early.

**The Lemmings Chronicles**

Click an action, then a lemming. Tool use may require another click to choose a direction.

| Key              | Action                             |
| ---------------- | ---------------------------------- |
| F1–F5            | Select an action in the toolbar.   |
| Z / X            | Select the previous / next action. |
| P / backquote    | Pause or resume.                   |
| Enter            | Toggle fast-forward.               |
| Right mouse held | Fast-forward.                      |
| R                | Replay the current attempt.        |
| M / S            | Toggle music / sound effects.      |
| Escape           | End the level.                     |

The toolbar also provides pause, fast-forward and nuke controls. Escape at the title returns to the
game selector. See [Chronicles](doc/the-lemmings-chronicles.md) for audio configuration and
technical details.

**Lemmings Revolution**

Select a skill in the toolbar, then click or tap a lemming to assign it. Double-click **Nuke!** to
end the level early.

Drag horizontally on empty space to rotate the cylinder. When zoomed in, drag vertically to pan up
or down. Use the mouse wheel or pinch on a trackpad or touchscreen to zoom.

| Control            | Action                                                    |
| ------------------ | --------------------------------------------------------- |
| A / Up arrow       | Select the previous available skill.                      |
| Z / Down arrow     | Select the next available skill.                          |
| Left / right arrow | Hold to select only lemmings facing left / right.         |
| Enter              | Assign a skill or activate the button under the cursor.   |
| Right mouse held   | Fast-forward.                                             |
| Numpad 4 / 6       | Rotate the cylinder. Hold Left Shift to rotate faster.    |
| Backspace          | Rotate the cylinder 180°.                                 |
| Space / Ctrl       | Toggle zoom.                                              |
| Home               | Reset the camera.                                         |
| P                  | Pause or resume, except in LEMTRIS.                       |
| O                  | Open the pause menu while paused.                         |
| Escape             | Open or close the pause menu, or resume if paused with P. |

Hover over an entrance to see the **E** cursor and its release rate. Left-click to decrease the rate
or Shift-click to increase it. Hold the button to keep adjusting the rate within the limits set for
that entrance.

## License

Copyright (C) 2026 Pedro Ladaria.

Original code written for this port is free software under the GNU General Public License, version 3
or any later version (`GPL-3.0-or-later`). You may redistribute and modify it under those terms. It
is provided without any warranty; see [LICENSE](LICENSE) for the full text.

This license does not grant rights to the original Lemmings game, binaries, disassembly, graphics,
levels, music, sound effects or extracted game data, including the contents of
`src/games/*/tables.generated.mjs`. These materials remain subject to their respective owners'
rights; original game assets must be supplied separately.

Third-party materials retain their own rights and licenses. The Google Material icons are
distributed under [Apache 2.0](src/ui/icons/LICENSE.txt). Tools and projects consulted as references
are acknowledged below; their licenses are not replaced by this project's license.

## Credits and acknowledgements

- **DMA Design and Psygnosis** for the original Lemmings games.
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
- [lem3edit](https://github.com/kieranmillar/lem3edit) by Carl Reinke and Kieran Millar, for
  resource-format code adapted for The Lemmings Chronicles readers.
- [DOSBox Staging](https://github.com/dosbox-staging/dosbox-staging/blob/main/src/hardware/audio/gus.cpp)
  for GF1 envelope-rate, logarithmic-volume and stereo-panning references used by the native GUS
  synthesizer (GPL-2.0-or-later).
