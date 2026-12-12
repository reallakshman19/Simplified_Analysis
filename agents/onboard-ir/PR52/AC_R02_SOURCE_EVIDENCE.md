# AC-R02 source reconstruction evidence

Pinned parent 71e0e6e08d6f630b2f59eaa18e4690a9fb9ecb50. Full repository ASIM-1835 source, actual importer and resolver executed in JavaScript isolate; import/export declarations stripped solely for execution. No browser build. Exact live model not available. Junction centerline idealizations are not catalogue solids or independently validated analytical flexibility.

```json
{
  "before": {
    "nodes": 3955,
    "segments": 3670,
    "groups": 190,
    "exact": 164
  },
  "after": {
    "nodes": 4103,
    "segments": 4028,
    "groups": 23,
    "exact": 374
  },
  "afterAutoConnect": {
    "nodes": 4102,
    "segments": 4028,
    "groups": 22,
    "repairs": 1
  },
  "checks": {
    "CF1 210 reciprocal junctions": true,
    "CF2 all exact linked ports exist": true,
    "CF3 no gasket coordinates changed": true,
    "CF4 no zero lengths or invalid endpoints": true,
    "CF5 four missing source references remain unresolved": true,
    "GF1 unique identities and all raw records retained": true,
    "GF2 resolver preserves gasket lengths and segments": true
  },
  "types": {
    "OLET": 62,
    "TEE": 148
  }
}
```
