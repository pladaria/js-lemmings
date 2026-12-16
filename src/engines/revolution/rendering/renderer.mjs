import { Blend, MODEL_VERTEX_SIZE } from "../resources/model.mjs";
import { lightAt, modelLight, appendBatch } from "./lighting.mjs";
import { Action, baseY, WEASEL, WATER_LEMMING, ACID_LEMMING } from "../actions.mjs";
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
import {
    compose,
    matrix,
    partTransform,
    materialOffset,
    effectFrame,
    sortOverlay,
} from "./models.mjs";
import { ATLAS_WIDTH, ATLAS_HEIGHT, COLUMNS } from "../resources/level.mjs";
import {
    DIGIT_HEIGHT,
    DIGIT_WIDTH,
    SHEET_COLUMNS,
    SHEET_SIZE,
    usesBlackKey,
} from "../resources/sprites.mjs";
import {
    cylinderIndices,
    cylinderMesh,
    cylinderWalls,
    gridPoint,
    gateCounter,
    moveGateVertices,
    visibleTerrain,
} from "./cylinder.mjs";

import { PITCH, VIEW_DISTANCE, VIEW_HEIGHT, perspective, projectPoint } from "./camera.mjs";
export { VIEW_DISTANCE, VIEW_HEIGHT, perspective } from "./camera.mjs";

// 00454b49 tests the cursor rectangle inset by four pixels on each side.
const CURSOR_RADIUS = 32 / 2 - 4;
// processGameplayPointer (00454bfc) compares the action priorities at
// 004c0678 before using distance to break ties.
const priority = {
    [Action.WALK]: 0,
    [Action.SHRUG]: 1,
    [Action.FLIP]: 1,
    [Action.CLIMB]: 2,
    [Action.FALL]: 2,
    [Action.FLOAT]: 2,
    [Action.OPEN]: 2,
    [Action.BUILD]: 2,
    [Action.BASH]: 3,
    [Action.DIG]: 3,
    [Action.MINE]: 3,
    [Action.BLOCK]: 4,
};

export function renderSize({ resolution, aspectRatio }) {
    if (!Number.isInteger(resolution) || resolution < 1 || !["4:3", "16:9"].includes(aspectRatio))
        throw new RangeError("Invalid Revolution rendering configuration");
    return {
        width: Math.round(resolution * (aspectRatio === "4:3" ? 4 / 3 : 16 / 9)),
        height: resolution,
    };
}

// WebGL depth allocation for the scenery between the camera and the cylinder.
const FOREGROUND_DEPTH_SHARE = 0.25;

const VERTEX = `#version 300 es
in vec3 position;
in vec2 uv;
in vec4 tint;
uniform bool model;
uniform vec4 textureRect;
uniform bool billboard;
uniform bool foreground;
uniform bool glow;
uniform bool water;
uniform mat4 placement;
uniform mat4 localTransform;
out vec4 vertexColor;
uniform vec2 rotation;
uniform vec2 projection;
uniform vec2 camera;
uniform vec2 tilt;
uniform bool sprite;
out vec2 texCoord;

void main() {
    vec3 point = position;
    if (model) {
        mat4 transform = placement * localTransform;
        point = billboard ? transform[3].xyz : (transform * vec4(position, 1.0)).xyz;
    }
    float horizontal = -dot(point.xz, rotation);
    float forward = dot(point.xz, vec2(-rotation.y, rotation.x));
    vec2 delta = vec2(point.y - camera.x, camera.y - forward);
    float vertical = dot(delta, tilt);
    float distanceToEye = dot(delta, vec2(-tilt.y, tilt.x));

    if (billboard) {
        horizontal += position.x;
        vertical += position.y;
        distanceToEye += position.z;
    }

    // Keep a single clip position write. An early return for pre-projected sprites
    // breaks perspective interpolation on NVIDIA through ANGLE's OpenGL backend.
    // Sprites supply screen coordinates and eye depth.
    float depth = sprite ? position.z : distanceToEye;
    vec2 xy = sprite ? position.xy * depth : vec2(horizontal, vertical) * projection;

    // Split the frustum without changing the field of view. The distant pass
    // has an infinite far plane. The foreground covers eye depths 1..split.
    const float split = 64.0;
    float z = foreground ? depth + 2.0 * (depth - split) / (split - 1.0)
                         : depth - 2.0 * split;
    gl_Position = vec4(xy, z, depth);
    texCoord = textureRect.xy + uv * textureRect.zw;
    vertexColor = (model || water || sprite || glow) ? tint : vec4(1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D atlas;
uniform float brightness;
uniform float opacity;
uniform bool glow;
uniform bool scenery;
uniform bool blackKey;
uniform bool portalDisc;
uniform bool water;
in vec2 texCoord;
in vec4 vertexColor;
out vec4 color;

void main() {
    vec4 texel = water ? vec4(1.0) : texture(atlas, texCoord);
    // 0047243f uses GREATER. 00470d6d selects 160 for linear filtering.
    float cutoff = (scenery || glow) ? 0.001 : 0.5;
    if (blackKey ? texel.a <= 160.0 / 255.0 : texel.a < cutoff) discard;
    // The spiral rotates inside a fixed ring. Only the disc should occlude scenery.
    if (portalDisc && distance(texCoord, vec2(0.5)) > 0.5) discard;
    vec3 surface = texel.rgb * vertexColor.rgb;
    float alpha = texel.a * vertexColor.a * ((water || glow) ? opacity : 1.0);
    color = vec4(surface * brightness, alpha);
}`;

// 00414d60 changes blending without disabling depth writes. The spiral
// is a surface in the portal, unlike the beams projected by devices.
function isBeamBatch({ blend, portalDisc }) {
    return !portalDisc && (blend === Blend.ADDITIVE || blend === Blend.ALPHA_ADDITIVE);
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
                "foreground",
                "scenery",
                "blackKey",
                "portalDisc",
                "localTransform",
            ].map((name) => [name, gl.getUniformLocation(program, name)]),
        );
        const mesh = cylinderMesh(world);
        this.counts = mesh.counts;
        this.originalPositions = mesh.positions;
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
                this.animatedPositions = mesh.positions.slice();
                this.gatePositions = [];
            }
            this.buffers.push(buffer);
            gl.bindBuffer(target, buffer);
            gl.bufferData(target, bytes, gl.STATIC_DRAW);
        }
        this.bindLayout();
        this.wallVao = gl.createVertexArray();
        gl.bindVertexArray(this.wallVao);
        this.wallBuffer = gl.createBuffer();
        this.buffers.push(this.wallBuffer);
        this.updateWalls(world.cells, mesh.positions);
        this.bindLayout();
        if (world.gameplay) {
            this.spriteVao = gl.createVertexArray();
            gl.bindVertexArray(this.spriteVao);
            this.spriteBuffer = gl.createBuffer();
            this.buffers.push(this.spriteBuffer);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
            this.bindLayout(3);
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
        this.beams = [];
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
        this.overlay = [];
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
            this.counters.push({ index, first: data.length / MODEL_VERTEX_SIZE });
            data.push(...gateCounter(this.vertices, gate));
        }
        this.counterPanel = materials.get("^limit_panel");
        this.counterDigits = Array.from({ length: 10 }, (_, i) => materials.get("_limit" + i));
        for (const model of groups) {
            let group = this.models;
            if (model === layers?.[0]) group = this.background;
            if (model === layers?.[1]) group = this.overlay;
            const placement = matrix(model.transform);
            const light = modelLight(this.lighting, model);
            const parts = [];
            for (const { mesh, tracks, parent, sortBias } of model.parts) {
                const batches = [];
                for (const batch of mesh.batches) {
                    const texture = materials.get(batch.texture);
                    if (!texture) throw new Error("Missing texture " + batch.texture);
                    const { blend } = batch;
                    const previous = batches.at(-1);
                    if (previous?.texture === texture && previous.blend === blend) {
                        previous.count += batch.data.length / MODEL_VERTEX_SIZE;
                    } else
                        batches.push({
                            texture,
                            effect: scenery?.effects.get(batch.texture),
                            blackKey: usesBlackKey(batch.texture),
                            portalDisc: model.path === "teleport.a3d" && blend === Blend.ADDITIVE,
                            blend,
                            first: data.length / MODEL_VERTEX_SIZE,
                            count: batch.data.length / MODEL_VERTEX_SIZE,
                        });
                    appendBatch(data, batch, light);
                }
                const part = {
                    placement,
                    rest: matrix(mesh.transform),
                    tracks,
                    model,
                    index: parts.length,
                    billboard: mesh.billboard,
                    singleFace: mesh.singleFace,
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
                if (group === this.overlay && !part.parent) {
                    // Scenery rotates about fixed origins in the level.
                    part.origin = compose(placement, part.rest).slice(12, 15);
                    part.sortBias = sortBias;
                }
                parts.push(part);
                // A3D can interleave the two sides of a beam with its solid frame.
                // Keep the original part indices for animation and material tracks.
                if (group === this.models && batches.length && batches.every(isBeamBatch))
                    this.beams.push(part);
                else group.push(part);
            }
        }
        this.modelVao = gl.createVertexArray();
        gl.bindVertexArray(this.modelVao);
        const buffer = gl.createBuffer();
        this.buffers.push(buffer);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        this.bindLayout(4);
    }
    drawModels(simulation, parts = this.models) {
        const scenery = parts === this.background || parts === this.overlay;
        const readOnlyDepth = parts === this.overlay || parts === this.beams;
        const gl = this.gl;
        gl.bindVertexArray(this.modelVao);
        gl.uniform1i(this.uniforms.scenery, scenery);
        gl.uniform1i(this.uniforms.sprite, 0);
        gl.uniform1i(this.uniforms.model, 1);
        gl.uniform1f(this.uniforms.brightness, 1);
        for (const part of parts) {
            let time = simulation.elapsed;
            let clipIndex = 0;
            const model = part.model;
            if ((model.loop || scenery) && model.duration) time %= model.duration;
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
            for (const batch of part.batches) {
                const { texture, first, count, blend, effect, blackKey, portalDisc } = batch;
                if (effect)
                    gl.uniform4fv(
                        this.uniforms.textureRect,
                        effectFrame(effect, simulation.elapsed),
                    );
                else gl.uniform4f(this.uniforms.textureRect, uv[0], uv[1], 1, 1);
                const additive = blend === Blend.ADDITIVE || blend === Blend.ALPHA_ADDITIVE;
                const cullBackFaces = scenery ? part.singleFace : additive;
                if (blend !== Blend.OPAQUE) {
                    if (
                        additive &&
                        (pad?.pressed ||
                            gravityPad?.enabled === false ||
                            simulation.speedGates[model.speedGate]?.enabled === false)
                    )
                        continue;
                    gl.enable(gl.BLEND);
                    // 0046ade0 and 0046b0e0 reject back faces. Light shafts and
                    // waterfalls are single polygons, unlike camera-facing sprites.
                    if (cullBackFaces) gl.enable(gl.CULL_FACE);
                    if (portalDisc) gl.uniform1i(this.uniforms.portalDisc, 1);
                    if (readOnlyDepth) gl.depthMask(false);
                    gl.blendFunc(
                        blend === Blend.ADDITIVE ? gl.ONE : gl.SRC_ALPHA,
                        blend === Blend.ALPHA ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE,
                    );
                }
                gl.uniform1i(this.uniforms.blackKey, blackKey);
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.drawArrays(gl.TRIANGLES, first, count);
                if (blend !== Blend.OPAQUE) {
                    if (cullBackFaces) gl.disable(gl.CULL_FACE);
                    if (portalDisc) gl.uniform1i(this.uniforms.portalDisc, 0);
                    if (readOnlyDepth) gl.depthMask(true);
                    gl.disable(gl.BLEND);
                }
            }
            if (light) {
                gl.disable(gl.POLYGON_OFFSET_FILL);
            }
        }
        gl.uniform1i(this.uniforms.blackKey, 0);
        gl.uniform1i(this.uniforms.billboard, 0);
        gl.uniform4f(this.uniforms.textureRect, 0, 0, 1, 1);
        gl.uniform1i(this.uniforms.model, 0);
        if (scenery) gl.uniform1i(this.uniforms.scenery, 0);
        if (parts !== this.models) return;
        for (const { index, first } of this.counters) {
            const gate = simulation.gates[index];
            const left = Math.max(0, gate.limit - gate.passed);
            const textures = [
                this.counterPanel,
                this.counterDigits[Math.floor(left / 10) % 10],
                this.counterDigits[left % 10],
            ];
            for (const [i, texture] of textures.entries()) {
                gl.uniform1i(this.uniforms.blackKey, texture !== this.counterPanel);
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.drawArrays(gl.TRIANGLES, first + i * 6, 6);
            }
            gl.uniform1i(this.uniforms.blackKey, 0);
        }
    }
    bindLayout(tintChannels = 0) {
        const gl = this.gl;
        for (const [name, size, offset] of [
            ["position", 3, 0],
            ["uv", 2, 12],
            ...(tintChannels ? [["tint", tintChannels, 20]] : []),
        ]) {
            const index = gl.getAttribLocation(this.program, name);
            gl.enableVertexAttribArray(index);
            gl.vertexAttribPointer(
                index,
                size,
                gl.FLOAT,
                false,
                (5 + tintChannels) * Float32Array.BYTES_PER_ELEMENT,
                offset,
            );
        }
    }
    updateWalls(cells, positions) {
        const gl = this.gl;
        const { data, batches } = cylinderWalls(cells, positions);
        this.wallBatches = batches;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.wallBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    }
    updateTerrain(simulation) {
        const gl = this.gl;
        const terrainChanged =
            simulation.terrainRevision !== this.terrainRevision ||
            (this.terrainRevision && this.terrain !== simulation.cells);
        const gatesMoved =
            this.terrainBuffer &&
            simulation.gates.some((gate, index) => gate.position !== this.gatePositions[index]);
        if (!terrainChanged && !gatesMoved) return;
        const cells = visibleTerrain(simulation);
        if (terrainChanged) {
            const { indices, counts } = cylinderIndices(cells);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
            this.counts = counts;
            this.terrain = simulation.cells;
            this.terrainRevision = simulation.terrainRevision;
        }
        if (gatesMoved) {
            this.animatedPositions.set(this.originalPositions);
            for (const [index, gate] of simulation.gates.entries()) {
                this.gatePositions[index] = gate.position;
                if (gate.position < 1 && (!gate.open || gate.target === 1))
                    moveGateVertices(this.animatedPositions, this.originalPositions, gate);
            }
            gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainBuffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.animatedPositions);
        }
        this.updateWalls(cells, this.animatedPositions ?? this.originalPositions);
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
        if (simulation) this.updateTerrain(simulation);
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
        // The lever plates and pipe shadows are only ~0.001 units above their
        // surfaces. Keep most of the depth buffer for the cylinder at both zooms.
        gl.depthRange(FOREGROUND_DEPTH_SHARE, 1);
        // renderGameFrame (00441825) shares depth across both scenery groups and
        // the cylinder. Only the second group is composited after the actors and water.
        if (simulation && this.background.length) {
            this.drawModels(simulation, this.background);
            gl.bindVertexArray(this.vao);
        }
        gl.uniform1f(this.uniforms.brightness, 1);
        // Only the outward faces of the two concentric terrain skins are visible.
        // Leave the connecting walls double-sided, including retracting gates.
        gl.enable(gl.CULL_FACE);
        let offset = 0;
        for (const [layer, count] of this.counts.entries()) {
            gl.bindTexture(gl.TEXTURE_2D, this.textures[layer]);
            gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, offset);
            offset += count * Uint32Array.BYTES_PER_ELEMENT;
        }
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(this.wallVao);
        gl.bindTexture(gl.TEXTURE_2D, this.textures[0]);
        let first = 0;
        for (const { count, brightness } of this.wallBatches) {
            gl.uniform1f(this.uniforms.brightness, brightness);
            gl.drawArrays(gl.TRIANGLES, first, count);
            first += count;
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
            // Test the waves against the completed depth of both arches and actors.
            if (this.beams.length) this.drawModels(simulation, this.beams);
            if (this.effects && simulation.spray.length)
                this.drawSpray(simulation, angle, eye, distance);
            if (this.waterVao) this.drawWater(simulation, angle, eye, distance);
            if (this.overlay.length) {
                sortOverlay(this.overlay, angle, PITCH);
                this.drawModels(simulation, this.overlay);
            }
            // Only scenery can enter the near interval. Preserve its opaque and
            // translucent draw order and the depth already written by the far pass.
            if (this.background.length || this.overlay.length) {
                gl.depthRange(0, FOREGROUND_DEPTH_SHARE);
                gl.uniform1i(this.uniforms.foreground, 1);
                this.drawModels(simulation, this.background);
                this.drawModels(simulation, this.overlay);
                gl.uniform1i(this.uniforms.foreground, 0);
            }
        }
        gl.depthRange(0, 1);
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
        function quad(x0, y0, x1, y1, z, u0, v0, u1, v1, light = [1, 1, 1]) {
            const vertex = (x, y, u, v) => quads.push(x, y, z, u, v, ...light);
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
            const { forward, side, depth, vertical } = projectPoint(x, y, z, angle, eye, distance);
            if (forward < 0 || y >= 120 || y < -8) continue;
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
            // 0042e60f samples the body origin before sprite alignment.
            // Drowning replaces the level tint with a depth-dependent grey.
            let light = lightAt(this.lighting, actor.x, baseY(actor));
            if (actor.pool) {
                const shade = Math.min(
                    1,
                    Math.max(0, (actor.y - actor.pool.bottom) / actor.pool.maxDepth),
                );
                light = [shade, shade, shade];
            }
            quad(x0, y0, x1, y1, depth, a, v1, b, v, light);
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
                    depth,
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
                        depth,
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
            const clip = animations[p.clip];
            const frame =
                clip?.frames[
                    Math.floor((t / clip.duration) * clip.frames.length) % clip.frames.length
                ][0];
            const color = p.color ?? lightAt(this.lighting, p.x, p.y);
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
                    depth,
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
    // 00454bfc checks live entrances before balloons, in a 40 x 40 box
    // around each projected model origin in the 640 x 480 view.
    pickDevice(pointer, simulation, camera) {
        const rect = this.gl.canvas.getBoundingClientRect();
        const scale = 480 / rect.height;
        const x = (pointer.x - rect.left - rect.width / 2) * scale;
        const y = (pointer.y - rect.top) * scale;
        const { column, height, distance } = camera;
        const angle = (column * 2 * Math.PI) / COLUMNS;
        const eye = height + (VIEW_HEIGHT * distance) / VIEW_DISTANCE;
        const focal = perspective(1, 1)[1] * 240;
        const hit = (position, cursor, hatch) => {
            const point = cylinderPoint(this.vertices, position.x, position.y, position.depth);
            const view = projectPoint(...point, angle, eye, distance);
            if (view.forward < 0) return null;
            const dx = (focal * view.side) / view.depth;
            const dy = 240 - (focal * view.vertical) / view.depth;
            if (Math.abs(x - dx) <= 20 + CURSOR_RADIUS && Math.abs(y - dy) <= 20 + CURSOR_RADIUS)
                return { cursor, hatch, dx, dy };
        };
        for (const hatch of simulation.hatches) {
            if (hatch.released >= hatch.count) continue;
            const target = hit(hatch.position, "_CURENT", hatch);
            if (target) return target;
        }
        for (const exit of simulation.exits) {
            if (exit.gone) continue;
            const target = hit(exit, "_CUREXIT");
            if (target) return target;
        }
        return null;
    }
    pick(clientX, clientY, simulation, direction = 0) {
        const rect = this.gl.canvas.getBoundingClientRect();
        const x = (2 * (clientX - rect.left)) / rect.width - 1;
        const y = 1 - (2 * (clientY - rect.top)) / rect.height;
        const radius = (2 * CURSOR_RADIUS) / 480;
        let bestPriority = -1;
        let best = Infinity,
            selected = null;
        for (const target of this.targets) {
            if (direction && target.actor.direction !== direction) continue;
            const rank = priority[target.actor.action] ?? 0;
            if (rank < bestPriority || !simulation.canAssign(target.actor)) continue;
            const dx = Math.abs(target.x - x),
                dy = Math.abs(target.y - y);
            if (
                dx > target.w / 2 + (radius * rect.height) / rect.width ||
                dy > target.h / 2 + radius
            )
                continue;
            const distance = Math.hypot(dx * rect.width, dy * rect.height);
            if (rank > bestPriority || distance < best) {
                bestPriority = rank;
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
        if (this.wallVao) gl.deleteVertexArray(this.wallVao);
        for (const texture of this.textures) gl.deleteTexture(texture);
        for (const buffer of this.buffers) gl.deleteBuffer(buffer);
        if (this.program) gl.deleteProgram(this.program);
    }
}
