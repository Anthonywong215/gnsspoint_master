"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const C = require("../converter.js");

test("Excel-style decimal rounding handles signs, ties, carries, exponents and canonical zero", () => {
  for (const [input, expected] of [
    ["22.322241239999999999999", "22.32224124"],
    ["-22.322241239999999999999", "-22.32224124"],
    ["22.322241235", "22.32224124"],
    ["-22.322241235", "-22.32224124"],
    ["114.246128264999999999", "114.24612826"],
    ["114.246128265000000001", "114.24612827"],
    ["22.999999995", "23.00000000"],
    ["22.00000000499999999999", "22.00000000"],
    ["22.00000001000000000000", "22.00000001"],
    ["22.00000001000000000001", "22.00000001"],
    ["22.25752514", "22.25752514"], // binary multiplication lies just below the integer
    ["114.13317943", "114.13317943"],
    ["2.225752514e1", "22.25752514"],
    ["11413317943e-8", "114.13317943"],
    ["+.3", "0.30000000"], ["-0.000000019", "-0.00000002"],
    ["-0.000000005", "-0.00000001"], ["-0.000000004999", "0.00000000"],
    ["-0", "0.00000000"],
    ["1e-1000", "0.00000000"], ["114", "114.00000000"],
  ]) {
    assert.equal(C.roundDecimal8(input), expected, input);
    assert.equal(C.roundDecimal8(expected), expected, `idempotent: ${input}`);
  }
  for (const invalid of ["", "NaN", "Infinity", "1,000", "1e10001", "1e-10001"])
    assert.throws(() => C.roundDecimal8(invalid), undefined, invalid);
});

test("DMS and packed DMS round exact fractions on both sides of a decimal midpoint", () => {
  for (const [seconds, packed, expected] of [
    ["20.064017999999999999", "22.1920064017999999999999", "22.32224000"],
    ["20.064018", "22.1920064018", "22.32224001"],
    ["20.064018000000000001", "22.1920064018000000000001", "22.32224001"],
  ]) {
    for (const [input, format] of [[`22 19 ${seconds}`, "dms"], [packed, "packed"]]) {
      assert.equal(C.parseAngle(input, "lat", format).value, expected);
      assert.equal(C.parseAngle(`-${input}`, "lat", format).value, `-${expected}`);
      assert.equal(C.parseAngle(`${input} S`, "lat", format).value, `-${expected}`);
    }
  }
  assert.equal(C.parseAngle("0 0 0.000017999999999999 S", "lat").value, "0.00000000");
  assert.equal(C.parseAngle("114 08 28.248036 W", "long").value, "-114.14118001");
  assert.equal(C.parseAngle("89 59 59.999999999999999999", "lat").value, "90.00000000");
  assert.throws(() => C.parseAngle("90 0 0.000000000000000001", "lat"), /exceeds/);
  assert.throws(() => C.parseAngle("180.000000000000000001", "long"), /exceeds/);
  assert.throws(() => C.parseAngle("22 19 60.000000000000000001", "lat"), /less than 60/);
});

test("working coordinates standardize before HK range QC; invalid rows retain audit fields", () => {
  const parsed = C.parseExport(
    "Point name,Latitude,Longitude,Elevation\n" +
    "ACCEPT,22.570000004999999999,114.480000004,1\n" +
    "REJECT,22.129999994999999999,114.14,1\n",
  );
  assert.equal(parsed.points.length, 1);
  assert.equal(parsed.points[0].lat, "22.57000000");
  assert.equal(parsed.points[0].long, "114.48000000");
  assert.equal(parsed.issues.length, 1);
  assert.equal(parsed.issues[0].rawObservation.cells[1], "22.129999994999999999");
});

test("geographic means average standardized observations exactly before rounding the derived mean", () => {
  // The standardized values average to an exact tie. The raw average is below it.
  const raw = ["22.0000000001", "22.0000000051"];
  assert.equal(C.meanAngle(raw, "lat"), "22.00000001");
  assert.equal(C.meanAngle(raw.map(v => `-${v}`), "lat"), "-22.00000001");
  assert.equal(C.meanAngle(["22.00000001", "22.00000001", "22.00000001"], "lat"), "22.00000001");
  assert.equal(C.meanAngle(["-0.000000009", "0.000000009"], "lat"), "0.00000000");
  assert.throws(() => C.meanAngle([], "lat"), /At least one/);
  const mean = {
    name: "MEAN", lat: C.meanAngle(["22.300000009", "22.300000019"], "lat"),
    long: C.meanAngle(["114.000000019", "114.000000029"], "long"), elevation: "1.2300",
  };
  const params = new URL(C.buildUrl(mean)).searchParams;
  const row = C.parseDelimited(C.preparedCsv([mean]), ",")[1].cells;
  assert.deepEqual(row.slice(1), [params.get("lat"), params.get("long"), params.get("h")]);
});

test("raw precision is audit-only and never influences requests, means, QC or manual export", async () => {
  const parsed = C.parseExport(
    "Name,E,N,Z,L,B,84H\n" +
    "P.1,832000.123456,820000.987654,9.123400,114.14118002999999999,22.32224001999999999,-23.12800000999999999\n",
  );
  assert.deepEqual(parsed.issues, []);
  const point = parsed.points[0];
  assert.equal(point.lat, "22.32224002");
  assert.equal(point.long, "114.14118003");
  assert.equal(point.elevation, "-23.12800001");
  assert.equal(point.rawObservation.cells[1], "832000.123456");
  assert.equal(point.rawObservation.cells[6], "-23.12800000999999999");
  const json = JSON.parse(C.resultsJson([point]))[0];
  assert.deepEqual(json.canonicalCoordinates, { lat: point.lat, long: point.long });
  assert.deepEqual(json.rawObservation, point.rawObservation);
  const audit = C.parseDelimited(C.measurementsCsv([point]).replace(/^\uFEFF/, ""), ",");
  assert.deepEqual(JSON.parse(audit[1].cells[audit[0].cells.indexOf("Original observation JSON")]), point.rawObservation);
  const url = C.buildUrl(point), csv = C.preparedCsv([point]);
  assert.equal(new URL(url).searchParams.get("h"), "-23.12800001");
  assert.equal(csv, "\uFEFFID,Latitude,Longitude,Height\r\nP.1,22.32224002,114.14118003,-23.12800001\r\n");
  // A caller holding an older Topcon object gets the same request and export.
  const olderPoint = { ...point, elevation: point.rawObservation.cells[6] };
  assert.equal(C.buildUrl(olderPoint), url);
  assert.equal(C.preparedCsv([olderPoint]), csv);
  point.inputAngles.latitude = "89.9999999999999";
  point.inputAngles.longitude = "179.999999999999";
  point.rawObservation.cells.fill("INVALID AUDIT VALUE");
  assert.equal(C.validatePoint(point), null);
  assert.equal(C.buildUrl(point), url);
  assert.equal(C.preparedCsv([point]), csv);
  assert.equal(C.meanAngle([point.lat], "lat"), "22.32224002");
  let requested;
  await C.requestConversion(point, {
    fetchImpl: async url => {
      requested = url;
      return { ok: true, json: async () => C.EXPECTED };
    },
  });
  assert.equal(requested, url);
  const imported = C.parseExport(csv).points[0];
  assert.equal(C.buildUrl(imported), url);
});

const secondaryPath = path.join(__dirname, "../web_point_convert_visual/converter.js");
test("both runnable copies implement the same precision contract", { skip: !fs.existsSync(secondaryPath) }, () => {
  const secondary = require(secondaryPath);
  const row = "Name,E,N,Z,L,B,84H\nP.1,832000,820000,9,114.141181239999,22.322241239999,1.2300000099";
  assert.deepEqual(secondary.parseExport(row), C.parseExport(row));
  assert.equal(secondary.buildUrl(secondary.parseExport(row).points[0]), C.buildUrl(C.parseExport(row).points[0]));
});
