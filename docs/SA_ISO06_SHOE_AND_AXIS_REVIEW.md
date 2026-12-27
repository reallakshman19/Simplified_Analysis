# ISO05B / ISO06A — source SHOE and signed route choice
Source: PTS `622edddc88d560f0228f4f19c3757c55ec352f67`
`isoShoeReview.js` and `isoAutomaticRouteAxis.js`.

- Project settings → Support Mapper → search SHOE. Exact existing pipe station,
  unique straight host, consistent independent TYPE/KIND/supportType, no
  pre-existing law. Review explicit gap and μ; blank is not zero.
- Tested from a separate actual WT01 UXML control, in which only support
  S-01 is explicitly changed to SHOE. Actual REST projection receives
  2.5 mm gap and μ=0.15; original editable source remains unchanged.
- Conflicting kind, off-station, changed geometry, unresolved host,
  friction/clearanced GUIDE refuse. Raw SHOE record custody is independently
  reparsed on handoff. No automatic fixed restraint or solver default.
- Source corner anchor rigid arm, exact interior split when no station
  is already present, directional GUIDE contact law remain open.
- Signed axis length → Auto signed cardinal explicitly selects dominant
  signed axis from confirmed last/exposed tangent; exact Auto tangent option
  remains unchanged. Ties/ambiguous junctions require explicit axis.
  This is intentionally stricter than source array-order fallback.
