/** Game URLs work both through browser history and as independently hosted HTML pages. */
export class PageNavigation {
    constructor({ baseURL = new URL("../../", import.meta.url), window = globalThis.window } = {}) {
        this.baseURL = baseURL;
        this.window = window;
        this.onPopState = () => this.onChange(this.current());
    }
    url(id = null) {
        return new URL(id ? `${encodeURIComponent(id)}/` : "./", this.baseURL).href;
    }
    open(id = null) {
        const url = this.url(id);
        if (url !== this.window.location.href) this.window.history.pushState(null, "", url);
        return this.onChange(id);
    }
    current() {
        const path = this.window.location.pathname;
        const base = new URL(this.baseURL).pathname;
        if (!path.startsWith(base)) return null;
        const relative = path.slice(base.length).replace(/(?:\/index\.html|\/)$/, "");
        return relative && relative !== "index.html" ? relative : null;
    }
    start(onChange) {
        this.onChange = onChange;
        this.window.addEventListener("popstate", this.onPopState);
    }
    destroy() {
        this.window.removeEventListener("popstate", this.onPopState);
    }
}
