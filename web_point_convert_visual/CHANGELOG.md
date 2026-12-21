# Changelog

## 1.1.5

- Preserve the receiver's Survey Mode in Topo CSV. Add a Laser download and a combined IMU/Tilt and Bubble download. All three keep individual converted readings in import order.
- Flag imported files with missing survey modes. The filename icon explains which files have missing or blank mode data.

## 1.1.4

- Match MicroStation TXT and Results CSV to Topo CSV's individual reading export. Keep repeated names, original import order and every successful conversion. Open in All measurements view and show grouped statistics only when selected for analysis.

## 1.1.3

- Round working latitude, longitude and Topcon `84H` to eight decimals at import to match Excel's eight-decimal CSV workflow. Exact decimal arithmetic rounds midpoint values away from zero. Direct conversion and Prepared CSV/TXT use the same inputs. Reimport the original receiver file to apply the new rule to a previously processed survey.

## 1.1.2

- Truncate Topcon `84H` to eight decimals at import, alongside `B` and `L`. Use those three working values in LandsD requests and prepared downloads, and retain the original row for audit.

## 1.1.1

- Rebuild the portable app with eight-decimal LandsD requests. Label the prepared CSV as the LandsD upload file and check live request parity with source coordinates that have extra digits.
- Match the MicroStation TXT filename suffix to the selected coordinate order (`_TXYZ.txt` or `_TYXZ.txt`).

- Standardize each observation's latitude/longitude immediately after parsing to exactly eight decimals by truncation toward zero. Use exact decimal/rational arithmetic for decimal, scientific, DMS and packed DMS input; use the same canonical strings for range QC, requests and Prepared CSV/TXT. Original precision is audit-only. Preserve complete decoded rows (including supplied projected coordinates) in Measurements CSV/JSON and rejected-row issues. Add exact geographic-angle mean support for explicit callers without changing the app's transform-then-average workflow, projected inputs, height mappings or datum parameters. Test signed boundaries, DMS, audit isolation, reimport parity and existing receiver formats.
- Fix Chinese SOUTH S20 TXT import: strictly decode UTF-8, UTF-16 LE/BE, GB18030/GBK and Big5 with BOM handling and validated fallback headings. Map simplified/traditional Chinese receiver headings to ellipsoidal height, retain local collection times and all observations, and verify both original 20261130 files (52 rows each).
- Add a ten-column spreadsheet layout CSV for the selected point, with retained statistics in the first five data rows and excluded observations marked in remarks. Name exports from the original input filename with _reduced/_converted suffixes, and offer Prepared TXT.
- Add per-point Data analysis and selection before MicroStation export: rank deviations, preselect removals for a retained-count target, review right-side checkboxes, and compare original/retained mean and sample SD. CAD exports use retained readings; detailed downloads preserve all records and exclusion reasons.
- Use ID,Latitude,Longitude,Height in Prepared CSV, support reimport of that exact WGS84 schema, and link the LandsD coordinate converter beside the download.
- Add an explicit EN/NE selector for headerless pasted coordinates, defaulting to Easting-first TXYZ so map lookups do not swap N/E; named CSV headings still take precedence.
- Fix reimport of the website's own Results CSV: map named ID/Name, EN/NE and Height/mPD/Z columns, and route existing HK80 grid CSVs from the main file drop area directly to the map while retaining N/E/Z.
- Add Small/Medium/Large/Full screen map sizes with view/playback preservation and point-name hover tooltips in Large and Full screen for both GNSS readings and pasted points.
- Add a writable Paste N,E,Z tab with text/file drop, HK1980 validation, blue map points and zoom to the pasted extent; retain original names/Z separately from GNSS conversion statistics.
- Synchronize the local website copies with the Topcon/Sino importer and guide, retain deferred map resizing, and document the GitHub Desktop repository folder.
- Support Topcon Name/B/L/84H exports without mistaking Elevation or Z for ellipsoidal height; preserve precision, repeated observations and Start time for playback.
- Show the detected receiver mapping and include a synthetic Topcon sample and import checks.
- Restore the root entry point's bundled Leaflet assets and supporting folders, fixing missing-map-library errors after cloning.
- Add asset-presence, Leaflet-integrity and deferred-script-order regression checks.
- Restore repository metadata and root CI checks so tests and release packaging run from the clone root.

## 1.1.0

- Default output is `ID,Easting,Northing,mPD`.
- Results CSV contains one mean-coordinate row per fully converted unique point.
- Direct `coordinate.txt` download uses headerless TXYZ, or TYXZ when Northing-first is selected.
- Incomplete point groups stay out of CAD exports; counts and per-measurement results remain available.
- Separate Measurements CSV preserves observation IDs, source details, times and errors.
- Numeric point suffixes group repeated readings, with expandable rows and point statistics.
- OpenStreetMap extent preview and chronological playback include every accepted measurement.
- Decimal/DMS validation, format selection, coordinate bounds and explicit datum reminders.
- Application fonts increased by 3 CSS pixels (2.25 points).
- Anthony Wong credited in the interface, documentation and package metadata.
- User guide, synthetic samples, offline tests, CI configuration and repeatable release packaging.
