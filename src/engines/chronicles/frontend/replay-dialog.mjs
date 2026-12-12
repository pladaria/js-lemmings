export const ReplayDialog = Object.freeze({ UNAVAILABLE: "unavailable", OVERWRITE: "overwrite" });

const messages = Object.freeze({
    [ReplayDialog.UNAVAILABLE]: [
        ["You must LOAD or", 63],
        ["SAVE a game", 78],
        ["and play a level", 93],
        ["for this tribe,", 108],
        ["before you can", 123],
        ["save a replay", 138],
        ["Hit a Key", 155],
    ],
    [ReplayDialog.OVERWRITE]: [
        ["There is already", 65],
        ["a replay saved", 80],
        ["for this level.", 95],
        ["Do you want to", 110],
        ["replace it ?", 125],
        ["Press Y or N", 155],
    ],
});

/** Original overlay 1:7420 replay dialogs retain their box, FGF text and keyboard policy. */
export class ChroniclesReplayDialog {
    constructor(kind, tribe, art, text, onClose) {
        if (!messages[kind]) throw new RangeError("Invalid Chronicles replay dialog");
        Object.assign(this, { kind, tribe, art, text, onClose });
        this.closed = false;
    }

    key({ key, code }) {
        if (this.closed) return;
        if (["Shift", "Control", "Alt", "Meta", "CapsLock", "NumLock", "ScrollLock"].includes(key))
            return;
        if (this.kind === ReplayDialog.UNAVAILABLE) return this.close(false);
        const letter = key?.length === 1 ? key.toLowerCase() : code?.slice(3).toLowerCase();
        if (letter === "y") this.close(true);
        else if (letter === "n") this.close(false);
    }

    close(accepted) {
        this.closed = true;
        this.onClose?.(accepted);
    }

    render(background) {
        const frame = { ...background, pixels: background.pixels.slice() };
        const pressed =
            this.tribe === 1 ? [19, 273, 27, 34, 11] : [this.tribe === 2 ? 21 : 23, 275, 30, 28, 9];
        this.art.draw(frame, ["cont", ...pressed]);
        for (let y = 41; y <= 179; y++)
            frame.pixels.fill(1, y * frame.width + 101, y * frame.width + 220);
        for (let y = 42; y <= 178; y++)
            for (let x = 102; x <= 218; x++)
                if (y === 42 || y === 178 || x === 102 || x === 218)
                    frame.pixels[y * frame.width + x] = 255;
        for (const [message, y] of messages[this.kind])
            this.text.draw(frame, message, 160, y, { alignX: 0, alignY: 0, color: 255 });
        return frame;
    }
}
