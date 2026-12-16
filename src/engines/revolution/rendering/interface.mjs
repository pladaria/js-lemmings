import { SHEET_COLUMNS, SHEET_SIZE } from "../resources/sprites.mjs";
import { SKILLS } from "../simulation.mjs";
import { VIEW_DISTANCE } from "./camera.mjs";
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

function surface(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

function bitmap({ width, height, pixels }) {
    const canvas = surface(width, height);
    const bytes = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    canvas.getContext("2d").putImageData(new ImageData(bytes, width, height), 0, 0);
    return canvas;
}

export function skillAt(x, y) {
    const slot = Math.floor((y - 12) / 40);
    return x >= 18 && x < 90 && slot >= 0 && slot < 10 && y < 44 + 40 * slot ? slot : -1;
}

// Draw the original 640x480 artwork in the center. Only the gameplay HUD
// follows the edges of a wider viewport.
export class RevolutionInterface {
    constructor(canvas, art) {
        this.art = art;
        this.width = Math.round((480 * canvas.width) / canvas.height);
        this.margin = (this.width - 640) >> 1;
        this.layer = surface(this.width, 480);
        this.ctx = this.layer.getContext("2d");
        this.layer.className = "revolution-overlay";
        this.layer.setAttribute("aria-hidden", "true");
        this.video = document.createElement("video");
        this.video.playsInline = true;
        this.video.className = "revolution-overlay";
        this.video.hidden = true;
        canvas.parentElement.append(this.layer, this.video);
        this.resize = new ResizeObserver(() => {
            // The first skill and the level statistics occupy the upper-left corner.
            const rect = canvas.getBoundingClientRect();
            this.layer.classList.toggle("revolution-tight", rect.left < 52 && rect.top < 52);
            for (const element of [this.layer, this.video]) {
                element.style.width = canvas.style.width;
                element.style.height = canvas.style.height;
            }
        });
        this.resize.observe(canvas);
        this.resize.observe(canvas.parentElement);
        this.images = new Map();
        for (const [name, image] of art.images) this.images.set(name, bitmap(image));
        this.fonts = new Map();
        this.cursors = new Map();
        for (const key of this.images.keys()) {
            if (!/^[_^]CUR/.test(key)) continue;
            // Even _CURENT (28 x 28) is drawn in a 32 x 32 quad by initializeGameplayControls.
            const cursor = surface(32, 32);
            cursor.getContext("2d").drawImage(this.images.get(key), 0, 0, 32, 32);
            const url = cursor.toDataURL();
            this.cursors.set(key, "url(" + url + ") 16 16, crosshair");
        }
    }
    destroy() {
        this.resize.disconnect();
        this.layer.remove();
        this.video.remove();
    }
    font(color) {
        if (!this.fonts.has(color)) {
            const source = this.images.get("^FONT");
            const copy = surface(source.width, source.height);
            const ctx = copy.getContext("2d");
            ctx.drawImage(source, 0, 0);
            ctx.globalCompositeOperation = "source-in";
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, copy.width, copy.height);
            this.fonts.set(color, copy);
        }
        return this.fonts.get(color);
    }
    glyphs(value) {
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
    text(value, x, y, color = "white", align = "center", scale = 1) {
        const { lineHeight } = this.art;
        const letters = this.glyphs(value);
        const width = letters.reduce((w, g) => w + g.width, 0) * scale;
        if (align === "center") x -= Math.floor(width / 2);
        if (align === "right") x -= width;
        const font = this.font(color);
        for (const g of letters) {
            if (!g.width) continue;
            const w = g.width * scale;
            const h = lineHeight * scale;
            if (g.inverted) {
                this.ctx.save();
                this.ctx.translate(x + w, y + h);
                this.ctx.scale(-1, -1);
                this.ctx.drawImage(font, g.x, g.y, g.width, lineHeight, 0, 0, w, h);
                this.ctx.restore();
            } else {
                this.ctx.drawImage(font, g.x, g.y, g.width, lineHeight, x, y, w, h);
            }
            x += w;
        }
        return width;
    }
    clear() {
        this.ctx.clearRect(0, 0, this.width, 480);
    }
    background(name) {
        this.ctx.fillStyle = "black";
        this.ctx.fillRect(0, 0, this.width, 480);
        if (name) this.ctx.drawImage(this.images.get(name), this.margin, 0);
    }
    drawMenu(game) {
        const { screen, focus, strings, simulation: sim, volumes } = game;
        this.buttons = [];
        const ctx = this.ctx;
        const center = this.margin + 320;
        const playing =
            screen === Screen.PAUSE ||
            screen === Screen.CONTROLS ||
            (screen === Screen.AUDIO && game.audioReturn === Screen.PAUSE);
        if (playing) {
            this.drawHud(game);
            ctx.fillStyle = "rgba(0,0,0,.55)";
            ctx.fillRect(0, 0, this.width, 480);
        } else if (screen === Screen.MAP) this.drawMap(game);
        else if (screen === Screen.LOADING || screen === Screen.MOVIE) {
            this.background();
            if (screen === Screen.LOADING) this.text(strings.loadingLevel, center, 225);
            return;
        } else {
            const main = [Screen.MAIN, Screen.LANGUAGE, Screen.AUDIO].includes(screen);
            this.background(main ? "MAIN_LOGO" : "SMALL_BACK");
        }
        if (screen === Screen.NEW) {
            const lines = this.wrapText(strings.confirmNewGame, 600);
            const first = 250 - (lines.length - 1) * this.art.lineHeight;
            lines.forEach((line, i) =>
                this.text(line, center, first + i * this.art.lineHeight, "red"),
            );
        }
        if (screen === Screen.SUCCESS || screen === Screen.FAILURE) {
            const title = screen === Screen.SUCCESS ? strings.success : strings.failure;
            title.split("\n").forEach((line, i) => this.text(line, center, 220 + i * 29, "red"));
            this.text(strings.needed + " " + sim.level.required, center, 280, "red");
            this.text(strings.rescued + " " + sim.saved, center, 310, "red");
        }
        const audio = screen === Screen.AUDIO;
        const top = playing ? 100 : (starts[screen] ?? 320);
        menuRows(game).forEach((label, i) => {
            const y = top + i * this.art.lineHeight * (audio ? 2 : 1);
            const color = focus === i ? "#ffff00" : "white";
            const width = this.text(label, center, y, color);
            const slider = audio && i < 2;
            if (slider) {
                const value = i ? volumes.effects : volumes.music;
                const left = center - 88;
                for (let j = 0; j < 16; j++) {
                    ctx.fillStyle = j < Math.round(value * 16) ? "#00ff00" : "red";
                    ctx.fillRect(left + j * 11, y + 37, 8, 12);
                }
                ctx.drawImage(this.images.get("_BTN_LEFT"), left - 24, y + 35);
                ctx.drawImage(this.images.get("_BTN_RIGHT"), left + 184, y + 35);
            }
            this.buttons.push({ y, width: slider ? 230 : width, height: slider ? 58 : 29 });
        });
    }
    buttonAt(x, y) {
        return this.buttons.findIndex(
            (b) =>
                Math.abs(x - this.width / 2) <= b.width / 2 + 4 && y >= b.y && y < b.y + b.height,
        );
    }
    drawMap({ states, highlight, levels, strings }) {
        this.background("LEVEL SELECT BACKGROUND");
        const sheet = this.images.get("LEVEL SELECT OBJECTS");
        const { nodes, markers } = this.art;
        for (const [i, n] of nodes.entries()) {
            const state = states[i];
            const offset = state === "available" ? 4 : state === "cleared" ? 2 : 0;
            const m = markers[offset + Number(n.required)];
            this.ctx.drawImage(
                sheet,
                m.x,
                m.y,
                m.width,
                m.height,
                this.margin + n.x - m.cx,
                n.y - m.cy,
                m.width,
                m.height,
            );
        }
        const n = nodes[highlight];
        if (!n) return;
        const level = levels[n.index];
        const marker = markers[6];
        this.ctx.drawImage(
            sheet,
            marker.x,
            marker.y,
            marker.width,
            marker.height,
            this.margin,
            60,
            marker.width,
            marker.height,
        );
        const info =
            level.total +
            " " +
            strings.lemmings +
            " : " +
            strings.saveTarget +
            " " +
            level.required;
        for (const [label, y] of [
            [info, 0],
            [strings.levels[level.id], 20],
            [Math.floor(level.seconds / 60) + ":" + pad(level.seconds % 60), 60],
        ]) {
            this.text(label, this.margin + 32, y + 2, "#dc3232", "left");
            this.text(label, this.margin + 30, y, "black", "left");
        }
    }
    setActors(bank) {
        this.bank = bank;
        this.sheet = bitmap(bank);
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
        if (slot === 9) this.ctx.globalCompositeOperation = "lighter";
        this.ctx.drawImage(image, left, top, width, height, x, y, width * scale, height * scale);
        this.ctx.globalCompositeOperation = "source-over";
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
        cursorKey,
    }) {
        this.clear();
        const ctx = this.ctx;
        // 0045a48b and 0045b4c9 always draw all ten tabs, even at zero stock.
        for (let i = 0; i < 10; i++) {
            const skill = SKILLS[i],
                count = sim.skills.get(skill);
            const selected =
                (skill === sim.skill && !!count) ||
                (i === 8 && fastForward) ||
                (i === 9 && sim.nukeTime != null);
            const y = 12 + i * 40;
            ctx.drawImage(this.images.get("^TAB"), 18, y);
            if (selected) ctx.drawImage(this.images.get("^TAB_SELECTED"), 18, y);
            this.drawIcon(i, selected, sim.elapsed - skillTime);
            if (count) this.text(pad(count), 66, y + 8, "white", "left", 0.5);
        }
        if (controls.showNames) {
            const age = sim.elapsed - skillLabelTime;
            const label = hoverSlot >= 0 ? hoverSlot : SKILLS.indexOf(sim.skill);
            if (label >= 0 && (hoverSlot >= 0 || age < 0.4)) {
                if (hoverSlot < 0) ctx.globalAlpha = Math.min(1, (0.4 - age) / 0.2);
                this.text(strings[skillLabels[label]], 20, 400, "white", "left");
                ctx.globalAlpha = 1;
            }
        }
        if (device?.hatch) {
            const zoom = VIEW_DISTANCE / camera.distance;
            this.text(device.hatch.rate, this.width / 2 + device.dx, device.dy - 44 * zoom);
        }
        const offset = this.width - 640;
        ctx.drawImage(this.images.get("^OUT"), offset + 557, 15);
        ctx.drawImage(this.images.get("^SAVED"), offset + 560, 53);
        ctx.drawImage(this.images.get("^TIME"), offset + 579, 395);
        const out = sim.lemmings.reduce((n, a) => n + Number(a.species !== WEASEL), 0);
        this.text(out, 620 + offset, 15, "white", "right");
        this.text(
            sim.saved,
            620 + offset,
            50,
            sim.saved >= sim.level.required ? "#ff3f3f" : "white",
            "right",
        );
        this.text(time(sim.remaining), 560 + offset, 430, "white", "left");
        if (aim && cursorKey) {
            const image = this.images.get(cursorKey);
            ctx.drawImage(
                image,
                Math.round(this.width / 2 + aim.dx) - 16,
                Math.round(aim.dy) - 16,
                32,
                32,
            );
        }
        if (paused) this.text(strings.paused, this.width / 2, 422);
        if (sim.nukeTime > sim.elapsed)
            this.text(Math.ceil(sim.nukeTime - sim.elapsed), this.width / 2, 226);
    }
}
