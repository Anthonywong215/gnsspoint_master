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
  const topcon = C.parseExport(
    "Name,E,N,Z,L,B,84H\nExample,0,0,0,114.1411800099,22.3222400099,23.1280000099",
  ).points[0];
  assert.equal(new URL(C.buildUrl(topcon)).searchParams.get("h"), "23.12800000");
  const preparedTopcon = C.parseExport(C.preparedCsv([topcon])).points[0];
  assert.equal(C.buildUrl(topcon), C.buildUrl(preparedTopcon));
  const dms = C.parseExport(
    "Point name,Latitude,Longitude,Elevation\nExample,22 19 20.064,114 8 28.248,23.128",
  ).points[0];
  const results = [];
  for (const [label, point] of [
    ["direct decimal with extra digits", highPrecision],
    ["prepared CSV reimport", prepared],
    ["DMS import", dms],
    ["Topcon B/L/84H with extra digits", topcon],
  ]) {
    const result = await C.requestConversion(point);
    for (const key of Object.keys(C.EXPECTED))
      assert.equal(result[key].toFixed(3), C.EXPECTED[key].toFixed(3), `${label}: ${key}`);
    results.push(result);
    console.log(`Live LandsD Example 3 (${label}) passed:`, JSON.stringify(result));
  }
  for (const result of results.slice(1)) assert.deepEqual(result, results[0]);
})().catch((error) => {
  console.error("Live check failed:", error.message);
  process.exitCode = 1;
});
