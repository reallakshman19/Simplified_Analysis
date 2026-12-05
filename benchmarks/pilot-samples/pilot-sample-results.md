# Phase 4 Sample Pilot Record (`[SIMULATED]`)

- **Input basis:** `[SIMULATED] SYNTHETIC_SAMPLE_PILOT_AT_USER_REQUEST`
- **Real customer project pilot status:** **NOT RUN** (owner external sanitized project files were unavailable; synthetic sample suite executed at user request)
- **Candidate base SHA:** `27c43ab9fff2c7aa20d2ec1c7932752d06e0e741`
- **Tolerance rule:** `max(absTol, relTol * abs(expected))` (`absTol=0.0001`, `relTol=0.000001`)

| Sample ID | Workflow | Method | Revision | Project SHA-256 (prefix) | Comparisons | Stale Check | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PILOT-SAMPLE-M2D-001 | manual-2d | FLUOR | `rpt-bc9f69f9` | `e2721f43723a` | 7/7 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-I2D-001 | imported-2d | 2D_BUNDLE | `rpt-eeab335c` | `ca926fe8ce01` | 7/7 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-3D-001 | 3d | FLUOR | `rpt-05fba4b6` | `19aff0eca564` | 13/13 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-PR1-001 | standalone-rack | FLUOR | `rpt-2229d23b` | `f5a0f62b5154` | 6/6 passed | PASS | **PASS [SIMULATED]** |
| PILOT-SAMPLE-PRN-001 | nested-rack | 2D_BUNDLE | `rpt-c7c36f9c` | `545b1daffa54` | 11/11 passed | PASS | **PASS [SIMULATED]** |
