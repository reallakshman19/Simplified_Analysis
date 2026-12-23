# CAESAR II ACCDB to UXML

Two ways to use an `.accdb`, in the Sketcher and in 3D Calc, also in the deployed app:

- **Import PCF / UXML / ACCDB** loads it into the tab.
- **ACCDB → UXML** saves it as a UXML file and leaves the open model as it is.

The file is read on the device; it is not uploaded. Code: `src/core/geometry/adapters/accdbToUxml.js`, with the
database reader in `src/vendors/accdb-reader/` (loaded only when an ACCDB is opened).

## What is read

Only CAESAR's input tables (`INPUT_*`). Its results are never read, and nothing is solved.

| From the database | In the UXML |
| --- | --- |
| Units (`INPUT_UNITS`) | mm, kg, kPa, °C |
| Vertical axis and north (`INPUT_CONTROL`) | Positions stored Z up; the header says what the source was |
| Elements, with blank fields taken from the element before | Pipe, valve, flange and reducer pieces, with their own node numbers |
| Temperatures 1-3, pressures 1-2, densities, insulation, corrosion | Process values of each piece |
| Rigid weight | Component weight; stiffness is the pipe's bore with ten times its wall, as in CAESAR |
| Bends | Elbow over the corner, from the radius |
| Reducers | Both ends; a blank far end takes the size of the pipe that follows |
| Restraints | Rows of contract `uxml-axes/1` (`docs/UXML_AXES.md`) with gap, stiffness and friction |

### Conflicting positions at one CAESAR node

Small single-precision differences use the existing scale-aware tolerance. A genuine
position conflict is different: the same source node may have two coordinates on
different legs of a closed loop, while each leg agrees with its own declared
`DELTA_X/Y/Z`.

The **ACCDB → UXML** button offers a single explicit reconciliation review only if
every affected node is in a closed loop and every incident coordinate row matches
its own basic element displacement. It displays the gaps and maximum proposed
endpoint movement. Accepting selects the arithmetic mean of the distinct stored
positions (mm, Z up), keeping one source node ID for all pipe ends, bends and
supports. Cancelling saves nothing. Non-loop conflicts, unmatched/ambiguous
coordinate rows and inconsistent or missing displacement evidence remain errors.

This is a geometry adjustment, not a solver correction or a general engineering
tolerance. The source ACCDB is unchanged. The UXML header
`accdbCoordinateReconciliation` records the source observations, original and
chosen positions, affected elements and distances. Its warning is shown on UXML
import and automatic analysis is deferred. Direct ACCDB import remains strict;
convert/export with review, then open the UXML. Review the affected geometry and
restraints before running analysis.

### Rounded bend takeouts

Declared source elbow radii and both tangent legs are evaluated together, including adjacent bends sharing a span.
When nominal takeouts exceed the available length only by source rounding, the converter reduces the two
takeouts equally. A correction must be no more than 0.5 mm of takeout and 0.5% of the nominal radius.
A 0.02 mm positive straight remainder is reserved where necessary for consumers that require a finite span;
this is a computational geometry approximation, not a manufacturing or design tolerance.
The effective radius is in `BEND-RADIUS-MM`, the original in `ACCDB-NOMINAL-BEND-RADIUS-MM`, and
`ACCDB-BEND-RADIUS-BASIS` identifies the adjustment. The import defers automatic analysis for review.
Larger shortages, missing radii, mitred bends and invalid corners remain explicitly reported. The 3D Calc
display and arc planner use declared tangents on explicit source-node routes, not assumed catalogue elbows.
Different source node IDs at the same position are not joined.

A guide or line stop follows the element that lists it. At a corner its direction numbers choose the pipe;
when they fit none, the direction is unknown.

## What is not carried over (always named in the message)

- Support types other than anchor, X, Y, Z, guide, limit stop and one-way X, Y, Z. They keep their CAESAR name
  and hold nothing in 3D Calc. The same goes for a support that holds one node to another.
- Hangers come in as springs without a rate or a load.
- Imposed movements, forces and moments, uniform loads and element offsets.
- Expansion joints and other elements without a length: the file is refused, and the element is named.
- Password-protected databases are refused.

## Checked against

Positions, sizes, process values, rigid weights and bend tangents agree with LFEA's own ACCDB reading on three real
models (556 elements; positions and tangents within 0.0001 mm). Two more models that LFEA refuses also convert.
The databases are not in this repository; `tests/accdb-to-uxml.test.js` uses a small made-up model.

`docs/BM4L_ACCDB_UXML.md` describes the older converter for the BM4_L and BM3 benchmarks. A local preview set up for
them still uses it for those files; everything else uses the converter above.
