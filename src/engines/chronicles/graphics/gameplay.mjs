import { ChroniclesWorldRenderer } from "./world.mjs";
import { ChroniclesToolbar } from "./toolbar.mjs";
import { ChroniclesCursor } from "./cursor.mjs";

/** A complete indexed gameplay image, ready for Canvas2D and the shared CRT presentation. */
export class ChroniclesGameplayGraphics {
    constructor(banks, common, tribe) {
        this.world = new ChroniclesWorldRenderer(banks);
        this.toolbar = new ChroniclesToolbar(tribe);
        this.cursor = new ChroniclesCursor(common.pointers);
        this.frame = { width: 320, height: 200, pixels: new Uint8Array(320 * 200) };
    }

    render(world, viewport, input, { tutorial = null, statusBadge = null } = {}) {
        const selection = world.toolSelection;
        const scene = this.world.render(world, viewport, {
            selectedActor: input.selectedActor,
            directionSelection:
                input.directionActor && selection.open
                    ? {
                          actor: input.directionActor,
                          direction: selection.preview,
                          permitted: input.directionPermitted,
                          visible: input.directionVisible,
                      }
                    : null,
        });
        const toolbar = this.toolbar.render(world, { fastForward: input.fastForward });
        this.frame.pixels.set(scene.pixels);
        this.frame.pixels.set(toolbar.pixels, scene.pixels.length);
        this.frame.palette = scene.palette;
        tutorial?.render(this.frame);
        statusBadge?.render(this.frame);
        this.cursor.render(this.frame, input.pointer, {
            kind: input.cursorKind,
            pressed: input.primaryHeld,
        });
        return this.frame;
    }
}
