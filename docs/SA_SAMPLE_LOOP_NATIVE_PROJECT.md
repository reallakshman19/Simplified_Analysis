# Original ISO Draw Sample Loop: additional provisional benchmark investigation

The user's requested **WT02** is not present in the pinned PipingTools_Analysis
repository (622edddc88d560f0228f4f19c3757c55ec352f67). Its mock loader points to
`WT01_C2.uxml`; separately its **Sample Loop** button calls
`buildSampleZLoopDoc()` in `pipetools/js/iso3d/state.js`. This is investigation of
the actual second built-in sample, NOT a substitution or Benchmark 1 pass.

Executed the actual source Sample Loop builder, original AUTO solver, native
project writer `toIsoUxmlXml`, and ordinary public exchange writer
`buildIsoExchange`, both source reopen paths and AUTO solver. Frozen files
are in `tests/fixtures/uxml/pts-sample-loop`; `source-oracle.json` contains source
node coords/IDs, members, physical arcs, material/process inputs and signed
wrenches/displacements of each original editor node for SUS/OPE1/HYD.

| Path | Nodes / members | Known mass kg | Scope |
|---|---:|---:|---|
| Original source Sample Loop | 6 / 5 | 368.679831996 | source AUTO PARTIAL |
| Source reopen native ISO project | 6 / 5 | 368.679831996 | exact signed results |
| Source reopen ordinary public exchange | 6 / 5 | 541.599176972 | source AUTO PARTIAL, NOT numerically equivalent |
| Target ordinary public exchange | 4 / 3 | withheld | sharp corners, membrane-only basis not represented |
| Target native ISO project (this adapter) | 6 / 5 | withheld | exact geometry, source input review only |

Ordinary cross-repo export/reopen changes **the source solver's own known mass
by 172.919344976 kg**. The actual source mass ledger explains the entire
difference: native project S2/S4/S5 report DRY_DENSITY_UNKNOWN and zero known
dry mass; public-exchange reopened members of the same physical legs report
DRY_DENSITY_ASSUMED and add 59.154688525, 93.394974288 and 20.369682162 kg
respectively. The known fluid and explicit S1/S3 dry terms are unchanged.
This is missing-input screening, not a target force discrepancy to tune.
The native target cannot be benchmarked against
inconsistent source inputs. Original and native project reopen match signed
6-DOF node results across all 3 cases; original guide holds X and Z in both
directions, source pressure is MEMBRANE_ONLY, and the catalogue mass basis
needs explicit reconciliation. Source source ordinary exchange rounds reported
bend radius to 305 mm while native editor/ports use 304.8 mm. Do not tune
the target to erroneous exchange data.

The lossless native round-trip project format previously failed target import
with "The source has no usable pipe route to load." The new distinct bounded
reader requires explicit native project identifier/units, one-to-one
component/member/port ownership, unique point IDs, exact arc frame and
support identity, connected source entities, and only supported PIPE/ELBOW
and anchor / cardinal guide geometry. It preserves raw project input,
exact node IDs, physical curve centre/radius/sweep, section/process and
catalogue basis evidence, and refuses inconsistent/unsupported records instead
of manufacturing a route. It never grants solving authority; the retained
raw source itself enforces the HOLD even when transient notes disappear.
Target source **mechanical parity NOT VERIFIED**. WT02 identity still pending.
