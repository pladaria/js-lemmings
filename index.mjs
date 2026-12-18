import { LemmingsApp } from "./src/app.mjs";
import { CanvasDisplay } from "./src/platform/display.mjs";
import { CrtEffect } from "./src/graphics/crt-effect.mjs";
import { bindSaveControls } from "./src/launcher/save-controls.mjs";
import { PageNavigation } from "./src/launcher/navigation.mjs";

const canvas = document.querySelector("canvas");
const controls = document.querySelector(".display-options");
// Freeze relative resource URLs before browser-history navigation changes the document path.
document.querySelector("base").href = new URL("./", import.meta.url).href;
const effect = new CrtEffect(canvas);
const app = new LemmingsApp(canvas, {
    launcher: document.querySelector("#game-selector"),
    loading: document.querySelector("#game-loading"),
    controls,
    effect,
    navigation: new PageNavigation(),
});
app.display = new CanvasDisplay(canvas, controls, () => app.refreshPointer(), effect);
bindSaveControls(controls, () => app.selectedId);
app.start(document.body.dataset.game).catch((error) => app.fail(error));
