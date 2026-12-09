# The Lemmings Chronicles: analysis reference

The DOS CD release is under `dos/the-lemmings-chronicles`. Offline disassembly and C exports are
under `disasm/the-lemmings-chronicles`; this edition does not have a JavaScript port yet.

`L3CDGUS.EXE` is the primary reference, with `L3CD.EXE` and `INSTALL.EXE` exported for comparison.
The recovery includes EXEPACK decompression, relocation tables and both executable overlays.
Separate Ghidra programs represent the resident image and each mutually exclusive overlay.

Start with the three `ghidra/l3cdgus*-pseudocode-semantic.c.txt` files. Raw pseudocode, assembly,
address/function indexes, reviewed names and evidence remain alongside them. Semantic naming is
partial; unknown functions and Ghidra limitations are explicitly retained.

See the local [analysis guide](../disasm/the-lemmings-chronicles/README.md),
[semantic notes](../disasm/the-lemmings-chronicles/semantic-notes.md) and
[audio findings](../disasm/the-lemmings-chronicles/audio-notes.md) for reproduction and limitations.
As with the other editions, original files and analysis artifacts are ignored by Git.

The supplied CD tracks are already browser-compatible, lossless 44.1 kHz stereo WAVs. The GUS
executable also selects HMI music with GUS patches, including cues that bypass CD playback. A future
audio implementation needs both paths and verification of the indexed effect format.

Run `node scripts/convert-chronicles-cd-audio.mjs` to generate the eight CD music assets under
`assets/the-lemmings-chronicles/cd-audio/`. This requires FFmpeg with libopus and defaults to 192
kb/s stereo VBR; `--bitrate` changes the target in kb/s. The original WAVs are preserved. The
generated `.opus` files use Ogg containers, and `sources.json` records settings and hashes.
