import assert from "node:assert/strict";
import { test } from "node:test";

import { PageNavigation } from "../src/launcher/navigation.mjs";

class Browser extends EventTarget {
    constructor(url) {
        super();
        this.location = new URL(url);
        this.entries = [url];
        this.position = 0;
        this.history = {
            pushState: (state, title, next) => {
                this.entries.splice(this.position + 1);
                this.entries.push(next);
                this.position++;
                this.location = new URL(next);
            },
        };
    }
    move(delta) {
        this.position += delta;
        this.location = new URL(this.entries[this.position]);
        this.dispatchEvent(new Event("popstate"));
    }
}

test("game routes support Back, Forward and new selections at the root and a Pages prefix", () => {
    for (const baseURL of ["https://example.test/", "https://example.test/js-lemmings/"]) {
        const window = new Browser(baseURL);
        const navigation = new PageNavigation({ baseURL, window });
        const screens = [];
        navigation.start((id) => screens.push(id));
        assert.equal(navigation.current(), null);
        navigation.open("lemmings");
        assert.equal(window.location.href, `${baseURL}lemmings/`);
        navigation.open("xmas-1991");
        assert.equal(window.location.href, `${baseURL}xmas-1991/`);
        navigation.open();
        assert.equal(window.location.href, baseURL);
        window.move(-1);
        assert.equal(navigation.current(), "xmas-1991");
        window.move(-1);
        assert.equal(navigation.current(), "lemmings");
        window.move(1);
        assert.equal(navigation.current(), "xmas-1991");
        assert.deepEqual(screens, [
            "lemmings",
            "xmas-1991",
            null,
            "xmas-1991",
            "lemmings",
            "xmas-1991",
        ]);
        navigation.open("lemmings");
        assert.equal(window.entries.length, 4);
        navigation.destroy();
        window.move(-1);
        assert.equal(screens.length, 7);
    }
});

test("direct game index pages resolve to the same edition", () => {
    const baseURL = "https://example.test/js-lemmings/";
    for (const [path, expected] of [
        ["index.html", null],
        ["lemmings/", "lemmings"],
        ["lemmings/index.html", "lemmings"],
        ["xmas-1991/", "xmas-1991"],
    ]) {
        const navigation = new PageNavigation({ baseURL, window: new Browser(baseURL + path) });
        assert.equal(navigation.current(), expected);
    }
});
