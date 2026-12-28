# ISO06: actual modern compound rest, guide and line stop

Original PipingTools_Analysis pinned 622edddc88d560f0228f4f19c3757c55ec352f67.
Actual original support author, writer, reopened AUTO solver. Native XML
SHA `2743dfb3e20e283fd29e98a8d5a804c2b2f1183d4e08c877cb150788be4ca97b`.
Reproduce: `node scripts/replay-pts-reviewed-compound-stop.mjs ../pts-audit`.

4 nodes, 3 straight pipes, one anchor and 8 frictionless distinct faces.
N2 REST_STOP: Z lower bearing gap .25 mm, upper free; X negative 1 mm,
positive 2 mm. N3 REST_GUIDE_STOP: Z lower gap 1 mm, upper free;
Y negative .6 mm, positive .8 mm; X negative 2 mm, positive 4.5 mm.
Strict original source face identities/axis/sign/preset/clearance role,
exact physical pipe tangent, no missing or inferred law, no friction or
stiffness or zero side gaps. Review preview displays the actual signed
clearances. Original UXML remains geometry-only for ordinary Calc.
Actual native worker five named equilibrium states and all three ranges:
480 signed frame, 117 range and 230 contact/closure comparisons.
N2 positive axial stop is open at SUS, OPE1 reaction -6209.669236 N,
OPE2 -319338.385522 N; independent signed component reaction closure at
both supports. No contact history/friction, code/allowable qualification,
WT02, release or solver default changes. An alternative source model
using 3 mm hot stop and 290°F common OPE2 yielded source OPE2 FAILED;
that is not a passing case. This separate mock has explicit different
gaps and case temperatures and source AUTO CALCULATED; not a relaxation
of result or equilibrium tolerance.
