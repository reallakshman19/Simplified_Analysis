# ISO04 – group process fill (bounded OPE1 working input)

Source: PipingTools_Analysis `622edddc88d560f0228f4f19c3757c55ec352f67`, `isoBulkProcess.js`, `isoPieceGroup.js` and `gates/ui-iso3d-bulk-fixes.gate.test.js`. The original 8 gate tests pass unchanged. The new target fixture reproduces the original five groups / one ungrouped element, line priority, normalized SCH 40 / 40.0, explicit zero retention and independent owner-boundary behavior.

Engineering Table → cases/settings → Bulk process fill by line / exact OD & schedule. Enter the working OPE1 operating temperature in °C, gauge pressure in bar, fluid density, insulation thickness and insulation density. Blank fields make no change; zero is an actual value. Stage the selected group, review the exact ledger of changes and preserved/held owner rows, then Apply or Cancel. One Undo restores all changes. No source or geometry mutation; group and field locks are respected; overlapping source ownership and conflicting shared records are skipped atomically. Stale receipt or view mode cannot apply.

The current native case table keeps global case or immutable UXML T/P authority. This is not an OPE2 or allowable assignment, solver default change, qualified physical result or WT02 benchmark. Separate reviewed OPE2 / code-pressure / case material mapping remains open.
