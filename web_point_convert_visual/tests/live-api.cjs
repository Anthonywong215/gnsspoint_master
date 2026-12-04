"use strict";
const assert = require("node:assert/strict");
const C = require("../converter.js");
(async () => {
  const prepared = C.parseExport(C.preparedCsv([C.EXAMPLE])).points[0];
  const dms = C.parseExport(
    "Point name,Latitude,Longitude,Elevation\nExample,22 19 20.064,114 8 28.248,23.128",
  ).points[0];
  const results = [];
  for (const [label, point] of [
    ["direct decimal", C.EXAMPLE],
    ["prepared CSV reimport", prepared],
    ["DMS import", dms],
  ]) {
    const result = await C.requestConversion(point);
    for (const key of Object.keys(C.EXPECTED))
      assert.equal(result[key].toFixed(3), C.EXPECTED[key].toFixed(3), `${label}: ${key}`);
    results.push(result);
    console.log(`Live LandsD Example 3 (${label}) passed:`, JSON.stringify(result));
  }
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[2], results[0]);
})().catch((error) => {
  console.error("Live check failed:", error.message);
  process.exitCode = 1;
});
