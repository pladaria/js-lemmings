"""Extract Holiday 1994 data tables; no machine instructions are translated or executed.

Addresses refer to disasm/holiday-1994/vgalemmi.bin, recovered from the VGA executable.
DS=07e7h and CS=003eh; CS-relative table references therefore need a 03e0h image bias.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IMAGE = (ROOT / "disasm/holiday-1994/vgalemmi.bin").read_bytes()
DATA = IMAGE[0x7e70:]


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
    # Routine 5ecb: 80 signed coordinate pairs per frame; color table at DS:27fe.
    frames = []
    for frame in range(51):
        particles = []
        for particle in range(80):
            offset = 0x280e + frame * 160 + particle * 2
            x, y = DATA[offset:offset + 2]
            if x == 0x80:
                continue
            particles.append([
                x if x < 128 else x - 256,
                y if y < 128 else y - 256,
                DATA[0x27fe + ((80 - particle) & 15)],
            ])
        frames.append(particles)
    return frames


def cursor_shapes():
    shapes = {}
    for name, offset in [("crosshair", 0x5b3c), ("selected", 0x5b9c)]:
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


message = DATA[0x4a54:DATA.index(13, 0x4a54)].split(b"\xff")
def greeting_records():
    # The VGA greeting reader increments rows on CR, skips other controls and stops at row 21.
    raw = (ROOT / "dos/holiday-1994/GREET.DAT").read_bytes()
    return [
        {"x": 0, "y": row * 16, "color": 0,
         "text": "".join(chr(value) for value in line if value >= 32)}
        for row, line in enumerate(raw.split(b"\r")[:21]) if any(value >= 32 for value in line)
    ]


tables = {
    "greeting": greeting_records(),
    "codeSeed": list(DATA[0x4999:0x49a4]),
    # Routine 3b90 cycles three songs in order, independently of the 64 level indices.
    "musicOrder": [1, 2, 3],
    "specialMusic": [],
    "explosionFrames": explosion_frames(),
    "cursorShapes": cursor_shapes(),
    "menuPalette": [list(DATA[p:p + 3]) for p in range(0x49b6, 0x49e6, 3)],
    "gamePalette": [list(DATA[p:p + 3]) for p in range(0x263e, 0x2656, 3)],
    # Routine 7584 draws four upper and two lower signs using this CS-relative table.
    "icons": words(0x75e2, 6),
    "ratings": [offset + 0x10000 for offset in words(0x7540, 4)],
    "menuAnimations": [
        {
            "delay": int.from_bytes(DATA[p:p + 2], "little"),
            "period": int.from_bytes(DATA[p + 2:p + 4], "little"),
            "x": int.from_bytes(DATA[p + 4:p + 6], "little"),
            "y": int.from_bytes(DATA[p + 6:p + 8], "little"),
            "offset": 0x8000 + int.from_bytes(DATA[p + 8:p + 10], "little"),
        }
        for p in range(0x49e6, 0x4a54, 11)
    ],
    "credits": records(0x4f12),
    # Routine 3ade embeds completion in results after all 64 levels; unused Mayhem text is ignored.
    "congratulations": records(0x52e0),
    "bonusCompletion": records(0x51b4),
    "resultHeadings": [records(0x5059), records(0x506e)],
    # Routine 3b75 selects Mouse, Joystick or Keyboard records from CS-relative tables.
    "endingPrompts": [records(p) for p in words(0x39ce, 3)],
    "retryPrompts": [records(p) for p in words(0x39c8, 3)],
    "resultMenuPrompts": [records(p) for p in words(0x3c31, 3)],
    "resultMessages": [records(p) for p in words(0x3c96, 9)],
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


(ROOT / "src/games/holiday-1994/tables.generated.mjs").write_text(
    "// Immutable Holiday 1994 VGA data. Regenerate with scripts/extract-holiday-1994-tables.py.\n"
    "export default " + render(tables) + ";\n"
)
