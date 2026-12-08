const MAIN_MENU_BUTTONS = [
    { action: "play", left: 16, right: 77, top: 127, bottom: 148 },
    { action: "tribes", left: 16, right: 77, top: 152, bottom: 172 },
    { action: "preferences", left: 16, right: 77, top: 177, bottom: 192 },
    { action: "practice", left: 100, right: 208, top: 177, bottom: 192 },
    { action: "intro", left: 121, right: 189, top: 151, bottom: 172 },
    { action: "load", left: 239, right: 307, top: 127, bottom: 148 },
    { action: "save", left: 239, right: 307, top: 152, bottom: 172 },
    { action: "quit", left: 239, right: 307, top: 177, bottom: 192 },
];

/** MENU.GAL:0123. Menu hit rectangles are inclusive and retain the original dispatch order. */
export function mainMenuAction(x, y) {
    return (
        MAIN_MENU_BUTTONS.find(
            (button) =>
                x >= button.left && x <= button.right && y >= button.top && y <= button.bottom,
        )?.action ?? null
    );
}

/** MAP.GAL:0162..0312. The island uses angular sectors rather than rectangular tribe buttons. */
export function tribeAtMapPoint(x, y) {
    if (x >= 137 && x <= 175 && y >= 88 && y <= 110) return 12;
    const dx = x - 156;
    const dy = y - 100;
    const slope = dx === 0 ? Infinity : Math.trunc((Math.abs(dy) * 100) / Math.abs(dx));
    if (dx >= 0 && dy >= 0) return slope < 47 ? 0 : slope < 130 ? 6 : 4;
    if (dx >= 0) return slope < 57 ? 3 : slope < 130 ? 5 : 8;
    if (dy < 0) return slope < 57 ? 9 : slope < 170 ? 2 : 10;
    return slope < 47 ? 11 : slope < 130 ? 1 : 7;
}
