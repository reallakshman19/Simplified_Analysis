/**
 * Formula trace definitions used by solver, benchmark, and report layers.
 */
export const FORMULA_TRACE = {
  CANTILEVER_M_PL: {
    id: 'CANTILEVER_M_PL',
    expression: 'M = P * L',
    inputs: { P: 'force', L: 'length' },
    output: { M: 'moment' },
    limitations: []
  },
  CANTILEVER_STRESS_M_OVER_Z: {
    id: 'CANTILEVER_STRESS_M_OVER_Z',
    expression: 'σ = M / Z',
    inputs: { M: 'moment', Z: 'section modulus' },
    output: { σ: 'stress' },
    limitations: []
  },
  CANTILEVER_DELTA_PL3_3EI: {
    id: 'CANTILEVER_DELTA_PL3_3EI',
    expression: 'δ = (P * L³) / (3 * E * I)',
    inputs: { P: 'force', L: 'length', E: 'modulus', I: 'moment of inertia' },
    output: { δ: 'deflection' },
    limitations: []
  },
  SIMPLE_SPAN_UDL_M_WL2_8: {
    id: 'SIMPLE_SPAN_UDL_M_WL2_8',
    expression: 'M = (w * L²) / 8',
    inputs: { w: 'force/length', L: 'length' },
    output: { M: 'moment' },
    limitations: []
  },
  SIMPLE_SPAN_UDL_DELTA_5WL4_384EI: {
    id: 'SIMPLE_SPAN_UDL_DELTA_5WL4_384EI',
    expression: 'δ = (5 * w * L⁴) / (384 * E * I)',
    inputs: { w: 'force/length', L: 'length', E: 'modulus', I: 'moment of inertia' },
    output: { δ: 'deflection' },
    limitations: []
  },
  SIMPLE_SPAN_POINT_M_PAB_OVER_L: {
    id: 'SIMPLE_SPAN_POINT_M_PAB_OVER_L',
    expression: 'M = (P * a * b) / L',
    inputs: { P: 'force', a: 'length', b: 'length', L: 'length' },
    output: { M: 'moment' },
    limitations: []
  },
  GUIDED_CANTILEVER_F_12EID_OVER_L3: {
    id: 'GUIDED_CANTILEVER_F_12EID_OVER_L3',
    expression: 'F = (12 * E * I * δ) / L³',
    inputs: { E: 'modulus', I: 'moment of inertia', δ: 'deflection', L: 'length' },
    output: { F: 'force' },
    limitations: ['Fixed-guided/guided-cantilever screening coefficient.']
  },
  GUIDED_CANTILEVER_F_3EID_OVER_L3: {
    id: 'GUIDED_CANTILEVER_F_3EID_OVER_L3',
    expression: 'F = (3 * E * I * δ) / L³',
    inputs: { E: 'modulus', I: 'moment of inertia', δ: 'deflection', L: 'length' },
    output: { F: 'force' },
    limitations: ['Fixed-free equivalent screening coefficient; not interchangeable with 12EI method.']
  },
  GUIDED_CANTILEVER_M_FL_OVER_2: {
    id: 'GUIDED_CANTILEVER_M_FL_OVER_2',
    expression: 'M = (F * L) / 2',
    inputs: { F: 'force', L: 'length' },
    output: { M: 'moment' },
    limitations: []
  },
  PIPE_SECTION_I_HOLLOW_CIRCLE: {
    id: 'PIPE_SECTION_I_HOLLOW_CIRCLE',
    expression: 'I = (π/64) * (D⁴ - d⁴)',
    inputs: { D: 'outside diameter', d: 'inside diameter' },
    output: { I: 'moment of inertia' },
    limitations: []
  },
  PIPE_SECTION_Z_I_OVER_C: {
    id: 'PIPE_SECTION_Z_I_OVER_C',
    expression: 'Z = I / c',
    inputs: { I: 'moment of inertia', c: 'distance to extreme fibre' },
    output: { Z: 'section modulus' },
    limitations: []
  },
  THERMAL_EXPANSION_ALPHA_L_DT: {
    id: 'THERMAL_EXPANSION_ALPHA_L_DT',
    expression: 'δ = α * L * ΔT',
    inputs: { α: 'thermal expansion coefficient', L: 'length', ΔT: 'temperature change' },
    output: { δ: 'deflection' },
    limitations: []
  },
  PIPERACK_LOOP_REQUIRED_LEG: {
    id: 'PIPERACK_LOOP_REQUIRED_LEG',
    expression: 'L_req = sqrt(3 * E * OD * δ / (144 * S_allow))',
    inputs: { E: 'modulus', OD: 'outside diameter', δ: 'thermal expansion', S_allow: 'allowable stress' },
    output: { L_req: 'length' },
    limitations: ['Simplified rack loop screening formula.']
  },
  PIPERACK_LINE_SPACING_CLEARANCE: {
    id: 'PIPERACK_LINE_SPACING_CLEARANCE',
    expression: 'S = physical gap + flange allowance + thermal bowing + standard guide gap',
    inputs: { physicalGap: 'length', flangeAllowance: 'length', bowing: 'length', standardGap: 'length' },
    output: { S: 'length' },
    limitations: ['Screening rack spacing formula; project standard governs final spacing.']
  },
  KOVES_EQUIVALENT_LOAD: {
    id: 'KOVES_EQUIVALENT_LOAD',
    expression: 'P_eq = f(P, M)',
    inputs: { P: 'pressure or load', M: 'moment' },
    output: { P_eq: 'equivalent load' },
    limitations: ['Screening method; flange specialist check may be required.']
  },
  MIST_VENDOR_LOAD_SCREENING: {
    id: 'MIST_VENDOR_LOAD_SCREENING',
    expression: 'Compare nozzle loads against vendor allowable',
    inputs: { vendorLoads: 'load set', allowables: 'allowable set' },
    output: { interactionRatio: 'ratio' },
    limitations: ['Requires verified vendor loads and allowables.']
  },
  MATERIAL_PROPERTY_LOOKUP: {
    id: 'MATERIAL_PROPERTY_LOOKUP',
    expression: 'Select verified material property row for materialId and temperature range',
    inputs: { materialId: 'identifier', temperature_F: 'temperature' },
    output: { E_psi: 'stress', alpha_in_in_F: 'thermal expansion coefficient' },
    limitations: ['Lookup is only as valid as the source table revision.']
  },
  UI_MOCK_CATALOG_COMPLETENESS: {
    id: 'UI_MOCK_CATALOG_COMPLETENESS',
    expression: 'Count missing icon, fixture, methodId, and loadTarget fields in mock catalog',
    inputs: { mockCatalog: 'metadata list' },
    output: { missingCounts: 'integer checks' },
    limitations: ['Static metadata proof; browser rendering requires e2e testing.']
  },
  REPORT_STATUS_HEADLINE: {
    id: 'REPORT_STATUS_HEADLINE',
    expression: 'Report headline reflects worst engineering status',
    inputs: { status: 'result status', diagnostics: 'diagnostic list' },
    output: { headline: 'report status heading' },
    limitations: ['Text proof benchmark for report semantics.']
  },
  REPORT_JSON_STABLE_HASH: {
    id: 'REPORT_JSON_STABLE_HASH',
    expression: 'stableHash = hash(canonical_json(report without timestamp))',
    inputs: { report: 'object' },
    output: { stableHash: 'string' },
    limitations: ['Hash is deterministic only for canonicalized JSON payload.']
  },
  REPORT_MARKDOWN_CALC_SHEET: {
    id: 'REPORT_MARKDOWN_CALC_SHEET',
    expression: 'markdown = render(header + status + inputs + method + formulas + results + diagnostics)',
    inputs: { report: 'object' },
    output: { markdown: 'string' },
    limitations: ['Markdown output must be reviewed before issue.']
  },
  SIMPLIFIED_2D_Z_SERIES_SHARING: {
    id: 'SIMPLIFIED_2D_Z_SERIES_SHARING',
    expression: 'Sb_offset = 3·E·OD·delta_a / Lb²; delta_bi = delta_b·La_i³/(La1³+La2³); Sb_ai = 3·E·OD·delta_bi / La_i²',
    inputs: { E: 'psi', OD: 'in', delta_a: 'in', delta_b: 'in', La1: 'in', La2: 'in', Lb: 'in' },
    output: { S_max: 'psi' },
    limitations: ['Guided-cantilever Z-bend series flexural distribution across parallel legs.']
  },
  KELLOGG_LOOP_ELASTIC_CENTER: {
    id: 'KELLOGG_LOOP_ELASTIC_CENTER',
    expression: 'h = t·R / ((D-t)/2)²; k = max(1.65/h, 1); beta = max(0.9/h^(2/3), 1); Ix = AA + BB + CC - Z_bar²·L',
    inputs: { D: 'in', t: 'in', S: 'ft', G: 'ft', H: 'ft', W: 'ft', E: 'psi', e_100ft: 'in/100ft' },
    output: { Ix: 'ft³', max_stress: 'psi', Fx: 'lbf', Fz: 'lbf' },
    limitations: ['Assumes symmetrical/bounded 1.5D LR elbows and linear guide spans per Kellogg SPL2 loop algorithm.']
  },
  SIMPLIFIED_2D_OFFSET_PROJECTION: {
    id: 'SIMPLIFIED_2D_OFFSET_PROJECTION',
    expression: 'delta_n = |delta_u·dv - delta_v·du| / L_diag; Sb_diag = 3·E·OD·delta_n / L_diag²',
    inputs: { delta_u: 'in', delta_v: 'in', du: 'in', dv: 'in', L_diag: 'in', E: 'psi', OD: 'in' },
    output: { Sb_diag: 'psi' },
    limitations: ['Simplified screening projection onto inclined offset leg using signed thermal displacement vector.']
  },
  SIMPLIFIED_2D_MULTI_LEG_SHARING: {
    id: 'SIMPLIFIED_2D_MULTI_LEG_SHARING',
    expression: 'Sb_i = 3·E·OD·delta · L_i / sum(L_k³); S_node = sqrt(max(Sb_u)² + max(Sb_v)²)',
    inputs: { E: 'psi', OD: 'in', delta_u: 'in', delta_v: 'in', legLengths: 'in' },
    output: { Scalc: 'psi' },
    limitations: ['Screening-level planar cubic compliance sharing; complex multi-plane piping requires GC3D or detailed analysis.']
  },
  SIMPLIFIED_2D_REQUIRED_LEG: {
    id: 'SIMPLIFIED_2D_REQUIRED_LEG',
    expression: 'L_req = sqrt((3 * E * OD * δ) / S_allow)',
    inputs: { E: 'psi', OD: 'in', δ: 'in', S_allow: 'psi' },
    output: { L_req: 'in' },
    limitations: ['Required perpendicular absorbing leg length in inches for Simplified 2D guided cantilever screening.']
  },
  BRANCH_TOPOLOGY_CLASSIFICATION: {
    id: 'BRANCH_TOPOLOGY_CLASSIFICATION',
    expression: 'Validate branch junction connectivity and partition run vs branch legs',
    inputs: { nodes: 'graph nodes', segments: 'graph segments' },
    output: { branchDetails: 'classified tee/olet junctions' },
    limitations: ['Topology screening gate for branch-aware analysis.']
  },
  TEE_MAIN_BRANCH_VECTOR_COLINEARITY: {
    id: 'TEE_MAIN_BRANCH_VECTOR_COLINEARITY',
    expression: 'main = argmax_{i,j} |u_i · u_j| across 3 connected tee vectors',
    inputs: { vectors: 'normalized unit vectors at tee node' },
    output: { mainSegmentIds: 'header legs', branchSegmentId: 'branch leg' },
    limitations: ['Assumes straight-through header with one perpendicular or inclined branch leg.']
  },
  BRLEN_REQUIRED_GATE: {
    id: 'BRLEN_REQUIRED_GATE',
    expression: 'L_eff = L_branch - L_rigid where L_rigid = BRLEN_in ?? branchC2E_in',
    inputs: { L_branch_in: 'in', BRLEN_in: 'in' },
    output: { L_eff_in: 'in', hasBRLEN: 'boolean' },
    limitations: ['Missing BRLEN/C2E caps verdict at BRANCH_SCREENING_ONLY.']
  },
  UNREINFORCED_TEE_SIF_B31_3: {
    id: 'UNREINFORCED_TEE_SIF_B31_3',
    expression: 'h_tee = 4.4·t_eff_header / r2_header; i_i = i_o = max(0.9 / h_tee^(2/3), 1.0)',
    inputs: { t_eff_header_in: 'in', r2_header_in: 'in' },
    output: { h: 'dimensionless', i_i: 'SIF', i_o: 'SIF' },
    limitations: ['Per ASME B31.3 Appendix D unreinforced fabricated tee formula.']
  }
};

for (const trace of Object.values(FORMULA_TRACE)) {
  trace.inputUnits = trace.inputUnits || trace.inputs || {};
  trace.outputUnits = trace.outputUnits || trace.output || {};
  trace.limitations = trace.limitations || [];
}

export function getFormula(id) {
  return FORMULA_TRACE[id] || null;
}
