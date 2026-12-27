# ISO08B — exact original REST_GUIDE, scoped native load cases

Candidate is based on PR #158 (433366c1647e2848d8e904cb8dadbff38e6dda77).
Original PipingTools source pin 622edddc88d560f0228f4f19c3757c55ec352f67;
exchange fixture and original solver oracle retained from #157.

**Scope:** explicit opt-in in 3D Calc → Native source guide cases. This runs the
independent native PCD `piping-load-cases` engine (PipeComponentData pin
1cd0a91ee33e0b48cade8ce398b3bac1bc701e19), not the migrated PTS engine.
It compiles the real Sketcher → Calc handoff via native `loadCaseInput`.
Ordinary Run, nozzle, flexibility, modal, source Auto, stress/code and
engineering release continue to HOLD. Worker case status remains PARTIAL
(code omitted); converged mechanical frames are separately indicated.

Only current, exact original generated Z-up UXML, a connected straight X-axis
PIPE route with one full anchor and terminal REST_GUIDE, explicit original
A106-B 20°C, zero pressure, zero friction, zero insulation and exact mass
inputs. Source support rows, private faces, exact source host/station, raw
and live archive geometry and properties are rechecked; only the known
compound source-law HOLD is handled in this separate route. Other HOLDs refuse.
The simultaneously active vertical and one lateral face are not collapsed.
The result gives face identity, inward normal, gap, mode, clearance, normal
reaction, signed force and node six-component displacement/reaction.
Each worker case must close equilibrium, mass, all three face identities,
complementarity and summed wrench; input and source SHA are bound; stale,
cancelled, edited and corrupted receipt cases withhold all physical results.

## Same source reference control

The original source 4 m, 114.3 × 6.02 mm pipe fixture has zero lower rest gap
and ±3 mm lateral guide gaps, water mass and 20°C source grade. SUS and OPE
are identical because the temperature and pressure are unchanged.

| State | Tip lateral displacement (mm) | Tip lateral reaction (N) | Tip vertical reaction (N) |
|---|---:|---:|---:|
| SUS/OPE | 0 | 0 | 357.283005478 |
| OCC −1g | −3 | +271.150674520 | 357.283005478 |
| OCC +1g | +3 | −271.150674520 | 357.283005478 |

All six signed displacements and reactions at each of three nodes match
the original frozen source oracle in each state, with three separately
compared contact modes, clearances and forces. Independent prismatic beam
checks: W from annular metal/fluid mass, vertical R = 3W/8; lateral bearing
R = 3W/8 − 3EI × 3/L³ at ±1g. No source solver replay used for target result.
Tests also refuse arbitrary WT01, friction changes, wrong axis, altered
station and mass, additional HOLD, missing archive, stale or cancelled result.

Local evidence: exact candidate unit command 471/471; 1,017/1,017 prebuild,
Vite production build 32.91s. Actual Node worker exercised. Browser test
added to existing hosted gate. Local pinned Chromium install failed;
hosted desktop evidence pending. WT01/WT02 complex fitting and general
compound force/history integration are not qualified by this scope.
