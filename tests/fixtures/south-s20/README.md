Original SOUTH S20 Chinese TXT files copied byte-for-byte from Downloads on 2026-11-30. No transcoding or line-ending changes were applied. These are real receiver exports used for the reported encoding regression.

Both files have no BOM. Strict UTF-8 and UTF-16 decoding fails; GB18030 produces the recognized simplified Chinese headings. The bytes use the GBK-compatible subset of GB18030. Big5 also accepts the bytes but produces unrecognized, garbled headings.

| File | Bytes | Observation rows | SHA-256 |
| --- | ---: | ---: | --- |
| 20261130163609.txt | 7028 | 52 | a3b370e66e6bb4a9a2f9fe63003d46dac429cd9cfca70b9f13cd5b02efa7e738 |
| 20261130163521.txt | 3598 | 52 | 67f29414a398bb3c69e547c9538719617b722670b0f5f9a62c44ea95d31f1843 |

Each file contains 14 point groups. The larger file has 16 columns including local collection time; the smaller has seven columns. Both contain the same 52 observations. Height for WGS84 conversion is 椭球高, not 高程. The automated checks compare every imported/prepared coordinate and name with the decoded original column, including source-line provenance and repeated measurements.
