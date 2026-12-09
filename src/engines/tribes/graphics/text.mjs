/** BOBS256:107b. The frontend font keeps its original per-character advances and eleven rows. */
export class TribesTextGraphics {
    constructor(art, tables) {
        this.font = art.font;
        this.widths = tables.fontWidths;
        this.smallFont = art.smallFont;
    }

    width(text) {
        return [...text].reduce(
            (sum, character) => sum + (this.widths[character.charCodeAt(0) - 32] ?? 0),
            0,
        );
    }

    draw(surface, text, x, y, { align = "left", colorOffset = 0 } = {}) {
        for (const line of text.split(/\r\n|[\r\n]/)) {
            let left =
                x -
                (align === "center"
                    ? this.width(line) >> 1
                    : align === "right"
                      ? this.width(line)
                      : 0);
            for (const character of line) {
                const index = character.charCodeAt(0) - 32;
                if (index < 0 || !this.font[index]) continue;
                surface.draw(this.font[index], left, y, { transparent: true, colorOffset });
                left += this.widths[index];
            }
            y += 12;
        }
    }

    /** GAL:2196 wraps on word boundaries and advances twelve rows per printed line. */
    drawBox(surface, text, x, y, width, { align = "left", colorOffset = 0 } = {}) {
        const lines = [];
        for (const paragraph of text.split(/\r\n|[\r\n]/)) {
            const words = paragraph.split(" ");
            let line = words.shift();
            for (const word of words) {
                // Leading spaces are original layout data, including centered intro captions.
                const candidate = `${line} ${word}`;
                if (line && this.width(candidate) >= width) {
                    lines.push(line);
                    line = word;
                } else line = candidate;
            }
            lines.push(line);
        }
        for (const [index, line] of lines.entries()) {
            const remaining = width - this.width(line);
            // GAL:22ee subtracts the measured text width before halving, including odd widths.
            const left =
                x + (align === "center" ? remaining >> 1 : align === "right" ? remaining : 0);
            this.draw(surface, line, left, y + index * 12, { colorOffset });
        }
        return lines.length * 12;
    }

    drawSmall(surface, text, x, y, { transparent = false } = {}) {
        for (const character of text) {
            const image = this.smallFont[character.charCodeAt(0) - 32];
            if (image) surface.draw(image, x, y, { transparent });
            x += 8;
        }
    }
}
