# Trainee walk-through and short plan (2026-12-05)

Branch `ui/workstation-redesign` at 4021bed. No code changed. Dev server run locally.

Goal from the owner: Simplified is for a **trainee or designer**: flexible, driven by
what they type in the UI, and it works **from scratch** or **from an import**.
(LOADCALC is the engineer's tool, as automated as possible.)

## What I did, as a trainee would

| Step | What happened | Good / problem |
|---|---|---|
| Home › Mock › Generate 3D | 5-node model drawn ("5-Leg" sample has 4 pipe legs) | Works |
| Send to GC 3D | 3D Calc opens with **errors first**: the sample has no pipe size | Problem: first sight is red |
| Enter size for S1 | OD and wall typed in inches; I and Z right by hand (28.14 in⁴, 8.50 in³ for 6.625 × 0.28) | Problem: one segment at a time, no "size + schedule" pick, no "apply to all" |
| Material CS-A106-B set | Still "material density missing" | Problem: a known material should fill 7850 kg/m³ as a visible default |
| Status line | `NOT_QUALIFIED` and `PASSED_WITH_WARNINGS` shown together, plus codes like `GC3D_PIPE_SECTION_MISSING`, `SL-E-SIMPLE-END-SUPPORT-WEIGHT-SHARE` | Problem: codes, not words |
| Sample button (top right) | 15 benchmark models; BM-07 loads into Sketcher | Good. But the panel shows a 252-row table of `node.N0.reaction.5` with 16 digits, and a raw **JSON** settings box (rules.md says no raw JSON in the UI) |
| Sketcher, from scratch | Draw Pipe works by mouse clicks | Problem: no typed lengths ("3 m east"); "Place Anchor" button sets the tool to "ADD NODE" (words disagree) |
| Pipe Solver › 2D Solver | Shape L/Z/U, legs, material, NPS, schedule, temperatures, one button | **Best trainee screen.** Result clear: PASS, stress ratio 0.442 |

## Numbers checked by hand (2D Solver, L-shape 25 ft × 16.5 ft, 8" Sch 40 CS, 70→300 °F)

- Expansion: 1.82 in/100 ft × 25 ft = 0.455 in ✔, × 16.5 ft = 0.300 in ✔
- Stress: S = 3·E·D·δ / (144·L²) with E = 28.3e6 psi → 8,499 psi ✔
- **Force: app shows 361 lbf. A guided cantilever (12EIδ/L³) gives 1,443 lbf, 4× more.**
  The trace says `F = 3EIδ/(1728L³)`: that is the free-end cantilever, while the stress
  uses the guided form. The repo's own benchmark `2D-GC-001` uses 12EI. Owner to say
  which is meant (it may be the company method on purpose). Not changed.

## Short plan (one small PR each, owner says yes first)

1. **Start screen for a trainee**: two big choices, "Start from scratch" (opens 2D Solver
   or Sketcher) and "Import a PCF". Samples behind a third button.
2. **Size by NPS + schedule** in 3D Calc segment properties (the lookup already exists:
   `PIPE_DATA_LOOKUP`), with **Apply to all segments**. OD/wall still editable.
3. **Visible defaults**: material density, E and expansion filled from the material,
   shown greyed with "default, change if needed".
4. **Plain words for status and diagnostics**: one line per problem, grouped
   ("4 segments have no pipe size → Set size"), codes only in a hover/Debug.
5. **Typed lengths in Sketcher**: after a click, type a length and direction.
6. Hide the benchmark comparison table and the JSON settings box behind QA/Debug.
7. Owner question: guided-cantilever **force** formula (above).

## Not done / not checked

- Reports, Settings, QA, PCF tab, Pipe Rack not walked through. (The 3D Solver sub-tab was retired in S9b; it lives on in 3D Calc as the lumped-route methods, the nozzle MIST check and the nozzle flange screen.)
- Playwright (`check:e2e`) and `build` not run.
- Public-repo documents still open. Company name removed from method names (now Guided Cantilever).
