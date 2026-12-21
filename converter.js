/* Shared parsing and API contract. No dependencies; works under file:// and Node. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GnssConverter = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const ENDPOINT = "https://www.geodetic.gov.hk/transform/v2/";
  const EXAMPLE = Object.freeze({
    name: "Manual Example 3",
    lat: "22.32224",
    long: "114.14118",
    elevation: "23.128",
  });
  const EXPECTED = Object.freeze({
    hkN: 820358.91,
    hkE: 832590.508,
    hkpd: 26.009,
  });
  const ALIASES = {
    name: ["pointname", "pointid", "name", "id", "点名", "點名", "点号", "點號"],
    lat: ["latitude", "lat", "纬度", "緯度"],
    long: ["longitude", "long", "lon", "lng", "经度", "經度"],
    // 高程 is a separate receiver height, not WGS84 ellipsoidal height.
    elevation: ["elevation", "椭球高", "橢球高", "大地高"],
  };
  const ERRORS = {
    1: "Missing mandatory parameter",
    2: "Unrecognized coordinate system",
    3: "Invalid input value",
    4: "Coordinates out of range",
    5: "Input and output systems are identical",
    6: "Invalid UTM coordinates",
    7: "Unrecognized coordinate unit",
  };
  const normalize = (value) =>
    value
      .trim()
      .toLowerCase()
      .replace(/[\s_.-]/g, "");
  const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const ANGLE_FORMATS = ["auto", "decimal", "dms", "packed"];
  const DECIMAL_SCALE = 100000000n;
  const PRECISION_POLICY = "decimal-round-half-away-from-zero-8dp-v2";

  // Parse decimal text as a rational before any floating-point arithmetic.
  // Bounds prevent malformed input from allocating unbounded BigInts.
  function decimalFraction(input) {
    const text = String(input ?? "").trim();
    if (!NUMBER.test(text)) throw new Error("Expected a finite decimal number.");
    const [mantissa, exponent = "0"] = text.toLowerCase().split("e");
    const power = Number(exponent);
    if (text.length > 4096 || !Number.isSafeInteger(power) || Math.abs(power) > 10000)
      throw new Error("Decimal number exceeds supported input precision (4096 characters, exponent ±10000).");
    const unsigned = mantissa.replace(/^[+-]/, "");
    const [whole, fraction = ""] = unsigned.split(".");
    const digits = BigInt((whole || "0") + fraction);
    const shift = power - fraction.length;
    return {
      numerator: (mantissa.startsWith("-") ? -digits : digits) * (shift > 0 ? 10n ** BigInt(shift) : 1n),
      denominator: shift < 0 ? 10n ** BigInt(-shift) : 1n,
    };
  }

  function formatEightDecimalUnits(units) {
    const negative = units < 0n;
    const digits = String(negative ? -units : units).padStart(9, "0");
    // Canonical zero has no minus sign.
    return `${negative ? "-" : ""}${digits.slice(0, -8)}.${digits.slice(-8)}`;
  }

  // Excel's fixed decimal display rounds an exact midpoint away from zero.
  function roundQuotient(numerator, denominator) {
    const negative = numerator < 0n;
    const magnitude = negative ? -numerator : numerator;
    let rounded = magnitude / denominator;
    if ((magnitude % denominator) * 2n >= denominator) rounded++;
    return negative ? -rounded : rounded;
  }

  function roundDecimal8(input) {
    const { numerator, denominator } = decimalFraction(input);
    return formatEightDecimalUnits(roundQuotient(numerator * DECIMAL_SCALE, denominator));
  }

  function canonicalElevation(point) {
    if (point.sourceFormat !== "Topcon") return point.elevation;
    try {
      return roundDecimal8(point.elevation);
    } catch (error) {
      throw new Error(`Invalid Topcon 84H ellipsoidal height. ${error.message}`);
    }
  }

  function canonicalCoordinates(point) {
    if (point.mapOnly || point.gridInput)
      throw new Error("Existing projected coordinates are map-only; use the original N/E/Z instead of transforming them again.");
    return {
      lat: parseAngle(point.lat, "lat").value,
      long: parseAngle(point.long, "long").value,
    };
  }

  // For callers that explicitly average geographic angles: standardize every
  // observation first, average exact integer units, then round the mean once.
  // The app's existing CAD workflow averages transformed grid coordinates.
  function meanAngle(values, axis) {
    if (!values.length) throw new Error("At least one angle is required for a mean.");
    const sum = values.reduce((total, value) => {
      const angle = decimalFraction(parseAngle(value, axis).value);
      return total + angle.numerator * DECIMAL_SCALE / angle.denominator;
    }, 0n);
    return formatEightDecimalUnits(roundQuotient(sum, BigInt(values.length)));
  }

  function parseCollectionTimestamp(date, time) {
    const day = String(date || "")
      .trim()
      .match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const clock = String(time || "")
      .trim()
      .match(/^(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?$/);
    if (!day || !clock) return null;
    const [, year, month, dayOfMonth] = day.map(Number);
    const hour = Number(clock[1]),
      minute = Number(clock[2]),
      second = Number(clock[3]);
    if (
      year < 1900 ||
      month < 1 ||
      month > 12 ||
      dayOfMonth < 1 ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    )
      return null;
    // Sort recorded civil times; the export provides no timezone to convert.
    const sortable = Date.UTC(
      year,
      month - 1,
      dayOfMonth,
      hour,
      minute,
      second,
    );
    const check = new Date(sortable);
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== dayOfMonth
    )
      return null;
    return sortable + Number(`0.${clock[4] || "0"}`) * 1000;
  }

  function collectionSequence(points) {
    const entries = points.map((point, index) => ({
      point,
      index,
      timestamp: parseCollectionTimestamp(
        point.collectedAt?.date,
        point.collectedAt?.time,
      ),
    }));
    const undatedCount = entries.filter(
      (entry) => entry.timestamp === null,
    ).length;
    const mode = entries.length && !undatedCount ? "time" : "import";
    if (mode === "time")
      entries.sort((a, b) => a.timestamp - b.timestamp || a.index - b.index);
    return { points: entries.map((entry) => entry.point), mode, undatedCount };
  }

  function outputKeys(order = "EN") {
    if (order !== "NE" && order !== "EN")
      throw new Error("Output order must be NE or EN.");
    return order === "EN" ? ["hkE", "hkN", "hkpd"] : ["hkN", "hkE", "hkpd"];
  }

  function pointIdentity(name) {
    const original = String(name ?? "").trim();
    const match = original.match(/^(.+)\.(\d+)$/);
    return {
      pointId: match ? match[1] : original,
      measurementIndex: match ? match[2] : null,
    };
  }

  function groupMeasurements(points) {
    const groups = new Map();
    for (const point of points) {
      const pointId = point.pointId ?? pointIdentity(point.name).pointId;
      if (!groups.has(pointId))
        groups.set(pointId, {
          pointId,
          measurements: [],
          count: 0,
          convertedCount: 0,
          pendingCount: 0,
          errorCount: 0,
          statistics: null,
        });
      const group = groups.get(pointId);
      group.measurements.push(point);
      group.count++;
      if (!point.result) {
        if (point.status === "error") group.errorCount++;
        else group.pendingCount++;
        continue;
      }
      const result = validateResponse(point.result);
      group.convertedCount++;
      if (!group.statistics)
        group.statistics = Object.fromEntries(
          ["hkN", "hkE", "hkpd"].map((key) => [
            key,
            { mean: 0, m2: 0, min: Infinity, max: -Infinity },
          ]),
        );
      for (const key of ["hkN", "hkE", "hkpd"]) {
        const stats = group.statistics[key],
          value = result[key],
          delta = value - stats.mean;
        stats.mean += delta / group.convertedCount;
        stats.m2 += delta * (value - stats.mean);
        stats.min = Math.min(stats.min, value);
        stats.max = Math.max(stats.max, value);
      }
    }
    for (const group of groups.values())
      if (group.statistics) {
        for (const stats of Object.values(group.statistics)) {
          stats.sampleSd =
            group.convertedCount > 1
              ? Math.sqrt(Math.max(0, stats.m2 / (group.convertedCount - 1)))
              : null;
          stats.range = stats.max - stats.min;
          delete stats.m2;
        }
      }
    return [...groups.values()];
  }

  const ANALYSIS_METRICS = {
    "3d": ["hkE", "hkN", "hkpd"],
    horizontal: ["hkE", "hkN"],
    height: ["hkpd"],
    easting: ["hkE"],
    northing: ["hkN"],
  };

  function retainedStatistics(points) {
    return (
      groupMeasurements(
        points.filter(
          (point) => point.result && point.excludedFromMean !== true,
        ),
      )[0]?.statistics || null
    );
  }

  function measurementAnalysis(points, metric = "3d") {
    const axes = ANALYSIS_METRICS[metric];
    if (!axes) throw new Error("Unknown outlier ranking metric.");
    const groups = groupMeasurements(points);
    if (groups.length > 1)
      throw new Error(
        "Analyze one unique point at a time; different survey points must not share a mean.",
      );
    const group = groups[0];
    const baseline = group?.statistics || null;
    const rows = points
      .flatMap((point, index) => {
        if (!point.result) return [];
        const residuals = Object.fromEntries(
          ["hkE", "hkN", "hkpd"].map((key) => [
            key,
            point.result[key] - baseline[key].mean,
          ]),
        );
        return [
          {
            point,
            index,
            residuals,
            score: Math.hypot(...axes.map((key) => residuals[key])),
          },
        ];
      })
      .sort((a, b) => b.score - a.score || a.index - b.index);
    rows.forEach((row, index) => {
      row.rank = index + 1;
    });
    const excludedCount = rows.filter(
      (row) => row.point.excludedFromMean === true,
    ).length;
    return {
      pointId: group?.pointId || null,
      count: points.length,
      convertedCount: rows.length,
      excludedCount,
      retainedCount: rows.length - excludedCount,
      baselineStatistics: baseline,
      retainedStatistics: retainedStatistics(points),
      rows,
    };
  }

  function suggestExclusions(points, keepCount, metric = "3d") {
    const analysis = measurementAnalysis(points, metric);
    if (!analysis.count || analysis.convertedCount !== analysis.count)
      throw new Error(
        "Convert all measurements for this point before preselecting outliers.",
      );
    const minimum = Math.min(2, analysis.count);
    if (
      !Number.isInteger(keepCount) ||
      keepCount < minimum ||
      keepCount > analysis.count
    )
      throw new Error(
        `Keep a whole number of readings between ${minimum} and ${analysis.count}.`,
      );
    return analysis.rows
      .slice(0, analysis.count - keepCount)
      .map((row) => row.point);
  }

  function parseAngle(input, axis, format = "auto") {
    if (!["lat", "long"].includes(axis)) throw new Error("Angle axis must be lat or long.");
    const label = axis === "lat" ? "Latitude" : "Longitude";
    if (!ANGLE_FORMATS.includes(format))
      throw new Error(
        "Unknown coordinate format. Choose decimal degrees or DMS.",
      );
    let text = String(input ?? "")
      .trim()
      .replace(/\u2212/g, "-");
    if (!text)
      throw new Error(
        `${label} must be a number or a complete DMS angle; the field is empty.`,
      );
    if (text.length > 4096) throw new Error(`${label} exceeds supported input precision (4096 characters).`);
    const prefix = text.match(/^([NSEW])\s*/i);
    if (prefix) text = text.slice(prefix[0].length).trim();
    const suffix = text.match(/\s*([NSEW])$/i);
    if (suffix) text = text.slice(0, -suffix[0].length).trim();
    if (prefix && suffix)
      throw new Error(
        `${label} has more than one hemisphere marker. Use a single N/S or E/W.`,
      );
    const hemisphere = (prefix?.[1] || suffix?.[1] || "").toUpperCase();
    if (hemisphere && !(axis === "lat" ? /^[NS]$/ : /^[EW]$/).test(hemisphere))
      throw new Error(
        `${label} has the wrong hemisphere marker: use ${axis === "lat" ? "N or S" : "E or W"}. Latitude and longitude may be swapped.`,
      );
    if (
      (text.startsWith("-") && /^[NE]$/.test(hemisphere)) ||
      (text.startsWith("+") && /^[SW]$/.test(hemisphere))
    )
      throw new Error(`${label} sign conflicts with its hemisphere marker.`);
    const decimal = text.replace(/\s*[°º]\s*$/, "");
    let parts, detected;
    if (format !== "packed") {
      parts =
        text.match(
          /^([+-]?\d+)\s*[°ºd]\s*(\d+)\s*['′’m]\s*(\d+(?:\.\d+)?)\s*(?:["″”s])?$/i,
        ) ||
        text.match(/^([+-]?\d+)\s*:\s*(\d+)\s*:\s*(\d+(?:\.\d+)?)$/) ||
        text.match(/^([+-]?\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)$/);
    }
    if (format === "packed") {
      // DD.MMSSsss is ambiguous with decimal degrees and is never auto-detected.
      const packed = text.match(/^([+-]?\d{1,3})\.(\d{2})(\d{2})(\d*)$/);
      if (!packed)
        throw new Error(
          `${label} must use packed DMS DD.MMSS… (for example 22.191234). Choose Auto for separated DMS or decimal degrees.`,
        );
      parts = [
        text,
        packed[1],
        packed[2],
        packed[3] + (packed[4] ? `.${packed[4]}` : ""),
      ];
      detected = "packed";
    }
    let numerator, denominator;
    if (parts) {
      if (format === "decimal")
        throw new Error(
          `${label} contains DMS, but Decimal degrees is selected. Choose Auto or DMS and import again.`,
        );
      const degrees = BigInt(parts[1].replace(/^[+-]/, "")),
        minutes = BigInt(parts[2]),
        seconds = decimalFraction(parts[3]);
      if (minutes >= 60n || seconds.numerator >= 60n * seconds.denominator)
        throw new Error(
          `${label} DMS minutes and seconds must each be less than 60.`,
        );
      numerator = (degrees * 3600n + minutes * 60n) * seconds.denominator + seconds.numerator;
      denominator = seconds.denominator * 3600n;
      if (parts[1].startsWith("-")) numerator = -numerator;
      detected = detected || "dms";
    } else if (
      format !== "dms" &&
      NUMBER.test(decimal)
    ) {
      ({ numerator, denominator } = decimalFraction(decimal));
      detected = "decimal";
    } else {
      throw new Error(
        `${label} must be ${format === "dms" ? "complete DMS" : "a number in decimal degrees or complete DMS"} (for example 22.32224 or 22°19′20.064″). Two-part degrees/minutes and compact DDMMSS are not accepted.`,
      );
    }
    if (hemisphere) {
      numerator = numerator < 0n ? -numerator : numerator;
      if (/^[SW]$/.test(hemisphere)) numerator = -numerator;
    }
    const limit = axis === "lat" ? 90 : 180;
    if ((numerator < 0n ? -numerator : numerator) > BigInt(limit) * denominator)
      throw new Error(
        `${label} exceeds ${limit}°. Check the angle format and whether latitude and longitude are swapped.`,
      );
    return {
      value: formatEightDecimalUnits(roundQuotient(numerator * DECIMAL_SCALE, denominator)),
      format: detected,
      original: String(input).trim(),
    };
  }

  function parseDelimited(text, delimiter) {
    const records = [];
    let cells = [],
      value = "",
      quoted = false,
      closed = false,
      line = 1,
      startLine = 1;
    function finishCell() {
      cells.push(value);
      value = "";
      closed = false;
    }
    function finishRow() {
      finishCell();
      if (cells.some((cell) => cell.trim() !== ""))
        records.push({ cells, line: startLine });
      cells = [];
      startLine = line + 1;
    }
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (quoted) {
        if (char === '"') {
          if (text[i + 1] === '"') {
            value += '"';
            i++;
          } else {
            quoted = false;
            closed = true;
          }
        } else {
          value += char;
          if (char === "\n") line++;
        }
      } else if (char === '"') {
        // Survey TXT often uses a literal double-quote seconds symbol in an unquoted DMS field.
        const dmsSeconds =
          /^(?:[NSWE]\s*)?[+-]?\d+(?:\s*[°ºd:]\s*|\s+)\d+(?:\s*['′’m:]\s*|\s+)\d+(?:\.\d+)?\s*$/i.test(
            value,
          );
        if (dmsSeconds && !closed) value += char;
        else {
          if (value.trim() !== "" || closed)
            throw new Error(
              `Unexpected quote at line ${line}. Quote CSV fields and escape any inner double quotes.`,
            );
          quoted = true;
          value = "";
        }
      } else if (char === delimiter) finishCell();
      else if (char === "\n" || char === "\r") {
        finishRow();
        if (char === "\r" && text[i + 1] === "\n") i++;
        line++;
      } else {
        if (closed && char.trim() !== "")
          throw new Error(
            `Unexpected text after a closing quote at line ${line}.`,
          );
        if (!closed) value += char;
      }
    }
    if (quoted)
      throw new Error(`Unclosed quoted field beginning at line ${startLine}.`);
    if (value !== "" || cells.length || closed) finishRow();
    return records;
  }

  function validatePoint(point, { positionOnly = false } = {}) {
    if (!point.name || !point.name.trim()) return "Point name is empty.";
    if (
      Number(point.lat) >= 113.82 &&
      Number(point.lat) <= 114.48 &&
      Number(point.long) >= 22.13 &&
      Number(point.long) <= 22.57
    )
      return "Latitude and longitude appear swapped. Use WGS84 latitude around 22° and longitude around 114°.";
    for (const [key, label, min, max] of [
      ["lat", "Latitude", 22.13, 22.57],
      ["long", "Longitude", 113.82, 114.48],
      ...(positionOnly ? [] : [["elevation", "Elevation", -1000, 10000]]),
    ]) {
      const value = String(point[key] ?? "").trim();
      if (
        !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) ||
        !Number.isFinite(Number(value))
      )
        return `${label} must be a number; got "${value}".`;
      if (Number(value) < min || Number(value) > max)
        return `${label} must be between ${min} and ${max}, as required by LandsD.`;
    }
    return null;
  }

  function resolveExportHeader(headers) {
    // Topcon's "Elevation" is not its ellipsoidal height. Select a complete
    // receiver schema before resolving fields; never fall back to that column.
    const topcon = headers.some((name) => ["b", "l", "84h"].includes(name));
    const prepared =
      !topcon &&
      headers.length === 4 &&
      ["id", "latitude", "longitude", "height"].every((name) =>
        headers.includes(name),
      );
    const aliases = topcon
      ? { name: ["name"], lat: ["b"], long: ["l"], elevation: ["84h"] }
      : prepared
        ? { ...ALIASES, name: ["id"], elevation: ["height"] }
        : ALIASES;
    const south =
      !topcon &&
      headers.some((name) => ["椭球高", "橢球高", "大地高"].includes(name));
    const profile = topcon
      ? "Topcon"
      : prepared
        ? "Prepared WGS84"
        : south
          ? "SOUTH"
          : "Standard";
    let fieldMapping = topcon
      ? "Name → ID · B → latitude · L → longitude · 84H → WGS84 height"
      : prepared
        ? "ID · Latitude / Longitude · Height → WGS84 ellipsoidal height"
        : "Point name → ID · Latitude / Longitude · Elevation → WGS84 height";
    const columns = {};
    for (const [key, names] of Object.entries(aliases)) {
      const indices = headers.flatMap((name, index) =>
        names.includes(name) ? [index] : [],
      );
      if (!indices.length)
        throw new Error(
          topcon
            ? `Missing required Topcon column: ${names[0] === "84h" ? "84H (WGS84 ellipsoidal height)" : names[0].toUpperCase()}. Topcon requires Name, B, L and 84H; Elevation and Z are not substituted for 84H.`
            : `Missing required column: ${key === "name" ? "Point name" : key === "lat" ? "Latitude" : key === "long" ? "Longitude" : "Elevation"}. The export must have a header row. Height is not substituted for Elevation.`,
        );
      if (indices.length > 1)
        throw new Error(
          `More than one ${key} column was found; the mapping is ambiguous.`,
        );
      columns[key] = indices[0];
    }
    if (south)
      fieldMapping = `${headers[columns.name]} → ID · ${headers[columns.lat]} / ${headers[columns.long]} → latitude / longitude · ${headers[columns.elevation]} → WGS84 ellipsoidal height`;
    return { topcon, prepared, south, profile, fieldMapping, columns };
  }

  function hasImportHeader(text, gridOrder) {
    const first = text.split(/\r\n|\n|\r/).find((line) => line.trim());
    if (!first || text.includes("\0")) return false;
    try {
      if (isGridText(first)) {
        const headers = gridRecords(first)[0].cells.map(normalize);
        return Object.values(GRID_ALIASES).every(
          (aliases) => headers.filter((name) => aliases.includes(name)).length === 1,
        );
      }
      const delimiter = [",", "\t", ";"].sort(
        (a, b) => first.split(b).length - first.split(a).length,
      )[0];
      resolveExportHeader(parseDelimited(first, delimiter)[0].cells.map(normalize));
      return true;
    } catch {
      // Only the paste-grid file drop permits headerless coordinates.
      if (gridOrder) {
        try {
          return parseGridText(first, { order: gridOrder }).issues.length === 0;
        } catch {}
      }
      return false;
    }
  }

  function decodeText(input, { gridOrder = null } = {}) {
    const bytes = ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
    const bom =
      bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
        ? "utf-8"
        : bytes[0] === 0xff && bytes[1] === 0xfe
          ? "utf-16le"
          : bytes[0] === 0xfe && bytes[1] === 0xff
            ? "utf-16be"
            : null;
    const decode = (encoding) =>
      new TextDecoder(encoding, { fatal: true, ignoreBOM: false }).decode(bytes);
    // An explicit BOM is authoritative. Never reinterpret malformed Unicode
    // as legacy text; TextDecoder removes the leading BOM itself.
    if (bom) {
      try {
        return decode(bom);
      } catch {
        throw new Error(`Could not read ${bom} text: the file contains invalid or incomplete bytes.`);
      }
    }
    let utf8;
    for (const encoding of ["utf-8", "utf-16le", "utf-16be", "gb18030", "big5"]) {
      let text;
      try {
        text = decode(encoding);
      } catch {
        continue;
      }
      if (encoding === "utf-8") utf8 = text;
      // Byte validity alone is insufficient: GBK bytes can also be valid Big5.
      // Check only the schema so malformed rows still reach normal reporting.
      if (hasImportHeader(text, gridOrder)) return text;
    }
    // Preserve existing parser diagnostics for ordinary UTF-8 (empty files,
    // missing/ambiguous headings, broken quotes), without accepting legacy noise.
    if (utf8 !== undefined && !utf8.includes("\0")) return utf8;
    throw new Error(
      "Could not read the text encoding with a recognized GNSS or grid header. Supported encodings: UTF-8, UTF-16 LE/BE, GB18030 (GBK) and Big5. Check the file's headings and encoding.",
    );
  }

  function parseExport(
    input,
    source = "export.txt",
    { angleFormat = "auto" } = {},
  ) {
    if (!ANGLE_FORMATS.includes(angleFormat))
      throw new Error("Unknown coordinate format.");
    const text = input.replace(/^\uFEFF/, "");
    if (!text.trim()) throw new Error("This file is empty.");
    const header = text.split(/\r\n|\n|\r/).find((line) => line.trim()) || "";
    const delimiter = [",", "\t", ";"].sort(
      (a, b) => header.split(b).length - header.split(a).length,
    )[0];
    const records = parseDelimited(text, delimiter);
    if (!records.length) throw new Error("This file is empty.");
    const headers = records[0].cells.map(normalize);
    const { topcon, prepared, south, profile, fieldMapping, columns } =
      resolveExportHeader(headers);
    const surveyModeIndex = headers.indexOf("surveymode");
    if (surveyModeIndex !== headers.lastIndexOf("surveymode"))
      throw new Error("More than one Survey Mode column was found. Keep the receiver's original Survey Mode column.");
    const points = [],
      issues = [],
      formatCounts = { decimal: 0, dms: 0, packed: 0, mixed: 0 };
    const dateIndex = headers.indexOf("date"),
      timeIndex = headers.indexOf("time"),
      startTimeIndex = topcon
        ? headers.indexOf("starttime")
        : south
          ? headers.findIndex((name) => ["本地时间", "本地時間", "采集时间", "採集時間", "测量时间", "測量時間"].includes(name))
          : -1;
    for (const record of records.slice(1)) {
      const point = {
        source, line: record.line,
        // Keep all decoded original fields, including projected coordinates and
        // receiver metadata, independently of standardized working coordinates.
        rawObservation: {
          headers: [...records[0].cells],
          cells: [...record.cells],
        },
        precisionPolicy: PRECISION_POLICY,
      };
      for (const [key, index] of Object.entries(columns))
        point[key] = (record.cells[index] ?? "").trim();
      if (surveyModeIndex !== -1)
        point.surveyMode = (record.cells[surveyModeIndex] ?? "").trim();
      Object.assign(point, pointIdentity(point.name));
      if (topcon || prepared || south) point.sourceFormat = profile;
      if (startTimeIndex !== -1) {
        const original = (record.cells[startTimeIndex] || "").trim();
        const timestamp = original.match(
          /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s+(\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?)$/,
        );
        point.collectedAt = {
          date: timestamp
            ? `${timestamp[1]}-${timestamp[2].padStart(2, "0")}-${timestamp[3].padStart(2, "0")}`
            : "",
          time: timestamp ? timestamp[4] : "",
          original,
        };
      } else if (dateIndex !== -1 || timeIndex !== -1)
        point.collectedAt = {
          date: dateIndex === -1 ? "" : (record.cells[dateIndex] || "").trim(),
          time: timeIndex === -1 ? "" : (record.cells[timeIndex] || "").trim(),
        };
      let problem;
      try {
        if (record.cells.length !== headers.length)
          throw new Error(
            `Expected ${headers.length} columns, found ${record.cells.length}.`,
          );
        const latitude = parseAngle(point.lat, "lat", angleFormat);
        const longitude = parseAngle(point.long, "long", angleFormat);
        point.lat = latitude.value;
        point.long = longitude.value;
        point.elevation = canonicalElevation(point);
        point.inputAngles = {
          latitude: latitude.original,
          longitude: longitude.original,
          latitudeFormat: latitude.format,
          longitudeFormat: longitude.format,
        };
        problem = validatePoint(point);
      } catch (error) {
        problem = error.message;
      }
      if (problem)
        issues.push({
          source,
          line: record.line,
          name: point.name,
          message: problem,
          rawObservation: point.rawObservation,
        });
      else {
        points.push(point);
        const formats = point.inputAngles;
        formatCounts[
          formats.latitudeFormat === formats.longitudeFormat
            ? formats.latitudeFormat
            : "mixed"
        ]++;
      }
    }
    return {
      points,
      issues,
      formatCounts,
      profile,
      fieldMapping,
      rowCount: records.length - 1,
    };
  }

  function buildUrl(point) {
    const coordinates = canonicalCoordinates(point);
    const elevation = canonicalElevation(point);
    const problem = validatePoint({ ...point, ...coordinates, elevation });
    if (problem) throw new Error(problem);
    const params = new URLSearchParams({
      inSys: "wgsgeog",
      outSys: "hkgrid",
      lat: coordinates.lat,
      long: coordinates.long,
      h: elevation,
      inUnit: "decDeg",
    });
    return `${ENDPOINT}?${params}`;
  }

  function validateGridPoint(point) {
    if (!point.name?.trim()) return "Point name is empty.";
    for (const [key, label, min, max] of [
      ["northing", "Northing", 799000, 848000],
      ["easting", "Easting", 799500, 867500],
      ["z", "Z / mPD", -Infinity, Infinity],
    ]) {
      const value = String(point[key] ?? "").trim();
      if (!NUMBER.test(value) || !Number.isFinite(Number(value)))
        return `${label} must be a finite number.`;
      if (Number(value) < min || Number(value) > max)
        return `${label} must be between ${min} and ${max} metres in HK1980 Grid. Check the N/E order.`;
    }
    return null;
  }

  const GRID_ALIASES = {
    name: [...ALIASES.name, "uniquepointid"],
    northing: ["n", "northing", "hkn", "northing(m)", "北坐标", "北坐標"],
    easting: ["e", "easting", "hke", "easting(m)", "东坐标", "東坐標"],
    z: [
      "z",
      "mpd",
      "hkpd",
      "height",
      "elevation",
      "height(mpd)",
      "height(m)",
      "heightmpd",
      "z(mpd)",
      "mpd(m)",
      "高程",
    ],
  };

  function gridRecords(input) {
    const text = String(input).replace(/^\uFEFF/, "");
    if (!text.trim()) throw new Error("Paste at least one Name,N,E,Z row.");
    const first = text.split(/\r\n|\n|\r/).find((line) => line.trim());
    const counts = new Map([
      [",", 0],
      ["\t", 0],
      [";", 0],
    ]);
    let quoted = false;
    for (let i = 0; i < first.length; i++) {
      const char = first[i];
      if (char === '"') {
        if (quoted && first[i + 1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted && counts.has(char))
        counts.set(char, counts.get(char) + 1);
    }
    const [delimiter, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
    return count
      ? parseDelimited(text, delimiter)
      : text
          .split(/\r\n|\n|\r/)
          .flatMap((line, index) =>
            line.trim()
              ? [{ cells: line.trim().split(/\s+/), line: index + 1 }]
              : [],
          );
  }

  function isGridText(input) {
    const first =
      String(input)
        .replace(/^\uFEFF/, "")
        .split(/\r\n|\n|\r/)
        .find((line) => line.trim()) || "";
    if (!first.trim()) return false;
    const header = gridRecords(first)[0].cells.map(normalize);
    // Receiver exports also contain grid fields: their geographical fields win.
    if (
      header.some((value) =>
        [...ALIASES.lat, ...ALIASES.long, "b", "l", "84h"].includes(value),
      )
    )
      return false;
    return (
      header.some((value) => GRID_ALIASES.name.includes(value)) &&
      header.some((value) => GRID_ALIASES.northing.includes(value)) &&
      header.some((value) => GRID_ALIASES.easting.includes(value))
    );
  }

  function parseGridText(input, { order = "NE" } = {}) {
    if (!["EN", "NE"].includes(order))
      throw new Error("Choose EN or NE column order.");
    const records = gridRecords(input);
    const header = records[0].cells.map(normalize);
    const hasHeader =
      header.some((value) => GRID_ALIASES.name.includes(value)) &&
      header.some((value) =>
        [
          ...GRID_ALIASES.northing,
          ...GRID_ALIASES.easting,
          ...GRID_ALIASES.z,
        ].includes(value),
      );
    const columns = {
      name: 0,
      northing: order === "EN" ? 2 : 1,
      easting: order === "EN" ? 1 : 2,
      z: 3,
    };
    if (hasHeader) {
      for (const [key, aliases] of Object.entries(GRID_ALIASES)) {
        const matches = header.flatMap((value, index) =>
          aliases.includes(value) ? [index] : [],
        );
        if (!matches.length)
          throw new Error(
            `Missing grid column: ${key === "name" ? "Name / ID" : key === "z" ? "Z / mPD / Height" : key}. Use named Northing and Easting headings; their order can be EN or NE.`,
          );
        if (matches.length > 1)
          throw new Error(
            `More than one ${key} column was found; the grid mapping is ambiguous.`,
          );
        columns[key] = matches[0];
      }
    }
    const rows = hasHeader ? records.slice(1) : records;
    if (!rows.length) throw new Error("The header has no point rows below it.");
    const points = [],
      issues = [];
    for (const row of rows) {
      const point = { line: row.line };
      for (const [key, index] of Object.entries(columns))
        point[key] = (row.cells[index] ?? "").trim();
      const message =
        row.cells.length !== (hasHeader ? header.length : 4)
          ? `Expected ${hasHeader ? header.length : 4} columns${hasHeader ? " to match the header" : ` in ${order === "EN" ? "ID,Easting,Northing,mPD" : "ID,Northing,Easting,mPD"} order`}; found ${row.cells.length}.`
          : validateGridPoint(point);
      if (message) issues.push({ line: row.line, name: point.name, message });
      else points.push(point);
    }
    return { points, issues };
  }

  async function requestGridLocation(point, options = {}) {
    const problem = validateGridPoint(point);
    if (problem) throw new Error(problem);
    // Plot horizontally; Z stays in mPD and is never sent as WGS84 height.
    const params = new URLSearchParams({
      inSys: "hkgrid",
      outSys: "wgsgeog",
      n: point.northing,
      e: point.easting,
      outUnit: "decDeg",
    });
    return requestTransform(
      `${ENDPOINT}?${params}`,
      (data) => {
        if (data?.ErrorCode !== undefined) validateResponse(data);
        if (
          typeof data?.wgsLat !== "number" ||
          typeof data?.wgsLong !== "number"
        )
          throw new Error("LandsD did not return a valid WGS84 map position.");
        const position = {
          name: point.name,
          lat: String(data.wgsLat),
          long: String(data.wgsLong),
        };
        const invalid = validatePoint(position, { positionOnly: true });
        if (invalid) throw new Error(invalid);
        return {
          ...position,
          pointId: point.name,
          mapOnly: true,
          gridInput: { ...point },
          source: point.source || "Pasted HK1980 points",
        };
      },
      options,
    );
  }

  function coordinateBounds(points) {
    if (!points.length) return null;
    const bounds = {
      south: Infinity,
      west: Infinity,
      north: -Infinity,
      east: -Infinity,
    };
    for (const point of points) {
      if (validatePoint(point, { positionOnly: point.mapOnly === true }))
        throw new Error(
          "Map bounds require valid, normalized WGS84 coordinates.",
        );
      const lat = Number(point.lat),
        long = Number(point.long);
      bounds.south = Math.min(bounds.south, lat);
      bounds.north = Math.max(bounds.north, lat);
      bounds.west = Math.min(bounds.west, long);
      bounds.east = Math.max(bounds.east, long);
    }
    return bounds;
  }

  function validateResponse(data) {
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new Error("LandsD returned an unexpected response.");
    if (data.ErrorCode !== undefined)
      throw new Error(
        `LandsD error ${data.ErrorCode}: ${ERRORS[data.ErrorCode] || "Unknown API error"}.`,
      );
    for (const key of ["hkN", "hkE", "hkpd"]) {
      if (typeof data[key] !== "number" || !Number.isFinite(data[key]))
        throw new Error(`LandsD did not return a valid ${key} value.`);
    }
    return { hkN: data.hkN, hkE: data.hkE, hkpd: data.hkpd };
  }

  async function requestConversion(point, options = {}) {
    return requestTransform(buildUrl(point), validateResponse, options);
  }

  async function requestTransform(
    url,
    validate,
    { signal, fetchImpl = globalThis.fetch, timeoutMs = 30000 } = {},
  ) {
    const controller = new AbortController();
    let timedOut = false;
    const abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const response = await fetchImpl(url, {
        signal: controller.signal,
        credentials: "omit",
      });
      if (!response.ok)
        throw new Error(
          `LandsD returned HTTP ${response.status}. Try again later.`,
        );
      let data;
      try {
        data = await response.json();
      } catch (error) {
        if (controller.signal.aborted) throw error;
        throw new Error("LandsD returned a response that is not valid JSON.");
      }
      return validate(data);
    } catch (error) {
      if (timedOut)
        throw new Error(
          "LandsD did not respond within 30 seconds. Retry this point.",
        );
      if (signal?.aborted)
        throw new DOMException("Conversion stopped.", "AbortError");
      if (error instanceof TypeError)
        throw new Error(
          "Could not reach LandsD. Check your internet connection, then retry or open the point’s government request.",
        );
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }

  function csvCell(value, protectFormula = false) {
    let text = String(value ?? "");
    if (protectFormula && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }
  function makeCsv(headers, rows) {
    return (
      "\uFEFF" +
      [headers, ...rows]
        .map((row) => row.map((value) => csvCell(value)).join(","))
        .join("\r\n") +
      "\r\n"
    );
  }
  function safeName(name) {
    return /^[\s]*[=+\-@]/.test(name) ? `'${name}` : name;
  }
  function exportBaseName(points) {
    const sources = [
      ...new Set(
        points
          .filter((point) => !point.isExample)
          .map((point) => point.source)
          .filter(Boolean),
      ),
    ];
    const names = [
      ...new Set(
        sources
          .map((source) =>
            String(source)
              .split(/[\\/]/)
              .pop()
              .replace(/\.(?:txt|csv|tsv)$/i, "")
              .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
              .replace(/[. ]+$/g, "")
              .trim(),
          )
          .filter(Boolean),
      ),
    ];
    if (!names.length)
      return points.some((point) => point.isExample)
        ? "manual_example"
        : "gnss";
    const combined = names.join("_");
    return combined.length <= 160
      ? combined
      : names.length === 1
        ? names[0].slice(0, 160)
        : `${names[0].slice(0, 120)}_and_${names.length - 1}_more_files`;
  }

  function exportFilename(points, stage, extension, detail = "") {
    if (
      !["reduced", "converted"].includes(stage) ||
      !["csv", "txt", "json", "png"].includes(extension) ||
      (detail && !/^[a-z_]+$/.test(detail))
    )
      throw new Error("Invalid export filename options.");
    return `${exportBaseName(points)}_${stage}${detail ? `_${detail}` : ""}.${extension}`;
  }

  function coordinateFilename(points, order = "EN") {
    const [firstCoordinate] = outputKeys(order);
    const layout = firstCoordinate === "hkE" ? "TXYZ" : "TYXZ";
    return `${exportBaseName(points)}_${layout}.txt`;
  }

  function preparedCsv(points) {
    return makeCsv(
      ["ID", "Latitude", "Longitude", "Height"],
      points.map((p) => {
        const coordinates = canonicalCoordinates(p);
        return [
          safeName(p.name),
          coordinates.lat,
          coordinates.long,
          canonicalElevation(p),
        ];
      }),
    );
  }
  function measurementsCsv(points, order = "EN") {
    const keys = outputKeys(order);
    return makeCsv(
      [
        "Point name",
        ...keys,
        "Point ID",
        "Measurement index",
        "Record ID",
        "Source file",
        "Source line",
        "Latitude",
        "Longitude",
        "Elevation",
        "Input latitude",
        "Input longitude",
        "Latitude format",
        "Longitude format",
        "Collection date",
        "Collection time",
        "Status",
        "Error",
        "Source format",
        "Original collection timestamp",
        "Excluded from mean",
        "Exclusion reason",
        "Precision policy",
        "Original observation JSON",
      ],
      points.map((p) => [
        safeName(p.name),
        ...keys.map((key) => p.result?.[key].toFixed(3)),
        safeName(p.pointId ?? pointIdentity(p.name).pointId),
        p.measurementIndex ?? pointIdentity(p.name).measurementIndex ?? "",
        p.recordId || "",
        safeName(p.source || ""),
        p.line || "",
        canonicalCoordinates(p).lat,
        canonicalCoordinates(p).long,
        canonicalElevation(p),
        p.inputAngles?.latitude ?? p.lat,
        p.inputAngles?.longitude ?? p.long,
        p.inputAngles?.latitudeFormat || "decimal",
        p.inputAngles?.longitudeFormat || "decimal",
        safeName(p.collectedAt?.date || ""),
        safeName(p.collectedAt?.time || ""),
        p.status,
        p.error || "",
        p.sourceFormat || "Standard",
        safeName(p.collectedAt?.original || ""),
        p.excludedFromMean === true ? "yes" : "no",
        p.exclusionReason || "",
        p.precisionPolicy || PRECISION_POLICY,
        p.rawObservation ? JSON.stringify(p.rawObservation) : "",
      ]),
    );
  }

  function convertedRows(points, order = "EN") {
    const keys = outputKeys(order);
    return points.filter((point) => point.result).map(({ name, result }) => {
      const grid = validateResponse(result);
      return [name, ...keys.map((key) => grid[key].toFixed(3))];
    });
  }

  function topoReadings(points, filter = "all") {
    if (filter === "all") return points.filter((point) => point.result);
    const modes = filter === "laser" ? ["laser"]
      : filter === "tilt_bubble" ? ["imu", "tilt", "bubble"]
      : null;
    if (!modes) throw new Error("Unknown Topo CSV survey mode filter.");
    return points.filter((point) =>
      point.result && modes.includes(String(point.surveyMode ?? "").trim().toLowerCase()),
    );
  }

  function topoCsv(points, filter = "all") {
    const readings = topoReadings(points, filter);
    return makeCsv(
      ["Point name", ...outputKeys("NE"), "Survey Mode"],
      convertedRows(readings, "NE").map(([name, ...values], index) => [
        safeName(name),
        ...values,
        safeName(readings[index].surveyMode ?? ""),
      ]),
    );
  }

  function meanCoordinates(points) {
    return groupMeasurements(points)
      .filter((group) => group.convertedCount === group.count)
      .flatMap((group) => {
        const stats = retainedStatistics(group.measurements);
        if (!stats) return [];
        return [
          {
            pointId: group.pointId,
            ...Object.fromEntries(
              ["hkE", "hkN", "hkpd"].map((key) => [key, stats[key].mean]),
            ),
          },
        ];
      });
  }

  function resultsCsv(points, order = "EN") {
    const keys = outputKeys(order);
    const labels = { hkE: "Easting", hkN: "Northing", hkpd: "mPD" };
    return makeCsv(
      ["ID", ...keys.map((key) => labels[key])],
      convertedRows(points, order).map(([name, ...values]) => [safeName(name), ...values]),
    );
  }

  function pointStatisticsCsv(points, order = "EN") {
    const keys = outputKeys(order);
    return makeCsv(
      [
        "Point ID",
        "Measurements",
        "Converted measurements",
        "Pending measurements",
        "Failed measurements",
        ...keys.flatMap((key) => [
          `${key} mean (m)`,
          `${key} sample SD (m)`,
          `${key} min (m)`,
          `${key} max (m)`,
          `${key} range (m)`,
        ]),
        "Retained converted measurements",
        "Excluded converted measurements",
        ...keys.flatMap((key) => [
          `${key} retained mean (m)`,
          `${key} retained sample SD (m)`,
        ]),
      ],
      groupMeasurements(points).map((group) => {
        const kept = group.measurements.filter(
          (point) => point.result && point.excludedFromMean !== true,
        );
        const stats = retainedStatistics(kept);
        return [
          safeName(group.pointId),
          group.count,
          group.convertedCount,
          group.pendingCount,
          group.errorCount,
          ...keys.flatMap((key) => {
            const stats = group.statistics?.[key];
            return stats
              ? [
                  stats.mean.toFixed(6),
                  stats.sampleSd === null ? "" : stats.sampleSd.toFixed(6),
                  stats.min.toFixed(3),
                  stats.max.toFixed(3),
                  stats.range.toFixed(6),
                ]
              : ["", "", "", "", ""];
          }),
          kept.length,
          group.convertedCount - kept.length,
          ...keys.flatMap((key) => [
            stats ? stats[key].mean.toFixed(6) : "",
            stats?.[key].sampleSd === null || !stats
              ? ""
              : stats[key].sampleSd.toFixed(6),
          ]),
        ];
      }),
    );
  }
  function surveySheetCsv(points) {
    const rows = [];
    const summary = [
      ["Average:", "mean"],
      ["Max:", "max"],
      ["Min:", "min"],
      ["Max-Min:", "range"],
      ["SD:", "sampleSd"],
    ];
    const groups = groupMeasurements(points).sort((a, b) =>
      a.pointId.localeCompare(b.pointId, "en", { numeric: true }),
    );
    for (const group of groups) {
      if (group.convertedCount !== group.count)
        throw new Error(
          `Convert all measurements for ${group.pointId} before exporting its spreadsheet layout.`,
        );
      const stats = retainedStatistics(group.measurements);
      if (!stats)
        throw new Error(
          `Retain at least one measurement for ${group.pointId} before exporting its spreadsheet layout.`,
        );
      const ordered = [
        ...group.measurements.filter(
          (point) => point.excludedFromMean !== true,
        ),
        ...group.measurements.filter(
          (point) => point.excludedFromMean === true,
        ),
      ];
      for (let i = 0; i < Math.max(5, ordered.length); i++) {
        const point = ordered[i],
          stat = summary[i];
        rows.push([
          i === 0 ? safeName(group.pointId) : "",
          ...["hkN", "hkE", "hkpd"].map((key) =>
            point ? point.result[key].toFixed(3) : "",
          ),
          stat ? stat[0] : "",
          ...["hkN", "hkE", "hkpd"].map((key) =>
            stat && stats[key][stat[1]] !== null
              ? stats[key][stat[1]].toFixed(3)
              : "",
          ),
          point?.excludedFromMean === true
            ? `Excluded from mean${point.exclusionReason ? `: ${point.exclusionReason}` : ""}`
            : "",
          point ? safeName(point.name) : "",
        ]);
      }
    }
    return makeCsv(
      [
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
      ],
      rows,
    );
  }

  function coordinateText(points, order = "EN") {
    const rows = convertedRows(points, order).map((row) => {
      const [name] = row;
      if (/[,"\r\n]/.test(name))
        throw new Error(
          `Point ID "${name}" contains a comma, quote or line break that is not supported by TXYZ or TYXZ text. Use Results CSV or rename the point before exporting coordinate TXT.`,
        );
      return row.join(",");
    });
    return rows.length ? rows.join("\r\n") + "\r\n" : "";
  }
  function resultsJson(points, order = "EN") {
    const keys = outputKeys(order);
    return JSON.stringify(
      points.map((p) => ({
        pointName: p.name,
        pointId: p.pointId ?? pointIdentity(p.name).pointId,
        measurementIndex:
          p.measurementIndex ?? pointIdentity(p.name).measurementIndex,
        recordId: p.recordId,
        sourceFile: p.source,
        sourceFormat: p.sourceFormat || "Standard",
        sourceLine: p.line,
        latitude: Number(canonicalCoordinates(p).lat),
        longitude: Number(canonicalCoordinates(p).long),
        canonicalCoordinates: canonicalCoordinates(p),
        precisionPolicy: p.precisionPolicy || PRECISION_POLICY,
        rawObservation: p.rawObservation,
        elevation: Number(canonicalElevation(p)),
        inputAngles: p.inputAngles,
        collectedAt: p.collectedAt,
        status: p.status,
        excludedFromMean: p.excludedFromMean === true,
        exclusionReason: p.exclusionReason || "",
        ...(p.result
          ? Object.fromEntries(keys.map((key) => [key, p.result[key]]))
          : {}),
        ...(p.error ? { error: p.error } : {}),
      })),
      null,
      2,
    );
  }
  return {
    ENDPOINT,
    EXAMPLE,
    EXPECTED,
    PRECISION_POLICY,
    roundDecimal8,
    canonicalCoordinates,
    meanAngle,
    parseCollectionTimestamp,
    collectionSequence,
    outputKeys,
    pointIdentity,
    groupMeasurements,
    measurementAnalysis,
    suggestExclusions,
    meanCoordinates,
    pointStatisticsCsv,
    surveySheetCsv,
    parseAngle,
    parseDelimited,
    decodeText,
    parseExport,
    parseGridText,
    isGridText,
    requestGridLocation,
    validatePoint,
    buildUrl,
    coordinateBounds,
    validateResponse,
    requestConversion,
    preparedCsv,
    exportBaseName,
    exportFilename,
    coordinateFilename,
    convertedRows,
    resultsCsv,
    measurementsCsv,
    topoReadings,
    topoCsv,
    resultsJson,
    coordinateText,
  };
});
