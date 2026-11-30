"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const C = require("../converter.js");
const fixtures = path.join(__dirname, "fixtures/south-s20");
const samples = [
  ["20261130163609.txt", 7028, "a3b370e66e6bb4a9a2f9fe63003d46dac429cd9cfca70b9f13cd5b02efa7e738"],
  ["20261130163521.txt", 3598, "67f29414a398bb3c69e547c9538719617b722670b0f5f9a62c44ea95d31f1843"],
];
const standard = "Point name,Latitude,Longitude,Elevation\r\n測點.1,22.32224000,114.14118000,23.128\r\n";
function unicode(text, encoding, bom = false) {
  let bytes = Buffer.from(text, encoding === "utf-8" ? "utf8" : "utf16le");
  if (encoding === "utf-16be") bytes.swap16();
  if (bom) bytes = Buffer.concat([
    Buffer.from(encoding === "utf-8" ? [0xef, 0xbb, 0xbf] : encoding === "utf-16be" ? [0xfe, 0xff] : [0xff, 0xfe]),
    bytes,
  ]);
  return bytes;
}

for (const [name, size, hash] of samples) {
  test(`original SOUTH S20 raw bytes: ${name} retains every row and ellipsoidal height`, () => {
    const bytes = fs.readFileSync(path.join(fixtures, name));
    assert.equal(bytes.length, size);
    assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), hash);
    assert.equal(bytes.subarray(0, 4).toString("hex"), "b5e3c3fb"); // 点名, GBK, no BOM
    assert.throws(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const expected = new TextDecoder("gb18030", { fatal: true }).decode(bytes);
    const text = C.decodeText(bytes);
    assert.equal(text, expected, "decoder keeps the entire decoded file unchanged");
    assert.notEqual(text, new TextDecoder("big5", { fatal: true }).decode(bytes));
    assert.equal(C.isGridText(text), false, "receiver geographic fields take precedence over N/E/高程");
    const result = C.parseExport(text, name);
    assert.equal(result.profile, "SOUTH");
    assert.deepEqual(result.issues, []);
    assert.equal(result.rowCount, 52);
    assert.equal(result.points.length, 52);
    assert.equal(C.groupMeasurements(result.points).length, 14);
    const rows = C.parseDelimited(expected, ",");
    const headers = rows.shift().cells;
    const prepared = C.parseDelimited(C.preparedCsv(result.points).replace(/^\uFEFF/, ""), ",");
    assert.deepEqual(prepared.shift().cells, ["ID", "Latitude", "Longitude", "Height"]);
    for (const [i, row] of rows.entries()) {
      const values = ["点名", "纬度", "经度", "椭球高"].map(h => row.cells[headers.indexOf(h)]);
      const point = result.points[i];
      assert.deepEqual([point.name, point.lat, point.long, point.elevation], values);
      assert.deepEqual(prepared[i].cells, values, "prepared format and source precision are unchanged");
      assert.equal(point.line, row.line);
      assert.equal(point.source, name);
      assert.notEqual(point.elevation, row.cells[headers.indexOf("高程")]);
    }
    assert.equal(result.points[0].name, "fp1.1");
    assert.equal(result.points[0].elevation, "68.971");
    assert.equal(result.points.at(-1).name, "fp14.4");
    if (name === "20261130163609.txt") {
      assert.deepEqual(result.points[0].collectedAt, {
        date: "2026-11-30", time: "15:19:38", original: "2026-11-30 15:19:38",
      });
      assert.equal(C.collectionSequence(result.points).mode, "time");
    } else assert.equal(C.collectionSequence(result.points).mode, "import");
  });
}

test("UTF-8 and UTF-16 LE/BE work with or without BOM, including sliced buffers", () => {
  for (const encoding of ["utf-8", "utf-16le", "utf-16be"]) {
    for (const bom of [false, true]) {
      const bytes = unicode(standard, encoding, bom);
      const padded = Buffer.concat([Buffer.from([0xff]), bytes, Buffer.from([0xff])]);
      for (const input of [bytes, padded.subarray(1, -1), Uint8Array.from(bytes).buffer]) {
        const decoded = C.decodeText(input);
        assert.equal(decoded, standard);
        assert.equal(C.parseExport(decoded).points[0].name, "測點.1");
      }
    }
  }
});

test("traditional Chinese Big5 headings select Big5 instead of plausible GB18030 noise", () => {
  const bytes = Buffer.concat([
    Buffer.from("c249a6572cbd6eabd72cb867abd72cbef2b279b0aa", "hex"),
    Buffer.from("\r\nP.1,22.32224000,114.14118000,23.128\r\n"),
  ]);
  const text = C.decodeText(bytes);
  assert.match(text, /^點名,緯度,經度,橢球高/);
  assert.deepEqual(C.parseExport(text).issues, []);
  assert.equal(C.parseExport(text).points[0].elevation, "23.128");
});

test("header recognition never filters out bad legacy rows or repeated names", () => {
  const bytes = fs.readFileSync(path.join(fixtures, samples[1][0]));
  const augmented = Buffer.concat([bytes, Buffer.from("broken-row\r\nfp1.1,22.25752514,114.13440499,68.971,813192.936,831890.482,71.739\r\n")]);
  const result = C.parseExport(C.decodeText(augmented));
  assert.equal(result.rowCount, 54);
  assert.equal(result.points.length, 53);
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].line, 54);
  assert.equal(result.points.filter(p => p.name === "fp1.1").length, 2);
});

test("strict decoding rejects truncated legacy data, malformed BOM files and unrecognized legacy headers", () => {
  const bytes = fs.readFileSync(path.join(fixtures, samples[1][0]));
  assert.throws(() => C.decodeText(Buffer.concat([bytes, Buffer.from([0x81])])), /encoding/);
  for (const bytes of [
    [0xef, 0xbb, 0xbf, 0xff],
    [0xff, 0xfe, 0x00],
    [0xfe, 0xff, 0x00],
    [0xff, 0xfe, 0x00, 0xd8],
  ]) assert.throws(() => C.decodeText(Uint8Array.from(bytes)), /invalid or incomplete/);
  assert.throws(() => C.decodeText(Buffer.from("b5e3c3fb2cb8dfb3cc0d0a", "hex")), /recognized.*header/);
});

test("existing UTF-8 diagnostics and height guardrails survive decoding", () => {
  for (const text of ["", "Name,Latitude,Longitude,Height\nP,22.32,114.14,1"]) {
    assert.equal(C.decodeText(Buffer.from(text)), text);
    assert.throws(() => C.parseExport(C.decodeText(Buffer.from(text))), /empty|Missing required column: Elevation/);
  }
  for (const header of ["点名,纬度,经度,高程", "点名,纬度,经度,椭球高,大地高"]) {
    assert.throws(() => C.parseExport(header), /Missing required column: Elevation|ambiguous/);
  }
  const bad = C.parseExport(C.decodeText(Buffer.from(standard + "bad\n")));
  assert.equal(bad.points.length, 1);
  assert.equal(bad.issues.length, 1);
});

test("standard, Topcon, prepared and grid schemas retain their decoder routing", () => {
  for (const name of ["demo_decimal.txt", "demo_dms.txt", "demo_topcon.txt"]) {
    const bytes = fs.readFileSync(path.join(__dirname, "../samples", name));
    const text = C.decodeText(bytes);
    assert.deepEqual(C.parseExport(text), C.parseExport(bytes.toString("utf8")));
  }
  const grid = "ID,Easting,Northing,mPD\nP,832590.508,820358.910,26.009";
  assert.equal(C.isGridText(C.decodeText(unicode(grid, "utf-16be"))), true);
  const chinese = "点名,北坐标,东坐标,高程\nP,820358.910,832590.508,26.009";
  assert.equal(C.isGridText(chinese), true);
  assert.deepEqual(C.parseGridText(C.decodeText(Buffer.from(chinese)) ).issues, []);
  const headerless = "P,832590.508,820358.910,26.009";
  assert.equal(C.decodeText(unicode(headerless, "utf-16le"), { gridOrder: "EN" }), headerless);
  assert.throws(() => C.decodeText(unicode(headerless, "utf-16le")), /recognized.*header/);
  const prepared = C.preparedCsv(C.parseExport(standard).points);
  assert.equal(C.parseExport(C.decodeText(Buffer.from(prepared))).profile, "Prepared WGS84");
});
