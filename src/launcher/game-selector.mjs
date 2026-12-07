/** The library is independent of every game's original menus and rendering resolution. */
export class GameSelector {
    constructor(root, games, onSelect, gameURL = null) {
        this.root = root;
        this.buttons = new Map();
        this.listeners = [];
        this.busy = false;
        const document = root.ownerDocument;
        const heading = document.createElement("h1");
        heading.textContent = "JS Lemmings";
        const description = document.createElement("p");
        description.textContent = "Choose a game";
        const grid = document.createElement("div");
        grid.className = "game-list";
        for (const game of games) {
            const link = game.supported && gameURL;
            const button = document.createElement(link ? "a" : "button");
            if (link) button.href = gameURL(game.id);
            else button.type = "button";
            button.className = "game-card";
            button.disabled = !game.supported;
            const year = document.createElement("span");
            year.className = "game-year";
            year.textContent = String(game.year);
            const title = document.createElement("span");
            title.className = "game-title";
            title.textContent = game.title;
            const status = document.createElement("span");
            status.className = "game-status";
            status.textContent = game.supported ? "Play" : "Coming soon";
            button.append(year, title, status);
            const select = (event) => {
                if (this.busy) event.preventDefault();
                else if (!link) onSelect(game.id);
                else if (
                    !event.ctrlKey &&
                    !event.metaKey &&
                    !event.shiftKey &&
                    !event.altKey &&
                    event.button === 0
                ) {
                    event.preventDefault();
                    onSelect(game.id);
                }
            };
            button.addEventListener("click", select);
            this.listeners.push(() => button.removeEventListener("click", select));
            this.buttons.set(game.id, { button, supported: game.supported });
            grid.append(button);
        }
        root.replaceChildren(heading, description, grid);
    }
    setBusy(busy) {
        this.busy = busy;
        this.root.setAttribute("aria-busy", String(busy));
        for (const { button, supported } of this.buttons.values())
            button.disabled = busy || !supported;
    }
    show(selectedId) {
        this.root.hidden = false;
        this.setBusy(false);
        const selected = this.buttons.get(selectedId);
        const entry = selected?.supported
            ? selected
            : [...this.buttons.values()].find(({ supported }) => supported);
        entry?.button.focus();
    }
    hide() {
        this.root.hidden = true;
    }
    destroy() {
        for (const remove of this.listeners) remove();
        this.root.replaceChildren();
    }
}
