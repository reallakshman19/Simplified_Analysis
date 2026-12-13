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
