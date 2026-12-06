import { LemmingsApp } from "./src/app.mjs";
import { CanvasDisplay } from "./src/platform/display.mjs";

const canvas = document.querySelector("canvas");
const app = new LemmingsApp(canvas);
new CanvasDisplay(canvas, document.querySelector(".display-options"), () => {
    const position = app.updateBrowserCursor();
    if (position) Object.assign(app.pointer, position);
});
app.start().catch((error) => app.fail(error));
