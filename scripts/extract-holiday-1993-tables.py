"""Extract Holiday 1993 data tables; no machine instructions are translated or executed.

Addresses refer to disasm/holiday-1993/vgalemmi.bin, recovered from the VGA executable.
DS=07e5h and CS=003eh; CS-relative table references therefore need a 03e0h image bias.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IMAGE = (ROOT / "disasm/holiday-1993/vgalemmi.bin").read_bytes()
DATA = IMAGE[0x7e50:]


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
    # Routine 5ea7: 80 signed coordinate pairs per frame; color table at DS:27d8.
    frames = []
    for frame in range(51):
        particles = []
        for particle in range(80):
            offset = 0x27e8 + frame * 160 + particle * 2
            x, y = DATA[offset:offset + 2]
            if x == 0x80:
                continue
            particles.append([
                x if x < 128 else x - 256,
                y if y < 128 else y - 256,
                DATA[0x27d8 + ((80 - particle) & 15)],
            ])
        frames.append(particles)
    return frames


def cursor_shapes():
    shapes = {}
    for name, offset in [("crosshair", 0x5ae2), ("selected", 0x5b42)]:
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


message = DATA[0x4a2e:DATA.index(13, 0x4a2e)].split(b"\xff")
def greeting_records():
    # The VGA greeting reader increments rows on CR, skips other controls and stops at row 21.
    raw = (ROOT / "dos/holiday-1993/GREET.DAT").read_bytes()
    return [
        {"x": 0, "y": row * 16, "color": 0,
         "text": "".join(chr(value) for value in line if value >= 32)}
        for row, line in enumerate(raw.split(b"\r")[:21]) if any(value >= 32 for value in line)
    ]


tables = {
    "greeting": greeting_records(),
    "codeSeed": list(DATA[0x4973:0x497e]),
    # Routine 3b70 cycles three songs in order, independently of the 32 level indices.
    "musicOrder": [1, 2, 3],
    "specialMusic": [],
    "explosionFrames": explosion_frames(),
    "cursorShapes": cursor_shapes(),
    "menuPalette": [list(DATA[p:p + 3]) for p in range(0x4990, 0x49c0, 3)],
    "gamePalette": [list(DATA[p:p + 3]) for p in range(0x2618, 0x2630, 3)],
    # Routine 7560 draws four upper and two lower signs using this CS-relative table.
    "icons": words(0x75be, 6),
    "ratings": [offset + 0x10000 for offset in words(0x751c, 2)],
    "menuAnimations": [
        {
            "delay": int.from_bytes(DATA[p:p + 2], "little"),
            "period": int.from_bytes(DATA[p + 2:p + 4], "little"),
            "x": int.from_bytes(DATA[p + 4:p + 6], "little"),
            "y": int.from_bytes(DATA[p + 6:p + 8], "little"),
            "offset": 0x8000 + int.from_bytes(DATA[p + 8:p + 10], "little"),
        }
        for p in range(0x49c0, 0x4a2e, 11)
    ],
    "credits": records(0x4fe8),
    # Routine 3acd embeds completion in results after all 32 levels; unused Mayhem text is ignored.
    "congratulations": records(0x528a),
    "resultHeadings": [records(0x512f), records(0x5144)],
    # Routine 3b55 selects Mouse, Joystick or Keyboard records from CS-relative tables.
    "endingPrompts": [records(p) for p in words(0x39bd, 3)],
    "retryPrompts": [records(p) for p in words(0x39b7, 3)],
    "resultMenuPrompts": [records(p) for p in words(0x3c0d, 3)],
    "resultMessages": [records(p) for p in words(0x3c72, 9)],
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


(ROOT / "src/games/holiday-1993/tables.generated.mjs").write_text(
    "// Immutable Holiday 1993 VGA data. Regenerate with scripts/extract-holiday-1993-tables.py.\n"
    "export default " + render(tables) + ";\n"
)
