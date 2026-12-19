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
