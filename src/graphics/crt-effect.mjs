import {
    CRT_VERTEX_SHADER,
    SERENITY_FRAGMENT_SHADER,
    SERENITY_SETTINGS,
    serenitySourcePoint,
} from "./shaders/serenity-preset.mjs";

export class CrtEffect {
    constructor(canvas) {
        this.canvas = canvas;
        this.enabled = false;
        this.suspended = false;
        this.supported = null;
        this.lost = false;
    }
    get active() {
        return this.enabled && !this.suspended && Boolean(this.gl) && !this.lost;
    }
    setSuspended(suspended) {
        this.suspended = suspended;
        this.updateVisibility();
    }
    setEnabled(enabled) {
        this.enabled = enabled;
        if (enabled && this.supported === null) {
            try {
                this.initialize();
                this.supported = true;
            } catch (error) {
                this.supported = false;
                this.output?.remove();
                this.gl = null;
                console.warn("CRT effect unavailable:", error);
            }
        }
        this.updateVisibility();
    }
    initialize() {
        this.output = this.canvas.ownerDocument.createElement("canvas");
        this.output.className = "crt-output";
        this.output.setAttribute("aria-hidden", "true");
        this.output.hidden = true;
        this.canvas.parentElement.append(this.output);
        this.gl = this.output.getContext("webgl", {
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
        });
        if (!this.gl) throw new Error("WebGL is not available");
        this.createResources();
        this.output.addEventListener("webglcontextlost", (event) => {
            event.preventDefault();
            this.lost = true;
            this.updateVisibility();
        });
        this.output.addEventListener("webglcontextrestored", () => {
            try {
                this.createResources();
                this.lost = false;
            } catch (error) {
                console.warn("Unable to restore CRT effect:", error);
            }
            this.updateVisibility();
        });
    }
    compile(type, source) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const message = gl.getShaderInfoLog(shader);
            gl.deleteShader(shader);
            throw new Error(message);
        }
        return shader;
    }
    createResources() {
        const gl = this.gl;
        const vertex = this.compile(gl.VERTEX_SHADER, CRT_VERTEX_SHADER);
        const fragment = this.compile(gl.FRAGMENT_SHADER, SERENITY_FRAGMENT_SHADER);
        this.program = gl.createProgram();
        gl.attachShader(this.program, vertex);
        gl.attachShader(this.program, fragment);
        gl.linkProgram(this.program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        if (!gl.getProgramParameter(this.program, gl.LINK_STATUS))
            throw new Error(gl.getProgramInfoLog(this.program));
        gl.useProgram(this.program);
        this.buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            gl.STATIC_DRAW,
        );
        const position = gl.getAttribLocation(this.program, "position");
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
        this.texture = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.uniform1i(gl.getUniformLocation(this.program, "tDiffuse"), 0);
        for (const [name, value] of Object.entries(SERENITY_SETTINGS))
            gl.uniform1f(gl.getUniformLocation(this.program, name), value);
        this.scanlineCount = gl.getUniformLocation(this.program, "scanlineCount");
        this.textureWidth = 0;
        this.textureHeight = 0;
    }
    updateVisibility() {
        this.canvas.style.opacity = this.active ? "0" : "";
        if (this.output) this.output.hidden = !this.active;
    }
    resize() {
        if (!this.active) return;
        const rect = this.canvas.getBoundingClientRect();
        const parent = this.canvas.parentElement.getBoundingClientRect();
        const ratio = globalThis.devicePixelRatio || 1;
        const width = Math.max(1, Math.round(rect.width * ratio));
        const height = Math.max(1, Math.round(rect.height * ratio));
        if (this.output.width !== width || this.output.height !== height) {
            this.output.width = width;
            this.output.height = height;
            this.gl.viewport(0, 0, width, height);
        }
        this.output.style.left = `${rect.left - parent.left}px`;
        this.output.style.top = `${rect.top - parent.top}px`;
        this.output.style.width = `${rect.width}px`;
        this.output.style.height = `${rect.height}px`;
    }
    sourcePoint(x, y) {
        if (!this.active || x < 0 || y < 0 || x >= 1 || y >= 1) return { x, y };
        return serenitySourcePoint(x, y);
    }
    present() {
        if (!this.active) return;
        this.resize();
        const gl = this.gl;
        // Scanline count follows the logical image, independent of CSS scaling and pixel density.
        gl.uniform1f(this.scanlineCount, this.canvas.height);
        if (this.textureWidth !== this.canvas.width || this.textureHeight !== this.canvas.height) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.canvas);
            this.textureWidth = this.canvas.width;
            this.textureHeight = this.canvas.height;
        } else {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.canvas);
        }
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    destroy() {
        this.canvas.style.opacity = "";
        this.output?.remove();
        this.releaseResources();
    }
    releaseResources() {
        if (this.gl) {
            this.gl.deleteTexture(this.texture);
            this.gl.deleteBuffer(this.buffer);
            this.gl.deleteProgram(this.program);
        }
    }
}
