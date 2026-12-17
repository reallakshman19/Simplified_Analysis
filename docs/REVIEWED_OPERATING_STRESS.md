# Reviewed operating stress: Appendix D bend outlets

## Scope and safeguards

- Show a separate **Operating Stress** section in **3D Calc → Reviewed Case Results → Stress & comparison**. It has no allowable, ratio, or compliance result.
- Use existing source case ownership, solved bend-outlet actions, nominal source wall, actual load pressure, and the operating SIF basis. Do not infer operating status from the presence of temperature; the source L7 W+P1 control is labelled OPE.
- Operating stress is `abs(S_lp + S_a) + hypot(S_b, 2 S_t)`. The existing sustained equation, wall/corrosion basis, support forces, displacements, frame solver and export remain unchanged.
- Unverified sections and B31J operating recovery are outside this increment. The operating panel describes its outlet-only scope and shows unsupported conditions rather than inventing results.

## Acceptance queue

- [x] Reproduce reference arithmetic across 524 operating export slots and 884 non-operating control slots. These include zero slots and repeated load expressions; they are not independent frame runs.
- [x] Replay original RELIEF, 1001-P and INLET source projections against the pre-change report. No changes to existing report fields across the 10 compared cases.
- [x] RELIEF L3/L6/L7: 18/18 solved outlet stresses within 0.106%. L7 at 10→15 outlet: 34.349552 MPa vs 34.340393 MPa from CAESAR.
- [x] 1001-P L4/L5: 11/12 solved outlet stresses within 5%. L4 at elbow 130: 33.096354 MPa vs 35.488926 MPa, 6.742% low; do not mark this a reference pass.
- [x] Focused tests: formula, nominal wall, explicit role, sustained separation, and unsupported flanges and editions.
- [ ] Close the remaining 1001-P elbow 130 load/stress difference on the source station; do not retune a default.
- [ ] Extend verified operating recovery beyond unflanged Appendix D outlets only after independent station and factor coverage.
