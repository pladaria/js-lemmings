/** Original PC keyboard scan codes occur only at the input/REP resource boundary. */
export const ChroniclesKey = Object.freeze({
    ESCAPE: 1,
    TAB: 15,
    REPLAY: 19,
    PAUSE: 25,
    FAST_FORWARD: 28,
    EFFECTS: 31,
    BACKQUOTE: 41,
    SHIFT: 42,
    PREVIOUS_ACTION: 44,
    NEXT_ACTION: 45,
    MUSIC: 50,
    FIRST_ACTION: 59,
    LAST_ACTION: 63,
    SINGLE_STEP: 88,
});

const codes = new Map([
    ["Escape", ChroniclesKey.ESCAPE],
    ["Tab", ChroniclesKey.TAB],
    ["KeyR", ChroniclesKey.REPLAY],
    ["KeyP", ChroniclesKey.PAUSE],
    ["Enter", ChroniclesKey.FAST_FORWARD],
    ["NumpadEnter", ChroniclesKey.FAST_FORWARD],
    ["KeyS", ChroniclesKey.EFFECTS],
    ["Backquote", ChroniclesKey.BACKQUOTE],
    ["KeyZ", ChroniclesKey.PREVIOUS_ACTION],
    ["KeyX", ChroniclesKey.NEXT_ACTION],
    ["KeyM", ChroniclesKey.MUSIC],
    ...Array.from({ length: 5 }, (_, index) => [
        `F${index + 1}`,
        ChroniclesKey.FIRST_ACTION + index,
    ]),
]);
const names = new Map(Array.from(codes, ([code, scan]) => [scan, code]));
// Both Return keys generate the same original command.
names.set(ChroniclesKey.FAST_FORWARD, "Enter");

export const chroniclesScanCode = (code) => codes.get(code) ?? null;
export const chroniclesKeyCode = (scan) => names.get(scan) ?? null;
