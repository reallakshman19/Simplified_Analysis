# AC-R02 source reconstruction evidence — follow-up

Parent b6668e3304a008b492014f96596de4195798559d. Full actual ASIM-1835 source and retrieved production functions executed in JavaScript isolate. Viewer replay uses 682 actual source gasket components, not the complete viewer application. Isolate required a JSON clone substitute for structuredClone for JSON-compatible metadata. No Chromium or solver run.

```json
{
  "before": {
    "nodes": 4103,
    "segments": 4028,
    "groups": 23,
    "exact": 374
  },
  "after": {
    "nodes": 4104,
    "segments": 4033,
    "groups": 20,
    "exact": 378,
    "unresolved": 42
  },
  "afterAutoConnect": {
    "nodes": 4103,
    "segments": 4033,
    "groups": 19,
    "repairs": 1
  },
  "residuals": [
    {
      "branch": "B160",
      "terminal": "B160-C21",
      "mm": 0.0009999999999763531
    },
    {
      "branch": "B189",
      "terminal": "B189-C0",
      "mm": 0.3742218593430932
    },
    {
      "branch": "B206",
      "terminal": "B206-C0",
      "mm": 0.28245353601193207
    },
    {
      "branch": "B207",
      "terminal": "B207-C0",
      "mm": 0.0010000000183936208
    }
  ],
  "checks": {
    "CF1 reconstruct all 214 reciprocal junctions": true,
    "CF2 four actual mismatches explicitly retained": true,
    "CF3 unchanged coordinates at all existing nodes": true,
    "CF4 all 682 actual source gaskets through viewer forward and reverse": true,
    "CF5 submillimetre finite gasket is not collapsed": true,
    "CF6 no geometry invalidity after reconstruction": true,
    "GF1 all 4608 source records retained": true,
    "GF2 actual resolver preserves gasket thickness": true
  }
}
```
