# UXML: which way is up, and how supports hold the pipe (contract `uxml-axes/1`)

Every UXML stores X and Y level, **Z up**, in mm. Its header (`header.axes`) only says where the numbers
came from. The rules, cases and schema are shared by all apps that exchange UXML: `src/vendors/uxml-axes/`
(read-only). This page says how Simplified Analysis follows them.

## Reading (`src/core/geometry/adapters/uxmlAxes.js`)

- A wrong block is refused by name. So is a file made from an InputXML without a block: it may be Y up.
- Any other file without a block is read as Z up, with the note `AXES_NOT_STATED`.
- A project with another up-axis gets the model turned on import. Before this contract a Z-up file opened in a
  Y-up project lay on its side unless the user declared the source axis. Declaring another axis than Z for a
  UXML is now refused.

## Supports

- The support record's own rows (`supports[].restraint`) are read first. `ENGINEERING-RESTRAINTS`, the drawing
  editor's private record, is used when there are none; a difference between the two is said in a note.
- A guide or line stop takes its direction from the one certain host. Without one, the pipes at the support must
  all run the same way; at a corner the direction is then unknown, not guessed.
- Rests are vertical on every pipe. Direction numbers on a guide are ignored.
- A row outside the contract is kept in the file and shown as "not understood".

Where 3D Calc's supports hold something else than the
row says, the import notes name them:

| Row in the file | 3D Calc | Note |
| --- | --- | --- |
| GUIDE without REST | Guide: lateral only, no weight (owner, 2026-12-19) | Named; tick Rest in the Sketcher to add the weight |
| GUIDE without REST, with a part at that point that may carry weight (a separate rest, a hanger, a hold at an angle) | Guide: lateral and weight | Named with that part |
| REST, two-way | Rest that can lift | Named |
| LINESTOP on a pipe at an angle | Holds the nearest global axis | Named |
| RESTRAINT, two-way X or Y | Holds that axis, with or without the rest of the support | Named when it is all the support does, or has a gap |
| RESTRAINT, one-way or at an angle; HANGER | Free point, or only the rest of the support | Named; alone, results stay a preview until it is assigned |

## Writing

- **Export UXML** keeps the block that came with the file. A file without one gets
  `UXML without axes`, `+Z`, so the assumption stays visible. Nothing else in the file changes.
- The export audit lists `contractProblems`: rows in the file that do not follow the contract.
- **ACCDB to UXML** writes the up-axis the database states, and its supports in the contract's words
  (`docs/ACCDB_TO_UXML.md`). The older BM4_L / BM3 benchmark converter writes the block too, but keeps its GUI
  and LIM rows on a global axis in `ENGINEERING-RESTRAINTS`.

## Not in this app

CII, InputXML and PSI116 XML are neither read nor written here, so the module's functions for them are unused.
