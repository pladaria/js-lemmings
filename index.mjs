import { LemmingsApp } from "./src/app.mjs";
const app = new LemmingsApp(document.querySelector("canvas"));
app.start().catch((error) => app.fail(error));
