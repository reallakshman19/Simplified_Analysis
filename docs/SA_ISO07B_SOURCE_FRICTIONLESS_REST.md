# ISO07B.2 — original source writer terminal REST: explicit zero-friction input correction

Independent source pin 622edddc88d560f0228f4f19c3757c55ec352f67. From original PTS editor writer: two collinear 1000mm PIPE segments, OD114.3mm, wall6.02mm, A106-B, metal7850kg/m³, fluid1000kg/m³, zero insulation, explicit zero pressure and isothermal source, anchor N1; terminal N3 original single global +Z REST, gap respectively 0.25mm or 1.0mm, unilateral, explicit frictionCoefficient 0. Generated with original writer now 2026-12-27T20:52:00.000Z. Source raw kept in actual two UXML files, no hand translation.

Root cause: the native UXML importer preserved explicit rest gap but omitted the source's explicit zero friction. Existing source law completeness correctly raised HOLD, because absent friction could otherwise use a global native default. The change carries zero only for exactly one uniquely hosted support on a point, sole directionally explicit one-way REST, actual shared contract, no contradictory private row or unresolved evidence, complete finite gap and no other law fields. Explicit positive friction, unknown or compound restraint remain outside this narrow automatic projection. No mechanical HOLD predicate relaxed, no default changed.

Actual imported UXML → Sketcher → native Calc (CODE_PCD, LOAD_CASES_PCD, sustained case, E=29.5M psi=203395.340148456MPa) vs original PTS source writer re-opened in PTS spatial-frame solver at identical E, Poisson .3 and gravity -9806.65 mm/s²:
- 0.25mm: both bearing, tip reaction +121.235974238880N, tip movement -0.25mm, anchor +355.141366397924N, anchor Y moment -233.905392159044Nm, clearance 0mm, friction limit 0.
- 1.0mm: both OPEN, tip reaction 0N, movement -0.777980394079mm, anchor +476.377340636804N, anchor Y moment -476.377340636804Nm, clearance 0.222019605921mm, friction limit 0.
- Independent Euler-Bernoulli uniform line load and tip compatibility: total mass 48.576969774kg; free tip deflection wL⁴/(8EI); engaged reaction max(0, (free-deflection - gap) 3EI/L³); anchor vertical W-R and moment -(WL/2-RL). Actual tests verify signed force/moment, movement, contact status, clearance and independent source solver numbers without tolerance relaxation.

This is a verified bounded native source input improvement, not whole-source Auto parity. Arbitrary signed directional/compound contacts, positive friction history, temperature-pressure dependent source loads, general curved/branched components, code and plant qualification remain open. Browser actual source fixtures added; no engineering release or default changes.
79ad3b88d447f29ecd63ba00d54cb0da227a821053bf833cd2cf0f6f6dea07b6  tests/fixtures/uxml/source-contact-reference/pts-exact-tip-rest-gap-0p25.uxml
449c05e113a2c1aba72740db9186afde412d87f2641e42f3f6d316d43ae35198  tests/fixtures/uxml/source-contact-reference/pts-exact-tip-rest-gap-1.uxml
Focused source/native/custody/UXML regression: 59/59 local passed.
