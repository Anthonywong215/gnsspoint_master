"use strict";
const assert = require("node:assert/strict");
const C = require("../converter.js");
(async () => {
  // Eight-place rounding shifts both projected axes by 1 mm from Example 3.
  const highPrecision = {
    ...C.EXAMPLE,
    lat: "22.3222400099",
    long: "114.1411800099",
  };
  const rounded = {
    ...C.EXAMPLE,
    lat: "22.32224001",
    long: "114.14118001",
  };
  const expectedRounded = { hkN: 820358.911, hkE: 832590.509, hkpd: 26.009 };
  const prepared = C.parseExport(C.preparedCsv([highPrecision])).points[0];
  assert.equal(C.buildUrl(highPrecision), C.buildUrl(prepared));
  assert.equal(C.buildUrl(highPrecision), C.buildUrl(rounded));
  const topcon = C.parseExport(
    "Name,E,N,Z,L,B,84H\nExample,0,0,0,114.1411800099,22.3222400099,23.1280000099",
  ).points[0];
  const topconRequest = new URL(C.buildUrl(topcon)).searchParams;
  assert.deepEqual(["lat", "long", "h"].map(key => topconRequest.get(key)), [
    rounded.lat, rounded.long, "23.12800001",
  ]);
  const preparedTopcon = C.parseExport(C.preparedCsv([topcon])).points[0];
  assert.equal(C.buildUrl(topcon), C.buildUrl(preparedTopcon));
  const dms = C.parseExport(
    "Point name,Latitude,Longitude,Elevation\nExample,22 19 20.064,114 8 28.248,23.128",
  ).points[0];
  for (const [label, point, expected] of [
    ["DMS import", dms, C.EXPECTED],
    ["direct decimal rounded like Excel", highPrecision, expectedRounded],
    ["prepared CSV reimport", prepared, expectedRounded],
    ["Topcon B/L/84H rounded like Excel", topcon, expectedRounded],
  ]) {
    const result = await C.requestConversion(point);
    for (const key of Object.keys(expected))
      assert.equal(result[key].toFixed(3), expected[key].toFixed(3), `${label}: ${key}`);
    console.log(`Live LandsD Example 3 (${label}) passed:`, JSON.stringify(result));
  }
})().catch((error) => {
  console.error("Live check failed:", error.message);
  process.exitCode = 1;
});
