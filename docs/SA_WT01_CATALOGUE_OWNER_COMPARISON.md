# Provisional WT01 catalogue snapshot and reviewed owner variant

Separate from the original no-loaded-catalogue source run, select eight
exact existing source catalogue records using their IDs and source packs:
PIPE NPS8/6/4 Sch40 and NPS2 STD (pipes.json), WN 8 CL150 flange (original
flanges.json), spiral wound 8 CL150 RF gasket (gaskets-expanded.json),
gate flanged 8 CL150 RF valve (valves.json), NPS2 STD weldolet
(olets-weldolet.json). Preserve row provenance and multiple weight variants.
Exact eight-row snapshot SHA
d433e177e24bb226c24d92b5f9077604befeb040ff06d4c5ff4b08fbbb9993ca.

The original PTS AUTO runner and independent native Calc PCD worker each
receive this **same explicit snapshot**, not a claimed reconstruction of a
particular desktop transient catalogue selection. Same original lossless
provisional WT01 project SHA5147792d...; no edited original source.
Both source/native known mass 1460.623836524 kg, compared with
1423.637100789 kg without loaded rows. 6,000 signed node/member results
and all six faces/35 owner rows per case match. Two tee weights and valve
variant unresolved; both source/native count the same 0.79 kg OLET
catalogue body twice (S25 and generated rigid radial link S27).
This is actual numerical parity but **not** correct total physical owner
mass; do not approve that source variant.

A separate frozen reviewed mock project resolves two source-input faults
without guessing the remaining missing material:
- Original source raw valve CATALOGUE-FIELD-SOURCES.weight explicitly
  names rfRtjKg, 144 kg (RF/RTJ field). Select that exact field, not
  butt-weld's 122 kg. No catalogue mutation.
- The source adapter generates S27 as rigid header-centerline-to-OLET-root
  link; actual physical S25 is the 38.1 mm OLET body. The link is numerical,
  so its dry mass, fluid volume and insulation thickness are explicitly
  zero in this separate review variant. The 0.79 kg body remains on S25,
  only once. No real OLET internal cavity/COG is inferred.

Reviewed native source project SHA
5f571cdad9f278802c2444cc7ada77d87b598f16b2c6d4a4e95c0122eecb07c9.
The original source and native Calc solver both yield known mass
1603.833836524 kg (=1460.623836524+144−0.79), SUS spring
+3.402844990 N; OPE1 −3841.616140056 / −3841.616140050 N.
Additional 6,000 signed results match, all six contact modes/reactions
and clearances, 35 mass-owner rows across SUS/OPE1/HYD for each variant.
Both tee dry weights and seven rigid-body fluid/insulation geometry
remain unknown. Source and native frame results PARTIAL, code withheld,
ordinary solver HOLD. This is a reviewed numerical mock, not actual
plant qualification or the user's unidentified WT02 Benchmark1.
Replay with scripts/replay-pts-wt01-provisional.mjs and exact source pin.

## All-dry mock variant

The source table uniquely identifies reducing tee rows
FITTING|TEE_REDUCING|NPS8x6|SCH40|METRIC and NPS6x4, original source
ReducingTee40.csv rows 17 and 16. Their exact run/branch c2e dimensions
178/168 mm and 143/130 mm match the original three-arm physical geometry.
The table labels the weights **approximate**, 28 and 16 kg. Select in a
separate hypothetical mock with one grouped owner per tee; no inferred
physical dimensions, no duplicate arm weights. Explicit ten-row catalogue
SHA62f838e2f68f5c3813301d5c47d2c62308a0bb9457d23837f0c3fef5ddf9d89b,
native project SHA9bfa5781cccee65d4604f4e22f13e6e194094bd50ae0615eedafcf2292d751a5.
Both engines known mass1647.833836524 kg (=1603.833836524+28+16),
SUS spring +3.307288551 N; OPE1 −3841.499249610 / −3841.499249607 N.
Another 6,000 signed mechanical metrics match with all 35 dry owners now
specified in the mock, 6 face rows per case. The seven actual rigid
fluid-volume/insulation-OD inputs are still missing and pressure extension
is source MEMBRANE_ONLY. No full engineering or code qualification.
