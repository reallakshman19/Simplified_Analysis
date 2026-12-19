# Support and component symbols (GraphicMappingProtocol.v1)

The Sketcher and 3D Calc draw supports, valves, flanges, reducers and tees by one protocol, from the
kit in `src/vendors/graphic-mapping/` (read-only). The symbols are display only: no solver reads them.

## Supports

`src/core/graphics/supportRecords.js` turns what a support **holds** into protocol records. Both tabs
use it with the same held directions as the solvers (`supportPresets.js`), so the picture is the model.

| Held | Symbol |
| --- | --- |
| Rest | One arrow up, tip on the bottom of the pipe |
| Guide | Rest arrow, plus a pair of side arrows. Load cases treat a guide's vertical as a one-way contact, and the Sketcher calls the same support "Rest + Guide". On a riser: four side arrows |
| Pipe direction held (line stop) | Two arrows along the pipe, beside it so they do not hide in it |
| Held both up and down | Hold-down: an arrow from above and one from below |
| Anchor, all six directions | Arrows from every side |
| Anchor free to turn | Hold-down, guide and line stop, plus a ring for each rotation still held |
| Spring, spring hanger | Coil under or over the pipe; beside it on a riser. Without a rate the tag says "rate not set" |
| One sideways direction on a riser, or a pipe that runs skew to the axes | A pair of arrows on the global axis that is held |

- **Gap:** the clearance under the pipe, so it moves the rest arrow only.
- **Size:** follows the largest pipe at the support. 3D Calc's Symbols ×0.5 to ×4 scales the arrows; their tips stay on the pipe wall.
- **No pipe OD:** 3D Calc draws no symbol and the tag says so. The Sketcher sizes it to the pipe as drawn.
- **Off switch:** Sketcher, Annotations › Supports.
- **Clicking:** the click area round a support node is 0.85 of the pipe OD, wider than the drawn ball, so a pipe running towards the viewer does not cover it.

## Components

`src/core/graphics/componentSymbol.js`. A size comes from the model, else its catalogue row, else a
proportion of the pipe OD; `dimensionsAudit` on each symbol says which.

- The valve name picks the operator: handwheel, lever, actuator, or a check valve's flow arrow. The stem points up.
- A flange's face is on the end that meets no pipe. With pipe at both ends it is drawn as a pair.
- Parts with exact bodies keep them in the Sketcher: measured profiles, weld-neck rows, blinds and catalogue envelopes.

## Where this differs from the kit

| Kit | Here | Why |
| --- | --- | --- |
| Elbow as a quadratic curve | The existing true arc | The curve is not a circle, and 3D Calc's arc is the solver's |
| A skew pipe's guide is drawn square to the pipe | Drawn on the global axis that is held | The solver holds the global axis |
| 3D Calc part colours by protocol role | The legend's component colours | Stress and movement colouring paint the same parts |
| No symbol for a held rotation | A ring about the axis | A partly released anchor must not look fixed |

Not covered: olets (the models carry no olet body), and 3D Calc models above 1,000 nodes and pieces, which
keep the light batched shapes for components. Supports use the protocol at any size.
