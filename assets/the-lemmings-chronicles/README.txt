Original The Lemmings Chronicles resources belong in this directory.

Copy the original DOS data files with lowercase names using:
    node scripts/extract-chronicles-assets.mjs
The extractor preserves dos/the-lemmings-chronicles and existing CD Opus assets. It excludes DOS
executables, native audio drivers and unused instrument banks. sources.json records copied-file
sizes and SHA-256 hashes. The native engine uses the original VGA resources, GUS patches and PCM effects.

Generate browser music assets from the extracted CD tracks with:
    node scripts/convert-chronicles-cd-audio.mjs
Requires FFmpeg with libopus. The default is 192 kb/s stereo VBR in Ogg Opus containers.
Use --bitrate 160, for example, to change the target bitrate in kb/s.
Opus encoding uses 48 kHz audio; FFmpeg resamples the 44.1 kHz CD source.
The original WAV files in dos/the-lemmings-chronicles/cd-audio are preserved unchanged.

Output files are cd-audio/track02.opus through track09.opus, keeping the original CD numbers.
cd-audio/sources.json records the encoder settings, source/output hashes and output sizes.
Tracks 2-4 are selected for Classic, 5-6 for Shadow, 7-8 for Egyptian and 9 for the frontend.
Some original cues use HMI/GUS music instead; these CD assets do not replace that audio path.

Generated music files are ignored by Git. Original game assets are not included in the repository.
The project's GPL license does not apply to the original game assets, which remain subject to
their respective owners' rights.
