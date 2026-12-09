import { ObjectGraphicFlags } from "../map-flags.mjs";
import { IndexedSurface } from "./indexed-surface.mjs";
import { TribesLemmingGraphics } from "./lemmings.mjs";
import { TribesTextGraphics } from "./text.mjs";

/** Indexed 320x200 VGA composition; the 320x160 playfield cannot draw over the panel. */
export class TribesGameplayGraphics {
    constructor(common, art, tables) {
        this.art = art;
        this.tables = tables;
        this.lemmings = new TribesLemmingGraphics(common, tables);
        this.text = new TribesTextGraphics(art, tables);
        this.field = new IndexedSurface(320, 160);
        this.panel = new IndexedSurface(320, 40);
        this.surface = new IndexedSurface(320, 200);
    }

    draw(simulation, { command = 0, pointer = null, fanFrame = null, label = null } = {}) {
        const world = simulation.world;
        const { x, y } = world.viewportOrigin;
        world.drawTerrain(this.field);
        for (const object of world.objects) {
            for (const part of object.parts) {
                if (!(part.graphic & ObjectGraphicFlags.SPRITE)) continue;
                const bank =
                    part.graphic & ObjectGraphicFlags.BUILTIN_BANK
                        ? part.graphic & ObjectGraphicFlags.INTERNAL_BANK
                            ? world.common.internal
                            : world.common.masks
                        : world.style.sprites;
                const frame =
                    bank.animations[part.graphic & ObjectGraphicFlags.ANIMATION_INDEX_MASK][
                        part.displayFrame ?? part.frame
                    ];
                this.field.drawFrame(frame, part.x - x, part.y - y);
            }
            if (object.transport?.exhaust)
                this.drawEffect(this.field, object.transport.exhaust, x, y);
        }
        simulation.fill.draw(this.field, x, y);
        for (const lemming of simulation.lemmings)
            this.lemmings.drawEffects(this.field, lemming, x, y);
        for (const effect of simulation.effects) this.drawEffect(this.field, effect, x, y);
        simulation.projectiles.draw(this.field, x, y);
        simulation.ropes.draw(this.field, x, y);
        for (const splash of simulation.splashes)
            if (splash.visible)
                this.drawEffect(
                    this.field,
                    {
                        sprite: 14,
                        frame: splash.displayFrame,
                        x: splash.x,
                        y: splash.y,
                    },
                    x,
                    y,
                );
        for (const lemming of simulation.lemmings) this.lemmings.draw(this.field, lemming, x, y);
        this.drawPanel(simulation, command, label);
        this.surface.draw(this.field, 0, 0);
        this.surface.draw(this.panel, 0, 160);
        if (pointer) {
            const index =
                fanFrame === null
                    ? pointer.y < 168 && simulation.lemmingsAt(pointer.x + x, pointer.y + y).length
                        ? 1
                        : 0
                    : fanFrame + 2;
            this.surface.draw(this.art.pointers[index], pointer.x - 8, pointer.y - 8, {
                transparent: true,
            });
        }
        return this.surface;
    }

    drawEffect(surface, effect, originX, originY) {
        surface.drawFrame(
            this.lemmings.internal.animations[effect.sprite][effect.frame],
            effect.x - originX,
            effect.y - originY,
        );
    }

    /** VGA:3d64/3f70. Original button tiles, icon anchors and two overlaid decimal digit shapes. */
    drawPanel(simulation, command, label) {
        const { art, panel } = this;
        panel.clear(143);
        for (const [index, slot] of this.tables.panelLayout.entries()) {
            panel.draw(index < 8 ? art.skillBackground : art.commandBackground, slot.x, slot.y);
            if (index < 8) {
                const skill = simulation.world.level.skills[index];
                if (skill !== 0) {
                    panel.drawFrame(art.icons[skill - 1], slot.x + slot.iconX, slot.y + slot.iconY);
                    panel.draw(art.counterBackground, slot.x, 13);
                    const count = simulation.world.skillCounts[index];
                    panel.drawFrame(art.counters[6 + Math.floor(count / 10)], slot.x, 13);
                    panel.drawFrame(art.counters[16 + (count % 10)], slot.x, 13);
                }
            } else panel.drawFrame(art.counters[index - 8], slot.x, slot.y);
            if (command === index) panel.drawFrame(art.counters[index < 8 ? 5 : 4], slot.x, slot.y);
        }
        panel.drawFrame(art.icons[51], 120, 1);
        panel.drawFrame(art.icons[52], 160, 1);
        panel.drawFrame(art.icons[53], 208, 1);
        const alive = simulation.population - simulation.inactive + simulation.saved;
        this.text.drawSmall(panel, String(alive).padStart(2, "0"), 136, 1);
        this.text.drawSmall(panel, String(simulation.saved).padStart(2, "0"), 184, 1);
        const seconds = simulation.world.timeSeconds;
        this.text.drawSmall(
            panel,
            `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
            224,
            1,
        );
        const name =
            label ??
            (command < 8
                ? this.tables.skillNames[simulation.world.level.skills[command]]
                : this.tables.panelCommandNames[command - 8]);
        this.text.drawSmall(panel, name.padEnd(13).slice(0, 13), 0, 1);
    }
}
