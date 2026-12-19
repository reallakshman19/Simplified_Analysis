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

How 3D Calc solves a support is unchanged by this contract. Where its supports hold something else than the
row says, the import notes name them:

| Row in the file | 3D Calc | Note |
| --- | --- | --- |
| GUIDE without REST | Guide: lateral **and** weight | Named; untick Rest in the Sketcher to release the weight |
| REST, two-way | Rest that can lift | Named |
| LINESTOP on a pipe at an angle | Holds the nearest global axis | Named |
| RESTRAINT (X, Y, one-way, skewed), HANGER | Free point | Named; results stay a preview until it is assigned |

## Writing

- **Export UXML** keeps the block that came with the file. A file without one gets
  `UXML without axes`, `+Z`, so the assumption stays visible. Nothing else in the file changes.
- The export audit lists `contractProblems`: rows in the file that do not follow the contract.
- The local ACCDB converter writes the block with `+Y`, CAESAR's own up-axis. Its GUI and LIM rows still name a
  global axis taken from the database; they are in `ENGINEERING-RESTRAINTS`, not in `supports[]`.

## Not in this app

CII, InputXML and PSI116 XML are neither read nor written here, so the module's functions for them are unused.
