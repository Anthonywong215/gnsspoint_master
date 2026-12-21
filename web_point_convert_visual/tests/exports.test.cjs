"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../converter.js");
function points() {
  return [0, 1, 2, 3, 100].map((delta, i) => ({
    ...C.EXAMPLE,
    name: `TEST.${i + 1}`,
    recordId: `record-${i}`,
    source: "20261106_Topcon.txt",
    status: "done",
    result: { hkN: 820000 + delta, hkE: 830000 + delta, hkpd: 10 + delta },
    excludedFromMean: i === 4,
    exclusionReason: i === 4 ? "Reviewed outlier" : "",
  }));
}
const rows = (csv) =>
  C.parseDelimited(csv.replace(/^\uFEFF/, ""), ",").map((row) => row.cells);

test("government/prepared CSV serializes exactly eight decimal places, including trailing zeros", () => {
  const input = [
    { name: "SHORT.1", lat: "22.3", long: "114", elevation: "23.1280001" },
    { name: "EXACT.1", lat: "22.32224000", long: "114.14118000", elevation: "0.000" },
    { name: "UP.1", lat: "22.322241236789", long: "114.141181236789", elevation: "-1.2300" },
    { name: "DOWN.1", lat: "22.322241234321", long: "114.141181234321", elevation: "10" },
    { name: "EDGE.1", lat: "22.569999999", long: "114.479999999", elevation: "100" },
    { name: "NUMERIC.1", lat: 22.25, long: 114.125, elevation: 3.5 },
    { name: 'P, "quoted".1', lat: "22.32", long: "114.14", elevation: "1" },
    { name: "=FORMULA.1", lat: "22.32", long: "114.14", elevation: "2" },
  ];
  const original = JSON.stringify(input);
  assert.equal(
    C.preparedCsv(input),
    '\uFEFFID,Latitude,Longitude,Height\r\n' +
      'SHORT.1,22.30000000,114.00000000,23.1280001\r\n' +
      'EXACT.1,22.32224000,114.14118000,0.000\r\n' +
      'UP.1,22.32224124,114.14118124,-1.2300\r\n' +
      'DOWN.1,22.32224123,114.14118123,10\r\n' +
      'EDGE.1,22.57000000,114.48000000,100\r\n' +
      'NUMERIC.1,22.25000000,114.12500000,3.5\r\n' +
      '"P, ""quoted"".1",22.32000000,114.14000000,1\r\n' +
      "'=FORMULA.1,22.32000000,114.14000000,2\r\n",
  );
  assert.equal(C.preparedCsv([]), "\uFEFFID,Latitude,Longitude,Height\r\n");
  assert.equal(JSON.stringify(input), original);
});

test("decimal, separated DMS and packed DMS standardize before requests and serialization", () => {
  // Equivalent source angles just below an eight-place midpoint.
  const latitude = 22 + 19 / 60 + 20.0640179999 / 3600;
  const longitude = 114 + 8 / 60 + 28.2480179999 / 3600;
  const variants = [
    [`${latitude}`, `${longitude}`, "decimal"],
    ["22 19 20.0640179999", "114 8 28.2480179999", "dms"],
    ["22.19200640179999", "114.08282480179999", "packed"],
  ];
  for (const [lat, long, angleFormat] of variants) {
    const parsed = C.parseExport(
      `Point name,Latitude,Longitude,Elevation\nP.1,${lat},${long},23.1280001`,
      "precision.txt",
      { angleFormat },
    );
    assert.deepEqual(parsed.issues, []);
    const point = parsed.points[0];
    assert.equal(point.lat, "22.32224000", angleFormat);
    assert.equal(point.long, "114.14118000", angleFormat);
    assert.equal(point.inputAngles.latitude, lat);
    assert.equal(point.inputAngles.longitude, long);
    const before = JSON.stringify(point);
    const url = C.buildUrl(point);
    const params = new URL(url).searchParams;
    assert.equal(params.get("lat"), "22.32224000");
    assert.equal(params.get("long"), "114.14118000");
    assert.equal(params.get("h"), "23.1280001");
    const csv = C.preparedCsv([point]);
    assert.equal(csv, "\uFEFFID,Latitude,Longitude,Height\r\nP.1,22.32224000,114.14118000,23.1280001\r\n");
    assert.equal(JSON.stringify(point), before);
    assert.equal(C.buildUrl(point), url);
    assert.equal(JSON.parse(C.resultsJson([point]))[0].latitude, 22.32224);
    const reimported = C.parseExport(csv);
    assert.deepEqual(reimported.issues, []);
    assert.equal(reimported.points[0].lat, "22.32224000");
    assert.equal(reimported.points[0].long, "114.14118000");
    assert.equal(reimported.points[0].elevation, "23.1280001");
  }
});

test("prepared export does not change conversion requests, response precision, HK1980 order or topo rows", async () => {
  const input = [
    { ...C.EXAMPLE, name: "P.1", lat: "22.32224123456789", long: "114.14118123456789" },
    { ...C.EXAMPLE, name: "P.1", source: "second.txt", excludedFromMean: true },
    { ...C.EXAMPLE, name: "FAILED.1", status: "error", error: "Network failure" },
  ];
  const response = { hkN: 820358.910123456, hkE: 832590.508987654, hkpd: 26.009123456 };
  const requested = [];
  const fetchImpl = async (url) => {
    requested.push(url);
    return { ok: true, json: async () => ({ ...response }) };
  };
  const originalUrl = C.buildUrl(input[0]);
  const before = await C.requestConversion(input[0], { fetchImpl });
  assert.match(C.preparedCsv(input), /P.1,22.32224123,114.14118123,23.128/);
  const after = await C.requestConversion(input[0], { fetchImpl });
  assert.deepEqual(requested, [originalUrl, originalUrl]);
  assert.deepEqual(before, response);
  assert.deepEqual(after, response);
  input[0].result = after;
  input[1].result = { hkN: 820000, hkE: 830000, hkpd: 10 };
  assert.equal(C.meanCoordinates(input)[0].hkN, response.hkN);
  const en = "P.1,832590.509,820358.910,26.009\r\nP.1,830000.000,820000.000,10.000\r\n";
  const ne = "P.1,820358.910,832590.509,26.009\r\nP.1,820000.000,830000.000,10.000\r\n";
  assert.equal(C.resultsCsv(input, "EN"), "\uFEFFID,Easting,Northing,mPD\r\n" + en);
  assert.equal(C.resultsCsv(input, "NE"), "\uFEFFID,Northing,Easting,mPD\r\n" + ne);
  assert.equal(C.coordinateText(input), en);
  assert.equal(C.coordinateText(input, "NE"), ne);
  assert.equal(
    C.topoCsv(input),
    "\uFEFFPoint name,hkN,hkE,hkpd,Survey Mode\r\n" + ne.replaceAll("\r\n", ",\r\n"),
  );
});

test("Topo CSV preserves original survey labels and filters Laser, IMU, Tilt and Bubble", () => {
  const readings = [
    ["P.1", "Laser"],
    ["P.1", "IMU"],
    ["P.2", "BuBbLe"],
    ["P.3", "Tilt"],
    ["P.4", "Receiver test"],
    ["P.5", ""],
    ["FAILED", "Laser"],
  ];
  const raw = ["Name,E,N,Z,L,B,84H,Survey Mode", ...readings.map(([name, mode]) =>
    `${name},0,0,0,114.14118,22.32224,23.128,${mode}`,
  )].join("\n");
  const parsed = C.parseExport(raw);
  assert.deepEqual(parsed.issues, []);
  const points = parsed.points.map((point, index) =>
    index === readings.length - 1 ? { ...point, status: "error" } : { ...point, result: C.EXPECTED },
  );
  const [header, ...all] = rows(C.topoCsv(points));
  assert.deepEqual(header, ["Point name", "hkN", "hkE", "hkpd", "Survey Mode"]);
  assert.deepEqual(all.map((row) => [row[0], row[4]]), readings.slice(0, -1));
  assert.deepEqual(rows(C.topoCsv(points, "laser")).slice(1), [all[0]]);
  assert.deepEqual(rows(C.topoCsv(points, "tilt_bubble")).slice(1), all.slice(1, 4));
  assert.deepEqual(rows(C.topoCsv([points[6]], "laser")), [header]);
  assert.doesNotThrow(() => C.parseGridText(C.topoCsv(points)));
});

test("spreadsheet layout matches ten columns and puts retained statistics in its first five data rows", () => {
  const input = points(),
    original = JSON.stringify(input),
    sheet = rows(C.surveySheetCsv(input));
  assert.equal(sheet.length, 6);
  assert.ok(sheet.every((row) => row.length === 10));
  assert.deepEqual(sheet[0], [
    "Point name",
    "Northing",
    "Easting",
    "Height (mPD)",
    "",
    "",
    "",
    "",
    "Remark",
    "Original Point Name",
  ]);
  assert.deepEqual(
    sheet.slice(1).map((row) => row[4]),
    ["Average:", "Max:", "Min:", "Max-Min:", "SD:"],
  );
  assert.deepEqual(sheet[1].slice(5, 8), [
    "820001.500",
    "830001.500",
    "11.500",
  ]);
  assert.deepEqual(sheet[2].slice(5, 8), [
    "820003.000",
    "830003.000",
    "13.000",
  ]);
  assert.deepEqual(sheet[3].slice(5, 8), [
    "820000.000",
    "830000.000",
    "10.000",
  ]);
  assert.deepEqual(sheet[4].slice(5, 8), ["3.000", "3.000", "3.000"]);
  assert.deepEqual(sheet[5].slice(5, 8), ["1.291", "1.291", "1.291"]);
  assert.equal(sheet[1][0], "TEST");
  assert.ok(sheet.slice(2).every((row) => row[0] === ""));
  assert.equal(sheet[5][8], "Excluded from mean: Reviewed outlier");
  assert.equal(sheet[5][9], "TEST.5");
  assert.equal(JSON.stringify(input), original);
});

test("spreadsheet layout retains all observations, placing exclusions last without sorting the original names", () => {
  const input = points();
  input[1].excludedFromMean = true;
  input[4].name = input[0].name;
  const sheet = rows(C.surveySheetCsv(input));
  assert.deepEqual(
    sheet.slice(1).map((row) => row[9]),
    ["TEST.1", "TEST.3", "TEST.4", "TEST.2", "TEST.1"],
  );
  assert.deepEqual(sheet[4].slice(1, 4), [
    "820001.000",
    "830001.000",
    "11.000",
  ]);
  assert.match(sheet[4][8], /Excluded from mean/);
});

test("short spreadsheet groups are padded for all five statistics and singleton SD stays blank", () => {
  const one = points().slice(0, 1);
  const sheet = rows(C.surveySheetCsv(one));
  assert.equal(sheet.length, 6);
  assert.equal(sheet[1][9], "TEST.1");
  assert.deepEqual(sheet[5].slice(5, 8), ["", "", ""]);
  assert.deepEqual(sheet[2].slice(1, 4), ["", "", ""]);
  assert.equal(rows(C.surveySheetCsv([])).length, 1);
  assert.throws(
    () => C.surveySheetCsv([{ ...one[0], result: undefined }]),
    /Convert all/,
  );
  assert.throws(
    () => C.surveySheetCsv([{ ...one[0], excludedFromMean: true }]),
    /Retain at least/,
  );
});

test("spreadsheet point blocks remain separate and CSV identifiers are safely escaped", () => {
  const a = points().slice(0, 1),
    b = [{ ...a[0], name: 'OTHER, "point".1' }];
  const sheet = rows(C.surveySheetCsv([...a, ...b]));
  assert.equal(sheet.length, 11);
  assert.equal(sheet[1][0], 'OTHER, "point"');
  assert.equal(sheet[1][9], 'OTHER, "point".1');
  assert.equal(sheet[6][0], "TEST");
  const formula = rows(C.surveySheetCsv([{ ...a[0], name: "=DANGEROUS.1" }]));
  assert.equal(formula[1][0], "'=DANGEROUS");
  assert.equal(formula[1][9], "'=DANGEROUS.1");
});

test("export filenames keep the original stem and identify the export format", () => {
  const input = points();
  assert.equal(
    C.exportFilename(input, "reduced", "csv"),
    "20261106_Topcon_reduced.csv",
  );
  assert.equal(
    C.exportFilename(input, "reduced", "txt"),
    "20261106_Topcon_reduced.txt",
  );
  assert.equal(
    C.exportFilename(input, "converted", "csv"),
    "20261106_Topcon_converted.csv",
  );
  assert.equal(
    C.coordinateFilename(input),
    "20261106_Topcon_TXYZ.txt",
  );
  assert.equal(
    C.coordinateFilename(input, "NE"),
    "20261106_Topcon_TYXZ.txt",
  );
  assert.equal(
    C.exportFilename(input, "converted", "csv", "spreadsheet"),
    "20261106_Topcon_converted_spreadsheet.csv",
  );
  assert.equal(
    C.exportBaseName([{ source: "C:\\survey\\Job.v2.CSV" }]),
    "Job.v2",
  );
  assert.equal(
    C.exportBaseName([
      { source: "a.txt" },
      { source: "b.csv" },
      { source: "a.txt" },
    ]),
    "a_b",
  );
  assert.equal(
    C.exportBaseName([{ isExample: true, source: "LandsD manual" }]),
    "manual_example",
  );
  assert.equal(C.exportBaseName([]), "gnss");
  assert.ok(
    C.exportFilename([{ source: "a".repeat(300) + ".txt" }], "converted", "csv")
      .length < 200,
  );
  assert.throws(() => C.exportFilename(input, "converted", "exe"), /Invalid/);
  assert.throws(() => C.exportFilename(input, "unknown", "csv"), /Invalid/);
});
