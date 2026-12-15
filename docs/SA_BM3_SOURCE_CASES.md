# BM3 in Simplified Analysis

The Windows loopback preview accepts the three reviewed BM3 originals without
editing the ACCDBs. Set `SA_BM3_LFEA_CHECKOUT` to a clean LFEA #50 checkout at
`08858076ed5782b3c6a374ec2001eb1936baacf6` and `SA_BM3_PROFILE_DIR` to the
private directory containing each matching SHA-bound `<model>.job-profile.json`.
This route imports only INPUT tables. Ordinary BM4_L still uses `SA_LFEA_CHECKOUT`.

In **3D Calc**, select an original ACCDB in a Z-up project and open **BM3 source
cases**. Pick the reference case expression and select **Run BM3 source case**.
The existing worker runs SA’s PCD frame. The panel describes the frozen
original input and disappears if model geometry or up-axis changes. It is a
read-only benchmark workflow; it does not apply source restraint decisions to
an editable model or publish code stress.

The comparator `scripts/run-sa-bm3.mjs` uses a local converted UXML and
source-only receipt, compares the calculated stations against the original
ACCDB result tables, and rejects an unavailable contact or failed equilibrium.
A reaction vector passes if the error is below 100 N/100 N·m respectively,
or at most 5% of the reference magnitude. Outputs stay local. Repeated stored
case vectors are repeatability checks, not independent load solutions.
Displacement comparisons cover only mapped stations. Source-derived thermal
curves, reducer SIF and code-stress parity remain separate validation topics.

## Editable settings for new projects and reviewed replays

- **3D Calc → Params → Load cases → Ambient / installation temperature** is the project input. Set °C or °F explicitly. It is stored with the project and changes the thermal reference without changing operating temperature or pressure. 28 °C is 82.4 °F in the solver parameters. With a 120 °C operating temperature, the temperature difference is 92 °C. Inputs at/below absolute zero are refused.
- **Params → Source mechanics: reviewed case** offers a separate ambient what-if override. It leaves the imported ambient and profile intact, invalidates the prior result, and hides CAESAR comparisons on rerun. Restore the source setting to compare again. The reviewed L2 sustained case has no thermal load, so changing ambient does not itself create thermal stress. Its receipt marks the temperature as applied; the export records source and applied temperatures separately. This override is a local reviewed-case what-if, not a saved project design setting.
- **Next: load case and material controls.** Keep load pressure/temperature separate from stiffening pressure/modulus and source curves. Extend source-backed elbow and weldolet overrides only to scopes the production solver actually implements. Engine and results must use the same resolved settings, and the source record must stay immutable.
- **Next: contact controls.** Keep support friction coefficient separate from case multiplier, tangential stiffness and convergence. A zero multiplier must turn friction off without removing normal support contact. A finite tangential stiffness needs an actual stick-to-slip law and can’t be enabled by an input box alone. Keep existing behavior until explicitly selected and benchmark matching friction-on/off cases.
- **Next: component and reporting controls.** Put physical or engineering overrides in the owning component/support editor; use Params to find them and inspect applied values. Keep code edition, legitimate flange conditions, corrosion, material data, weights and support options explicit. K/SIF, stress results, and comparison tolerances are not arbitrary solver inputs. Leave unsupported two-end correction clearly marked. Verify typed value → saved project → solver input → result, plus reset and no-regression behavior.

### Project load-case friction multipliers
In **3D Calc → Params → Load cases → Friction multiplier by load case**, set SUS, OPE or an enabled OCC separately for **Load cases (PCD)**. Blank retains the original support coefficients (×1), 0 disables tangential friction without removing the bearing condition, and a positive number scales the support coefficient. The project file keeps explicit zero. The case result and JSON/Markdown reports show the applied multiplier and modeled contact count. This does not set a friction stiffness or change locked benchmark replay cases, spring supports, or two-way restraints.

### Optional tangential stiffness in project load cases

In **3D Calc → Params → Load cases → Contact friction settings**, enter a positive stiffness in N/mm or leave it blank to retain the previous rigid-stick law. This changes **Load cases (PCD)** only, is separate from the support coefficient and case multiplier, and is saved with the project. Zero case multiplier still leaves the normal contact intact. Locked reviewed benchmark cases do not consume this project setting.

The finite law resolves tangential force in the plane of active contact. Elastic force opposes movement from the stress-free reference; sliding caps the resultant at μ multiplied by compressive normal reaction. For an accepted history step, only plastic slip advances the stress-free reference; lift-off removes tangential force. A recontact position inside a finite increment is approximate. History and single-increment project solves are distinct. Effective settings and report exports identify the applied stiffness and loaded contact count and do not present an unconverged solution as applied.

BM4_L is not a parity claim for this feature. The original ACCDB exports distinguish L7 (operating W+T1+P1) and L13 (sustained W+P1), both with friction on. All 26 BM4_L source restraint rows with positive friction are bidirectional Y restraints. The production mapper does not currently admit friction on those restraints; converting them to one-way rests or clearing their coefficients would change the model. Do not score the cases until bilateral friction is implemented and the rest of the load and settings basis is reproduced.
