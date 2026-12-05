# JS Lemmings

A native JavaScript port of the original DOS Lemmings game, built with modern ES modules and
rendered on a Canvas 2D.

The project uses the original VGA assets and includes the 120 levels, menus, eight skills,
destructible terrain, access codes and level progression. Progress and settings are saved locally in
the browser using `localStorage`.

The engine is being developed from the original game's disassembly, with the aim of preserving its
mechanics and timing. Music and sound effects use the original AdLib data, sequenced and synthesized
in pure JavaScript through an AudioWorklet.

## Improvements

- Horizontal scrolling with the mouse wheel: wheel up moves the level left, and wheel down moves it
  right.
- Scrolling at the screen edges is disabled by default (can be enabled setting `edgeScroll` to
  `true` in `LemmingsApp`).

## Run locally

Use Node.js 20 or later. Place the original DOS VGA data files in `assets/`; these files are not
included in the repository.

This DOS release uses 16-color planar VGA graphics with programmable palettes. The port uses the
compatible VGA panel and font from `MAIN.DAT`; there is no separate 256-color asset set.

Audio starts after the first click or key press. Use a browser with Web Audio and AudioWorklet
support, served from localhost or HTTPS. The FM synthesizer implements the melodic OPL2 features
used by the game; its envelopes and output are an approximation of the hardware, not a bit-exact
YM3812 reproduction.

From the repository root, start the local server:

```sh
npm start
```

Open <http://localhost:8000/> in your browser. Stop the server with Ctrl+C.

To use another port, run `PORT=8080 npm start` and open <http://localhost:8080/>.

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

## Credits and acknowledgements

- **DMA Design and Psygnosis** for the original Lemmings game, and **Sound Images** for its DOS
  AdLib music driver and audio data.
- [Ghidra](https://github.com/NationalSecurityAgency/ghidra) for analysis of the original
  executable.
- [Nuked-OPL3](https://github.com/nukeykt/Nuked-OPL3) by Nuke.YKT and
  [nuked](https://github.com/konsumer/nuked) by konsumer for OPL implementation references and
  research.
- [Yamaha OPL2 reference](https://saxxonpike.github.io/TechDocs/oplref.html) and
  [Cosmodoc's AdLib documentation](https://cosmodoc.org/topics/adlib-functions/) for FM synthesis
  and register documentation.
- [VorticonCmdr's Lemmings AdLib format notes][adlib-format] for additional resource format
  reference, checked against the original driver.
- [MDN's AudioWorklet documentation](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet)
  for the browser audio API.
- [DOS Days' Lemmings screenshots](https://www.dosdays.co.uk/topics/Games/game_lemmings.php) for
  visual comparison with the DOS interface.
- [RGB Classic Games](https://classicdosgames.com/game/Lemmings.html) for documentation of the
  original EGA/VGA display modes and palette switching.

The sequencer and synthesizer are implemented in JavaScript for this project. No WebAssembly core or
DOS CPU emulation is used.

[adlib-format]: https://github.com/VorticonCmdr/lemmings/blob/main/docs/SOUND_FORMAT_ADLIB.md
