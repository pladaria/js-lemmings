import assert from "node:assert/strict";
import { test } from "node:test";

import { LemmingsApp } from "../src/app.mjs";
import { GAMES } from "../src/catalog.mjs";

class Element extends EventTarget {
    constructor(document) {
        super();
        this.ownerDocument = document;
        this.children = [];
        this.style = {};
        this.attributes = {};
        this.focusCount = 0;
    }
    append(...children) {
        this.children.push(...children);
    }
    replaceChildren(...children) {
        this.children = children;
    }
    setAttribute(name, value) {
        this.attributes[name] = value;
    }
    focus() {
        this.focusCount++;
    }
}
function deferred() {
    let resolve;
    const promise = new Promise((done) => (resolve = done));
    return { promise, resolve };
}
async function application(
    games,
    engineLoader,
    { navigation = null, initialGame = null, ...options } = {},
) {
    const document = { createElement: () => new Element(document) };
    const canvas = new Element(document);
    const launcher = new Element(document);
    launcher.hidden = true;
    const loading = new Element(document);
    const button = new Element(document);
    const elements = {
        "#game-options": new Element(document),
        "#launcher-options": new Element(document),
        "[name=gameSelection]": button,
    };
    const controls = { querySelector: (selector) => elements[selector] };
    const effect = {
        enabled: true,
        suspended: false,
        setSuspended(value) {
            this.suspended = value;
        },
        destroy() {
            this.destroyed = true;
        },
    };
    const app = new LemmingsApp(canvas, {
        ...options,
        launcher,
        loading,
        controls,
        effect,
        games,
        engineLoader,
        navigation,
    });
    app.display = {
        setCanvas(canvas, game) {
            this.game = game;
        },
        resize() {},
        setOpen() {},
        destroy() {
            this.destroyed = true;
        },
    };
    await app.start(initialGame);
    return { app, canvas, launcher, loading, button, effect };
}
function gameEntry(id, load = async () => ({ id })) {
    return { id, title: id, year: 1991, engine: "test", supported: true, load };
}
function engineInstances(start = async () => {}) {
    const instances = [];
    class Engine {
        constructor(canvas, options) {
            this.canvas = canvas;
            this.options = options;
            this.pointer = {};
            this.destroyCount = 0;
            instances.push(this);
        }
        start() {
            return start(this);
        }
        destroy() {
            this.destroyCount++;
        }
        updateBrowserCursor() {
            return { x: 10, y: 20 };
        }
    }
    return { Engine, instances };
}

test("the catalog registers all nine editions", () => {
    assert.equal(new Set(GAMES.map(({ id }) => id)).size, 9);
    assert.deepEqual(
        GAMES.filter(({ supported }) => supported).map(({ id }) => id),
        [
            "lemmings",
            "oh-no-more-lemmings",
            "xmas-1991",
            "xmas-1992",
            "holiday-1993",
            "holiday-1994",
            "lemmings-2",
            "the-lemmings-chronicles",
            "revolution",
        ],
    );
    assert.equal(GAMES.find(({ id }) => id === "lemmings-2").engine, "tribes");
    const chronicles = GAMES.find(({ id }) => id === "the-lemmings-chronicles");
    assert.equal(chronicles.engine, "chronicles");
    assert.equal(chronicles.supported, true);
    for (const game of GAMES.filter(
        ({ supported, id }) =>
            supported && !["lemmings-2", "the-lemmings-chronicles", "revolution"].includes(id),
    ))
        assert.equal(game.engine, "classic");
});

test("the selector loads lazily and switching games preserves the shared presentation", async () => {
    let loads = 0;
    const games = [
        gameEntry("first", async () => {
            loads++;
            return { id: "first" };
        }),
        {
            id: "pending",
            title: "Pending",
            year: 1994,
            engine: "test",
            supported: false,
        },
    ];
    const { Engine, instances } = engineInstances();
    const { app, canvas, launcher, button, effect } = await application(games, async () => Engine);
    try {
        assert.equal(loads, 0);
        assert.equal(canvas.hidden, true);
        assert.equal(launcher.hidden, false);
        assert.equal(app.selectedId, null);
        assert.equal(app.display.game, undefined);
        assert.equal(app.gameControls.hidden, true);
        assert.equal(app.launcherControls.hidden, false);
        assert.equal(app.launcher.buttons.get("pending").button.disabled, true);
        assert.equal(await app.launch("pending"), false);
        assert.equal(loads, 0);
        assert.equal(await app.launch("first"), true);
        assert.equal(instances.length, 1);
        assert.equal(instances[0].options.definition.id, "first");
        assert.equal(instances[0].options.effect, effect);
        assert.equal(instances[0].options.musicVolume, 0.5);
        assert.equal(canvas.hidden, false);
        assert.equal(launcher.hidden, true);
        assert.equal(effect.suspended, false);
        assert.equal(app.selectedId, "first");
        assert.equal(app.display.game, games[0]);
        assert.equal(app.gameControls.hidden, false);
        assert.equal(app.launcherControls.hidden, true);
        app.refreshPointer();
        assert.deepEqual(instances[0].pointer, { x: 10, y: 20 });
        button.dispatchEvent(new Event("click"));
        assert.equal(instances[0].destroyCount, 1);
        assert.equal(canvas.hidden, true);
        assert.equal(effect.suspended, true);
        assert.equal(effect.enabled, true);
        assert.equal(effect.destroyed, undefined);
        assert.equal(app.selectedId, null);
        assert.equal(app.display.game, undefined);
        assert.equal(app.gameControls.hidden, true);
        assert.equal(app.launcherControls.hidden, false);
        assert.equal(await app.launch("first"), true);
        assert.equal(instances.length, 2);
        const selectedButton = app.launcher.buttons.get("first").button;
        const previousFocus = selectedButton.focusCount;
        // A callback retained by the previous engine cannot close the current game.
        instances[0].options.onExit();
        assert.equal(app.currentGame, instances[1]);
        instances[1].options.onExit();
        assert.equal(app.currentGame, null);
        assert.equal(canvas.hidden, true);
        assert.equal(launcher.hidden, false);
        assert.equal(effect.suspended, true);
        assert.equal(selectedButton.focusCount, previousFocus + 1);
    } finally {
        app.destroy();
    }
    assert.equal(instances[1].destroyCount, 1);
    assert.equal(effect.destroyed, true);
    assert.equal(app.display.destroyed, true);
});

test("edition audio gains override app defaults without affecting the next game's gains", async () => {
    const { Engine, instances } = engineInstances();
    const { app } = await application(
        [
            gameEntry("custom", async () => ({ audio: { musicVolume: 1, effectsVolume: 1 } })),
            gameEntry("classic"),
        ],
        async () => Engine,
        { musicVolume: 0.25, effectsVolume: 0.4 },
    );
    try {
        await app.launch("custom");
        assert.equal(instances[0].options.musicVolume, 1);
        assert.equal(instances[0].options.effectsVolume, 1);
        await app.launch("classic");
        assert.equal(instances[1].options.musicVolume, 0.25);
        assert.equal(instances[1].options.effectsVolume, 0.4);
    } finally {
        app.destroy();
    }
});

test("a partial edition audio override preserves the other gain and supports zero", async () => {
    const { Engine, instances } = engineInstances();
    const { app } = await application(
        [
            gameEntry("music-muted", async () => ({ audio: { musicVolume: 0 } })),
            gameEntry("effects-muted", async () => ({ audio: { effectsVolume: 0 } })),
        ],
        async () => Engine,
        { musicVolume: 0.25, effectsVolume: 0.4 },
    );
    try {
        await app.launch("music-muted");
        assert.equal(instances[0].options.musicVolume, 0);
        assert.equal(instances[0].options.effectsVolume, 0.4);
        await app.launch("effects-muted");
        assert.equal(instances[1].options.musicVolume, 0.25);
        assert.equal(instances[1].options.effectsVolume, 0);
    } finally {
        app.destroy();
    }
});

test("cancelled and superseded edition loads cannot install a stale game", async () => {
    const first = deferred();
    const second = deferred();
    const { Engine, instances } = engineInstances();
    const { app, launcher, loading, canvas } = await application(
        [gameEntry("first", () => first.promise), gameEntry("second", () => second.promise)],
        async () => Engine,
    );
    try {
        const oldLaunch = app.launch("first");
        assert.equal(launcher.hidden, true);
        assert.equal(canvas.hidden, true);
        assert.equal(loading.hidden, false);
        assert.equal(loading.textContent, "Loading first…");
        const newLaunch = app.launch("second");
        assert.equal(loading.textContent, "Loading second…");
        assert.equal(app.display.game.id, "second");
        second.resolve({ id: "second" });
        assert.equal(await newLaunch, true);
        assert.equal(loading.hidden, true);
        first.resolve({ id: "first" });
        assert.equal(await oldLaunch, false);
        assert.equal(instances.length, 1);
        assert.equal(app.currentGame.options.definition.id, "second");
        app.returnToLauncher();
        assert.equal(instances[0].destroyCount, 1);
    } finally {
        app.destroy();
    }
});

test("direct pages launch immediately and selector links preserve native modified clicks", async () => {
    const navigation = {
        url: (id) => `https://example.test/js-lemmings/${id}/`,
        start(onChange) {
            this.onChange = onChange;
        },
        open(id = null) {
            this.last = this.onChange(id);
            return this.last;
        },
        destroy() {
            this.destroyed = true;
        },
    };
    const { Engine, instances } = engineInstances();
    const { app, launcher, canvas } = await application(
        [gameEntry("first"), gameEntry("second")],
        async () => Engine,
        { navigation, initialGame: "second" },
    );
    try {
        assert.equal(app.currentGame, instances[0]);
        assert.equal(launcher.children.length, 0);
        assert.equal(instances[0].options.definition.id, "second");
        instances[0].options.onExit();
        assert.equal(launcher.hidden, false);
        assert.equal(canvas.hidden, true);
        const link = app.launcher.buttons.get("first").button;
        assert.equal(link.href, "https://example.test/js-lemmings/first/");
        const modified = Object.assign(new Event("click", { cancelable: true }), {
            button: 0,
            ctrlKey: true,
        });
        link.dispatchEvent(modified);
        assert.equal(modified.defaultPrevented, false);
        assert.equal(app.currentGame, null);
        const click = Object.assign(new Event("click", { cancelable: true }), { button: 0 });
        link.dispatchEvent(click);
        await navigation.last;
        assert.equal(click.defaultPrevented, true);
        assert.equal(app.currentGame.options.definition.id, "first");
        assert.equal(instances[0].destroyCount, 1);
    } finally {
        app.destroy();
    }
    assert.equal(navigation.destroyed, true);
});

test("returning during engine startup stops it and does not refocus the hidden canvas", async () => {
    const started = deferred();
    const finish = deferred();
    const { Engine, instances } = engineInstances(async () => {
        started.resolve();
        await finish.promise;
    });
    const { app, canvas, launcher, loading } = await application(
        [gameEntry("first")],
        async () => Engine,
    );
    try {
        const launch = app.launch("first");
        await started.promise;
        assert.equal(loading.hidden, false);
        assert.equal(launcher.hidden, true);
        app.returnToLauncher();
        assert.equal(loading.hidden, true);
        assert.equal(launcher.hidden, false);
        finish.resolve();
        assert.equal(await launch, false);
        assert.equal(instances[0].destroyCount, 1);
        assert.equal(canvas.hidden, true);
        assert.equal(canvas.focusCount, 0);
        assert.equal(app.currentGame, null);
    } finally {
        app.destroy();
    }
});

test("load errors return to the selector and are reported only in the console", async () => {
    const error = new Error("Missing game assets");
    const errors = [];
    const previousError = console.error;
    const { app, launcher, canvas } = await application(
        [
            gameEntry("broken", async () => {
                throw error;
            }),
        ],
        async () => {
            throw error;
        },
    );
    console.error = (...args) => errors.push(args);
    try {
        assert.equal(await app.launch("broken"), false);
        assert.equal(app.loading.hidden, true);
        assert.equal(canvas.hidden, true);
        assert.equal(launcher.hidden, false);
        assert.equal(app.launcher.buttons.get("broken").button.disabled, false);
        assert.equal(errors.length, 1);
        assert.equal(errors[0][1], error);
    } finally {
        console.error = previousError;
        app.destroy();
    }
});
