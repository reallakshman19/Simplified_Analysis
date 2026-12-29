# ISO08A — selected-member pressure / water property diagnostic
Pinned PTS source water function byte-identical SHA256
`853217446841a4acd7da2af0e1beabb176db0357672161758fb70e48c486f91d`.
Independent [IAPWS R7-97(2012)](https://iapws.org/public/documents/UWTF-/IF97-Rev.pdf)
Tables 5 and 15: three liquid and one vapor specific volume reference
converted to density and checked; source region bound (273.16–623.15 K,
0.001–100 MPa) retained, saturation ±1% refused, higher-temperature
published vapor checks intentionally outside this bounded adapter.
Pure water, actual °C and absolute MPa, explicitly recorded state source;
no gauge conversion default or automatic fluid assignment.

The pinned source vendor straight pressure-equation kernel is used for
selected straight circular pipe only; explicitly supplied P, S, E, W, Y,
total allowance, mill tolerance, named edition and reference. Explicit
zero external gauge pressure. Domain invalidity before reported wall
comparison; no outside-domain pass/fail. Independent formula, effective
wall, inverse capacity and invalid inputs checked. User-supplied authority
is unverified, no code acceptance, no fitting/collapse/site qualification.
Both screens are read-only. Actual browser journeys in cumulative CI.
Remaining source fitting hotspot, taper, source-bound mechanics authority,
and explicit apply of state-derived fluid density remain open.
