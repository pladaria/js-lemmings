import { bitmap } from "./bitmap.mjs";
/** The four VGA special landscapes contain four independently terminated strips. */
export function readSpecial(data) {
    const palette = Array.from({ length: 8 }, (_, i) =>
        Array.from(data.subarray(i * 3, i * 3 + 3), (v) => Math.round((v * 255) / 63)),
    );
    let cursor = 40;
    const strips = [];
    for (let strip = 0; strip < 4; strip++) {
        const output = [];
        while (cursor < data.length) {
            const count = data[cursor++];
            if (count === 128) break;
            if (count < 128) {
                for (let n = 0; n <= count; n++) output.push(data[cursor++]);
            } else {
                const v = data[cursor++];
                for (let n = 0; n < 257 - count; n++) output.push(v);
            }
            if (output.length > 14400) throw new Error("Special landscape strip overflow");
        }
        if (output.length !== 14400) throw new Error("Truncated special landscape strip");
        strips.push(bitmap(new Uint8Array(output), 960, 40, 3, 0, palette, null, true));
    }
    return { palette, strips };
}
