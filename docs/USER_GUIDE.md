# User guide

**GNSS → HK1980 coordinate converter · Anthony Wong · v1.1.5**

From receiver TXT exports to individual converted coordinates for MicroStation.

## 1. Open the website

Extract the ZIP first. On Windows, double-click `start.cmd` and keep its server window open. It opens `http://127.0.0.1:8080`. Use Node.js 22 or later; no package installation is needed. On macOS/Linux, run `npm start` in the extracted folder and visit the same address.

Opening `index.html` directly supports import, conversion and point overlays. Use the local server for the OSM background. If port 8080 is busy, stop your earlier server or set a different `PORT` before running `node server.js`.

## 2. Check the conversion direction

**Input:** WGS84 latitude, longitude and ellipsoidal height in metres.

**Output:** HK80 / HK1980 Grid Easting and Northing, plus height in metres above Hong Kong Principal Datum (**mPD**).

Standard exports use `Elevation` for ellipsoidal height and ignore a separate `Height` field. Topcon exports use `84H` for ellipsoidal height and ignore `Elevation` and existing `E`, `N`, `Z` coordinates. Confirm the receiver's height datum: existing mPD/orthometric height must not be supplied as ellipsoidal height. Coordinate values alone cannot identify their datum.

## 3. Choose a format and import

Drag in `.txt`, `.csv` or `.tsv` files, or click Browse. Column order is flexible and the file list shows the detected receiver mapping:

- **Standard exports:** `Point name`, `Latitude`, `Longitude`, `Elevation`. Optional `Date` and `Time` drive playback.
- **Topcon exports:** `Name`, `B` (latitude), `L` (longitude), `84H` (WGS84 ellipsoidal height). Optional `Start time`, such as `2026/10/16 09:32:30`, is split into date and time for playback. Do not rename Topcon's `Elevation` to a height field. Missing `84H` is rejected instead of substituting `Elevation` or `Z`.

You can mix files from both receivers in the same import. The app rounds latitude, longitude and Topcon `84H` to eight decimal places at import, using the same rounding rule as Excel's eight-decimal display. The rounded values feed range checks, calculations and transformation. Audit exports retain the original precision, timestamps and all supplied fields, including projected coordinates. Invalid or missing timestamps preserve the readings and switch playback to import order, with a notice.

- **Auto:** plain numbers are decimal degrees. Separated DMS such as `22°19′20.064″`, `22 19 20.064` or `22:19:20.064` is normalized locally.
- **Decimal degrees:** decimal angles only; separated DMS is rejected.
- **DMS:** complete degrees, minutes and seconds are required.
- **Packed DMS:** explicitly interprets `22.1920064` as `22°19′20.064″`. Auto cannot distinguish that number from a decimal-degree angle, so select this mode yourself.

N/S and E/W markers can prefix or suffix angles. Minutes/seconds must be below 60. Wrong hemisphere letters, contradictory signs, incomplete angles and coordinates outside Hong Kong are rejected with file/line details. A format change applies to later imports; clear and reimport to reinterpret existing data.

Supported separators are comma, tab and semicolon. UTF-8 and UTF-16 with a byte-order mark work. Each file is limited to 20 MB. Accepted ranges: latitude 22.13–22.57°, longitude 113.82–114.48°, elevation −1000–10000 m. Importing a file again adds its readings again.

Try `samples/demo_decimal.txt` (six synthetic readings of two points), `samples/demo_dms.txt` (two DMS forms of the public manual example), or `samples/demo_topcon.txt` (Topcon headings, timestamps and repeated names). These are demonstrations, not field measurements.

## 4. Review groups and counts

### Paste HK1980 grid points directly

In **Add your files**, choose the **Paste coordinates** tab to open the writable input box. Paste or type one point per line, or drag a TXT/CSV/TSV file into the box:

```text
Name,N,E,Z
P1,820358.910,832590.508,26.009
P2,820458.910,832690.508,27.000
```

The header is optional. **Without a header, the default is ID, Easting, Northing, mPD**, matching TXYZ output. For Northing-first rows, select **ID, Northing, Easting, mPD** in **Column order without a header**, then load again. Both orders can fit the HK80 numeric ranges, so numbers alone cannot establish the order. With headings, either EN or NE order works and headings override the selector: `ID,Easting,Northing,mPD`, `ID,Northing,Easting,Height` and the website's own Results CSVs are accepted. Point headings can be `Name` or `ID`; height headings can be `Z`, `mPD`, `Height` or `Elevation`. Headings are case-insensitive and may be reordered. Duplicate coordinate headings are rejected as ambiguous. All coordinates are metres in HK1980 Grid and Z is kept in mPD. Commas, spreadsheet tabs, spaces and semicolons work. For names containing spaces, use comma/tab separated rows; CSV names containing commas must be quoted.

You can also drop a headed grid CSV onto the main **GNSS files** import area. The app identifies grid headings, checks HK80 Northing/Easting ranges, switches to the point input tab and plots the points. Existing HK80 N/E/Z are preserved. The only lookup derives the OSM map location; these rows are not converted from WGS84 back to HK80. You can import receiver files and grid CSVs in the same batch.

Click **Load & zoom to points**. LandsD locates N/E for the OSM map; your names and Z values stay in the browser. The map shows these points in blue and zooms to their area. Internet access is required. Clicking a point displays its original N/E/Z and name. Try `samples/demo_nez.txt`.

Loading a new set replaces the previous pasted set. Invalid rows, failed requests or **Stop** preserve the earlier set; correct the listed rows or retry. **Clear pasted points** removes only this set. Receiver readings remain visible in green; **Fit all points** includes both sets. Pasted points stay separate from receiver statistics and conversion downloads.

### Review receiver measurements

Choose **Group by point ID for analysis** to review known repeat measurements together. In this view, `SC43.1`, `SC43.2`, and `SC43.3` share group ID **SC43**. A final dot followed by digits identifies the measurement index. Group IDs are case-sensitive.

**All measurements** is the default view. Every reading, including repeated names within or across files, retains a separate row. Measurements CSV/JSON preserves each original name, group ID, unique Record ID, source file/line, receiver format and recorded time, including Topcon's original timestamp.

## 5. Map and collection playback

The map shows every accepted measurement and the full bounding rectangle, across all table pages. Fit all points restores the survey extent. Rejected rows are excluded.

Use **Map size** to select **Small**, **Medium** (default), **Large** or **Full screen**. Resizing keeps the current view and playback state. Full screen has an **Exit full screen** button; Escape also exits, restoring the previous size. If browser full screen is unavailable, the map fills the browser window instead.

In **Large** and **Full screen**, hover over a point to see its original point name in a tooltip. This works for both green GNSS readings and blue pasted points, including readings revealed during playback. Clicking a point still opens its details.

Play collection reveals readings one by one. Adjust the delay, pause/resume, replay or Show all points. The orange ring highlights the current reading; the readout gives its original name and collection time.

When every reading has valid Date (`YYYY-MM-DD`) and Time (`HH:mm:ss`, optionally fractional seconds), playback sorts across all files by collection time. Equal timestamps keep import order. Otherwise the app explicitly uses file/import order. No missing dates are inferred or timezones converted. Delay is fixed per reading and does not reproduce actual time gaps.

## 6. Convert all measurements

Click Convert with LandsD. The app makes two requests at a time; an individual request times out after 30 seconds. Stop conversion retains completed results. Convert remaining resumes or retries pending/failed readings.

Each reading converts individually. Results CSV, Topo CSV and TXT can export every successful reading. In grouped analysis, a group can be expanded to show mean, sample standard deviation, min/max and range of completed results.

## 7. Analyze repeated measurements

Choose **Group by point ID for analysis** under **Review** after conversion to show the **Data analysis and selection** panel. Confirm that the selected group contains readings of the same physical point before using its statistics.

1. Select a **Point ID** to plot all its converted readings.
2. Use **Plan spread** to inspect horizontal clustering at equal Easting and Northing scales. Use the Easting, Northing and height profiles to check for drift and steps in import order. The profiles share a vertical scale.
3. Choose **Rank departures by** to sort the table by 3D distance, horizontal distance, height, Easting or Northing. The table displays 50 readings per page and the graphs show every converted reading.

Sample SD is available from two readings. A shift shared by the whole set can be checked against independent survey control. Coordinate exports keep every successful reading separate.

### Export a spreadsheet worksheet layout

Choose a point, then click **Spreadsheet layout CSV** in the analysis panel. It exports that point's readings with statistics in the first five data rows, matching the ten-column survey worksheet arrangement:

- **A:** unique point ID, on the first row of the block.
- **B/C/D:** each observation's Northing, Easting and height in mPD.
- **E:** Average, Max, Min, Max–Min and sample SD, in the first five data rows.
- **F/G/H:** those statistics for Northing, Easting and height, calculated from all observations.
- **I:** remark column.
- **J:** original measurement name for every observation.

Observations appear in import order. The sheet always uses N/E/mPD order, even if MicroStation output is EN. All measurements for the selected point must convert first. Groups with fewer than five readings are padded to keep all five statistics; a single reading has no sample SD. Coordinates and statistics are shown to three decimals.

Open the CSV in Excel, select the ten data columns below its header, and paste into an unmerged A2:J… area of your template. Apply the template's colours and merges afterward; CSV contains values rather than formatting.

## 8. Download converted readings CSV

Use the **Converted readings** panel. Results CSV preserves each successfully converted reading and its original name in import order. Repeated names appear on separate rows.

The default Results CSV contains four columns:

```csv
ID,Easting,Northing,mPD
SC43.1,832590.508,820358.910,26.009
SC43.1,832600.510,820360.912,26.011
```

Choose ID, Northing, Easting, mPD to swap the horizontal fields. The preview and downloads update immediately. Individual coordinates are shown in metres to three decimals.

## 9. Create the converted TXT for TXYZ

After conversion, click **TXYZ TXT** to download `<original-import-name>_TXYZ.txt`. The rows contain the point ID, Easting, Northing and mPD height, without a header or BOM.

```text
SC43.1,832590.508,820358.910,26.009
SC43.1,832600.510,820360.912,26.011
```

**T** is the original point name, **X** is Easting, **Y** is Northing and **Z** is mPD height. The file contains the same individual readings as Topo CSV. Use the matching layout and comma delimiter in MicroStation. [Bentley coordinate-import guidance](https://bentleysystems.service-now.com/community?id=kb_article_view&sysparm_article=KB0110853)

With Northing first selected, the button reads **TYXZ TXT** and downloads `<original-import-name>_TYXZ.txt` with rows in `ID,Northing,Easting,mPD` order. Match that Y/X order in the importer. TXT export rejects IDs containing commas, quotes or line breaks. Results CSV supports quoted IDs.

## Other downloads

- **Topo CSV** exports every successful reading with its original `Survey Mode` in the last column. Rows without a recorded mode have a blank cell.
- **Laser Topo CSV** contains the Laser readings. **Tilt & Bubble Topo CSV** contains IMU, Tilt and Bubble readings. Both files keep the original mode label and import order.

A warning icon beside an imported filename indicates missing survey mode data. Hover over it for details.
- **Measurements CSV:** all readings, point/record IDs, source, time, individual coordinates/errors, exclusion flags and reasons.
- **Point stats CSV** is available in grouped analysis. It lists counts, mean, sample SD, min/max, and range per group ID.
- **JSON:** individual readings with named coordinates, provenance and exclusion flags/reasons; excluded observations are retained.
- **Prepared CSV** contains `ID,Latitude,Longitude,Height`, with original measurement IDs, decimal degrees and WGS84 ellipsoidal height in metres. Latitude, longitude and Topcon `84H` use the same eight-decimal values as direct LandsD requests. For example, `114.246128268` becomes `114.24612827`, and `38.513` becomes `38.51300000`. Other receiver formats use the height precision specified by their source file. The **LandsD coordinate converter** link beside this download opens [the government transformation tool](https://www.geodetic.gov.hk/en/services/tform/tform.aspx). Reimport the original receiver file to apply the current rounding rule to a previously processed survey.

- **Prepared TXT:** the same four fields and header as Prepared CSV, comma-separated, without a BOM.

Measurements CSV and JSON retain the original angles separately; **Original observation JSON** / `rawObservation` also retains every decoded input field, including supplied projected N/E/Z. These fields are audit-only and never used in calculations. JSON's `canonicalCoordinates` contains the exact eight-decimal working strings. Keep the original file for a byte-level audit.

The app transforms each standardized observation individually. Existing projected inputs stay in the map and retain their original N/E/Z. Compare transformations using the same working coordinates and datum settings.

File names keep the original import name. Prepared files add `_reduced`, Results CSV adds `_converted`, and MicroStation TXT files add `_TXYZ` or `_TYXZ`. The spreadsheet layout adds `_spreadsheet`. Detailed measurements and statistics add `_measurements` or `_statistics` after `_converted`. Names are combined for multiple inputs and shortened when necessary. The manual example uses `manual_example`. The app shows the filenames beside the export controls and in the download button tooltips.

Downloads include all applicable files/pages, independent of which groups are expanded. Save before refreshing or closing: the workspace is not stored permanently.

## Troubleshooting

- **Missing coordinate rows** can be retried with **Convert remaining**. The coordinate downloads include successful readings.
- **Wrong angle format:** choose the right mode, clear and reimport. Packed DMS is never guessed.
- **Blank background:** use `start.cmd` or the local server and check internet access. Point overlays/bounds still work without tiles.
- **API error:** inspect the reading's message, retry, or open its government request.
- **Playback seems stationary:** repeated readings may be millimetres apart. Watch the time/counter or zoom in.
- **Port busy:** stop an earlier local server or choose a different `PORT`.

## Reference check

Load manual example, then convert. [LandsD Example 3](https://www.geodetic.gov.hk/transform/v2/tformAPI_manual.pdf#page=9) uses latitude `22.32224`, longitude `114.14118`, height `23.128`:

```json
{ "hkN": 820358.91, "hkE": 832590.508, "hkpd": 26.009 }
```

The app checks the live response; it never inserts expected values after a network failure.
