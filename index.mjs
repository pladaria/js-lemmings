import { LemmingsApp } from "./src/app.mjs";
const app = new LemmingsApp(
    document.querySelector("canvas"),
    document.querySelector("[role=status]"),
);
app.start().catch((error) => app.fail(error));
