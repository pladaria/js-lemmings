# JS Lemmings

A native JavaScript port of the original DOS Lemmings game, built with modern ES modules and
rendered on a Canvas 2D.

The project uses the original VGA assets and includes the 120 levels, menus, eight skills,
destructible terrain, access codes and level progression. Progress and settings are saved locally in
the browser using `localStorage`.

The engine is being developed from the original game's disassembly, with the aim of preserving its
mechanics and timing. Full fidelity is still being verified. Sound effects and music currently use
silent stubs.

## Run locally

Use Node.js 20 or later. Place the original DOS VGA data files in `assets/`; these files are not
included in the repository.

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
| F3                 | Cycle audio settings; audio is currently silent.      |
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

Click a skill in the toolbar, then click a lemming to assign it. Move the cursor to either edge of
the playfield to scroll, or click the minimap to move the viewport. The mouse wheel also scrolls the
level: wheel up moves left, and wheel down moves right.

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

### Keyboard and joystick input

Choose the input mode through F4 in the main menu. In Keyboard mode, the arrow keys move the cursor
and Space assigns the selected skill. Skill selection and other actions use the shortcuts above.

In Joystick mode, the first two axes of the first connected browser gamepad move the cursor. Its
primary button acts as a left click, including on the toolbar and minimap. Joystick support
currently works only during gameplay; use the mouse or keyboard for menus. Secondary-button actions,
calibration and sensitivity settings are not implemented yet.
