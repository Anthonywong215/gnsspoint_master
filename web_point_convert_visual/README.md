# GNSS → HK1980 coordinate converter

**By Anthony Wong · Version 1.1.1**

A local website for preparing GNSS exports, converting individual WGS84 readings with the Hong Kong Lands Department API, and exporting one mean coordinate per unique survey point for CAD.

**WGS84 latitude / longitude + ellipsoidal height → HK80 Easting / Northing + height in mPD.**

![Synthetic demonstration of the converter](docs/images/overview.png)

## Quick start

1. Extract the release ZIP and keep its folders together.
2. Use [Node.js](https://nodejs.org/) 22 or later. No package installation or build is needed.
3. On Windows, double-click **start.cmd**. Elsewhere, run `npm start` from this folder and open [the local website](http://127.0.0.1:8080).
4. Drag in TXT, CSV or TSV exports. Try [samples/demo_decimal.txt](samples/demo_decimal.txt): six synthetic readings of two unique points.
5. Click **Convert with LandsD**, then download **Results CSV** or **TXYZ TXT** in **Unique point means**.
6. For the LandsD website's file upload, use **Prepared CSV for LandsD**. The `_reduced.csv` contains the same eight-decimal latitude and longitude and ellipsoidal height as the direct requests.

Read the [user guide](docs/USER_GUIDE.md), or open the [printable HTML guide](docs/USER_GUIDE.html) in a browser. Opening `index.html` directly supports import, conversion and point overlays; use the launcher for the OSM background.

### Paste HK1980 points onto the map

Select **Paste coordinates**, type or paste coordinates, then click **Load & zoom to points**. You can also drop a TXT/CSV/TSV file into the writable text box. With headings, column order is detected: both `ID,Easting,Northing,mPD` (the website's default Results CSV) and `ID,Northing,Easting,Height` work. `Name`/`ID` and `Z`/`mPD`/`Height`/`Elevation` are accepted. **Without a header, the default is ID,Easting,Northing,mPD (TXYZ).** Use the **Column order without a header** selector for Northing-first rows. Headings always override this selector. Both numeric orders can pass HK80 range checks, so the app does not guess from the values. Commas, tabs, spaces and semicolons are supported. Try [samples/demo_nez.txt](samples/demo_nez.txt).

```text
Name,N,E,Z
P1,820358.910,832590.508,26.009
P2,820458.910,832690.508,27.000
```

These inputs are **HK1980 Grid coordinates in metres**, with Z retained in mPD. LandsD converts N/E to WGS84 map positions; Z is kept as entered. Internet access is required. Pasted points appear in blue alongside green GNSS readings. Loading replaces the previous pasted set and zooms to that set; **Fit all points** includes both. Invalid rows or failed/stopped lookups keep the previous set in place. The separate **Clear pasted points** button removes only the pasted set. GNSS conversion downloads and mean calculations continue to use receiver readings only.

You can drop a headed grid CSV onto the **main file import area** too: its headings identify existing HK80 points, its coordinates are checked against HK80 grid ranges, and the points are loaded directly onto the map. Mixed receiver/grid batches are supported. Existing N/E/Z are retained; grid CSVs are never sent through WGS84-to-HK80 conversion. Receiver exports with geographical fields keep their original import mapping, including Topcon's `84H` height field.

### Using a Git clone

Launch `start.cmd` or `npm start` from the repository root. Keep `vendor/leaflet/` beside the root `index.html`: it supplies the local map script and stylesheet. The `docs/`, `samples/`, `scripts/` and `tests/` folders also belong at that root. The `web_point_convert_visual/` copy includes the same Topcon/Sino import support and can also be launched from its own folder. The repository root is the main source for future edits.

The supported Topcon/Sino layout uses **Name, B, L, 84H**. Both website copies keep the same height checks, original measurement IDs and collection-time playback. See [GitHub Desktop instructions](docs/GITHUB_SHARING.md#commit-with-github-desktop) to commit local changes.

Chinese SOUTH S20 TXT exports are supported with `点名,纬度,经度,椭球高` headings in any column order, including exports with additional receiver fields. Traditional headings (`點名,緯度,經度,橢球高`) and `大地高` are also recognized. WGS84 height comes from the ellipsoidal-height field; the separate `高程`, N/E and antenna-height fields are not substituted. `本地时间` / `本地時間` is retained for collection-time playback when present. All repeated observations are retained; original coordinate precision is preserved only for audit.

File decoding supports UTF-8 and UTF-16 LE/BE with or without a BOM, plus GB18030 (including GBK/GB2312 exports) and Big5. Decoding is strict: an explicit BOM determines the encoding, and BOM-less fallback encodings must produce recognized receiver or grid headings. This prevents a successful but garbled Chinese decode from selecting the wrong mapping. Headerless files dropped into the Paste coordinates box use its EN/NE selection.

If the map library is missing, no OSM tile requests can start. Run `npm test` to check that the page assets exist and that Leaflet/converter load before the map/application scripts. Open the app through its local web address for OSM background tiles; direct `file://` mode shows observation overlays without requesting tiles.

## Downloads

| Download         | Contents                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Results CSV      | Exactly `ID,Easting,Northing,mPD`; one mean row per fully converted unique point. Northing-first exports `ID,Northing,Easting,mPD`.        |
| TXYZ / TYXZ TXT  | `<import-name>_TXYZ.txt` for `ID,Easting,Northing,mPD` or `<import-name>_TYXZ.txt` for `ID,Northing,Easting,mPD`. No header or BOM.        |
| Measurements CSV | Every accepted reading, original/group/record IDs, source file/row, time, individual results/errors, exclusion flags and reasons.             |
| Point stats CSV  | All-reading statistics plus retained counts, mean and sample SD per unique point; includes partial conversion counts.                       |
| JSON             | Individual measurements, coordinates, provenance and exclusion flags/reasons, including excluded readings.                                 |
| Prepared CSV     | Exactly `ID,Latitude,Longitude,Height`; original measurement names, WGS84 latitude/longitude to eight decimal places and ellipsoidal height in metres. |
| Prepared TXT     | The same four prepared fields and header, comma-separated, without a BOM.                                                                  |
| Spreadsheet layout CSV | Selected point's N/E/mPD readings, first-five-row statistics, remarks and original measurement names in ten columns.        |

Example Results CSV:

```csv
ID,Easting,Northing,mPD
SC43,832590.508,820358.910,26.009
```

Equivalent headerless converted TXT:

```text
SC43,832590.508,820358.910,26.009
```

Means are calculated from individual LandsD results, then rounded to three decimal places. A point enters the four-column CAD exports only when **all its accepted readings have converted**. Incomplete groups remain in the detailed measurement/statistics exports; the interface shows the ready/incomplete counts.

### Data analysis and selection

The **Data analysis and selection** panel plots every converted reading for the selected point. The equal-scale Easting/Northing scatterplot shows directional spread. The three signed profiles follow import order and share a vertical scale, making drift and steps visible. The table can rank departures by 3D distance, horizontal distance, height, Easting or Northing. All readings contribute to the mean once the point is fully converted. Check against independent survey control for a shift shared by every reading.

**Spreadsheet layout CSV** exports the selected point for a ten-column survey worksheet: A point ID, B Northing, C Easting, D height (mPD), E statistic label, F/G/H statistic values for N/E/height, I remark, J original measurement name. Average, Max, Min, Max–Min and sample SD occupy the first five data rows in E–H, using all readings in import order. Every original name is retained. Short groups are padded to five rows so no statistic is lost. The layout always uses Northing before Easting, independently of the MicroStation output selector. Open in Excel and copy the data rows (without the header) into an unmerged ten-column range. CSV carries values, not colours, strikethrough or merged cells.

### Export file names

The original import name is preserved without its extension. For `20261106_Topcon.txt`:

- Prepared CSV / TXT: `20261106_Topcon_reduced.csv` / `.txt`.
- Transformed mean CSV: `20261106_Topcon_converted.csv`.
- MicroStation TXT: `20261106_Topcon_TXYZ.txt` for Easting first or `20261106_Topcon_TYXZ.txt` for Northing first.
- Spreadsheet layout: `20261106_Topcon_converted_spreadsheet.csv`.
- Detailed measurements, statistics and JSON add `_measurements` or `_statistics` after `_converted`.

Multiple source names are combined for a combined export; very long names are shortened. The reference example uses `manual_example`. The page displays the file names beside the output controls, and download button tooltips show their names.

Prepared CSV uses `ID,Latitude,Longitude,Height` for upload to the [LandsD coordinate converter](https://www.geodetic.gov.hk/en/services/tform/tform.aspx), linked beside its download button. Immediately after parsing, each observation's latitude and longitude are **truncated toward zero to exactly eight decimal places**, including trailing zeros (for example `22.322240019 → 22.32224001`, `-22.322240019 → -22.32224001`). Only those canonical values are used for range QC, subsequent calculations, direct requests, and government/manual Prepared CSV/TXT. No calculation falls back to the original precision. Height retains its source precision and ellipsoidal-height mapping. Reimporting a prepared file produces the identical transformation request.

Decimal text and scientific notation are parsed with exact integer arithmetic. DMS and explicitly selected packed DMS are converted as exact rational values, then truncated once; there is no intermediate binary multiplication or rounding. Negative values truncate toward zero; zero is written `0.00000000`. Inputs over 4096 characters or with decimal exponents outside ±10000 are rejected explicitly. Global angle limits and DMS components are checked before truncation; Hong Kong service bounds are checked on the canonical working coordinates.

`inputAngles` retains the source angle text and detected formats for audit. `rawObservation` separately retains every decoded original header/cell, including supplied projected E/N/Z and metadata, in JSON and the Measurements CSV's **Original observation JSON** column. Rejected-row issues also retain that raw record. This preserves field values, not the original file's bytes/CSV quoting; keep source files for byte-level audit. JSON retains its existing numeric latitude/longitude fields and adds exact eight-place strings under `canonicalCoordinates`, plus a versioned `precisionPolicy`. Audit fields never supply calculation inputs.

The app continues to **transform individual standardized observations, then average retained HK1980 results**. It has no geographic-mean-first UI or manual mean-geographic export. For explicit geographic averaging callers, `meanAngle(values, axis)` first standardizes every angle, averages exact integer units, and truncates the derived mean to eight places. Pass that returned string to both `buildUrl` and `preparedCsv` to preserve identical precision. Do not replace it with a floating-point mean of raw observations. Averaging before transformation is a different workflow and is not silently substituted for the app's projected-coordinate means. The separate `GNSS Origin Check.ipynb` notebook is outside this app: its raw-coordinate QC and tolerance-based matching of historical converted files do not enforce this precision contract. Use newly prepared app inputs and regenerated conversions when comparing that workflow.

Existing projected-coordinate imports remain map-only: original N/E/Z are retained and cannot be re-exported as WGS84 inputs or transformed again through the GNSS path. Receiver-supplied projected fields are retained for audit but do not replace LandsD results. The datum request remains `wgsgeog → hkgrid`, `inUnit=decDeg`, with the same ellipsoidal height and LandsD endpoint; no datum parameters were changed. Identical standardized inputs do **not** guarantee identical output from different transformation algorithms, datum settings, averaging order, or output rounding. Previously converted files must be regenerated when their original transformation inputs differ from the canonical observations.

## Features

- Multiple-file drag and drop; comma/tab/semicolon separators and quoted fields.
- Decimal/DMS checks and normalization; ambiguous packed DMS requires explicit selection.
- Hong Kong range checks, source-line errors and height-datum reminders.
- `SC43.1`, `.2`, `.3` collapse under point ID `SC43`; all measurements remain available.
- Unique point/measurement counts and converted mean/sample SD/min/max/range.
- OSM mini map, bounding rectangle and chronological playback with recorded times and delay control.
- Small, Medium, Large and Full screen map controls; hover over GNSS or pasted points in Large/Full screen to read their names.
- EN/NE switching without reconversion; EN defaults to MicroStation TXYZ order.
- Responsive layout, larger type and keyboard controls.

Receiver layouts are detected from column headings; column order is flexible:

| Layout | Point name | Latitude | Longitude | WGS84 ellipsoidal height | Collection time |
| --- | --- | --- | --- | --- | --- |
| Standard export | Point name | Latitude | Longitude | Elevation | Date + Time (optional) |
| Topcon export | Name | B | L | 84H | Start time (optional), e.g. `2026/10/16 09:32:30` |

**Topcon's Elevation column is ignored; height comes only from 84H.** Existing E/N/Z and a standard export's separate Height are also ignored. Missing or ambiguous required headings are rejected. The file list shows the detected mapping. Topcon timestamps drive chronological playback across files; the original timestamp is retained in Measurements CSV/JSON. Invalid or missing timestamps use the existing import-order playback fallback.

Topcon working coordinates use the same eight-decimal truncation; full source precision remains in the audit fields only. `2098.010.1` and `2098.010.2` group under **2098.010**, and duplicate names remain separate readings with separate Record IDs. Try [samples/demo_topcon.txt](samples/demo_topcon.txt) for a synthetic example. Both receiver layouts can be imported together. Confirm the source datum; coordinate values alone cannot establish it.

## Data and services

Files and point names remain in the browser. OSM serves background tiles for the viewed area. Convert sends latitude, longitude and height to LandsD; a reading's Open link also requests conversion. State lasts for the current page session, so download before refreshing or closing.

The [official LandsD manual, Example 3](https://www.geodetic.gov.hk/transform/v2/tformAPI_manual.pdf#page=9) supplies the built-in reference check. Leaflet 1.9.4 and its BSD license are bundled; see [third-party notices](THIRD_PARTY_NOTICES.md).

## Development and sharing

```text
npm test
npm run test:live
npm run package
```

Offline tests need no network. The optional live check verifies the public LandsD reference response. Packaging writes a ZIP, SHA-256 checksum and manifest into `release/`. GitHub Actions checks Node.js 22 and 24. The source also works on a static host with relative asset paths.

For a limited live comparison against a saved seven-column `ID,Latitude,Longitude,Height,Northing,Easting,HKPD` Converted TXT, run `node tests/compare-reference.cjs "path/to/Converted.txt" 3`. It explicitly selects the reference WGS84 fields, samples first/middle/last rows, checks direct/prepared request and result parity, and reports differences from saved projected outputs in millimetres. It sends only sample coordinates to LandsD, never point names. This validates neither the provenance of saved transformations nor the government browser upload UI. That seven-column reference schema is intentionally not accepted as the app's four-column Prepared WGS84 import; receiver height guardrails remain unchanged.

See [CONTRIBUTING.md](CONTRIBUTING.md), [GitHub sharing](docs/GITHUB_SHARING.md) and [CHANGELOG.md](CHANGELOG.md). Release archives contain synthetic examples, not original field exports or generated survey results. The package does not choose a license for Anthony Wong's original application code.
