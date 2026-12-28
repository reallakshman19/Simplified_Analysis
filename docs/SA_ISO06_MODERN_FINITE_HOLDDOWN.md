# ISO06: original authored modern opposed finite-normal hold-down
Stage 2 bounded source worker, not ordinary solver release.
Original source PipingTools_Analysis pinned 622edddc88d560f0228f4f19c3757c55ec352f67
authored two VERTICAL supports using its actual UI model logic, original
writer and reopened AUTO solver. Native UXML SHA-256
`8c184bf09f6c07f793b85ae687313932274c2cd2837026308e4196a201c81d1b`.
Reproduce: `node scripts/replay-pts-reviewed-finite-holddown.mjs ../pts-audit`.

4 nodes / 3 straight pipes. N2 positive/negative displacement gaps .4/.25 mm,
500 N/mm; N3 .5/.75 mm, 1100 N/mm. Both signed source faces are retained
with exact canonical IDs, axis, gap, rate, and zero friction. The ordinary
drawing is not a mechanical restraint authority. Explicit finite opposed
source law permits no rigid zero gap, friction, custom vector, asymmetric
rate, imported-source mutation, missing/deceptive clearance or bilateral flag.
Native worker checks exact normal, contact law and stored energy per face,
plus signed sum of Z support forces independently of the output receipt.
OPE1 N3 bearing +1510.624823 N; OPE2 N3 upper stop -110.257502 N
(0.100234093 mm physical compression); gravity face open.
Five named source states and three ranges: 480 signed frame observations,
117 signed range and 180 contact/closure observations. Unrepresented
frictional hold-down, zero-gap bilateral and ordinary solve remain HOLD.
No WT02 claim or engineering qualification.

Inherited #194 push safety browser job 161488671213: 108/109 tests passed,
one legacy Sketcher push test failed because the editable Push button was
not present. The matching PR safety and 14 integrated jobs passed.
The legacy regression now explicitly opens the visible Edit mode and Commands
before injecting its fixture; transfer and all result assertions are retained.
Hosted rerun is needed; historical execution remains red.
