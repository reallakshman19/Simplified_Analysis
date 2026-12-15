# UXML component stiffness in 3D Calc

The Simplified Analysis extension `ENGINEERING-STIFFNESS` is a JSON string in a UXML component's raw attributes. A declaration must identify one unsplit FLANGE or VALVE and include:

```json
{"version":1,"basis":"EQUIVALENT_CIRCULAR_SECTION","od_mm":439.927988,"wall_mm":92.71,"source":"Source document, revision, member and method","physical":{"od_mm":273.049988,"wall_mm":9.271,"length_mm":104.775002}}
```

The equivalent section drives EA, EI and GJ with each PCD load case's material properties. The physical OD, wall, geometry, dry mass, fluid density, insulation and thermal coefficients are not replaced. Local component code stress is not assessed from the equivalent section. This extension neither imports CAESAR input XML nor guesses declarations by component name, type or weight.

**3D Calc → Params → Load cases → Component stiffness** shows the file's section and provenance. Choices are **Use imported section**, **Project override** (two positive dimensions with OD > 2 × wall), and **Ordinary pipe stiffness**. Choices do not edit the UXML source and persist in the Calc project, keyed to the original declaration. A changed physical body cannot reuse mismatched stiffness silently. The choices only affect Load cases (PCD) when imported member temperatures and pressures are enabled.
