#!/usr/bin/env node
/**
 * Converts the OFL-licensed Instrument Serif WOFF1 files in `assets/og/` into
 * compact Three.js typeface JSON files under `data/fonts/` for `<Heading3D>`.
 *
 * WOFF1 is an SFNT/TTF container with zlib-compressed tables. We inflate the
 * tables back into a standard SFNT ArrayBuffer, parse it with `three-stdlib`'s
 * `TTFLoader.parse()`, and keep basic Latin + common punctuation glyphs so the
 * client bundle stays small.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { TTFLoader } from "three-stdlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "data", "fonts");

/** Printable ASCII plus typographic punctuation used in headings. */
const KEEP_CHARS = new Set([
  ...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)),
  "·",
  "–",
  "—",
  "’",
  "‘",
  "“",
  "”",
  "°",
  "′",
  "″",
  "×",
]);

function woffToSfnt(woffBuffer) {
  const sig = woffBuffer.readUInt32BE(0);
  if (sig !== 0x774f4646) {
    throw new Error(`Not a WOFF1 file (signature 0x${sig.toString(16)})`);
  }
  const flavor = woffBuffer.readUInt32BE(4);
  const numTables = woffBuffer.readUInt16BE(12);

  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const entryOffset = 44 + i * 20;
    const tag = woffBuffer.subarray(entryOffset, entryOffset + 4);
    const offset = woffBuffer.readUInt32BE(entryOffset + 4);
    const compLength = woffBuffer.readUInt32BE(entryOffset + 8);
    const origLength = woffBuffer.readUInt32BE(entryOffset + 12);
    const origChecksum = woffBuffer.readUInt32BE(entryOffset + 16);
    const slice = woffBuffer.subarray(offset, offset + compLength);
    const data = compLength < origLength ? zlib.inflateSync(slice) : Buffer.from(slice);
    tables.push({ tag, data, origLength, origChecksum });
  }

  // SFNT offset table (12 bytes) + 16 bytes per table record.
  const headerSize = 12 + numTables * 16;
  let totalSize = headerSize;
  for (const t of tables) {
    totalSize += (t.origLength + 3) & ~3;
  }

  const sfnt = Buffer.alloc(totalSize);
  sfnt.writeUInt32BE(flavor, 0);
  sfnt.writeUInt16BE(numTables, 4);
  const maxPow2 = 2 ** Math.floor(Math.log2(numTables));
  const searchRange = maxPow2 * 16;
  const entrySelector = Math.floor(Math.log2(numTables));
  const rangeShift = numTables * 16 - searchRange;
  sfnt.writeUInt16BE(searchRange, 6);
  sfnt.writeUInt16BE(entrySelector, 8);
  sfnt.writeUInt16BE(rangeShift, 10);

  let dataOffset = headerSize;
  tables.forEach((t, i) => {
    const recOffset = 12 + i * 16;
    t.tag.copy(sfnt, recOffset);
    sfnt.writeUInt32BE(t.origChecksum, recOffset + 4);
    sfnt.writeUInt32BE(dataOffset, recOffset + 8);
    sfnt.writeUInt32BE(t.origLength, recOffset + 12);
    t.data.copy(sfnt, dataOffset);
    dataOffset += (t.origLength + 3) & ~3;
  });

  return sfnt.buffer.slice(sfnt.byteOffset, sfnt.byteOffset + sfnt.byteLength);
}

function convert(sourceRelative, targetName) {
  const sourcePath = path.join(root, sourceRelative);
  const woff = fs.readFileSync(sourcePath);
  const sfntArrayBuffer = woffToSfnt(woff);
  const loader = new TTFLoader();
  const parsed = loader.parse(sfntArrayBuffer);

  const subsetGlyphs = {};
  for (const ch of KEEP_CHARS) {
    if (parsed.glyphs[ch]) {
      subsetGlyphs[ch] = parsed.glyphs[ch];
    }
  }
  const output = { ...parsed, glyphs: subsetGlyphs };
  fs.mkdirSync(outDir, { recursive: true });
  const targetPath = path.join(outDir, targetName);
  fs.writeFileSync(targetPath, JSON.stringify(output));
  const bytes = fs.statSync(targetPath).size;
  console.log(`${targetName}: ${Object.keys(subsetGlyphs).length} glyphs, ${(bytes / 1024).toFixed(1)} KB`);
}

convert("assets/og/instrument-serif-latin-400-normal.woff", "instrument-serif-regular.json");
convert("assets/og/instrument-serif-latin-400-italic.woff", "instrument-serif-italic.json");
