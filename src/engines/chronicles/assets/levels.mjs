// SPDX-License-Identifier: GPL-3.0-or-later
// Format handling adapted from lem3edit (GPL-2.0-or-later):
// Copyright (C) 2008-2009 Carl Reinke; Copyright (C) 2017-2018 Kieran Millar.
// This native JavaScript adaptation is distributed under GPL-3.0-or-later; see LICENSE.
import { BinaryReader } from "./binary.mjs";

export const CHRONICLES_TRIBES = Object.freeze([
    Object.freeze({ id: 1, name: "Classic", lemmingStyle: 4 }),
    Object.freeze({ id: 2, name: "Shadow", lemmingStyle: 10 }),
    Object.freeze({ id: 3, name: "Egyptian", lemmingStyle: 5 }),
]);

export function campaignLevelId(index) {
    if (!Number.isInteger(index) || index < 0 || index >= 90)
        throw new RangeError("Invalid campaign level");
    return Math.floor(index / 30) * 100 + (index % 30) + 1;
}

/** Original LEVELnnn.DAT record, as used by the resident level loader at 0000:c486. */
export function readLevelHeader(input) {
    const reader = new BinaryReader(input, "Chronicles level header");
    if (reader.bytes.length !== 30) throw new RangeError("Invalid Chronicles level header length");
    const width = reader.u16(12),
        height = reader.u16(14);
    if (width < 320 || width % 4 || height < 160 || height % 4)
        throw new RangeError("Invalid Chronicles level dimensions");
    return {
        lemmingStyle: reader.u16(0),
        caveMap: reader.u16(2),
        caveImage: reader.u16(4),
        destructibleLayout: reader.u16(6),
        permanentLayout: reader.u16(8),
        style: reader.u16(10),
        width,
        height,
        startX: reader.u16(16),
        startY: reader.u16(18),
        timeLimit: reader.u16(20),
        extraLemmings: reader.u8(22),
        extraLemmingMetadata: reader.u8(23),
        releaseRate: reader.u16(24),
        releaseDelay: reader.u16(26),
        enemyCount: reader.u16(28),
    };
}

/** Signed positions are retained: original object placements can cross the map edges. */
export function readObjectPlacements(input) {
    const reader = new BinaryReader(input, "Chronicles object placements");
    if (reader.bytes.length % 6) throw new RangeError("Invalid Chronicles object layout length");
    return Array.from({ length: reader.bytes.length / 6 }, (_, index) => ({
        id: reader.u16(index * 6),
        x: reader.i16(index * 6 + 2),
        y: reader.i16(index * 6 + 4),
    }));
}
