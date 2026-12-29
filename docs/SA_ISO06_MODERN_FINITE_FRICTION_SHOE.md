# ISO06 modern upper friction shoe: bounded Stage 2 migration

Original PipingTools_Analysis pin 622edddc88d560f0228f4f19c3757c55ec352f67.
Actual source applyNodeSupport created two FRICTION_SHOE contacts,
then original writer/reopen and AUTO plus complete warm/cold history
were executed. Explicit signed source N3 node load +3000 N Z, +200 N X is
part of source metadata, not an added Calc override. Source UXML SHA
`56e138a0dd2ebd49a4f9cec256f0d4523989f8016f71cef4c8c4005a265b81ec`.
Run `node scripts/replay-pts-reviewed-source-shoe.mjs ../pts-audit`.

Four nodes, three uniform carbon-steel straight pipes, one anchor, and
one single upper (-Z) face at each of N2,N3. Gaps 0.1/0.2 mm, normal
rates 1200/1800 N/mm, tangential 800/1100 N/mm, friction 0.25/0.3.
Seven achieved stages each warm/cold, six STICK and final OPE SLIP.
Original source AUTO OPE signed displacement delta = 0 relative to original
explicit history. Exact compiled solver input hashes (warm/cold) are
9f06d255e37db6ac16a63e3ce28a6ac6325c218109a3c792727eb0de8dec5854 and
b466e166c42e16fc4bcb4a46c59b211b84411cebd9ffe5d48a663c002b6cfa11.
2,018 source comparisons, independent finite normal/tangential law, signed
contact and support reaction, elastic displacement, plastic reference,
slip direction, normal/tangential stored energies, and accepted history.
N3 OPE normal magnitude 2012.191230579 N, signed -Z reaction
-2012.191230579 N, axial friction -603.657369173 N, signed gap
-1.117884016988 mm, normal energy 1124.698207894 Nmm and friction spring
energy 165.637372435 Nmm. Warm total dissipation 4240.233053611 Nmm.

Geometry-only source custody and live source snapshot remain mandatory.
Unsupported frictionless/custom/zero normal or tangential stiffness, altered
source load, direction, malformed keys, forged signs/energy/slip and ordinary
native analysis are refused. The source worker is opt-in; no rejected
physical frames published. No unsupported contact or code qualification,
WT02, release, defaults or merge.
