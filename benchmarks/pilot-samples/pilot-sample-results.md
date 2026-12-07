# Phase 4 Sample Pilot Record (`[SIMULATED]`)

- **Input basis:** `[SIMULATED] SYNTHETIC_SAMPLE_PILOT_AT_USER_REQUEST`
- **Real customer project pilot status:** **NOT RUN** (owner external sanitized project files were unavailable; synthetic sample suite executed at user request)
- **Candidate base SHA:** `51e962df8a58b839bd2e099e02f6a97f505d8402`
- **Tolerance rule:** `max(absTol, relTol * abs(expected))` (`absTol=0.0001`, `relTol=0.000001`)

| Sample ID | Workflow | Method | Revision | Project SHA-256 (prefix) | Comparisons | Stale Check | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PILOT-SAMPLE-M2D-001 | manual-2d | GUIDED_CANTILEVER | `rpt-32013e62` | `8cd0c0683c5c` | 7/7 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-I2D-001 | imported-2d | 2D_BUNDLE | `rpt-8529bf4c` | `5a76b949e768` | 7/7 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-3D-001 | 3d | GUIDED_CANTILEVER | `rpt-bf08f0cb` | `8e94132b32cb` | 13/13 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-PR1-001 | standalone-rack | GUIDED_CANTILEVER | `rpt-e90f2216` | `d2cec07dd99d` | 6/6 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-PRN-001 | nested-rack | 2D_BUNDLE | `rpt-aa50b647` | `671cf00b265b` | 11/11 passed | PASS | **PASS [SIMULATED]** |
