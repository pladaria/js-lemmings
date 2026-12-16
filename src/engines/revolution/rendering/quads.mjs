import { createProgram } from "./program.mjs";

const VERTEX = `#version 300 es
layout(location = 0) in vec4 destination;
layout(location = 1) in vec4 source;
layout(location = 2) in vec4 tint;
uniform vec2 viewport;
out vec2 pixel;
flat out vec4 bounds;
flat out vec4 color;

void main() {
    vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
    vec2 point = destination.xy + corner * destination.zw;
    gl_Position = vec4(point / viewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
    pixel = source.xy + corner * source.zw;
    vec2 end = source.xy + source.zw;
    bounds = vec4(min(source.xy, end) + 0.5, max(source.xy, end) - 0.5);
    color = tint;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D atlas;
uniform bool mask;
uniform float distanceRange;
uniform float outlineWidth;
uniform vec4 outlineColor;
in vec2 pixel;
flat in vec4 bounds;
flat in vec4 color;
out vec4 result;

void main() {
    // Limit bilinear filtering to the current glyph or sprite within a sheet.
    vec2 uv = clamp(pixel, bounds.xy, bounds.zw) / vec2(textureSize(atlas, 0));
    vec4 texel = texture(atlas, uv);
    if (distanceRange > 0.0) {
        // The median of the three distances preserves corners. Convert the
        // distance from atlas pixels to screen pixels for a one-pixel edge.
        float distance = max(min(texel.r, texel.g), min(max(texel.r, texel.g), texel.b)) - 0.5;
        vec2 scale = 1.0 / fwidth(pixel);
        float range = max(0.5 * distanceRange * (scale.x + scale.y), 1.0);
        // Only the area outside the fill takes the outline color and opacity.
        float coverage = distance * range + 0.5;
        float stroke = min(outlineWidth * range / distanceRange, (range - 1.0) * 0.5);
        float fill = clamp(coverage, 0.0, 1.0);
        float edge = (clamp(coverage + stroke, 0.0, 1.0) - fill) * outlineColor.a;
        result = vec4(color.rgb * fill + outlineColor.rgb * edge, fill + edge) * color.a;
        return;
    } else if (mask) texel = vec4(texel.a);
    result = texel * vec4(color.rgb * color.a, color.a);
}`;

const WHITE = [1, 1, 1, 1];
const STRIDE = 12;

// One instance per quad. Only adjacent quads with the same texture and blend
// mode can be grouped without changing the order of translucent layers.
export class QuadBatch {
    constructor(gl, width, height) {
        this.gl = gl;
        this.program = createProgram(gl, VERTEX, FRAGMENT);
        this.setViewport(width, height);
        this.mask = gl.getUniformLocation(this.program, "mask");
        this.distanceRange = gl.getUniformLocation(this.program, "distanceRange");
        this.outlineWidth = gl.getUniformLocation(this.program, "outlineWidth");
        this.outlineColor = gl.getUniformLocation(this.program, "outlineColor");
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        this.buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        this.data = new Float32Array(256 * STRIDE);
        gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.STREAM_DRAW);
        for (let i = 0; i < 3; i++) {
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
            gl.vertexAttribDivisor(i, 1);
        }
        // The HUD shares the level's actor textures, which use nearest sampling in 3D.
        this.sampler = gl.createSampler();
        gl.samplerParameteri(this.sampler, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.samplerParameteri(this.sampler, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.samplerParameteri(this.sampler, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.samplerParameteri(this.sampler, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.textures = [];
        this.white = this.upload({
            width: 1,
            height: 1,
            pixels: new Uint8Array([255, 255, 255, 255]),
        });
        this.video = this.createTexture();
        this.used = 0;
    }
    setViewport(width, height) {
        this.width = width;
        this.height = height;
        const gl = this.gl;
        gl.useProgram(this.program);
        gl.uniform2f(gl.getUniformLocation(this.program, "viewport"), width, height);
    }
    createTexture() {
        const gl = this.gl;
        const texture = gl.createTexture();
        this.textures.push(texture);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        return texture;
    }
    uploadBitmap(image, distanceRange = 0, texture = this.createTexture()) {
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        return { texture, width: image.width, height: image.height, distanceRange };
    }
    uploadIconSheet(image) {
        const gl = this.gl;
        const icon = this.uploadBitmap(image);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        return { ...icon, mipmapped: true };
    }
    upload({ width, height, pixels }, mask = false) {
        const gl = this.gl;
        const texture = this.createTexture();
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            width,
            height,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            pixels,
        );
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        return { texture, width, height, mask };
    }
    begin(clear = false) {
        const gl = this.gl;
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        if (clear) {
            gl.clearColor(0, 0, 0, 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
    }
    setTextOutline(atlasPixels, color, opacity = 1) {
        this.flush();
        this.gl.uniform1f(this.outlineWidth, atlasPixels);
        if (atlasPixels) {
            const [r, g, b, a] = color;
            this.gl.uniform4f(this.outlineColor, r, g, b, a * opacity);
        }
    }
    rect(x, y, width, height, color) {
        this.draw(this.white, x, y, width, height, this.white, color);
    }
    draw(
        image,
        x,
        y,
        width = image.width,
        height = image.height,
        source = image,
        color = WHITE,
        additive = false,
    ) {
        if (image !== this.image || additive !== this.additive || this.used === this.data.length) {
            this.flush();
            this.image = image;
            this.additive = additive;
        }
        const { data, used } = this;
        data[used] = x;
        data[used + 1] = y;
        data[used + 2] = width;
        data[used + 3] = height;
        data[used + 4] = source.x ?? 0;
        data[used + 5] = source.y ?? 0;
        data[used + 6] = source.width;
        data[used + 7] = source.height;
        data.set(color, used + 8);
        this.used += STRIDE;
    }
    flush() {
        if (!this.used) return;
        const gl = this.gl;
        gl.blendFunc(gl.ONE, this.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1i(this.mask, !!this.image.mask);
        gl.uniform1f(this.distanceRange, this.image.distanceRange ?? 0);
        gl.bindSampler(0, this.image.mipmapped ? null : this.sampler);
        gl.bindTexture(gl.TEXTURE_2D, this.image.texture);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.used);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.used / STRIDE);
        this.used = 0;
    }
    end() {
        this.flush();
        this.gl.bindSampler(0, null);
        this.gl.disable(this.gl.BLEND);
    }
    drawVideo(video) {
        const { gl, width, height } = this;
        const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
        const w = video.videoWidth * scale;
        const h = video.videoHeight * scale;
        gl.bindTexture(gl.TEXTURE_2D, this.video);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        this.begin(true);
        this.draw(
            { texture: this.video, width: video.videoWidth, height: video.videoHeight },
            (width - w) / 2,
            (height - h) / 2,
            w,
            h,
        );
        this.end();
    }
    destroy() {
        const gl = this.gl;
        gl.useProgram(null);
        gl.bindVertexArray(null);
        for (const texture of this.textures) gl.deleteTexture(texture);
        gl.deleteSampler(this.sampler);
        gl.deleteVertexArray(this.vao);
        gl.deleteBuffer(this.buffer);
        gl.deleteProgram(this.program);
    }
}
