"""Extract immutable resource tables from the recovered VGA image.

This copies data only. It does not translate or execute machine instructions.
The browser consumes semantic tables and the original .dat resources.
"""
import pathlib,json
root=pathlib.Path(__file__).resolve().parents[1]
image=(root/'disasm/lemmings/vgalemmi.bin').read_bytes()
data=image[0x9a90:]
def words(start,end):return [int.from_bytes(image[i:i+2],'little') for i in range(start,end,2)]
def records(start):
    out=[]
    while data[start]:
        x,y,color=data[start:start+3];end=data.index(13,start+3)
        out.append({'x':(x-1)*16,'y':y*16,'color':color,'text':data[start+3:end].decode('ascii')})
        start=end+1
    return out

def explosion_frames():
    """Native [x offset, y offset, palette index] samples from the VGA particle data.

    Routine 0000:6e83 draws 80 signed coordinate pairs per frame. An x byte of
    0x80 disables a particle; colors follow the original descending particle ID.
    The lemming is removed at age 52, so only frames 1 through 51 are displayed.
    """
    colors = data[0x2778:0x2788]
    frames = []
    for frame in range(51):
        particles = []
        for particle in range(80):
            offset = 0x2788 + frame * 160 + particle * 2
            x, y = data[offset:offset + 2]
            if x == 0x80:
                continue
            x = x if x < 128 else x - 256
            y = y if y < 128 else y - 256
            particles.append([x, y, colors[(80 - particle) & 15]])
        frames.append(particles)
    return frames

def scroller_messages():
    """Keep the credit text and the 100-update pauses encoded by FF markers."""
    start = 0x49ce
    message = data[start:data.index(13, start)]
    chunks = message.split(b'\xff')
    return [
        {'text': chunk.decode('ascii'), 'pauseTicks': 100 if i < len(chunks) - 1 else 0}
        for i, chunk in enumerate(chunks)
    ]

def cursor_shapes():
    """Extract semantic 16x16 cursor pixels from the two color planes and coverage mask."""
    shapes = {}
    for name, offset in [('crosshair', 0x52bc), ('selected', 0x531c)]:
        rows = []
        for y in range(16):
            row = ''
            for x in range(16):
                byte = y * 2 + x // 8
                bit = 128 >> (x % 8)
                color = (1 if data[offset + byte] & bit else 0)
                color |= (2 if data[offset + 32 + byte] & bit else 0)
                if data[offset + 64 + byte] & bit:
                    row += str(color)
                else:
                    row += '+' if color & 2 else '.'
            rows.append(row)
        shapes[name] = rows
    return shapes

result={'levelOrder':list(data[0x54ee:0x5566]),'codeSeed':list(data[0x4913:0x491e]),
'musicOrder':list(image[0x4877:0x4888]),
'specialMusic':list(image[0x4888:0x488c]),
'explosionFrames':explosion_frames(),
'cursorShapes':cursor_shapes(),
'menuPalette':[list(data[0x4930+i*3:0x4933+i*3]) for i in range(16)],
'gamePalette':[list(data[0x25b8+i*3:0x25bb+i*3]) for i in range(8)],
'icons':words(0x4f8a,0x4f96),'ratings':[v+0x10000 for v in words(0x4ee7,0x4eef)],
'menuAnimations':[{'delay':int.from_bytes(data[p:p+2],'little'),'period':int.from_bytes(data[p+2:p+4],'little'),'x':int.from_bytes(data[p+4:p+6],'little'),'y':int.from_bytes(data[p+6:p+8],'little'),'offset':0x8000+int.from_bytes(data[p+8:p+10],'little')} for p in range(0x4960,0x4960+110,11)],
'credits':records(0x4ad9),'congratulations':records(0x51cb),
'resultMessages':[records(p) for p in words(0x4955,0x4967)],
'scroller':scroller_messages()}
# Wrap long string values without changing their text or introducing line breaks.
def render_tables(value):
    lines = json.dumps(value, indent=4, ensure_ascii=False).splitlines()
    output = []
    for line in lines:
        if len(line) <= 100:
            output.append(line)
            continue
        prefix, literal = line.split(': ', 1)
        comma = ',' if literal.endswith(',') else ''
        text = json.loads(literal.rstrip(','))
        output.append(prefix + ':')
        indentation = ' ' * (len(prefix) - len(prefix.lstrip()) + 4)
        while text:
            length = 1
            while length < len(text) and len(indentation + json.dumps(text[:length + 1], ensure_ascii=False) + ' +') <= 100:
                length += 1
            chunk, text = text[:length], text[length:]
            output.append(indentation + json.dumps(chunk, ensure_ascii=False) + (' +' if text else comma))
    return '\n'.join(output)

(root/'src/games/lemmings/tables.generated.mjs').write_text(
    '// Immutable VGA resource tables. Regenerate with scripts/extract-tables.py.\n'
    'export default ' + render_tables(result) + ';\n'
)
