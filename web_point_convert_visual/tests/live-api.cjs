"use strict";
const assert = require("node:assert/strict");
const C = require("../converter.js");
(async () => {
  // These extra digits shift both projected axes by 1 mm if sent untrimmed.
  const highPrecision = {
    ...C.EXAMPLE,
    lat: "22.3222400099",
    long: "114.1411800099",
  };
  const prepared = C.parseExport(C.preparedCsv([highPrecision])).points[0];
  assert.equal(C.buildUrl(highPrecision), C.buildUrl(prepared));
  assert.equal(C.buildUrl(highPrecision), C.buildUrl(C.EXAMPLE));
  const dms = C.parseExport(
    "Point name,Latitude,Longitude,Elevation\nExample,22 19 20.064,114 8 28.248,23.128",
  ).points[0];
  const results = [];
  for (const [label, point] of [
    ["direct decimal with extra digits", highPrecision],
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
