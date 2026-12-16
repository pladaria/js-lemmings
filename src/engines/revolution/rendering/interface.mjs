import { hoboGlyphs } from "./font.mjs";
import { QuadBatch } from "./quads.mjs";
import { SHEET_COLUMNS, SHEET_SIZE } from "../resources/sprites.mjs";
import { SKILLS } from "../simulation.mjs";
import { VIEW_DISTANCE, ENTRY_END, ENTRY_TURN_END } from "./camera.mjs";
import { WEASEL } from "../actions.mjs";

export const Screen = Object.freeze({
    MAIN: "main",
    NEW: "new",
    LANGUAGE: "language",
    AUDIO: "audio",
    MAP: "map",
    PLAY: "play",
    PAUSE: "pause",
    CONTROLS: "controls",
    SUCCESS: "success",
    FAILURE: "failure",
    MOVIE: "movie",
    LOADING: "loading",
});

// The atlas uses 16 pixels per HUD pixel, with gaps for mipmap filtering.
const statusSprites = {
    lemming: { x: 32, y: 32, width: 416, height: 512 },
    balloon: { x: 480, y: 32, width: 320, height: 512 },
    stopwatch: { x: 832, y: 32, width: 416, height: 512 },
};

// Each state pairs a branching node and a terminal node at four times the original size.
const mapSprites = [0, 256, 512].flatMap((x) => [
    { x, y: 0, width: 136, height: 120 },
    { x: x + 136, y: 0, width: 120, height: 120 },
]);

const skillLabels = [
    "climber",
    "floater",
    "bomber",
    "blocker",
    "builder",
    "basher",
    "miner",
    "digger",
    "speedUp",
    "nuke",
];

function menuRows(game) {
    const { screen, strings, pendingControls: controls } = game;
    switch (screen) {
        case Screen.MAIN:
            return game.mainMenu.map((item) => item.label);
        case Screen.NEW:
            return [strings.yes, strings.no];
        case Screen.LANGUAGE:
            return game.languages.map((language) => language.languageName);
        case Screen.AUDIO:
            return [strings.music, strings.effects, strings.acceptChanges];
        case Screen.MAP:
            return [strings.mainMenu];
        case Screen.PAUSE:
            // The fifth button dispatches screen 0x19 (0048f508) but has an empty
            // label in the patch. Use its localized Controls label.
            return [
                strings.resume,
                strings.tryAgain,
                strings.quit,
                strings.options,
                strings.controls,
            ];
        case Screen.CONTROLS:
            return [
                controls.showNames ? strings.skillNamesEnabled : strings.skillNamesDisabled,
                controls.reversed ? strings.cursorReversed : strings.cursorNormal,
                [strings.fixedCursor, strings.deadZoneCursor, strings.freeCursor][controls.mode],
                strings.acceptChanges,
            ];
        case Screen.SUCCESS:
            return [strings.continue];
        case Screen.FAILURE:
            return [strings.tryAgain, strings.continue, strings.quit];
    }
}

const starts = {
    [Screen.PAUSE]: 100,
    [Screen.NEW]: 300,
    [Screen.MAP]: 440,
    [Screen.SUCCESS]: 349,
    [Screen.FAILURE]: 349,
};
const pad = (n) => String(n).padStart(2, "0");
const time = (seconds) => pad(Math.floor(seconds / 60)) + ":" + pad(seconds % 60);

const WHITE = [1, 1, 1, 1];
const BLACK = [0, 0, 0, 1];
const RED = [1, 0, 0, 1];
const GREEN = [0, 1, 0, 1];
const YELLOW = [1, 1, 0, 1];
const MAP_INK = [90 / 255, 49 / 255, 32 / 255, 1];
const MAP_SHADOW = [220 / 255, 50 / 255, 50 / 255, 1];
const TARGET_MET = [1, 63 / 255, 63 / 255, 1];

// Picking and drawing the software cursor must agree even after a CSS resize.
export function interfacePoint(canvas, width, x, y) {
    const rect = canvas.getBoundingClientRect();
    return {
        x: ((x - rect.left) * width) / rect.width,
        y: ((y - rect.top) * 480) / rect.height,
    };
}

export function skillAt(x, y) {
    const slot = Math.floor((y - 12) / 40);
    return x >= 18 && x < 90 && slot >= 0 && slot < 10 && y < 44 + 40 * slot ? slot : -1;
}

// Draw the original 640x480 artwork in the center. Only the gameplay HUD
// follows the edges of a wider viewport.
export class RevolutionInterface {
    constructor(gl, art, enhancements) {
        this.gl = gl;
        this.art = art;
        this.enhancements = enhancements;
        this.enhanced = Boolean(enhancements);
        this.updateViewport();
        this.restore();
    }
    updateViewport() {
        const { canvas } = this.gl;
        this.width = Math.round((480 * canvas.width) / canvas.height);
        this.margin = (this.width - 640) >> 1;
        if (!this.gl.isContextLost()) this.batch?.setViewport(this.width, 480);
    }
    restore() {
        this.batch = new QuadBatch(this.gl, this.width, 480);
        this.originalImages = new Map();
        for (const [name, image] of this.art.images) {
            this.originalImages.set(name, this.batch.upload(image, name === "^FONT"));
        }
        this.images = this.originalImages;
        if (this.enhancements) this.installEnhancements(this.enhancements);
    }
    installEnhancements(assets) {
        this.enhancements = assets;
        if (this.gl.isContextLost()) return;
        const { font, mainLogo, statusIcons, mapBackground, mapNodes } = assets;
        const images = new Map(this.originalImages);
        if (mainLogo) images.set("MAIN_LOGO", this.batch.uploadBitmap(mainLogo));
        if (mapBackground)
            images.set("LEVEL SELECT BACKGROUND", this.batch.uploadBitmap(mapBackground));
        if (mapNodes) images.set("MAP_NODES", this.batch.uploadIconSheet(mapNodes));
        if (font) {
            images.set(
                "^FONT",
                this.batch.uploadBitmap(font.image, font.metrics.atlas.distanceRange),
            );
        }
        this.enhancedImages = images;
        this.enhancedLetters = font && hoboGlyphs(font.metrics, this.art.glyphs);
        this.enhancedIcons = statusIcons && this.batch.uploadIconSheet(statusIcons);
        this.setEnhanced(this.enhanced);
    }
    replaceMapBackground(image, aspectRatio) {
        const assets = this.enhancements;
        const name = "LEVEL SELECT BACKGROUND";
        const previous = assets.mapBackground;
        assets.mapBackground = image;
        assets.mapAspectRatio = aspectRatio;
        previous?.close();
        if (this.gl.isContextLost()) return;
        const texture = previous ? this.enhancedImages.get(name).texture : undefined;
        this.enhancedImages.set(name, this.batch.uploadBitmap(image, 0, texture));
    }
    setEnhanced(enabled) {
        this.enhanced = enabled;
        this.images = enabled && this.enhancedImages ? this.enhancedImages : this.originalImages;
        this.letters = enabled ? this.enhancedLetters : null;
        this.statusIcons = enabled ? this.enhancedIcons : null;
    }
    destroy() {
        this.batch.destroy();
        this.enhancements?.close();
    }
    glyphs(value) {
        if (this.letters) {
            const fallback = this.letters.get("?");
            return Array.from(String(value), (c) => this.letters.get(c) ?? fallback);
        }
        const { glyphs } = this.art;
        const lookup = (c) => glyphs[c.charCodeAt(0) - 32] ?? glyphs[0];
        return Array.from(String(value), (c) => {
            const glyph = lookup(c);
            // The Windows font has zero-width entries for Spanish opening punctuation.
            if (!glyph.width && (c === "¿" || c === "¡")) {
                return { ...lookup(c === "¿" ? "?" : "!"), inverted: true };
            }
            return glyph;
        });
    }
    wrapText(value, width) {
        const lines = [];
        for (const paragraph of value.split("\n")) {
            let line = "";
            for (const word of paragraph.split(" ")) {
                const next = line ? line + " " + word : word;
                if (line && this.glyphs(next).reduce((w, g) => w + g.width, 0) > width) {
                    lines.push(line);
                    line = word;
                } else line = next;
            }
            lines.push(line);
        }
        return lines;
    }
    text(
        value,
        x,
        y,
        color = WHITE,
        align = "center",
        scale = 1,
        scaleY = scale,
        additive = false,
    ) {
        // drawFontText (004404da) positions one textured quad per glyph.
        const letters = this.glyphs(value);
        const width = letters.reduce((w, g) => w + g.width, 0) * scale;
        if (align === "center") x -= Math.floor(width / 2);
        if (align === "right") x -= width;
        const font = this.images.get("^FONT");
        for (const g of letters) {
            if (!g.width) continue;
            const w = g.width * scale;
            if (g.source) {
                this.batch.draw(
                    font,
                    x + g.left * scale,
                    y + g.top * scaleY,
                    g.drawWidth * scale,
                    g.drawHeight * scaleY,
                    g.source,
                    color,
                    additive,
                );
            } else if (g.height) {
                const h = g.height * scaleY;
                if (g.inverted) this.batch.draw(font, x + w, y + h, -w, -h, g, color, additive);
                else this.batch.draw(font, x, y, w, h, g, color, additive);
            }
            x += w;
        }
        return width;
    }
    background(name) {
        if (name === "SMALL_BACK" && this.enhanced && this.enhancements?.mainLogo) {
            // SMALL_BACK places a scaled copy of MAIN_LOGO at the top center.
            this.batch.draw(this.images.get("MAIN_LOGO"), this.margin + 98, 0, 444, 333);
            return;
        }
        // The paper fills the viewport independently of the level markers.
        if (name === "LEVEL SELECT BACKGROUND" && this.hasMapPaper) {
            this.batch.draw(this.images.get(name), 0, 0, this.width, 480);
            return;
        }
        const { width, height } = this.art.images.get(name);
        this.batch.draw(this.images.get(name), this.margin, 0, width, height);
    }
    drawVideo(video) {
        this.batch.drawVideo(video);
    }
    drawMenu(game) {
        const { screen, focus, strings, simulation: sim, volumes } = game;
        this.buttons = [];
        const batch = this.batch;
        const center = this.margin + 320;
        const playing =
            screen === Screen.PAUSE ||
            screen === Screen.CONTROLS ||
            (screen === Screen.AUDIO && game.audioReturn === Screen.PAUSE);
        // A menu redraw needs a fresh scene underneath it. WebGL discards the
        // previous drawing buffer after presentation, even while the game is paused.
        if (playing) game.renderer?.draw(game.view, sim);
        batch.begin(!playing);
        if (playing) {
            this.drawHud(game);
            batch.rect(0, 0, this.width, 480, [0, 0, 0, 0.55]);
        } else if (screen === Screen.MAP) this.drawMap(game);
        else if (screen === Screen.LOADING || screen === Screen.MOVIE) {
            if (screen === Screen.LOADING) this.text(strings.loadingLevel, center, 225);
            batch.end();
            return;
        } else {
            const main = [Screen.MAIN, Screen.LANGUAGE, Screen.AUDIO].includes(screen);
            this.background(main ? "MAIN_LOGO" : "SMALL_BACK");
        }
        if (screen === Screen.NEW) {
            const lines = this.wrapText(strings.confirmNewGame, 600);
            const first = 250 - (lines.length - 1) * this.art.lineHeight;
            lines.forEach((line, i) =>
                this.text(line, center, first + i * this.art.lineHeight, RED),
            );
        }
        if (screen === Screen.SUCCESS || screen === Screen.FAILURE) {
            const title = screen === Screen.SUCCESS ? strings.success : strings.failure;
            title.split("\n").forEach((line, i) => this.text(line, center, 220 + i * 29, RED));
            this.text(strings.needed + " " + sim.level.required, center, 280, RED);
            this.text(strings.rescued + " " + (sim.result?.saved ?? sim.saved), center, 310, RED);
        }
        const audio = screen === Screen.AUDIO;
        const mapButton = screen === Screen.MAP && this.enhanced;
        let top = playing ? 100 : (starts[screen] ?? 320);
        if (mapButton) {
            top -= 10;
            batch.setTextOutline(2.5, MAP_INK, focus === 0 ? 1 : 0.75);
        }
        menuRows(game).forEach((label, i) => {
            const y = top + i * this.art.lineHeight * (audio ? 2 : 1);
            const color = focus === i ? YELLOW : WHITE;
            const width = this.text(label, center, y, color);
            const slider = audio && i < 2;
            if (slider) {
                const value = i ? volumes.effects : volumes.music;
                const left = center - 88;
                for (let j = 0; j < 16; j++) {
                    const color = j < Math.round(value * 16) ? GREEN : RED;
                    batch.rect(left + j * 11, y + 37, 8, 12, color);
                }
                batch.draw(this.images.get("_BTN_LEFT"), left - 24, y + 35);
                batch.draw(this.images.get("_BTN_RIGHT"), left + 184, y + 35);
            }
            this.buttons.push({ y, width: slider ? 230 : width, height: slider ? 58 : 29 });
        });
        if (mapButton) batch.setTextOutline(0);
        batch.end();
    }
    buttonAt(x, y) {
        return this.buttons.findIndex(
            (b) =>
                Math.abs(x - this.width / 2) <= b.width / 2 + 4 && y >= b.y && y < b.y + b.height,
        );
    }
    get hasMapPaper() {
        return this.enhanced && Boolean(this.enhancements?.mapBackground);
    }
    get mapTransform() {
        if (!this.enhanced) return { x: this.margin, y: 0, scale: 1, finalGap: 0 };
        // Original marker bounds are (197, 9) to (587, 467). Scale around their
        // center for 23 extra pixels on each vertical edge, then shift left.
        const shiftLeft = this.margin === 0 ? 64 : 32;
        const scale = 0.9;
        return {
            x: this.margin + 392 * (1 - scale) - shiftLeft,
            y: 238 * (1 - scale),
            scale,
            finalGap: 4,
        };
    }
    mapNodeAt(x, y) {
        const { x: left, y: top, scale, finalGap } = this.mapTransform;
        const { nodes, nodeAt } = this.art;
        const row = (y - top) / scale;
        const index = nodeAt((x - left) / scale, row);
        if (!finalGap || (index >= 0 && !nodes[index].required)) return index;
        // Only the final column uses the shifted part of the original mask.
        const final = nodeAt((x - left - finalGap) / scale, row);
        return nodes[final]?.required ? final : -1;
    }
    drawMap({ states, highlight, levels, strings }) {
        this.background("LEVEL SELECT BACKGROUND");
        const sheet = this.images.get("LEVEL SELECT OBJECTS");
        const mapNodes = this.images.get("MAP_NODES");
        const { nodes, markers } = this.art;
        const { x, y, scale, finalGap } = this.mapTransform;
        for (const [i, n] of nodes.entries()) {
            const state = states[i];
            const offset = state === "available" ? 4 : state === "cleared" ? 2 : 0;
            const index = offset + Number(n.required);
            const m = markers[index];
            this.batch.draw(
                mapNodes ?? sheet,
                x + (n.x - m.cx) * scale + (n.required ? finalGap : 0),
                y + (n.y - m.cy) * scale,
                m.width * scale,
                m.height * scale,
                mapNodes ? mapSprites[index] : m,
            );
        }
        const n = nodes[highlight];
        if (!n) return;
        const level = levels[n.index];
        // Keep level details inside the paper, clear of the curled top-left corner.
        const left = this.hasMapPaper ? Math.max(this.margin, 56) : this.margin;
        const top = this.hasMapPaper ? 28 : 0;
        const clockX = left - (this.hasMapPaper ? 4 : 0);
        const clockY = top + 60 - (this.hasMapPaper ? 4 : 0);
        const clock = markers[6];
        if (this.statusIcons) {
            const x = clockX + (clock.width - 26) / 2;
            this.batch.draw(this.statusIcons, x, clockY, 26, 32, statusSprites.stopwatch);
        } else {
            this.batch.draw(sheet, clockX, clockY, clock.width, clock.height, clock);
        }
        const separator = this.enhanced ? (this.letters?.has("–") ? "–" : "-") : ":";
        const population = `${level.total} ${strings.lemmings}`;
        const info = `${population} ${separator} ${strings.saveTarget} ${level.required}`;
        for (const [label, y] of [
            [info, 0],
            [strings.levels[level.id], this.hasMapPaper ? 30 : 20],
            [Math.floor(level.seconds / 60) + ":" + pad(level.seconds % 60), 60],
        ]) {
            if (!this.hasMapPaper) this.text(label, left + 32, top + y + 2, MAP_SHADOW, "left");
            this.text(label, left + 30, top + y, this.hasMapPaper ? MAP_INK : BLACK, "left");
        }
    }
    setActors(bank, texture) {
        this.bank = bank;
        this.sheet = { texture, width: bank.width, height: bank.height };
    }
    drawIcon(slot, selected, elapsed) {
        const { icons, clips } = this.art;
        const pose = icons[slot];
        const name = SKILLS[slot]?.toLowerCase() ?? (slot === 8 ? "questionmark" : "armageddon");
        const clip = clips[name] ?? this.bank.animations[name];
        const count = clip.frames.length;
        let frame = Math.floor((pose.frame * count) / pose.length);
        if (selected) frame = (frame + Math.floor((elapsed * count) / clip.duration)) % count;
        const view = clip.frames[frame][pose.view];
        let { left, top, width, height, sheet, origin, baseline } = view;
        let image = this.sheet;
        const scale = clips[name] ? 1 : 0.5;
        if (clips[name]) {
            const file =
                slot === 2 ? "$GREYSCALE0" : slot === 8 ? "_BLACKICONS" + sheet : "~ADDITIVE0";
            image = this.images.get("SHEETS/" + file);
        } else {
            left += (sheet % SHEET_COLUMNS) * SHEET_SIZE;
            top += Math.floor(sheet / SHEET_COLUMNS) * SHEET_SIZE;
        }
        const x = pose.x - origin * scale,
            y = pose.y - baseline - height * scale;
        const source = { x: left, y: top, width, height };
        this.batch.draw(image, x, y, width * scale, height * scale, source, WHITE, slot === 9);
    }
    drawGameplay(game) {
        this.batch.begin();
        this.drawHud(game);
        this.drawEntryMessage(game);
        this.batch.end();
    }
    drawEntryMessage({ entryTime, strings }) {
        if (entryTime < ENTRY_TURN_END - 1 || entryTime >= ENTRY_END) return;
        const remaining = Math.max(0, ENTRY_TURN_END - entryTime);
        const shrink = remaining ** 2;
        // Reach full opacity 150 ms before the one-second zoom ends.
        const fadeIn = this.enhanced ? Math.min(1, (1 - remaining) / 0.85) : 1;
        const fadeOut = Math.min(1, ENTRY_END - entryTime);
        const halfHeight = 760 * shrink;
        const height = 80 + 2 * (this.enhanced ? halfHeight : Math.trunc(halfHeight));
        const scaleY = height / this.art.lineHeight;
        const lineWidth = this.glyphs(strings.letsGo).reduce((w, g) => w + g.width, 0);
        // 0045df65 stretches the complete localized line into a 4:1 rectangle.
        const width = this.enhanced ? lineWidth * scaleY : 320 + 2 * Math.trunc(3040 * shrink);
        this.text(
            strings.letsGo,
            (this.width - width) / 2,
            220 - height / 2,
            // Match the cyan produced when 00472db9 reads 0x0fff as RGB555.
            [1 / 15, 1, 1, Math.min(fadeIn, fadeOut)],
            "left",
            this.enhanced ? scaleY : width / lineWidth,
            scaleY,
            // 0045e0b8 switches to SRC_ALPHA + ONE only during the fade-out.
            fadeOut < 1,
        );
    }
    drawStatusIcons(offset) {
        const { batch, statusIcons } = this;
        const x = offset + 560;
        if (!statusIcons) {
            batch.draw(this.images.get("^OUT"), offset + 557, 15);
            batch.draw(this.images.get("^TIME"), offset + 579, 395);
            batch.draw(this.images.get("^SAVED"), x, 53);
            return;
        }
        batch.draw(statusIcons, offset + 557, 15, 26, 32, statusSprites.lemming);
        batch.draw(statusIcons, offset + 579, 395, 26, 32, statusSprites.stopwatch);
        batch.draw(statusIcons, x, 53, 20, 32, statusSprites.balloon);
    }
    drawHud({
        simulation: sim,
        paused,
        strings,
        hoverSlot,
        skillTime,
        fastForward,
        camera,
        device,
        controls,
        skillLabelTime,
        aim,
        pointer,
        cursorKey,
    }) {
        const batch = this.batch;
        // 0045a48b and 0045b4c9 always draw all ten tabs, even at zero stock.
        for (let i = 0; i < 10; i++) {
            const skill = SKILLS[i],
                count = sim.skills.get(skill);
            const selected =
                (skill === sim.skill && !!count) ||
                (i === 8 && fastForward) ||
                (i === 9 && sim.nukeTime != null);
            const y = 12 + i * 40;
            batch.draw(this.images.get("^TAB"), 18, y);
            if (selected) batch.draw(this.images.get("^TAB_SELECTED"), 18, y);
            this.drawIcon(i, selected, sim.elapsed - skillTime);
            if (count) this.text(pad(count), 66, y + 8, WHITE, "left", 0.5);
        }
        if (controls.showNames) {
            const age = sim.elapsed - skillLabelTime;
            const label = hoverSlot >= 0 ? hoverSlot : SKILLS.indexOf(sim.skill);
            if (label >= 0 && (hoverSlot >= 0 || age < 0.4)) {
                const alpha = hoverSlot >= 0 ? 1 : Math.min(1, (0.4 - age) / 0.2);
                this.text(strings[skillLabels[label]], 20, 400, [1, 1, 1, alpha], "left");
            }
        }
        if (device?.hatch) {
            const zoom = VIEW_DISTANCE / camera.distance;
            this.text(device.hatch.rate, this.width / 2 + device.dx, device.dy - 44 * zoom);
        }
        const offset = this.width - 640;
        this.drawStatusIcons(offset);
        const out = sim.lemmings.reduce((n, a) => n + Number(a.species !== WEASEL), 0);
        this.text(out, 620 + offset, 15, WHITE, "right");
        this.text(
            sim.saved,
            620 + offset,
            50,
            sim.saved >= sim.level.required ? TARGET_MET : WHITE,
            "right",
        );
        this.text(time(sim.remaining), 560 + offset, 430, WHITE, "left");
        if (paused) this.text(strings.paused, this.width / 2, 422);
        if (sim.nukeTime > sim.elapsed)
            this.text(Math.ceil(sim.nukeTime - sim.elapsed), this.width / 2, 226);
        if (pointer && pointer.pointerType !== "touch" && cursorKey) {
            const { x, y } = aim
                ? { x: this.width / 2 + aim.dx, y: aim.dy }
                : interfacePoint(this.gl.canvas, this.width, pointer.x, pointer.y);
            // initializeGameplayControls draws even the 28 x 28 entrance cursor at 32 x 32.
            batch.draw(this.images.get(cursorKey), x - 16, y - 16, 32, 32);
        }
    }
}
