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

### Two-way restraint friction

Explicit source rests with zero gap can be reviewed and accepted with the original coefficient. The normal axis stays bound to the source restraint and can react in either direction; the Coulomb limit is **μ × |signed normal reaction|**. A case multiplier of zero keeps the hold but removes friction. One-way rests can still lift off. Clearance between opposed faces is not modeled by this zero-gap law. Use Load cases (PCD) to evaluate friction; the prior Results layout is unchanged.

**BM4_L diagnostic (not a parity score):** source ACCDB SHA-256 `64c05a50e9ed0452622ff5880335460486f24ac8e6adecc9a300b549c9aa82f8`. All 26 original positive-friction Y rows were accepted and sent to the PCD load-case model as two-way holds. The diagnostic used the original per-member T1/P1 data, 21 °C installation, translation and rotation Bourdon mode, 1,000,000 lbf/in (175126.835 N/mm), and case multiplier 1. SA's project material curves and current frame basis were used; vendor property/element parity was not assumed. No reference output was used to fit the solver.

| CAESAR case | Load expression | SA contact iteration | Trial friction-cap excess | Raw free-DOF residual | CAESAR rows scored |
| --- | --- | ---: | ---: | ---: | ---: |
| L7 OPE | W+T1+P1 | 320, not converged | 5249.77 N | 4.63427 | 0 |
| L13 SUS | W+P1 | 320, not converged | 122.15 N | 0.59189 | 0 |

The raw residual is the solver's mixed force/moment-component maximum in native units; it is not a CAESAR discrepancy. The app's original threshold was not relaxed. The ACCDB contains 30 restraint and 112 displacement reference rows per case. The last iterates were not used for load/displacement, stress, nozzle, or 95% agreement claims. The next investigation should track normal-reaction and stick/slide changes at the failing contacts, then compare a coupled correction against single-contact hand cases and the unchanged BM4_L input.

#### Coupled solve and member-equilibrium refinement

The previous cap overruns were not a direct 21610↔22020 feedback loop: measured cross-normal influence between those two stations was at most 8.63×10⁻⁹ N/N on the accepted diagnostic basis. The block update includes the signed normal-reaction and displacement influences of all 37 free tangential directions on the same constrained frame. It verifies the friction law on a fresh solve with the proposed loads. On independent cardinal holds, the existing physical-member deformation residual corrects cancellation in the assembled equilibrium equations. No contact or frame acceptance tolerance was raised; unilateral, rigid-stick, and mixed-contact paths retain their prior behavior.

Run the source-bound diagnostic:

```text
node scripts/compare-bm4l-bilateral-friction.mjs <LFEA checkout> <BM4_L.ACCDB> <CAESAR profile JSON>
```

| Case | Coupled iterations | Friction-law residual (N) | Free force residual (N) | Force vectors passing | Moment vectors passing | Max translation difference |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| L7 OPE | 11 | 9.63×10⁻¹¹ | 1.72×10⁻⁵ | 21/30 | 29/30 | 2.131 mm (21710) |
| L13 SUS | 18 | 1.32×10⁻¹¹ | 9.98×10⁻⁷ | 27/30 | 30/30 | 0.123 mm (21720) |

Both cases met the unchanged 0.094735 free-equilibrium limit and the 10⁻⁶ N contact-law tolerance; 97 of 112 translation stations per case could be paired by saved source identity. The largest vector differences were 4.642 kN and 360.7 N·m (L7), and 0.568 kN and 35.3 N·m (L13). Force and moment passing counts use <100 N or <100 N·m, respectively, or ≤5% vector error. This is not CAESAR qualification: the model's material curve and element formulation are not fully matched, the app reports both cases as partial, and force agreement is below the target. Stresses and nozzle loads were not compared.

### BM4_L: matched zero-friction controls and support 20250

The original ACCDB restraint summary identifies L5/L7 as W+T1+P1 and L6/L13 as W+P1. The saved load-case profile sets friction multipliers 0/1 in each pair. Replay compares actual signed support vectors in (X,-Z,Y), not output magnitudes alone. Neither the thermal curve nor vendor member stiffness is fitted to these outputs.

Zero-friction cases had no tangent channels and formerly skipped the physical member residual refinement. The independent cardinal normal holds now use the same refinement with zero tangential load. No unilateral, oblique, transformed, redundant, or modal path is changed. The 0.09473493 N equilibrium limit is unchanged. L5/L6 free residuals are 0.00008531 N / 0.00000407 N; L7/L13 results are unchanged. The diagnostic emits all four comparisons and signed on-minus-off increments.

| CAESAR case | Supports within force criterion | Within moment criterion |
| --- | ---: | ---: |
| L5, operating friction off | 23/30 | 29/30 |
| L7, operating friction on | 21/30 | 29/30 |
| L6, sustained friction off | 29/30 | 30/30 |
| L13, sustained friction on | 27/30 | 30/30 |

At node 20250, the friction-off operating difference is 1.322 kN, predominantly vertical. With friction it is 4.642 kN, predominantly on the restrained line-stop axis. For the operating on-minus-off increment, SA minus CAESAR is (-1.702, +3.836, -0.786) kN in model coordinates. X is the friction direction; Y is independently held. The increment therefore measures load redistribution as well as the friction reaction. The next discriminator is member-end forces of 20240–20250 and 20250–20280 and the adjacent elbow/rigid stiffness and thermal strain, not a friction-coefficient fit.

### BM4_L: editable Appendix D displacement-range SIF

In **3D Calc → Params → Load cases → Source mechanics → Appendix D elbow range SIF**, enter the **factor pressure** (MPa), **factor modulus** (MPa) and their reference. No values are prefilled. This opt-in does not set the load pressure, modify the mechanical modulus, change elbow flexibility K, adjust friction/Bourdon, or revise sustained/occasional indices. Use original range SIF to remove the override. For projects saved before junction evidence was captured, reimport the original ACCDB or its UXML projection.

Replay using `node scripts/compare-bm4l-app-d-sif.mjs <LFEA checkout> <BM4_L.ACCDB> <CAESAR profile JSON>`. For the verified input SHA, use the source P1 (11.6 MPa), cold modulus (203395.008 MPa), Appendix D per owner confirmation, Bourdon translation and rotation, and 21 °C installation. The paired replay uses the same friction stiffness and case choices before/after. Check the CAESAR L7 directional witnesses by bend pointer and exact midside/end nodes; check corrected values reach each EXP mesh piece. Do not interpret this as numerical parity of the combined OPE stresses or exact K verification.

11 isolated elbows match all 22 directional witnesses (maximum absolute coefficient difference 0.000000314). For node 20120 the app's displacement-range stress changes from 69.394 to 66.390 MPa; this is the expected change in the app, not a matched CAESAR stress result. Node 20700 has a declared type 3 junction. L3/L7 report 1.573716 in both planes there, while L6/L13 report 1.561713 / 1.301428. The app excludes this junction from the isolated-elbow correction and retains the prior range factors with a warning. No unsupported tee/flange-end correction is asserted.

### BM4_L: explicit thermal and elbow flexibility settings

**3D Calc → Params → Load cases → Source mechanics**: set the thermal curve to B31.3-2022 C-1M (A106 Grade B), set elbow flexibility to pressure-corrected smooth 90°, and optionally use declared ACCDB modulus and Poisson ratio. Reimport the original ACCDB or newly converted UXML so the project retains explicit bend-end flags and elastic declarations. These settings are opt-in and independent of range stress SIFs. Do not select the smooth elbow method unless the source calls for it. The model only applies it to eligible declared 90° arcs with an unflanged source record and no declared K override. Other shapes and bend-end states retain their original factors.

The thermal curve uses the Group 1 mean coefficient A at both endpoint temperatures; it does not extrapolate beyond its 20–150 °C subset or assign the curve to unrecognized materials. Declared ACCDB elastic values only apply when explicit cold and T1 modulus are equal, Poisson is provided, and the currently selected material still matches. An active source mechanics profile continues to own E and Poisson; the explicitly selected thermal curve owns strain on applicable members.

Read-only diagnostic: `node scripts/compare-bm4l-thermal-flex.mjs <LFEA checkout> <BM4_L.ACCDB> <CAESAR profile JSON> <Miscdata_BM4_L.txt>`. It binds to the original report blob, uses the actual pipe material and temperatures, tests compiled K values against both printed values for all 12 bends, and pairs L5/L6 friction-off and L7/L13 friction-on. The report must be kept outside the repository. For the L14/L15 stress at 20700 it replays CAESAR's independently verified co-located junction SIF onto the app endpoint loads. The app's junction SIF warning remains active; this diagnostic is not the application's own stress result. All 30 support forces and moments are compared with the existing 100 N / 100 N·m or 5% comparison policy, not an equilibrium tolerance. A few improved local stresses do not establish full-model parity.

Current opt-in benchmark (same displayed CAESAR friction stiffness of 175000 N/mm in both arms): K 12/12, thermal and elastic declarations 108/108. The local 20700 L14 diagnostic is 4.1206 vs 4.0940 MPa (+0.65%); L15 is 5.2019 vs 5.0243 MPa (+3.53%). Across 30 support stations, L5 force passes are 23→27 and L7 21→23, but L6 declines 29→27 and L13 27→24. The largest L7 force difference rises from 4.64 kN at node 20250 to 11.49 kN at node 20170. All four selected cases pass the 30 moment comparisons. Keep the settings opt-in; local range parity does not validate global restraint-force parity.
