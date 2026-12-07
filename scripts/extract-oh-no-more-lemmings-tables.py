"""Extract Oh No! More Lemmings data tables; no machine instructions are translated or executed.

Addresses refer to disasm/oh-no-more-lemmings/vgalemmi.bin, recovered from the VGA executable.
DS=0983h and CS=003eh; CS-relative table references therefore need a 03e0h image bias.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IMAGE = (ROOT / "disasm/oh-no-more-lemmings/vgalemmi.bin").read_bytes()
DATA = IMAGE[0x9830:]


def words(start, count):
    return [int.from_bytes(IMAGE[p:p + 2], "little") for p in range(start, start + count * 2, 2)]


def records(start):
    result = []
    while DATA[start]:
        x, y, color = DATA[start:start + 3]
        end = DATA.index(13, start + 3)
        result.append({
            "x": (x - 1) * 16,
            "y": y * 16,
            "color": color,
            "text": DATA[start + 3:end].decode("ascii"),
        })
        start = end + 1
    return result


def explosion_frames():
    # Particle blitter: 80 signed coordinate pairs per frame; color table at DS:27cb.
    frames = []
    for frame in range(51):
        particles = []
        for particle in range(80):
            offset = 0x27db + frame * 160 + particle * 2
            x, y = DATA[offset:offset + 2]
            if x == 0x80:
                continue
            particles.append([
                x if x < 128 else x - 256,
                y if y < 128 else y - 256,
                DATA[0x27cb + ((80 - particle) & 15)],
            ])
        frames.append(particles)
    return frames


def cursor_shapes():
    shapes = {}
    for name, offset in [("crosshair", 0x54a0), ("selected", 0x5500)]:
        rows = []
        for y in range(16):
            row = ""
            for x in range(16):
                byte, bit = y * 2 + x // 8, 128 >> (x % 8)
                color = int(bool(DATA[offset + byte] & bit))
                color |= 2 * int(bool(DATA[offset + 32 + byte] & bit))
                row += str(color) if DATA[offset + 64 + byte] & bit else ("+" if color & 2 else ".")
            rows.append(row)
        shapes[name] = rows
    return shapes


message = DATA[0x4a20:DATA.index(13, 0x4a20)].split(b"\xff")
tables = {
    "codeSeed": list(DATA[0x4966:0x4971]),
    # Routine 441e cycles six songs independently of the logical level index.
    "musicOrder": [1, 2, 3, 4, 5, 6],
    "levelOrder": list(DATA[0x56d2:0x5736]),
    "specialMusic": [],
    "explosionFrames": explosion_frames(),
    "cursorShapes": cursor_shapes(),
    "menuPalette": [list(DATA[p:p + 3]) for p in range(0x4982, 0x49b2, 3)],
    "gamePalette": [list(DATA[p:p + 3]) for p in range(0x260b, 0x2623, 3)],
    # Routine 7d57 draws four upper and two lower signs using this CS-relative table.
    "icons": words(0x7db5, 6),
    "ratings": [offset + 0x10000 for offset in words(0x7d11, 5)],
    "menuAnimations": [
        {
            "delay": int.from_bytes(DATA[p:p + 2], "little"),
            "period": int.from_bytes(DATA[p + 2:p + 4], "little"),
            "x": int.from_bytes(DATA[p + 4:p + 6], "little"),
            "y": int.from_bytes(DATA[p + 6:p + 8], "little"),
            "offset": 0x8000 + int.from_bytes(DATA[p + 8:p + 10], "little"),
        }
        for p in range(0x49b2, 0x4a20, 11)
    ],
    "credits": records(0x4b3a),
    # The final-level branch at 428d selects the edition-specific ending at DS:53be.
    "congratulations": records(0x53be),
    "endingPrompts": [records(p) for p in words(0x420f, 3)],
    "resultMessages": [records(p) for p in words(0x44ff, 9)],
    "scroller": [
        {"text": chunk.decode("ascii"), "pauseTicks": 100 if i < len(message) - 1 else 0}
        for i, chunk in enumerate(message)
    ],
}

# JSON string literals are split without changing message contents or adding line breaks.
def render(value):
    output = []
    for line in json.dumps(value, indent=4).splitlines():
        if len(line) <= 100:
            output.append(line)
            continue
        prefix, literal = line.split(": ", 1)
        comma = "," if literal.endswith(",") else ""
        text = json.loads(literal.rstrip(","))
        output.append(prefix + ":")
        indentation = " " * (len(prefix) - len(prefix.lstrip()) + 4)
        while text:
            length = min(72, len(text))
            while len(indentation + json.dumps(text[:length]) + " +") > 100:
                length -= 1
            chunk, text = text[:length], text[length:]
            output.append(indentation + json.dumps(chunk) + (" +" if text else comma))
    return "\n".join(output)


(ROOT / "src/games/oh-no-more-lemmings/tables.generated.mjs").write_text(
    "// Immutable Oh No! More Lemmings VGA data.\n"
    "// Regenerate with scripts/extract-oh-no-more-lemmings-tables.py.\n"
    "export default " + render(tables) + ";\n"
)
