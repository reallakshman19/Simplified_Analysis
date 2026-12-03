# Phase 4 Sample Pilot Record (`[SIMULATED]`)

- **Input basis:** `[SIMULATED] SYNTHETIC_SAMPLE_PILOT_AT_USER_REQUEST`
- **Real customer project pilot status:** **NOT RUN** (owner external sanitized project files were unavailable; synthetic sample suite executed at user request)
- **Candidate base SHA:** `b93a32a3170dcf1d2a4da9d28c5bdbe52d364ef2`
- **Tolerance rule:** `max(absTol, relTol * abs(expected))` (`absTol=0.0001`, `relTol=0.000001`)

| Sample ID | Workflow | Method | Revision | Project SHA-256 (prefix) | Comparisons | Stale Check | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PILOT-SAMPLE-M2D-001 | manual-2d | FLUOR | `rpt-cc7215ec` | `1bc1ab1c376e` | 7/7 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-I2D-001 | imported-2d | 2D_BUNDLE | `rpt-5b942aaf` | `acfde7616423` | 7/7 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-3D-001 | 3d | FLUOR | `rpt-a9d13aca` | `3fce1ac73cf6` | 13/13 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-PR1-001 | standalone-rack | FLUOR | `rpt-c7b84b72` | `bf7cb3ec73be` | 6/6 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-PRN-001 | nested-rack | 2D_BUNDLE | `rpt-b980c8b3` | `4ec612ee60da` | 11/11 passed | PASS | **PASS [SIMULATED]** |
