# Lemmings 2 engine

The `tribes` engine is reserved for Lemmings 2: The Tribes and is not implemented yet. Its catalog
entry stays disabled until it can load and run the original game.

It will provide the same browser-facing lifecycle as the classic engine:
`new Engine(canvas, options)`, asynchronous `start()`, and idempotent `destroy()`. The application
supplies the game definition, shared CRT effect, browser options and an `onError` callback. The
engine owns its game resources, input listeners, frame loop and audio playback. It must stop pending
work on destruction and must not destroy the shared CRT effect or display.

Use the shared `JsonStore` for game-specific progress, keeping the save format owned by this engine.
Do not route Lemmings 2 through the classic resource readers, skill states or campaign model.
