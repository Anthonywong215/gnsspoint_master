"use strict";
// Optional live comparison against a saved government/manual Converted TXT.
// Sends coordinates only to the same LandsD endpoint used by the application.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const C = require("../converter.js");

(async () => {
  const [filename, requestedCount = "3"] = process.argv.slice(2);
  const count = Number(requestedCount);
  if (!filename || !Number.isInteger(count) || count < 1 || count > 20)
    throw new Error("Usage: node tests/compare-reference.cjs <Converted.txt> [sample count: 1-20]");
  // Saved Converted TXT is a reference schema, not a receiver height mapping.
  // Explicitly select its four WGS84 columns without relaxing app guardrails.
  const records = C.parseDelimited(C.decodeText(fs.readFileSync(filename)).replace(/^\uFEFF/, ""), ",");
  const header = records.shift()?.cells || [];
  const inputColumns = ["ID", "Latitude", "Longitude", "Height"];
  for (const column of [...inputColumns, "Northing", "Easting", "HKPD"])
    assert.equal(header.filter(h => h === column).length, 1, `Expected unique reference ${column}`);
  const cell = value => `"${String(value).replace(/"/g, '""')}"`;
  const preparedText = [inputColumns, ...records.map(record => {
    assert.equal(record.cells.length, header.length, "Wrong number of reference fields");
    return inputColumns.map(column => record.cells[header.indexOf(column)]);
  })].map(row => row.map(cell).join(",")).join("\r\n");
  const parsed = C.parseExport(preparedText, path.basename(filename));
  assert.deepEqual(parsed.issues, [], "Reference rows must be valid");
  assert.ok(parsed.points.length, "Reference must contain observations");
  parsed.points.forEach((point, i) => {
    point.rawObservation = { headers: header, cells: records[i].cells };
  });
  const required = ["Northing", "Easting", "HKPD"];
  const sample = [...new Set(Array.from({ length: Math.min(count, parsed.points.length) }, (_, i) =>
    count === 1 ? 0 : Math.round(i * (parsed.points.length - 1) / (Math.min(count, parsed.points.length) - 1 || 1)),
  ))].map(i => parsed.points[i]);
  let identicalRequests = 0, matchedToMillimetre = 0;
  const maxDifferenceMm = { hkN: 0, hkE: 0, hkpd: 0 };
  let changedPrecisionRows = 0;
  for (const point of parsed.points) {
    if (point.inputAngles.latitude !== point.lat || point.inputAngles.longitude !== point.long)
      changedPrecisionRows++;
  }
  for (const point of sample) {
    const { headers, cells } = point.rawObservation;
    for (const column of required) assert.ok(headers.includes(column), `Missing reference ${column}`);
    const expected = Object.fromEntries(["hkN", "hkE", "hkpd"].map((key, i) => {
      const value = Number(cells[headers.indexOf(required[i])]);
      assert.ok(Number.isFinite(value), `Invalid reference ${required[i]}`);
      return [key, value];
    }));
    const manualInput = C.parseExport(C.preparedCsv([point])).points[0];
    assert.equal(C.buildUrl(manualInput), C.buildUrl(point));
    identicalRequests++;
    const web = await C.requestConversion(point, { timeoutMs: 10000 });
    const reimported = await C.requestConversion(manualInput, { timeoutMs: 10000 });
    assert.deepEqual(reimported, web, "Direct and prepared/reimported results must match");
    let matches = true;
    for (const key of Object.keys(expected)) {
      maxDifferenceMm[key] = Math.max(maxDifferenceMm[key], Math.abs(web[key] - expected[key]) * 1000);
      if (web[key].toFixed(3) !== expected[key].toFixed(3)) matches = false;
    }
    if (matches) matchedToMillimetre++;
  }
  console.log(JSON.stringify({
    reference: path.basename(filename), referenceRows: parsed.points.length,
    changedPrecisionRows, sampledRows: sample.length, identicalRequests,
    directAndPreparedResultsIdentical: true, matchedToMillimetre,
    maxDifferenceMm: Object.fromEntries(Object.entries(maxDifferenceMm).map(([k, v]) => [k, Number(v.toFixed(6))])),
    limitation: "Saved outputs have unverified transformation provenance. Sample comparison, not whole-file or government browser UI verification. Changed input precision requires regeneration.",
  }, null, 2));
  if (matchedToMillimetre !== sample.length) process.exitCode = 1;
})().catch(error => {
  console.error("Reference comparison failed:", error.message);
  process.exitCode = 1;
});
