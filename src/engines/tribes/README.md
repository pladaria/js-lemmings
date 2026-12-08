# Lemmings 2 engine

The `tribes` engine ports Lemmings 2: The Tribes to native JavaScript ES modules and a 320x200
Canvas2D display using original DOS VGA resources. It is independent of the classic engine.

Semantic actors, skills, terrain, collision objects and timers implement gameplay. Native scene
controllers provide the original menus, campaigns, practice, results, saves and endings. The intro
replays fixed artwork animation data captured offline. No DOS instructions or runtime GAL
interpreter are used. A native MED/PCM player uses the original Amiga music and effects for levels
and menus. The intro uses original DOS Sound Blaster PCM samples and synchronized animation cues.

`new TribesGame(canvas, options)` provides asynchronous `start()` and idempotent `destroy()`. The
engine owns its resources, listeners, frame loop and cancellation. The application owns the shared
display and CRT effect. Progress and preferences use game-specific localStorage keys; classic saves
are untouched.

See [the port notes](../../../doc/lemmings-2.md) for controls, source references, regeneration and
validation limits. Middle-button/two-finger panning and wheel scrolling are supported; other classic
usability additions remain deferred.
