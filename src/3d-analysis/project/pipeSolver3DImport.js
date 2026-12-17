/**
 * Old Pipe Solver › 3D Solver projects into 3D Calc (split from calc3DProject.js in step S9a of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md). parseCalc3DProject calls this for a `3d` project.
 */
import pipeProps from '../../calc-extended/db/pipe_properties.json' with { type: 'json' };

const FT_TO_MM = 304.8;
const AXES = ['x', 'y', 'z'];
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * The 3D Solver's vessel flange (class, design pressure, F_M, gasket, moment arm) as a 3D Calc
 * nozzle flange (S9a), or null. Its Koves screen used the vendor nozzle loads when all three were
 * given, else the piping loads as shear x moment arm: the same load source here. The vendor
 * nozzle loads are the nozzle's typed loads (S9b), which the flange takes as the nozzle check loads.
 */
/** The 3D Solver's vendor nozzle loads (all three, as it required) as typed nozzle loads, or null. */
export function typedFrom3DSolver(vendor = {}) {
  return [vendor.F_r, vendor.M_l, vendor.M_c].every(finite) ? { F_r: vendor.F_r, M_L: vendor.M_l, M_C: vendor.M_c } : null;
}

export function flangeFrom3DSolver(vessel = {}, vendor = {}) {
  if (!finite(vessel.flangeClass) && !finite(vessel.designPress)) return null;
  const typed = typedFrom3DSolver(vendor);
  return {
    ...(finite(vessel.flangeClass) ? { ratingClass: vessel.flangeClass } : {}),
    ...(finite(vessel.designPress) ? { designPress_psi: vessel.designPress } : {}),
    ...(finite(vessel.F_M) && vessel.F_M > 0 ? { F_M: vessel.F_M } : {}),
    ...(vessel.gasketType ? { gasket: vessel.gasketType } : {}),
    loads: typed ? 'METHOD' : 'ARM',
    ...(finite(vessel.momentArm) ? { momentArm_in: vessel.momentArm } : {}),
  };
}

const METHOD_FROM_METHODOLOGY = { GUIDED_CANTILEVER: 'LUMPED_GUIDED_CANTILEVER', FLUOR: 'LUMPED_GUIDED_CANTILEVER', '2D_BUNDLE': 'LUMPED_2D_BUNDLE' };
// 3D Solver material → the 3D Calc material table name (E and α) and its density, kg/m³.
const MATERIAL_FROM_LUMPED = {
  'Carbon Steel': { name: 'Carbon steels, C ≤ 0.3%', density: 7850 },
  'Austenitic Stainless Steel 18 Cr 8 Ni': { name: 'Austenitic steels (TP304, 310, 316, 321, 347)', density: 8000 },
};

/**
 * Convert the former Pipe Solver 3D Solver inputs (`extended` of a `3d` project, or a 3D Solver
 * fixture) to a 3D Calc model in Sketcher form plus node extras, parameters and settings.
 * Positions are ft in the 3D Solver and mm in 3D Calc.
 */
export function pipeSolver3DToCalc3D(extended, methodology = 'GUIDED_CANTILEVER') {
  const { nodes = [], segments = [], anchors = {}, inputs = {}, vessel = {}, boundaryMovement = {}, constraints = {} } = extended || {};
  if (!nodes.length || !segments.length) throw new Error('The 3D Solver project has no route to convert.');
  const anchorIds = [anchors.anchor1, anchors.anchor2].filter(Boolean);
  const degree = {};
  segments.forEach((s) => { degree[s.startNodeId] = (degree[s.startNodeId] || 0) + 1; degree[s.endNodeId] = (degree[s.endNodeId] || 0) + 1; });
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const sketchNodes = Object.fromEntries(nodes.map((n) => [n.id, {
    pos: [n.x * FT_TO_MM, n.y * FT_TO_MM, n.z * FT_TO_MM],
    type: anchorIds.includes(n.id) ? 'anchor' : degree[n.id] === 2 ? 'elbow' : 'free',
  }]));
  const row = pipeProps.find((r) => r.nominal_size === Number(inputs.pipeSize) && String(r.schedule) === String(inputs.schedule));
  const pipe = row
    ? { od_mm: row.OD * 25.4, wall_mm: row.t * 25.4, nps: String(inputs.pipeSize), schedule: String(inputs.schedule) }
    : { nps: String(inputs.pipeSize ?? ''), schedule: String(inputs.schedule ?? '') };
  const known = MATERIAL_FROM_LUMPED[inputs.material];
  const material = known?.name || inputs.material || 'Carbon steels, C ≤ 0.3%';
  const sketchSegments = segments.map((s) => ({
    id: s.id, startNode: s.startNodeId, endNode: s.endNodeId,
    properties: { pipe: { ...pipe }, material, ...(known ? { materialDensity_kg_m3: known.density } : {}) },
  }));

  // Boundary movement: the 3D Solver took delta = |net|·e + b per axis. In 3D Calc delta is
  // |net·e + m1 − m2|, so anchor 2 moves −sign(net)·b and anchor 1 stays.
  const nodeExtras = {};
  const [a1, a2] = [byId[anchors.anchor1], byId[anchors.anchor2]];
  if (a1 && a2 && AXES.some((k) => finite(boundaryMovement[k]) && boundaryMovement[k] !== 0)) {
    const net = { x: a2.x - a1.x, y: a2.y - a1.y, z: a2.z - a1.z };
    nodeExtras[a2.id] = { imposedMovement_in: Object.fromEntries(AXES.map((k) => [k, -(net[k] < 0 ? -1 : 1) * (finite(boundaryMovement[k]) ? boundaryMovement[k] : 0)])) };
  }
  // Vessel nozzle at anchor 1 (the 3D Solver's radial axis was X). Its vendor nozzle loads were
  // loads at the nozzle (owner, S9a): the nozzle's typed loads for MIST and the flange (S9b), not limits.
  const notes = [];
  const vendor = vessel.vendorNozzleLoads || {};
  const flange = flangeFrom3DSolver(vessel, vendor);
  const typedLoads = typedFrom3DSolver(vendor);
  if (a1 && ((finite(vessel.vesselOD) && finite(vessel.vesselThk)) || flange || typedLoads)) {
    nodeExtras[a1.id] = {
      ...(nodeExtras[a1.id] || {}),
      nozzle: {
        ...(finite(vessel.vesselOD) ? { vesselOD_in: vessel.vesselOD } : {}), ...(finite(vessel.vesselThk) ? { vesselThk_in: vessel.vesselThk } : {}),
        ...(finite(vessel.nozzleRad) ? { nozzleOD_in: 2 * vessel.nozzleRad } : {}),
        radialAxis: 'X', vesselAxis: 'Z', allowables: {},
        ...(typedLoads ? { loadsFrom: 'TYPED', typedLoads } : {}),
        ...(flange ? { flange } : {}),
      },
    };
    notes.push(`Vessel data moved to a nozzle at anchor ${a1.id}. No vendor allowables were given; type them in the nozzle panel.`);
    if (typedLoads) notes.push('Its vendor nozzle loads are the typed loads at that nozzle, for MIST and the flange, as the 3D Solver used them.');
    if (flange) notes.push(`Flange data moved to that nozzle's flange screen, on ${flange.loads === 'METHOD' ? 'the typed nozzle loads' : 'shear x moment arm'}, as the 3D Solver used.`);
  }

  const installTemp_F = finite(inputs.tInstall) ? inputs.tInstall : 70;
  const designTemp_F = finite(inputs.tOperate) ? inputs.tOperate : null;
  const params = {
    installTemp_F,
    ...(designTemp_F !== null ? { designTemp_F, deltaT_F: Math.max(0, designTemp_F - installTemp_F) } : {}),
    ...(finite(constraints.maxStress) ? { Sa_psi: constraints.maxStress } : {}),
    corrosionAllowance_in: finite(inputs.corrosionAllowance) ? inputs.corrosionAllowance : 0,
    millTolerance_pct: finite(inputs.millTolerance) ? inputs.millTolerance : 0,
  };
  const settings = {
    calcMethod: METHOD_FROM_METHODOLOGY[methodology] || 'LUMPED_GUIDED_CANTILEVER',
    supportLoadMethod: 'THREE_MOMENT',
    // The 3D Solver reported 3EI forces; keep them so the numbers match the old project.
    forceConvention: '3EI',
    // S9a: nozzle loads from the lumped route, as the 3D Solver took them (not the PCD frame default).
    nozzleLoadBasis: 'METHOD',
    ignoreShortDrops: true,
    ...(finite(inputs.frictionFactor) ? { frictionFactor: inputs.frictionFactor } : {}),
  };
  notes.push('Opened on the lumped-route method with the 3EI force convention, and nozzle loads from that route, as the 3D Solver calculated it.');
  notes.push('The 3D Solver had no fluid density: enter it for the support loads. Until then the model has a warning and the result shows Not qualified.');
  return { kind: 'legacy-3d', sketch: { nodes: sketchNodes, segments: sketchSegments }, nodeExtras, params, settings, notes };
}
