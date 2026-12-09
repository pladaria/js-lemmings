#!/usr/bin/env python3
"""Extract original Tribes data only; never export executable instructions."""
import hashlib
import json
from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parents[1]
ANALYSIS = ROOT / "disasm/lemmings-2/modules"


def read_walking_art(code):
    """Recover literal pixel artwork from VGA:2074's 16 straight-line drawing routines.

    Only the original VGA pixel stores are accepted here. The output contains opaque-color
    bitmaps, with no executable instructions, dispatch table or runtime CPU representation.
    Their horizontal sub-byte alignment is removed so each bitmap has the same foot anchor.
    """
    starts = struct.unpack_from("<16H", code, 0x2074)
    poses = []
    for index, start in enumerate(starts):
        cursor = start
        address = plane = color = 0
        pixels = [0] * 60
        while code[cursor] != 0xc3:
            pair = code[cursor:cursor + 2]
            if pair in (b"\x83\xc7", b"\x83\xef", b"\x81\xc7", b"\x81\xef"):
                size = 1 if pair[0] == 0x83 else 2
                delta = int.from_bytes(code[cursor + 2:cursor + 2 + size], "little",
                                       signed=True)
                address += delta if pair[1] == 0xc7 else -delta
                cursor += 2 + size
            elif code[cursor] == 0x47:
                address += 1
                cursor += 1
            elif pair in (b"\x8a\xc3", b"\x8a\xc7", b"\x8a\xc1"):
                color = {0xc3: 2, 0xc7: 3, 0xc1: 1}[pair[1]]
                cursor += 2
            elif code[cursor] == 0xb8:
                selector = struct.unpack_from("<H", code, cursor + 1)[0]
                assert selector in (0x202, 0x402, 0x802) and code[cursor + 3] == 0xef
                plane = {0x202: 1, 0x402: 2, 0x802: 3}[selector]
                color = 2
                cursor += 4
            elif code[cursor] == 0xaa:
                x = (address % 96) * 4 + plane - (index & 7) + 1
                y = address // 96
                assert 0 <= x < 6 and 0 <= y < 10 and color in (1, 2, 3)
                assert pixels[y * 6 + x] == 0
                pixels[y * 6 + x] = color
                address += 1
                cursor += 1
            else:
                raise ValueError(f"Unknown literal walker artwork at VGA:{cursor:04x}")
        assert cursor + 1 == (starts[index + 1] if index < 15 else 0x29bb)
        poses.append(pixels)
    return poses


def read_explosion_art(code):
    """PROCESS:0b93/VGA:3b32, 52 frames of 80 signed coordinate pairs."""
    frames = []
    for frame in range(52):
        points = []
        color = 0
        for index in range(80):
            x, y = struct.unpack_from("<bb", code, 0x15c4 + frame * 160 + index * 2)
            if x == -128:
                continue
            points.append([x, y, color])
            color = (color + 1) & 15
        frames.append(points)
    return frames



def read_pixel_paths(code, at, count):
    """PROCESS:0d4d, VGA:38aa. Original pixel paths, expanded into relative coordinates."""
    directions = [(0, -1), (1, -1), (1, 0), (1, 1),
                  (0, 1), (-1, 1), (-1, 0), (-1, -1)]
    paths = []
    for pointer in struct.unpack_from(f"<{count}H", code, at):
        count, x, y = struct.unpack_from("<Bbb", code, pointer)
        points = [[x, y]]
        for step in range(count - 1):
            value = code[pointer + 3 + step // 2]
            direction = value >> 4 if step % 2 == 0 else value & 15
            dx, dy = directions[direction]
            x += dx
            y += dy
            points.append([x, y])
        paths.append(points)
    return paths


def main():
    code = (ANALYSIS / "l2.code.bin").read_bytes()
    vga = (ANALYSIS / "vga.data.bin").read_bytes()
    vga_code = (ANALYSIS / "vga.code.bin").read_bytes()
    process = (ANALYSIS / "process.code.bin").read_bytes()
    process_data = (ANALYSIS / "process.data.bin").read_bytes()
    gal_data = (ANALYSIS / "gal.data.bin").read_bytes()
    tribe_names = ["Classic", "Beach", "Cavelems", "Circus", "Egyptian", "Highland",
                   "Medieval", "Outdoor", "Polar", "Shadow", "Space", "Sports"]
    tribes = []
    for index, name in enumerate(tribe_names):
        pointer = struct.unpack_from("<H", code, 0x1a40 + index * 2)[0]
        filename = code[pointer:code.index(0, pointer)].decode("ascii").replace("\\", "/")
        tribes.append(dict(id=Path(filename).stem, name=name, style=filename))
    sizes = [dict(zip(("width", "height", "scrollFlags"),
                      struct.unpack_from("<3H", code, 0x1637 + index * 6)))
             for index in range(7)]
    skills = [code[0x30ab + index * 13:0x30ab + (index + 1) * 13].decode("ascii").rstrip()
              for index in range(52)]
    visuals = []
    for index in range(139):
        sprite, height, left, right, y, frame, direction_frames = struct.unpack_from(
            "<BBbbhBB", process, 0x7726 + index * 8)
        visuals.append(dict(sprite=sprite, height=height, left=left, right=right, y=y,
                            frame=frame, directionFrames=direction_frames))
    entrances = []
    for index in range(12):
        x, y = struct.unpack_from("<hh", process, 0x20b + index * 4)
        entrances.append(dict(x=x, y=y,
                              frames=struct.unpack_from("<H", process, 0x23b + index * 2)[0],
                              tune=struct.unpack_from("<H", process, 0x171 + index * 2)[0]))
    fill_actions = {0x35e4: "fall", 0x35ef: "left", 0x35ec: "turnLeft",
                    0x35f9: "right", 0x35f6: "turnRight", 0x3600: "settle"}
    fill_rules = [[fill_actions[handler] for handler in struct.unpack_from("<64H", code, at)]
                  for at in (0x3464, 0x34e4, 0x3564)]
    tables = dict(tribes=tribes, mapSizes=sizes, skillNames=skills,
                  fillRules=fill_rules,
                  panelCommandNames=[code[0x3077+i*13:0x3077+(i+1)*13].decode("ascii").rstrip()
                                     for i in range(4)],
                  fontWidths=list(gal_data[0x252e:0x252e+96]),
                  panelLayout=[dict(x=(dest % 96)*4, y=dest//96, source=source,
                                    width=(extent & 255)*4, height=extent >> 8,
                                    iconX=(icon % 96)*4, iconY=icon//96)
                               for dest, source, extent, icon in
                               (struct.unpack_from("<4H", vga_code, 0x3dff+i*8)
                                for i in range(12))],
                  polePaths=read_pixel_paths(process, 0xd4d, 53),
                  skiPaths=read_pixel_paths(process, 0x1504, 9),
                  chainWave=list(struct.unpack_from("<256b", process, 0x8bd8)),
                  chainRates=list(struct.unpack_from("<10b", process, 0x8cd8)),
                  chainVectors=[list(struct.unpack_from("<2h", process, 0x8ce2+i*4))
                                for i in range(128)],
                  chainRadius=list(process[0x90ec:0x90f6]),
                  chainHandOffsets=[list(struct.unpack_from("<2h", process, 0x76a6+i*4))
                                    for i in range(32)],
                  suctionOffsets=[list(struct.unpack_from("<2h", process, 0x3e5d+i*4))
                                  for i in range(45)],
                  grabberOffsets=[list(struct.unpack_from("<2h", process, 0x3f56+i*4))
                                  for i in range(58)],
                  roperPoses=list(struct.unpack_from("<16H", process, 0x4844)),
                  superFlightSteps=[list(struct.unpack_from("<2h", process, 0x46a6+i*4))
                                    for i in range(32)],
                  superLandingRise=list(struct.unpack_from("<12h", process, 0x4726)),
                  polePoses=[dict(zip(("frame", "x", "rise", "path"),
                                     struct.unpack_from("<4h", process, 0x49cd+i*8)))
                             for i in range(57)],
                  defaultPalette=list(vga[0x3217:0x3517]),
                  gameplayColors=list(vga_code[0x3593:0x35cf]),
                  stateVisuals=visuals, entrances=entrances,
                  selectionPriorities=list(process[0xbb40:0xbb40 + 139]),
                  randomSeed=struct.unpack_from("<H", process_data, 0x6e)[0],
                  walkingPoses=read_walking_art(vga_code),
                  explosionFrames=read_explosion_art(process),
                  gravityDelays=list(struct.unpack_from("<9H", process, 0xb733)),
                  jumpPoses=list(process[0x4f48:0x4f4e]),
                  runningJumpPoses=list(process[0x4f4f:0x4f58]),
                  hopPoses=list(process[0x54bd:0x54c3]),
                  sliderOffsets=list(struct.unpack_from("<12b", process, 0x71d7)),
                  swimExitOffsets=list(struct.unpack_from("<12b", process, 0x3c6e)),
                  stomperOffsets=list(struct.unpack_from("<8b", process, 0x65cf)),
                  skaterCycle=[dict(frame=process[0x54f4 + i * 2],
                                     steps=process[0x54f5 + i * 2]) for i in range(32)],
                  iceExcludedStates=[struct.unpack_from("<H", process, 0x7e2 + i)[0]
                                     for i in range(34)],
                  shimmyJumpPoses=list(process[0x73ed:0x73f4]),
                  runningShimmyJumpPoses=list(process[0x73f5:0x7400]),
                  sine=list(struct.unpack_from("<91H", process, 0x94fc)),
                  cosine=list(struct.unpack_from("<91H", process, 0x95b0)),
                  arcsine=list(process[0x9880:0x9981]),
                  fanStrengths=list(struct.unpack_from("<9I", code, 0x2abd)),
                  fanPump={name: list(code[at:at+38]) for name, at in
                           [("windingFrames", 0x29ff), ("unwindingFrames", 0x2a25),
                            ("releasePhases", 0x2a4b), ("resumePhases", 0x2a71),
                            ("strengthOffsets", 0x2a97)]},
                  balloonPoses=[dict(frame=struct.unpack_from("<H", process, 0x5257+i*4)[0],
                                      rise=struct.unpack_from("<H", process, 0x5259+i*4)[0])
                                for i in range(17)],
                  balloonProbes=[list(struct.unpack_from("<2h", process, 0x529b+i*4))
                                 for i in range(8)],
                  scooperSteps=[list(struct.unpack_from("<2h", process, 0x5380+i*4))
                                for i in range(20)],
                  diverPoses=list(process[0x6d9b:0x6daa]),
                  runningDiverPoses=list(process[0x6dab:0x6db7]),
                  magneticTurns=[list(process[0x62a0+i*4:0x62a4+i*4]) for i in range(16)],
                  magneticOffsets=[list(struct.unpack_from("<2h", process, 0x62f0+i*4))
                                   for i in range(8)],
                  magneticMovePhases=list(process[0x62e0:0x62f0]),
                  magneticFallFacing=list(process[0x6310:0x6320]),
                  projectileHeadingGrid=list(process[0xb77a:0xb7cb]),
                  projectileTips={name: [list(struct.unpack_from("<2h", process, at+i*4))
                                         for i in range(8)]
                                  for name, at in [("arrow", 0xb7cb), ("spear", 0xb80b),
                                                   ("explosive", 0xb86b), ("super", 0xb84b)]},
                  explosivePoses=list(struct.unpack_from("<32H", process, 0xb3bd)),
                  spearHandPoses=[list(struct.unpack_from("<2h", process, 0x413c+i*4))
                                  for i in range(13)],
                  throwerHandPoses=[list(struct.unpack_from("<2h", process, 0x439a+i*4))
                                    for i in range(13)],
                  projectileAimGain=list(process[0xb763:0xb77a]),
                  archerPoses=list(struct.unpack_from("<16H", process, 0x4de4)),
                  attractorRows=list(struct.unpack_from("<10H", process, 0x946)),
                  attractorTunes=list(struct.unpack_from("<11H", process, 0x7df0)),
                  clubMaskOffsets=[list(struct.unpack_from("<2b", process, 0x5b13+i*2))
                                   for i in range(7)],
                  clubHandOffsets=[list(struct.unpack_from("<2b", process, 0x5b21+i*2))
                                   for i in range(32)],
                  clubSteelProbes=[[list(struct.unpack_from("<2h", process, 0x5adb+i*8+j*4))
                                    for j in range(2)] for i in range(7)],
                  rollerPoseSpeed=list(struct.unpack_from("<9H", process, 0x5901)),
                  skiLean=list(process[0x6af9:0x6b3b]),
                  floaterCycle=[dict(frame=process[0x5ed6 + index * 2],
                                     fall=struct.unpack_from("<b", process,
                                                             0x5ed7 + index * 2)[0])
                                for index in range(16)],
                  stateSkillPermissions=[list(process[0xbbe0 + i * 8:0xbbe0 + (i + 1) * 8])
                                         for i in range(139)])
    output = ROOT / "src/games/lemmings-2/tables.generated.mjs"
    output.write_text("// Original data extracted by scripts/extract-lemmings-2-tables.py.\n"
                      "export default " + json.dumps(tables, indent=4) + ";\n")
    assets = ROOT / "assets/lemmings-2"
    assets.mkdir(parents=True, exist_ok=True)
    source = ROOT / "dos/lemmings-2"
    copied = 0
    for path in sorted(source.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(source)
        if (path.suffix.lower() not in (".dat", ".iff", ".gal", ".anm")
                and str(relative).lower() != "music/sblast.voc"):
            continue
        target = assets / str(relative).lower()
        target.parent.mkdir(parents=True, exist_ok=True)
        data = path.read_bytes()
        target.write_bytes(data)
        assert hashlib.sha256(target.read_bytes()).digest() == hashlib.sha256(data).digest()
        copied += 1
    print(f"Extracted 12 tribes, 7 map sizes, 52 skill labels and 139 permission masks")
    print(f"Copied and verified {copied} original resource files without changing DOS sources")


if __name__ == "__main__":
    main()
