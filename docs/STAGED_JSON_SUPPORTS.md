# Staged JSON support recognition

Both Sketcher staged import and 3D Calc Open accept `inputxml-managed-stage/v1`. 3D Calc also keeps source recognition on Sketcher transfer and native save/reopen.

Classification is not a solver assignment. Source fields are shown in Sketcher and recorded on the transferred node. 3D Calc's Model Browser distinguishes source family from an assigned restraint. Existing topology and assignment rules are unchanged. A classified but off-pipe record stays off pipe. There is no guessed gap, stiffness, orientation or degree of freedom.

Explicit source families take precedence, but conflicting explicit fields stay unclassified. For missing family fields, reuse LOADCALC catalogue and default matching rules on source support fields. Do not apply its broad orientation or free-text sweep to this format. Unknown and unsupported families remain unclassified. No engineering value is inferred from the recognition label.

Source: [LOADCALC SupportKindResolver.js at 89ee1252](https://github.com/reallakshman19/LOADCALC/blob/89ee1252ef2c748bcf482d611d25329074c9d080/src/calc-workspace/support/SupportKindResolver.js). The vendored source had Git blob `5d59b6c7f9accb49294372242b5057e8b1f0cbdf` before trailing-whitespace normalization. Update against the ASIM per-record comparison rather than changing support rules in the importer.
