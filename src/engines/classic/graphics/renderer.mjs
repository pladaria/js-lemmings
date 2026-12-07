import { ClassicCampaign } from "../campaign.mjs";
import { Surface } from "../../../graphics/surface.mjs";
import { readAnimations } from "../assets/animations.mjs";
import { bitmap } from "../assets/bitmap.mjs";
import { ANIMATION } from "../engine/lemming.mjs";
import { MenuScroller } from "./menu-scroller.mjs";
import { MINIMAP, minimapViewportX } from "./minimap.mjs";

const rgbPalette = (values) => values.map((c) => c.map((v) => Math.round((v * 255) / 63)));
const resultMessageIndex = (rescued, needed) => {
    if (rescued === 100) return 8;
    if (rescued === 0) return 0;
    if (rescued < Math.floor(needed / 2)) return 1;
    if (rescued < needed - 5) return 2;
    if (rescued < needed - 1) return 3;
    if (rescued === needed - 1) return 4;
    if (rescued === needed) return 5;
    return rescued < needed + 20 ? 6 : 7;
};

// Microsoft Mouse Programmer's Reference (1991), p. 92, Figure 6-3.
// Exact default graphics cursor: '.' preserves the background, '0' is black, '1' is white.
// https://bitsavers.trailing-edge.com/pdf/microsoft/mouse/
// Microsoft_-_Microsoft_Mouse_Programmers_Reference_2nd_1991.pdf#page=103
const MENU_ARROW_HOTSPOT = { x: 0, y: -1 };
const MENU_ARROW = [
    ".00.............",
    ".010............",
    ".0110...........",
    ".01110..........",
    ".011110.........",
    ".0111110........",
    ".01111110.......",
    ".011111110......",
    ".0111111110.....",
    ".01111100000....",
    ".0110110........",
    ".010.0110.......",
    ".00..0110.......",
    "......0110......",
    "......0110......",
    ".......000......",
];

export class Renderer {
    constructor(canvas, main, definition) {
        this.definition = definition;
        this.tables = definition.tables;
        this.campaign = new ClassicCampaign(definition.ratings);
        this.canvas = canvas;
        this.context = canvas.getContext("2d", { alpha: false });
        this.main = main;
        this.menuPalette = rgbPalette(this.tables.menuPalette);
        this.menuData = new Uint8Array(definition.menu.bufferSize);
        this.menuData.set(main[3].data);
        this.menuData.set(main[4].data, definition.menu.secondBankOffset);
        this.menuScroller = new MenuScroller(this.menuData, this.menuPalette, definition);
        this.cache = new Map();
        this.animationGame = null;
    }
    begin(width, height) {
        if (this.canvas.width !== width || this.canvas.height !== height) {
            this.canvas.width = width;
            this.canvas.height = height;
        }
        this.context.imageSmoothingEnabled = false;
        this.surface = new Surface(width, height);
        return this.surface;
    }
    present() {
        this.fade?.apply(this.surface);
        this.context.putImageData(
            new ImageData(this.surface.rgba, this.surface.width, this.surface.height),
            0,
            0,
        );
        const pointer = this.menuPointer?.();
        if (pointer) this.drawMenuCursor(pointer);
        this.afterPresent?.();
    }
    drawMenuCursor({ x, y }) {
        const { width, height, rgba } = this.surface;
        if (x < 0 || y < 0 || x >= width || y >= height) return;
        x -= MENU_ARROW_HOTSPOT.x;
        y -= MENU_ARROW_HOTSPOT.y;
        if (x >= width || y >= height) return;
        const patchWidth = Math.min(16, width - x);
        const patchHeight = Math.min(16, height - y);
        const patch = new Uint8ClampedArray(patchWidth * patchHeight * 4);
        // Composite after the fade without baking the cursor into transition snapshots.
        for (let py = 0; py < patchHeight; py++) {
            for (let px = 0; px < patchWidth; px++) {
                const target = (py * patchWidth + px) * 4;
                const source = ((y + py) * width + x + px) * 4;
                const symbol = MENU_ARROW[py][px];
                if (symbol === ".") patch.set(rgba.subarray(source, source + 4), target);
                else {
                    patch.fill(symbol === "1" ? 255 : 0, target, target + 3);
                    patch[target + 3] = 255;
                }
            }
        }
        this.context.putImageData(new ImageData(patch, patchWidth, patchHeight), x, y);
    }
    asset(offset, width, height, planes = 4, mask = true) {
        const key = [offset, width, height, planes, mask].join("/");
        if (!this.cache.has(key))
            this.cache.set(
                key,
                bitmap(
                    this.menuData,
                    width,
                    height,
                    planes,
                    offset,
                    this.menuPalette,
                    mask ? offset + ((width * height) / 8) * (planes - 1) : null,
                ),
            );
        return this.cache.get(key);
    }
    background() {
        const tile = this.asset(0, 320, 104, 2, false);
        for (let y = 0; y < 350; y += 104)
            for (let x = 0; x < 640; x += 320) this.surface.draw(tile, x, y);
    }
    text(text, x, y, { center = false, color = null, opaque = false } = {}) {
        if (center) x -= text.length * 8;
        for (const [i, char] of [...text].entries()) {
            if (char === " ") continue;
            const code = char.charCodeAt(0);
            if (code < 33 || code > 126) continue;
            const offset = this.definition.menu.fontOffset + (code - 33) * 96,
                key = `glyph/${code}/${color ?? "violet"}/${opaque}`;
            if (!this.cache.has(key)) {
                // The glyph mask is also color plane 2, selecting menu entries 4–7.
                const palette = color
                    ? Array.from({ length: opaque ? 8 : 4 }, () => color)
                    : this.menuPalette.slice(opaque ? 0 : 4, 8);
                this.cache.set(
                    key,
                    bitmap(
                        this.menuData,
                        16,
                        16,
                        opaque ? 3 : 2,
                        offset,
                        palette,
                        opaque ? null : offset + 64,
                    ),
                );
            }
            this.surface.draw(this.cache.get(key), x + i * 16, y);
        }
    }
    records(records) {
        // The DOS record's third byte selects opaque copying; it is not a palette index.
        for (const r of records) this.text(r.text, r.x, r.y, { opaque: Boolean(r.color) });
    }
    greeting() {
        this.begin(640, 350);
        this.background();
        this.records(this.definition.greeting);
        this.present();
    }
    menu(app, time) {
        this.begin(640, 350);
        this.background();
        const logo = this.asset(this.definition.menu.logoOffset, 632, 94);
        this.surface.draw(logo, 0, 20, { shadow: true });
        this.surface.draw(logo, 8, 10);
        for (let i = 0; i < 6; i++) {
            const x = i < 4 ? 68 + i * 128 : 196 + (i - 4) * 128,
                y = i < 4 ? 120 : 197;
            const icon = this.asset(this.tables.icons[i], 120, 61);
            this.surface.draw(icon, x - 8, y + 8, { shadow: true });
            this.surface.draw(icon, x, y);
        }
        if (this.tables.ratings.length)
            this.surface.draw(this.asset(this.tables.ratings[app.rating], 72, 27), 486, 145);
        if (app.audio.mode !== 0)
            this.surface.draw(
                this.asset(
                    app.audio.mode & 2
                        ? this.definition.menu.musicOnOffset
                        : this.definition.menu.effectsOnlyOffset,
                    64,
                    31,
                    4,
                    false,
                ),
                351,
                146,
            );
        for (const animation of this.tables.menuAnimations) {
            if (animation.delay === 32768) continue;
            const elapsed = Math.floor((time * 70) / 1000) - animation.delay;
            const phase = elapsed < 0 ? -1 : elapsed % (animation.period + 17);
            if (phase >= 0 && phase < 16)
                this.surface.draw(
                    this.asset(animation.offset + Math.floor(phase / 2) * 192, 32, 12),
                    animation.x,
                    animation.y,
                );
        }
        this.records(this.tables.credits);
        if (this.fade?.active) this.menuScroller.resetClock();
        else this.menuScroller.advance(time);
        this.menuScroller.draw(this.surface);
        this.present();
    }
    drawLandscape(game, x, y, width = 320, height = 160, whole = false) {
        const terrain = game.terrain;
        for (let py = 0; py < height; py++)
            for (let px = 0; px < width; px++) {
                const wx = whole ? Math.floor((px * 1600) / width) + 16 : game.view + px;
                const wy = Math.floor((py * 160) / height);
                const color = terrain.get(wx, wy);
                this.surface.pixel(
                    x + px,
                    y + py,
                    terrain.has(wx, wy) ? game.palette[color] : [0, 0, 0],
                );
            }
    }
    preview(game) {
        this.begin(640, 350);
        this.background();
        this.surface.rect(0, 0, 640, 80, [0, 0, 0]);
        this.drawLandscape(game, 0, 0, 640, 80, true);
        const l = game.level;
        this.text(`Level ${String(l.number).padStart(2, " ")}`, 48, 80);
        this.text(l.name.padEnd(32), 64, 112);
        this.text(`Number of Lemmings ${String(l.total).padStart(3)}`, 112, 144);
        this.text(
            `${String(Math.floor((l.required * 100) / l.total)).padStart(3)}% To Be Saved`,
            176,
            176,
        );
        this.text(`Release Rate ${String(l.rate).padStart(2)}`, 160, 208);
        this.text(`Time ${l.minutes} Minute${l.minutes === 1 ? " " : "s"}`, 176, 240);
        this.text(`Rating ${l.rating}`, 192, 272);
        this.text("Press mouse button to continue", 80, 304);
        this.present();
    }
    code(app, time) {
        this.begin(640, 350);
        this.background();
        this.text("Enter Code", 320, 112, { center: true });
        const field = app.code.padEnd(10, ".") + (Math.floor(time / 300) % 2 ? "_" : " ");
        this.text(field, 240, 160);
        if (app.codeResult)
            this.text(
                `Code for Level ${this.campaign.levelInfo(app.codeResult.level).number}`,
                320,
                224,
                {
                    center: true,
                },
            );
        if (app.codeError) this.text("Incorrect Code", 320, 224, { center: true });
        if (app.codeResult)
            this.text(`Rating ${this.campaign.levelInfo(app.codeResult.level).rating}`, 320, 256, {
                center: true,
            });
        this.present();
    }
    input(app) {
        this.begin(640, 350);
        this.background();
        this.text("Choose Input Type", 320, 80, { center: true });
        this.text("1. Microsoft Mouse", 144, 144);
        this.text("2. Joystick", 144, 176);
        this.text("3. Keyboard", 144, 208);
        this.text(`Current: ${app.inputMode}`, 320, 272, { center: true });
        this.present();
    }
    results(game, nextCode, inputMode = "Mouse") {
        if (this.definition.results?.originalLayout) {
            this.editionResults(game, nextCode, inputMode);
            return;
        }
        if (
            this.definition.ending?.completionInResults &&
            game.passed &&
            game.level.index === this.campaign.levelCount - 1
        ) {
            this.completionResults(game, inputMode);
            return;
        }
        this.begin(640, 350);
        this.background();
        const needed = Math.floor((game.level.required * 100) / game.level.total),
            p = game.percent;
        this.text(
            game.remaining === 0 ? "Your time is up!" : "All lemmings accounted for.",
            320,
            16,
            { center: true },
        );
        this.text(`You rescued ${String(p).padStart(3)}%`, 320, 64, { center: true });
        this.text(`You needed  ${String(needed).padStart(3)}%`, 320, 96, { center: true });
        const index = resultMessageIndex(p, needed);
        const lines = this.tables.resultMessages[index];
        for (let i = 0; i < lines.length; i++)
            this.text(lines[i].text, 320, 144 + i * 32, { center: true });
        if (game.passed && game.level.index < this.campaign.levelCount - 1) {
            this.text(
                `Your Access Code for Level ${this.campaign.levelInfo(game.level.index + 1).number}`,
                320,
                224,
                {
                    center: true,
                },
            );
            this.text(`is ${nextCode}`, 320, 256, { center: true });
        }
        this.text(
            game.passed ? "Press Space for next level" : "Press Space to retry level",
            320,
            288,
            { center: true },
        );
        this.text("Press Return for menu", 320, 320, { center: true });
        this.present();
    }
    editionResults(game, nextCode, inputMode) {
        this.begin(640, 350);
        this.background();
        const needed = Math.floor((game.level.required * 100) / game.level.total);
        const nextLevel = game.level.index + Number(game.passed);
        const completed = game.passed && nextLevel === this.campaign.levelCount;
        const interlude = this.definition.results.interludes?.find(
            ({ level }) => level === nextLevel,
        );
        this.records(this.tables.resultHeadings[game.remaining === 0 ? 0 : 1]);
        this.text(`You rescued ${String(game.percent).padStart(3)}%`, 192, 48);
        this.text(`You needed  ${String(needed).padStart(3)}%`, 192, 64);
        if (completed) this.records(this.tables.congratulations);
        else {
            if (game.passed) {
                const number = this.campaign.levelInfo(nextLevel).number;
                this.text(`Your Access Code for Level ${String(number).padStart(3)}`, 64, 224);
                this.text(`is ${nextCode}`, 192, 240);
            }
            this.records(
                interlude?.records ??
                    this.tables.resultMessages[resultMessageIndex(game.percent, needed)],
            );
        }
        const input = { Mouse: 0, Joystick: 1, Keyboard: 2 }[inputMode];
        this.records((game.passed ? this.tables.endingPrompts : this.tables.retryPrompts)[input]);
        this.records(this.tables.resultMenuPrompts[input]);
        this.present();
    }
    completionResults(game, inputMode) {
        this.begin(640, 350);
        this.background();
        const needed = Math.floor((game.level.required * 100) / game.level.total);
        // Xmas 1991's completion replaces the result commentary, retaining the summary above it.
        this.records(this.tables.resultHeadings[game.remaining === 0 ? 0 : 1]);
        this.text(`You rescued ${String(game.percent).padStart(3)}%`, 192, 48);
        this.text(`You needed  ${String(needed).padStart(3)}%`, 192, 64);
        this.records(this.tables.congratulations);
        const input = { Mouse: 0, Joystick: 1, Keyboard: 2 }[inputMode];
        this.records(this.tables.endingPrompts[input]);
        this.records(this.tables.resultMenuPrompts[input]);
        this.present();
    }
    congratulations(inputMode = "Mouse") {
        this.begin(640, 350);
        this.background();
        this.records(this.tables.congratulations);
        const prompt =
            this.tables.endingPrompts?.[{ Mouse: 0, Joystick: 1, Keyboard: 2 }[inputMode]];
        if (prompt) this.records(prompt);
        this.present();
    }
    hudText(text, x, y, palette) {
        // The compatible VGA path loads MAIN block 6; its font follows the 6400-byte panel.
        // Counter digits remain shared with block 2 (routine 5976).
        const source = this.main[6].data;
        for (const [i, char] of [...text.toUpperCase()].entries()) {
            let offset;
            if (char === "%") offset = 0;
            else if (char === ":") offset = 528;
            else if (char >= "0" && char <= "9") offset = 48 + (char.charCodeAt(0) - 48) * 48;
            else if (char >= "A" && char <= "Z") offset = 576 + (char.charCodeAt(0) - 65) * 48;
            else continue;
            const key = `hud/${offset}/${palette.flat().join(",")}`;
            if (!this.cache.has(key))
                this.cache.set(
                    key,
                    bitmap(
                        source,
                        8,
                        16,
                        3,
                        6400 + offset,
                        Array.from({ length: 8 }, (_, v) => palette[(v & 3) | ((v & 4) << 1)]),
                    ),
                );
            this.surface.draw(this.cache.get(key), x + i * 8, y);
        }
    }
    hud(game, selected) {
        const palette = game.palette;
        const key = `hud-background/${palette.flat().join(",")}`;
        if (!this.cache.has(key))
            this.cache.set(key, bitmap(this.main[6].data, 320, 40, 4, 0, palette));
        this.surface.draw(this.cache.get(key), 0, 160);
        this.surface.rect(0, 160, 320, 16, [0, 0, 0]);
        const label = selected
            ? (selected.climber && selected.floater
                  ? "ATHLETE"
                  : selected.state === "walking"
                    ? selected.climber
                        ? "CLIMBER"
                        : selected.floater
                          ? "FLOATER"
                          : "WALKER"
                    : selected.state.toUpperCase().replace("ING", "ER")
              ).slice(0, 7)
            : "";
        this.hudText(label, 0, 160, palette);
        const active = String(game.active).padStart(3);
        const rescued = String(game.percent).padStart(3);
        const minutes = Math.floor(game.remaining / 60);
        const seconds = String(game.remaining % 60).padStart(2, "0");
        this.hudText(`OUT ${active}  IN${rescued}%  TIME ${minutes}:${seconds}`, 112, 160, palette);
        const stocks = [game.level.rate, game.releaseRate, ...game.skills];
        for (let i = 0; i < 10; i++)
            this.smallNumber(stocks[i], i * 16 + 2, 177, palette, palette[3]);
        const left = (game.selectedSkill + 2) * 16;
        for (let y = 176; y < 200; y++) {
            this.surface.pixel(left, y, palette[3]);
            this.surface.pixel(left + 15, y, palette[3]);
        }
        for (let x = left; x < left + 16; x++) {
            this.surface.pixel(x, 176, palette[3]);
            this.surface.pixel(x, 199, palette[3]);
        }
        const map = MINIMAP;
        this.surface.rect(map.x, map.y, map.width, map.height, palette[0]);
        // The original minimap uses terrain color 7 (routine 796f).
        for (let y = 0; y < map.height; y++)
            for (let x = 0; x < map.width; x++)
                if (game.terrain.has(x * map.scaleX, y * map.scaleY))
                    this.surface.pixel(map.x + x, map.y + y, palette[7]);
        for (const l of game.entities()) {
            const x = Math.floor(l.x / map.scaleX),
                y = Math.floor(l.y / map.scaleY);
            if (x >= 0 && x < map.width && y >= 0 && y < map.height)
                this.surface.pixel(map.x + x, map.y + y, palette[2]);
        }
        const vx = minimapViewportX(game.view);
        for (let x = vx; x < vx + map.viewportWidth; x++) {
            this.surface.pixel(x, map.y, palette[3]);
            this.surface.pixel(x, map.y + map.height - 1, palette[3]);
        }
        for (let y = map.y + 1; y < map.y + map.height - 1; y++) {
            this.surface.pixel(vx, y, palette[3]);
            this.surface.pixel(vx + map.viewportWidth - 1, y, palette[3]);
        }
    }
    smallNumber(value, x, y, palette, emptyColor = palette[0]) {
        const data = this.main[2].data;
        this.surface.rect(x + 2, y, 8, 8, value === 0 ? emptyColor : palette[0]);
        if (value === 0) return;
        for (const [i, char] of String(value).padStart(2, "0").slice(-2).split("").entries()) {
            const digit = Number(char),
                offset = 6400 + digit * 16 + (i === 1 ? 8 : 0);
            for (let py = 0; py < 8; py++)
                for (let px = 0; px < 4; px++) {
                    const bit = i === 0 ? 3 - px : 7 - px;
                    if (data[offset + py] & (1 << bit))
                        this.surface.pixel(x + 2 + i * 4 + px, y + py, palette[3]);
                }
        }
    }
    drawExplosionParticles(lemming, game) {
        const particles = this.tables.explosionFrames[lemming.explosionAge - 1];
        if (!particles) return;
        const originX = lemming.x - game.view;
        for (const [offsetX, offsetY, paletteIndex] of particles) {
            const x = originX + offsetX;
            const y = lemming.y + offsetY;
            if (x >= 0 && x < 320 && y >= 0 && y < 160)
                this.surface.pixel(x, y, game.palette[paletteIndex]);
        }
    }
    drawCursor(pointer, selected, palette) {
        const shape = this.tables.cursorShapes[selected ? "selected" : "crosshair"];
        const left = pointer.x - 8;
        const top = pointer.y - 8;
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const symbol = shape[y][x];
                const px = left + x;
                const py = top + y;
                if (
                    symbol === "." ||
                    px < 0 ||
                    py < 0 ||
                    px >= this.surface.width ||
                    py >= this.surface.height
                )
                    continue;
                let color = Number(symbol);
                if (symbol === "+") {
                    // The original selected cursor adds palette bit 1 at two uncovered pixels.
                    const start = (py * this.surface.width + px) * 4;
                    const background = palette.findIndex(
                        ([r, g, b]) =>
                            r === this.surface.rgba[start] &&
                            g === this.surface.rgba[start + 1] &&
                            b === this.surface.rgba[start + 2],
                    );
                    color = Math.max(0, background) | 2;
                }
                this.surface.pixel(px, py, palette[color]);
            }
        }
    }
    drawFastForward(elapsed) {
        if (Math.floor(Math.max(0, elapsed) / 300) % 2) return;
        const white = [255, 255, 255];
        const left = this.surface.width - 20;
        for (let triangle = 0; triangle < 2; triangle++) {
            for (let row = 0; row < 11; row++) {
                const width = 6 - Math.abs(row - 5);
                this.surface.rect(left + triangle * 8, 6 + row, width, 1, white);
            }
        }
    }
    game(game, pointer, { fastForward = false, elapsed = 0 } = {}) {
        this.begin(320, 200);
        this.drawLandscape(game, 0, 0);
        for (const o of game.objects) {
            const frame = o.graphic.frames[o.frame % o.graphic.frames.length];
            this.surface.draw(frame, o.x - game.view, o.y, {
                flip: !!(o.flags & 128),
                terrain: game.terrain,
                terrainX: game.view,
                onlyTerrain: !!(o.flags & 16384),
                behind: !!(o.flags & 32768),
            });
        }
        if (this.animationGame !== game) {
            this.animations = readAnimations(this.main[0].data, game.palette);
            this.animationGame = game;
        }
        for (const l of game.entities()) {
            if (l.state === "exploding" && l.explosionAge > 0) {
                this.drawExplosionParticles(l, game);
                continue;
            }
            const a = ANIMATION[l.animationState ?? l.state],
                frames = this.animations[a.name];
            const index = (l.frame + (l.direction < 0 ? a.directions : 0)) % frames.length;
            this.surface.draw(frames[index], l.x + (a.offsetX ?? -8) - game.view, l.y + a.offsetY);
            if (l.bombTicks !== null)
                this.smallNumber(
                    Math.ceil(l.bombTicks / 16),
                    l.x - game.view - 3,
                    l.y - 18,
                    game.palette,
                );
        }
        const inside = pointer.x >= 0 && pointer.x < 320 && pointer.y >= 0 && pointer.y < 200;
        const selected =
            inside && pointer.y < 160
                ? game.select(pointer.x, pointer.y, pointer.walkersOnly, pointer.direction)
                : null;
        this.hud(game, selected);
        if (game.paused) this.hudText("PAUSED", 136, 80, game.palette);
        if (fastForward) this.drawFastForward(elapsed);
        if (inside) this.drawCursor(pointer, selected, game.palette);
        this.present();
    }
}
