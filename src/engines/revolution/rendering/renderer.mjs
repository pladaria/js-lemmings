import { Action, WEASEL, WATER_LEMMING, ACID_LEMMING } from "../actions.mjs";
import { appendDebris, impactPosition, particleHeight } from "./debris.mjs";
import { stepMesh } from "./builder.mjs";
import {
    cylinderPoint,
    balloonPlacement,
    fishPlacement,
    spriteColumn,
    spriteOrigin,
} from "./actors.mjs";
import { waterAt, surfaceY } from "../water.mjs";
import { waterMesh, waterOpacity, waterGlows, reflections } from "./water.mjs";
import { compose, matrix, partTransform, materialOffset, effectFrame } from "./models.mjs";
import { ATLAS_WIDTH, ATLAS_HEIGHT, COLUMNS } from "../resources/level.mjs";
import { DIGIT_HEIGHT, DIGIT_WIDTH, SHEET_COLUMNS, SHEET_SIZE } from "../resources/sprites.mjs";
import {
    cylinderIndices,
    cylinderMesh,
    gridPoint,
    gateCounter,
    moveGateVertices,
    visibleTerrain,
} from "./cylinder.mjs";

// Camera setup in 0045c67c, 0047ae81 and 0045caa3 of the patched game.
const VERTICAL_FOV = 19.03;
const PITCH = 0.03135770272046 * 2 * Math.PI;
export const VIEW_DISTANCE = 377.516;
export const VIEW_HEIGHT = 96 + 17.392;

export function renderSize({ resolution, aspectRatio }) {
    if (!Number.isInteger(resolution) || resolution < 1 || !["4:3", "16:9"].includes(aspectRatio))
        throw new RangeError("Invalid Revolution rendering configuration");
    return {
        width: Math.round(resolution * (aspectRatio === "4:3" ? 4 / 3 : 16 / 9)),
        height: resolution,
    };
}

const VERTEX = `#version 300 es
in vec3 position;
in vec2 uv;
in vec3 tint;
uniform bool model;
uniform vec4 textureRect;
uniform bool scenery;
uniform bool billboard;
uniform bool glow;
uniform bool water;
uniform mat4 placement;
uniform mat4 localTransform;
out vec3 vertexColor;
uniform vec2 rotation;
uniform vec2 projection;
uniform vec2 camera;
uniform vec2 tilt;
uniform bool sprite;
out vec2 texCoord;
out float facing;

void main() {
    vec3 point = model ? (placement * localTransform * vec4(position, 1.0)).xyz : position;
    if (billboard) {
        vec3 center = (placement * localTransform)[3].xyz;
        point = center + vec3(-position.x * rotation.x, position.y, -position.x * rotation.y);
    }
    float horizontal = -dot(point.xz, rotation);
    float forward = dot(point.xz, vec2(-rotation.y, rotation.x));
    vec2 delta = vec2(point.y - camera.x, camera.y - forward);
    float vertical = dot(delta, tilt);
    float distanceToEye = dot(delta, vec2(-tilt.y, tilt.x));

    // Keep a single clip position write. An early return for pre-projected sprites
    // breaks perspective interpolation on NVIDIA through ANGLE's OpenGL backend.
    vec4 projected = vec4(vec2(horizontal, vertical) * projection,
                          1.004 * distanceToEye - 2.004, distanceToEye);
    if (scenery) {
        float nearPlane = max(1.0, camera.y - 72.0);
        projected.z = ((2000.0 + nearPlane) * distanceToEye - 4000.0 * nearPlane) / (2000.0 - nearPlane);
    }
    gl_Position = sprite ? vec4(position, 1.0) : projected;
    texCoord = textureRect.xy + uv * textureRect.zw;
    vertexColor = (model || water || sprite || glow) ? tint : vec3(1.0);
    facing = (sprite || scenery) ? 1.0 : forward / max(length(point.xz), 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D atlas;
uniform float brightness;
uniform float opacity;
uniform bool glow;
uniform bool scenery;
uniform bool water;
in vec2 texCoord;
in vec3 vertexColor;
in float facing;
out vec4 color;

void main() {
    vec4 texel = water ? vec4(1.0) : texture(atlas, texCoord);
    if (texel.a < ((scenery || glow) ? 0.001 : 0.5)) discard;
    vec3 surface = texel.rgb*vertexColor;
    color = vec4(surface * brightness * (0.72+0.28*max(facing,0.0)), (water || glow) ? opacity*texel.a : texel.a);
}`;

export function perspective(width, height) {
    const focalLength = 1 / Math.tan((VERTICAL_FOV * Math.PI) / 360);
    return [(focalLength * height) / width, focalLength];
}

export class RevolutionRenderer {
    constructor(canvas, world, actors, impact, scenery) {
        const gl = canvas.getContext("webgl2", { alpha: false, antialias: true });
        if (!gl) throw new Error("Lemmings Revolution requires WebGL 2");
        this.gl = gl;
        this.actors = actors;
        this.vertices = world.vertices;
        this.lighting = world.lighting;
        this.targets = [];
        this.buffers = [];
        this.textures = [];
        try {
            this.initialize(world, impact, scenery);
        } catch (error) {
            this.destroy();
            throw error;
        }
    }
    initialize(world, impact, scenery) {
        const gl = this.gl;
        const program = (this.program = gl.createProgram());
        for (const [type, source] of [
            [gl.VERTEX_SHADER, VERTEX],
            [gl.FRAGMENT_SHADER, FRAGMENT],
        ]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
                throw new Error(gl.getShaderInfoLog(shader));
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
            throw new Error(gl.getProgramInfoLog(program));
        gl.useProgram(program);
        this.uniforms = Object.fromEntries(
            [
                "rotation",
                "projection",
                "camera",
                "tilt",
                "brightness",
                "opacity",
                "glow",
                "sprite",
                "model",
                "water",
                "placement",
                "textureRect",
                "billboard",
                "scenery",
                "localTransform",
            ].map((name) => [name, gl.getUniformLocation(program, name)]),
        );
        const mesh = cylinderMesh(world);
        this.counts = mesh.counts;
        this.terrainRevision = 0;
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        for (const [target, bytes] of [
            [gl.ARRAY_BUFFER, mesh.positions],
            [gl.ELEMENT_ARRAY_BUFFER, mesh.indices],
        ]) {
            const buffer = gl.createBuffer();
            if (target === gl.ELEMENT_ARRAY_BUFFER) this.indexBuffer = buffer;
            else if (world.gameplay?.gates.length) {
                this.terrainBuffer = buffer;
                this.originalPositions = mesh.positions;
                this.animatedPositions = mesh.positions.slice();
                this.gatePositions = [];
            }
            this.buffers.push(buffer);
            gl.bindBuffer(target, buffer);
            gl.bufferData(target, bytes, gl.STATIC_DRAW);
        }
        this.bindLayout();
        if (world.gameplay) {
            this.spriteVao = gl.createVertexArray();
            gl.bindVertexArray(this.spriteVao);
            this.spriteBuffer = gl.createBuffer();
            this.buffers.push(this.spriteBuffer);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
            this.bindLayout(true);
            this.sheets = new Map();
            this.impact = impact;
            const banks = new Map(this.actors);
            if (impact) banks.set("impact", impact);
            for (const [species, { width, height, pixels }] of banks) {
                const sheet = gl.createTexture();
                this.sheets.set(species, sheet);
                gl.bindTexture(gl.TEXTURE_2D, sheet);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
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
            }
        }
        for (const pixels of [world.outside, world.inside]) {
            const texture = gl.createTexture();
            this.textures.push(texture);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texImage2D(
                gl.TEXTURE_2D,
                0,
                gl.RGB,
                ATLAS_WIDTH,
                ATLAS_HEIGHT,
                0,
                gl.RGB,
                gl.UNSIGNED_BYTE,
                pixels,
            );
            gl.generateMipmap(gl.TEXTURE_2D);
        }
        this.models = [];
        if (world.gameplay) this.loadModels(world.gameplay, world.scenery, scenery);
        if (world.gameplay?.water.length) {
            this.waterVao = gl.createVertexArray();
            gl.bindVertexArray(this.waterVao);
            this.waterBuffer = gl.createBuffer();
            this.buffers.push(this.waterBuffer);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.waterBuffer);
            for (const [name, offset] of [
                ["position", 0],
                ["tint", 12],
            ]) {
                const index = gl.getAttribLocation(this.program, name);
                gl.enableVertexAttribArray(index);
                gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 24, offset);
            }
        }
        gl.enable(gl.DEPTH_TEST);
    }
    loadModels({ models, gates, schools, water }, layers, scenery) {
        const gl = this.gl;
        const materials = new Map();
        this.background = [];
        const groups = scenery
            ? [...layers, ...models, ...schools.flatMap((s) => s.models)]
            : models;
        const used = new Set(
            groups.flatMap((m) => m.parts.flatMap((p) => p.mesh.batches.map((b) => b.texture))),
        );
        const banks = [...this.actors.values()].map((bank) => bank.textures);
        if (scenery) {
            banks.push(scenery.textures, scenery.effects);
            this.effects = scenery.effects;
            if (water.length) {
                used.add("bubbles");
                used.add("smoke");
                for (const section of water) used.add(section.glow);
            }
        }
        this.materials = materials;
        for (const bank of banks)
            for (const [name, { width, height, pixels }] of bank) {
                if (
                    materials.has(name) ||
                    (!used.has(name) && !name.startsWith("_limit") && name !== "^limit_panel")
                )
                    continue;
                const texture = gl.createTexture();
                this.textures.push(texture);
                materials.set(name, texture);
                gl.bindTexture(gl.TEXTURE_2D, texture);
                const wrap = name.startsWith("models/") ? gl.REPEAT : gl.CLAMP_TO_EDGE;
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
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
                gl.generateMipmap(gl.TEXTURE_2D);
            }
        const data = [];
        this.counters = [];
        for (const [index, gate] of gates.entries()) {
            if (!gate.mode) continue;
            this.counters.push({ index, first: data.length / 8 });
            data.push(...gateCounter(this.vertices, gate));
        }
        this.counterPanel = materials.get("^limit_panel");
        this.counterDigits = Array.from({ length: 10 }, (_, i) => materials.get("_limit" + i));
        for (const model of groups) {
            const background = layers?.includes(model);
            const placement = matrix(model.transform);
            const parts = [];
            for (const { mesh, tracks, parent, label } of model.parts) {
                const batches = [];
                for (const batch of mesh.batches) {
                    const texture = materials.get(batch.texture);
                    if (!texture) throw new Error("Missing texture " + batch.texture);
                    const additive =
                        (background &&
                            (label.includes("additive") || batch.texture.includes("/~"))) ||
                        batch.texture.startsWith("models/pressure_pad/laser") ||
                        batch.texture.endsWith("/teleport_swirl_3") ||
                        batch.texture.includes("/~shaft") ||
                        batch.texture.endsWith("/~speedup");
                    const previous = batches.at(-1);
                    if (previous?.texture === texture) {
                        previous.count += batch.data.length / 8;
                        data.push(...batch.data);
                        continue;
                    }
                    batches.push({
                        texture,
                        effect: scenery?.effects.get(batch.texture),
                        alpha: background && batch.texture.includes("^"),
                        additive,
                        first: data.length / 8,
                        count: batch.data.length / 8,
                    });
                    data.push(...batch.data);
                }
                const part = {
                    placement,
                    rest: matrix(mesh.transform),
                    tracks,
                    model,
                    index: parts.length,
                    billboard: mesh.billboard,
                    materials: model.clips.map(
                        (clip) =>
                            clip.materials.find((track) =>
                                track.references.includes(parts.length + 1),
                            )?.keys,
                    ),
                    batches,
                    lever: model.lever,
                    parent: parts[parent],
                };
                parts.push(part);
                (background ? this.background : this.models).push(part);
            }
        }
        this.modelVao = gl.createVertexArray();
        gl.bindVertexArray(this.modelVao);
        const buffer = gl.createBuffer();
        this.buffers.push(buffer);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        this.bindLayout(true);
    }
    drawModels(simulation, background = false) {
        const gl = this.gl;
        gl.bindVertexArray(this.modelVao);
        gl.uniform1i(this.uniforms.model, 1);
        gl.uniform1f(this.uniforms.brightness, 1);
        for (const part of background ? this.background : this.models) {
            let time = simulation.elapsed;
            let clipIndex = 0;
            const model = part.model;
            if ((model.loop || background) && model.duration) time %= model.duration;
            const gravityPad = simulation.gravityPads[model.gravityPad];
            if (gravityPad) time = gravityPad.startedAt === null ? 0 : time - gravityPad.startedAt;
            if (model.portal !== undefined) {
                const active = simulation.lemmings.some(
                    ({ transfer }) =>
                        transfer?.beam === model.portal && transfer.side === model.side,
                );
                if (!active) continue;
                time %= model.duration;
            }
            const pad = simulation.pads[part.model.pad];
            if (pad) time = pad.pressedAt === null ? 0 : time - pad.pressedAt;
            const trap = simulation.traps[part.model.trap];
            if (trap) {
                const attacking = time < trap.readyAt;
                clipIndex = attacking ? trap.attackClip : trap.idleClip;
                const start = attacking ? trap.readyAt - trap.duration : trap.readyAt;
                time = (time - start) % part.model.clips[clipIndex].duration;
            }
            let placement = part.placement;
            if (model.school !== undefined) {
                const fish = simulation.schools[model.school].fish[model.fish];
                const [x, y] = fish.position;
                if (!waterAt(simulation.water, x, y)) continue;
                placement = fishPlacement(this.vertices, fish);
            }
            const exit = simulation.exits[model.balloon];
            if (exit) {
                if (exit.gone) continue;
                placement = balloonPlacement(this.vertices, exit, placement);
            }
            if (trap?.motion) {
                const { x, y, elapsed } = trap.motion;
                const inner = gridPoint(this.vertices, x, y, 0);
                const outer = gridPoint(this.vertices, x, y, 1);
                const [px, py, pz] = inner.map((v, i) => (v + outer[i]) / 2);
                // Face outward with the same reflected basis as the A3D placement.
                const radius = Math.hypot(px, pz);
                const nx = px / radius,
                    nz = pz / radius;
                placement = matrix([-nz, 0, nx, 0, 1, 0, nx, 0, nz, px, py, pz]);
                time = elapsed % model.clips[clipIndex].duration;
            }
            gl.uniformMatrix4fv(this.uniforms.placement, false, placement);
            const light = simulation.lights[model.light];
            if (light) {
                // Indicators are coplanar with the rear wall of the cylinder.
                gl.enable(gl.POLYGON_OFFSET_FILL);
                gl.polygonOffset(-1, -2);
            }
            const lever = simulation.levers[part.lever];
            if (lever) {
                const remaining = Math.max(0, lever.readyAt - time);
                time = lever.direction === 1 ? lever.duration - remaining : remaining;
            }
            const local = partTransform(part, time, clipIndex);
            part.transform = part.parent ? compose(part.parent.transform, local) : local;
            gl.uniformMatrix4fv(this.uniforms.localTransform, false, part.transform);
            gl.uniform1i(this.uniforms.billboard, !!part.billboard);
            const keys = part.materials[clipIndex];
            const uv = light
                ? [light.enabled ? model.clips[0].materials[0].keys.at(-1).channels[0] : 0, 0]
                : keys
                  ? materialOffset(
                        keys,
                        pad || gravityPad ? simulation.elapsed % model.duration : time,
                    )
                  : [0, 0];
            for (const { texture, first, count, additive, alpha, effect } of part.batches) {
                if (effect)
                    gl.uniform4fv(
                        this.uniforms.textureRect,
                        effectFrame(effect, simulation.elapsed),
                    );
                else gl.uniform4f(this.uniforms.textureRect, uv[0], uv[1], 1, 1);
                if (additive || alpha) {
                    if (
                        pad?.pressed ||
                        gravityPad?.enabled === false ||
                        simulation.speedGates[model.speedGate]?.enabled === false
                    )
                        continue;
                    gl.enable(gl.BLEND);
                    if (additive) gl.blendFunc(gl.ONE, gl.ONE);
                    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                    gl.depthMask(false);
                }
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.drawArrays(gl.TRIANGLES, first, count);
                if (additive || alpha) {
                    gl.depthMask(true);
                    gl.disable(gl.BLEND);
                }
            }
            if (light) {
                gl.disable(gl.POLYGON_OFFSET_FILL);
            }
        }
        gl.uniform1i(this.uniforms.billboard, 0);
        gl.uniform4f(this.uniforms.textureRect, 0, 0, 1, 1);
        gl.uniform1i(this.uniforms.model, 0);
        if (background) return;
        for (const { index, first } of this.counters) {
            const gate = simulation.gates[index];
            const left = Math.max(0, gate.limit - gate.passed);
            const textures = [
                this.counterPanel,
                this.counterDigits[Math.floor(left / 10) % 10],
                this.counterDigits[left % 10],
            ];
            for (const [i, texture] of textures.entries()) {
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.drawArrays(gl.TRIANGLES, first + i * 6, 6);
            }
        }
    }
    bindLayout(tinted = false) {
        const gl = this.gl;
        for (const [name, size, offset] of [
            ["position", 3, 0],
            ["uv", 2, 12],
            ...(tinted ? [["tint", 3, 20]] : []),
        ]) {
            const index = gl.getAttribLocation(this.program, name);
            gl.enableVertexAttribArray(index);
            gl.vertexAttribPointer(index, size, gl.FLOAT, false, tinted ? 32 : 20, offset);
        }
    }
    draw({ column, height, distance }, simulation) {
        const gl = this.gl;
        const width = gl.drawingBufferWidth,
            pixels = gl.drawingBufferHeight;
        gl.viewport(0, 0, width, pixels);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        // The vertices stay fixed. Only the faces bordering solid cells change.
        if (
            simulation &&
            (simulation.terrainRevision !== this.terrainRevision ||
                (this.terrainRevision && this.terrain !== simulation.cells))
        ) {
            const { indices, counts } = cylinderIndices(visibleTerrain(simulation));
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
            this.counts = counts;
            this.terrain = simulation.cells;
            this.terrainRevision = simulation.terrainRevision;
        }
        if (
            simulation &&
            this.terrainBuffer &&
            simulation.gates.some((gate, index) => gate.position !== this.gatePositions[index])
        ) {
            this.animatedPositions.set(this.originalPositions);
            for (const [index, gate] of simulation.gates.entries()) {
                this.gatePositions[index] = gate.position;
                if (gate.position > 0 && gate.position < 1)
                    moveGateVertices(this.animatedPositions, this.originalPositions, gate);
            }
            gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainBuffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.animatedPositions);
        }
        gl.uniform1i(this.uniforms.sprite, 0);
        const angle = (column * Math.PI * 2) / COLUMNS;
        gl.uniform2f(this.uniforms.rotation, Math.cos(angle), Math.sin(angle));
        gl.uniform2f(
            this.uniforms.camera,
            height + (VIEW_HEIGHT * distance) / VIEW_DISTANCE,
            distance,
        );
        gl.uniform2f(this.uniforms.tilt, Math.cos(PITCH), Math.sin(PITCH));
        gl.uniform2f(this.uniforms.projection, ...perspective(width, pixels));
        gl.uniform4f(this.uniforms.textureRect, 0, 0, 1, 1);
        if (simulation && this.background.length) {
            gl.uniform1i(this.uniforms.scenery, 1);
            this.drawModels(simulation, true);
            gl.uniform1i(this.uniforms.scenery, 0);
            gl.clear(gl.DEPTH_BUFFER_BIT);
            gl.bindVertexArray(this.vao);
        }
        let offset = 0;
        for (const [layer, count] of this.counts.entries()) {
            gl.bindTexture(gl.TEXTURE_2D, this.textures[layer === 1 ? 1 : 0]);
            gl.uniform1f(this.uniforms.brightness, [1, 1, 0.72][layer]);
            gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, offset);
            offset += count * 2;
        }
        this.targets.length = 0;
        if (simulation) {
            const eye = height + (VIEW_HEIGHT * distance) / VIEW_DISTANCE;
            if (this.effects && this.waterVao) this.drawGlows(simulation);
            this.drawModels(simulation);
            this.drawTerrainEffects(simulation);
            for (const species of this.actors.keys())
                this.drawLemmings(simulation, angle, eye, distance, species);
            if (this.impact && simulation.particles.length)
                this.drawImpact(simulation, angle, eye, distance);
            if (this.effects && simulation.spray.length)
                this.drawSpray(simulation, angle, eye, distance);
            if (this.waterVao) this.drawWater(simulation, angle, eye, distance);
        }
    }
    drawTerrainEffects(simulation) {
        const data = [];
        for (const actor of simulation.lemmings) {
            if (actor.action === Action.BUILD && actor.work)
                data.push(...stepMesh(this.vertices, actor));
        }
        for (const chip of simulation.debris) appendDebris(data, this.vertices, chip);
        if (!data.length) return;
        const gl = this.gl;
        gl.uniform1i(this.uniforms.model, 1);
        const identity = matrix([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
        gl.uniformMatrix4fv(this.uniforms.localTransform, false, identity);
        gl.uniformMatrix4fv(this.uniforms.placement, false, identity);
        this.drawQuads(data, this.textures[0]);
        gl.uniform1i(this.uniforms.model, 0);
    }
    drawGlows(simulation) {
        const gl = this.gl;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniform1i(this.uniforms.glow, 1);
        for (const [name, data] of waterGlows(
            this.vertices,
            simulation.water,
            simulation.elapsed,
        )) {
            gl.uniform1f(this.uniforms.opacity, 1);
            this.drawQuads(data, this.materials.get(name));
        }
        gl.uniform1i(this.uniforms.glow, 0);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    }
    drawWater(simulation, angle, eye, distance) {
        const gl = this.gl;
        gl.bindVertexArray(this.waterVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.waterBuffer);
        gl.uniform1i(this.uniforms.sprite, 0);
        gl.uniform1i(this.uniforms.water, 1);
        gl.uniform1f(this.uniforms.brightness, 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        const groups = new Map();
        for (const section of simulation.water) {
            const alpha = waterOpacity(section, simulation.elapsed);
            if (!groups.has(alpha)) groups.set(alpha, []);
            groups.get(alpha).push(section);
        }
        for (const [alpha, sections] of groups) {
            const vertices = waterMesh(sections, simulation.elapsed);
            gl.uniform1f(this.uniforms.opacity, alpha);
            gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
            gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 6);
        }
        const camera = [-Math.sin(angle) * distance, eye, Math.cos(angle) * distance];
        const sheen = reflections(simulation.water, simulation.elapsed, camera, this.lighting);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bufferData(gl.ARRAY_BUFFER, sheen, gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, sheen.length / 6);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.uniform1i(this.uniforms.water, 0);
    }
    // Project the same cylinder coordinates for drawing and pointer selection.
    drawLemmings(simulation, angle, eye, distance, species) {
        const gl = this.gl;
        const { width, height, animations, digitRow } = this.actors.get(species);
        const [fx, fy] = perspective(gl.drawingBufferWidth, gl.drawingBufferHeight);
        const quads = [];
        function quad(x0, y0, x1, y1, z, u0, v0, u1, v1, light = 1) {
            const vertex = (x, y, u, v) => quads.push(x, y, z, u, v, light, light, light);
            vertex(x0, y0, u0, v0);
            vertex(x1, y0, u1, v0);
            vertex(x1, y1, u1, v1);
            vertex(x0, y0, u0, v0);
            vertex(x1, y1, u1, v1);
            vertex(x0, y1, u0, v1);
        }
        const actors = simulation.airborne.length
            ? simulation.lemmings.concat(simulation.airborne)
            : simulation.lemmings;
        for (const actor of actors) {
            if (actor.species !== species || actor.transfer?.scale === 0) continue;
            let footY = actor.y;
            if (
                (actor.species === WATER_LEMMING || actor.species === ACID_LEMMING) &&
                actor.action === Action.WALK
            ) {
                const water = waterAt(simulation.water, actor.x, actor.y - 1);
                if (water) footY = surfaceY(water, actor.x, simulation.elapsed);
            }
            const spinning = actor.age < actor.spinDuration;
            const { frames, duration } = animations[spinning ? Action.CARTWHEEL : actor.action];
            const age =
                actor.transfer && actor.transfer.beam === actor.transfer.target.id
                    ? actor.age - actor.transfer.entryTime - actor.transfer.source.delay
                    : actor.age;
            const views = frames[Math.floor((age / duration) * frames.length) % frames.length];
            const relative = (actor.x * 2 * Math.PI) / COLUMNS - angle;
            const bearing = Math.atan2(Math.sin(relative), Math.cos(relative)) * actor.direction;
            const viewIndex = actor.boarding
                ? 0
                : Math.round((0.5 - bearing / Math.PI) * (views.length - 1));
            const view = views[Math.max(0, Math.min(views.length - 1, viewIndex))];
            const [x, ground, z] = cylinderPoint(
                this.vertices,
                actor.outward ? actor.x : spriteColumn(simulation, actor, view),
                footY,
                actor.depth + (actor.outward ? actor.outward * actor.age : 0),
            );
            const y = ground + (actor.outward ? particleHeight(actor) : 0);
            const forward = z * Math.cos(angle) - x * Math.sin(angle);
            if (forward < 0 || y >= 120 || y < -8) continue;
            const side = -x * Math.cos(angle) - z * Math.sin(angle);
            const depth = (distance - forward) * Math.cos(PITCH) - (y - eye) * Math.sin(PITCH);
            const vertical = (y - eye) * Math.cos(PITCH) + (distance - forward) * Math.sin(PITCH);
            const sx = (side * fx) / depth,
                sy = (vertical * fy) / depth;
            const { left, top, sheet } = view;
            const scale = (actor.transfer?.scale ?? 1) / (8 * depth);
            const w = view.width * fx * scale,
                h = view.height * fy * scale;
            // Stay inside the frame even at multisampled quad edges.
            const u = ((sheet % SHEET_COLUMNS) * SHEET_SIZE + left + 0.5) / width;
            const v = (Math.floor(sheet / SHEET_COLUMNS) * SHEET_SIZE + top + 0.5) / height;
            const u1 = u + (view.width - 1) / width,
                v1 = v + (view.height - 1) / height;
            const x0 = sx - spriteOrigin(view, actor.direction > 0) * fx * scale,
                x1 = x0 + w;
            const y0 = sy + view.baseline * fy * scale * actor.gravity,
                y1 = y0 + h * actor.gravity;
            const a = actor.direction > 0 ? u1 : u,
                b = actor.direction > 0 ? u : u1;
            const clipZ = 1.004 - 2.004 / depth;
            const light = actor.pool
                ? Math.min(1, (actor.y - actor.pool.bottom) / actor.pool.maxDepth)
                : 1;
            quad(x0, y0, x1, y1, clipZ, a, v1, b, v, light);
            if (actor.countdown > 0) {
                const digit = Math.ceil(actor.countdown);
                const left = digit * DIGIT_WIDTH;
                const rise = digit - actor.countdown;
                const halfWidth = fx * scale * DIGIT_WIDTH;
                const bottom = Math.max(y0, y1) + rise * fy * scale * DIGIT_HEIGHT;
                quad(
                    sx - halfWidth,
                    bottom,
                    sx + halfWidth,
                    bottom + 2 * fy * scale * DIGIT_HEIGHT,
                    clipZ,
                    left / width,
                    (digitRow + DIGIT_HEIGHT) / height,
                    (left + DIGIT_WIDTH) / width,
                    digitRow / height,
                );
            }
            if (species !== WEASEL && !actor.boarding && !actor.outward)
                this.targets.push({ actor, x: (x0 + x1) / 2, y: (y0 + y1) / 2, w, h });
        }
        if (!quads.length) return;
        gl.uniform1i(this.uniforms.sprite, 1);
        this.drawQuads(quads, this.sheets.get(species));
    }
    drawSpray(simulation, angle, eye, distance) {
        const gl = this.gl;
        const [fx, fy] = perspective(gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.uniform1i(this.uniforms.sprite, 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false);
        for (const name of ["bubbles", "smoke"]) {
            const data = [];
            const effect = this.effects.get(name);
            for (const p of simulation.spray) {
                if (p.name !== name || p.age < 0 || p.age >= p.duration) continue;
                const t = p.age;
                const [px, py, pz] = cylinderPoint(this.vertices, p.x, p.y, p.depth);
                const x = px + p.vx * t,
                    y = py + p.vy * t,
                    z = pz + p.vz * t;
                const forward = z * Math.cos(angle) - x * Math.sin(angle);
                if (forward < 0) continue;
                const side = -x * Math.cos(angle) - z * Math.sin(angle);
                const depth = (distance - forward) * Math.cos(PITCH) - (y - eye) * Math.sin(PITCH);
                const vertical =
                    (y - eye) * Math.cos(PITCH) + (distance - forward) * Math.sin(PITCH);
                const progress = t / p.duration;
                const [u, v, w, h] = effectFrame(effect, progress * effect.clip.duration);
                const fade = 1 - progress;
                const scale = name === "smoke" ? 0.25 : 0.125;
                for (const [a, b] of [
                    [0, 0],
                    [1, 0],
                    [1, 1],
                    [0, 0],
                    [1, 1],
                    [0, 1],
                ]) {
                    data.push(
                        ((side + (a - 0.5) * w * effect.width * scale) * fx) / depth,
                        ((vertical + b * h * effect.height * scale) * fy) / depth,
                        1.004 - 2.004 / depth,
                        u + a * w,
                        v + b * h,
                        fade,
                        fade,
                        fade,
                    );
                }
            }
            if (data.length) this.drawQuads(data, this.materials.get(name));
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
    }
    drawImpact(simulation, angle, eye, distance) {
        const { width, height, animations } = this.impact;
        const gl = this.gl;
        const [fx, fy] = perspective(gl.drawingBufferWidth, gl.drawingBufferHeight);
        const quads = [];
        for (const p of simulation.particles) {
            const [x, y, z] = impactPosition(this.vertices, p);
            const t = p.age;
            const forward = z * Math.cos(angle) - x * Math.sin(angle);
            if (forward < 0 || y >= 120) continue;
            const side = -x * Math.cos(angle) - z * Math.sin(angle);
            const depth = (distance - forward) * Math.cos(PITCH) - (y - eye) * Math.sin(PITCH);
            if (depth <= 1) continue;
            const vertical = (y - eye) * Math.cos(PITCH) + (distance - forward) * Math.sin(PITCH);
            const clipZ = 1.004 - 2.004 / depth;
            const clip = animations[p.clip];
            const frame =
                clip?.frames[
                    Math.floor((t / clip.duration) * clip.frames.length) % clip.frames.length
                ][0];
            const color = p.color ?? [1, 1, 1];
            const w = frame?.width ?? 2,
                h = frame?.height ?? 2;
            for (const [u, v] of [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 0],
                [1, 1],
                [0, 1],
            ]) {
                const dx = u * w - (frame?.origin ?? 1),
                    dy = (1 - v) * h + (frame?.baseline ?? -1);
                quads.push(
                    ((side + dx / 8) * fx) / depth,
                    ((vertical + dy / 8) * fy) / depth,
                    clipZ,
                    frame ? (frame.left + u * w) / width : 0.5,
                    frame ? (frame.top + v * h) / height : 1 - 0.5 / height,
                    ...color,
                );
            }
        }
        gl.uniform1i(this.uniforms.sprite, 1);
        this.drawQuads(quads, this.sheets.get("impact"));
    }
    drawQuads(quads, texture) {
        const gl = this.gl;
        gl.bindVertexArray(this.spriteVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(quads), gl.DYNAMIC_DRAW);
        gl.uniform1f(this.uniforms.brightness, 1);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.drawArrays(gl.TRIANGLES, 0, quads.length / 8);
    }
    pick(clientX, clientY, simulation) {
        const rect = this.gl.canvas.getBoundingClientRect();
        const x = (2 * (clientX - rect.left)) / rect.width - 1;
        const y = 1 - (2 * (clientY - rect.top)) / rect.height;
        let best = Infinity,
            selected = null;
        for (const target of this.targets) {
            if (!simulation.canAssign(target.actor)) continue;
            const dx = Math.abs(target.x - x),
                dy = Math.abs(target.y - y);
            if (dx > target.w / 2 + 14 / rect.width || dy > target.h / 2 + 14 / rect.height)
                continue;
            const distance = Math.hypot(dx * rect.width, dy * rect.height);
            if (distance < best) {
                best = distance;
                selected = target.actor;
            }
        }
        return selected;
    }
    destroy() {
        const gl = this.gl;
        gl.bindVertexArray(null);
        gl.useProgram(null);
        if (this.waterVao) gl.deleteVertexArray(this.waterVao);
        if (this.modelVao) gl.deleteVertexArray(this.modelVao);
        if (this.spriteVao) gl.deleteVertexArray(this.spriteVao);
        if (this.sheets) for (const sheet of this.sheets.values()) gl.deleteTexture(sheet);
        if (this.vao) gl.deleteVertexArray(this.vao);
        for (const texture of this.textures) gl.deleteTexture(texture);
        for (const buffer of this.buffers) gl.deleteBuffer(buffer);
        if (this.program) gl.deleteProgram(this.program);
    }
}
