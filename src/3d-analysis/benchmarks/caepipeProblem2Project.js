import { DEFAULT_FLANGE_CHECK } from '../model/flangeCheck.js';
import { DEFAULT_LOAD_CASES, temperatureParams } from '../model/loadCases.js';
import { BEAM_ELEMENT_FEA_SETTINGS } from '../model/solverWorkflow.js';
import { buildCalc3DProject } from '../project/calc3DProject.js';

const IN = 25.4;
const PSI_TO_MPA = 0.006894757293168;
const NM_PER_DEG_TO_NMM_PER_RAD = 1000 * 180 / Math.PI;
const sections = { 6: [168.27, 7.112], 8: [219.07, 8.1788], 10: [273.05, 9.271] };
const material = 'A312 TP316';
const referenceModulusMPa = 195122;
const poisson = 0.3;
const teeRigidDirectionMultiplier = 1000;
const branchOutOfPlaneFactor = 2.44;
const install = { value: 21.11, unit: 'C' };
const operating = { value: 185, unit: 'C' };
const inletAlpha = (16.56 + (185 - 148.9) * (17.10 - 16.56) / (204.4 - 148.9)) * 1e-6;
const hotBranch = {
  temperature_C: 260, meanExpansion_per_C: 17.46e-6, pressure_barg: 32,
  designTemperature_C: 300, designPressure_barg: 48,
};
const header = { designTemperature_C: 230, designPressure_barg: 15 };
const sub = (a, b) => a.map((value, axis) => value - b[axis]);
const add = (a, b) => a.map((value, axis) => value + b[axis]);
const scale = (v, k) => v.map(value => value * k);
const norm = v => Math.hypot(...v);
const unit = v => scale(v, 1 / norm(v));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Layout and analysis report from the June 2021 CAEPIPE 10.40 Problem 2 PDF.
// Elbow A and B nodes are the reported tangent stations.
const intersections = {
  '5': [0, 0, 0], '10': [200, 0, 0], '15': [8280, 0, 0], '20': [8280, 6550, 0],
  '25': [8280, 6550, 4240], '30': [8280, 6550, 4862.3], '35': [8280, 6550, 5162.3],
  '40': [8280, 6550, 5462.3], '45': [8280, 6550, 5992.3], '50': [8280, 6550, 8092.3],
  '100': [6880, 6550, 5162.3], '105': [6476.77, 6550, 5162.3], '110': [6221.77, 6550, 5162.3],
  '115': [6221.77, 9500, 5162.3], '120': [1931.77, 9500, 5162.3], '125': [1021.77, 5840, 5162.3],
};

function bendAt(points, before, corner, after, nps) {
  const centerline = intersections[corner];
  const incoming = unit(sub(centerline, intersections[before]));
  const outgoing = unit(sub(intersections[after], centerline));
  const normal = unit(cross(incoming, outgoing));
  const sweepRad = Math.acos(Math.min(1, Math.max(-1, incoming.reduce((sum, value, axis) => sum + value * outgoing[axis], 0))));
  const radius = 1.5 * nps * IN;
  const setback = radius * Math.tan(sweepRad / 2);
  const start = corner + 'A', end = corner + 'B';
  points[start] = sub(centerline, scale(incoming, setback));
  points[end] = add(centerline, scale(outgoing, setback));
  delete points[corner];
  const centerMm = add(points[start], scale(cross(normal, incoming), radius));
  const [k, inPlane, outOfPlane] = nps === 10 ? [8.13, 2.61, 2.17] : [6.59, 2.27, 1.89];
  return { arc: { centerMm, normal, sweepRad }, length_mm: radius * sweepRad,
    bendFactors: { flexibilityInPlane: k, flexibilityOutOfPlane: k, sifInPlane: inPlane, sifOutOfPlane: outOfPlane,
      source: 'CAEPIPE 10.40 Problem 2 B31J report, pressure correction off' } };
}

// The printed rotations hold the tee run and the branch's in-plane and torsional
// directions nearly rigid. Represent those directions with finite beam stiffness.
// The branch axis is −X and the tee lies in XZ. Its reported FFo acts about local z,
// which is global Z on this member. Match B31J Table 1-2's moment/rotation stiffness
// K = EI/(k*d) with an equivalent beam EIz = K*L, using the mean branch diameter.
function teeLegStiffness([od, wall], lengthMm, flexOutOfPlane) {
  const inertia = Math.PI / 64 * (od ** 4 - (od - 2 * wall) ** 4);
  const ei = referenceModulusMPa * inertia;
  const gj = ei / (1 + poisson);
  const outOfPlaneMultiplier = flexOutOfPlane == null
    ? teeRigidDirectionMultiplier : lengthMm / (flexOutOfPlane * (od - wall));
  return {
    EIy_Nmm2: ei * teeRigidDirectionMultiplier,
    EIz_Nmm2: ei * outOfPlaneMultiplier,
    GJ_Nmm2: gj * teeRigidDirectionMultiplier,
  };
}

export function buildCaepipeProblem2Project() {
  const points = { ...intersections };
  const bends = {
    '15': bendAt(points, '10', '15', '20', 10), '20': bendAt(points, '15', '20', '25', 10),
    '110': bendAt(points, '105', '110', '115', 6), '115': bendAt(points, '110', '115', '120', 6),
    '120': bendAt(points, '115', '120', '125', 6),
  };
  const nodes = Object.fromEntries(Object.entries(points).map(([id, pos]) => [id, { type: 'free', pos }]));
  Object.assign(nodes['5'], { type: 'anchor', supportTag: 'VESSEL-5', anchorSpringRates: {
    x: 40981, ry: 27373.07 * NM_PER_DEG_TO_NMM_PER_RAD, rz: 4352.04 * NM_PER_DEG_TO_NMM_PER_RAD,
  } });
  Object.assign(nodes['50'], { type: 'anchor', supportTag: 'PUMP-50' });
  Object.assign(nodes['125'], { type: 'anchor' });
  nodes['35'].type = 'tee';
  for (const [id, spring_N_per_mm, spring_preload_N] of [['20B', 105, 13547], ['115B', 45.533, 6125]]) {
    Object.assign(nodes[id], { type: 'spring', supportTag: `SH-${id}`, springMount: 'hanger', spring_N_per_mm, spring_preload_N });
  }

  function segment(startNode, endNode, size, options = {}) {
    const { type = 'PIPE', valveMass, outlet, pointFlange, bend, load = header, teeLeg } = options;
    const [od_mm, wall_mm] = sections[size];
    const length_mm = bend?.length_mm ?? norm(sub(nodes[endNode].pos, nodes[startNode].pos));
    return {
      id: pointFlange ? `FL-${startNode}` : `${startNode}-${endNode}`,
      startNode, endNode, type, compType: type, material, length_mm, length_in: length_mm / IN, od_in: od_mm / IN, wt_in: wall_mm / IN,
      pipe: { od_mm, wall_mm, material, nps: String(size), schedule: 'STD', materialDensity_kg_m3: 8027 },
      contents: { fluidDensity_kg_m3: pointFlange ? 0 : 100 },
      insulation: { thickness_mm: pointFlange ? 0 : 65, density_kg_m3: 176.2 * (valveMass ? 1.75 : 1) },
      component: { componentWeight_kg: valveMass ?? pointFlange ?? 0, weightIncludesBody: Boolean(valveMass ?? pointFlange) },
      operating: load,
      ...(valveMass ? { sectionWallFactor: 3, sectionWallBasis: 'FIXED_BORE' } : {}),
      ...(outlet ? { reducerOutlet: { od_mm: outlet[0], wall_mm: outlet[1] } } : {}),
      ...(teeLeg ? { componentStiffness: teeLegStiffness(sections[size], length_mm, teeLeg.outOfPlaneFactor) } : {}),
      ...(pointFlange ? { axis: ['25', '30'].includes(startNode) ? 'Z' : 'X' } : {}),
      ...bend,
    };
  }

  const segments = [
    segment('5', '10', 10), segment('10', '15A', 10), segment('15A', '15B', 10, { type: 'ELBOW', bend: bends['15'] }),
    segment('15B', '20A', 10), segment('20A', '20B', 10, { type: 'ELBOW', bend: bends['20'] }), segment('20B', '25', 10),
    segment('25', '30', 10, { type: 'VALVE', valveMass: 459.23 }),
    segment('30', '35', 10, { teeLeg: {} }), segment('35', '40', 10, { teeLeg: {} }),
    segment('40', '45', 10, { type: 'REDUCER', outlet: sections[8] }), segment('45', '50', 8),
    segment('35', '100', 6, { teeLeg: { outOfPlaneFactor: branchOutOfPlaneFactor } }),
    segment('100', '105', 6, { type: 'VALVE', valveMass: 151.56 }),
    segment('105', '110A', 6, { load: hotBranch }), segment('110A', '110B', 6, { type: 'ELBOW', bend: bends['110'], load: hotBranch }),
    segment('110B', '115A', 6, { load: hotBranch }), segment('115A', '115B', 6, { type: 'ELBOW', bend: bends['115'], load: hotBranch }),
    segment('115B', '120A', 6, { load: hotBranch }), segment('120A', '120B', 6, { type: 'ELBOW', bend: bends['120'], load: hotBranch }),
    segment('120B', '125', 6, { load: hotBranch }),
  ];
  const flangeProperties = {};
  for (const [node, size, kg] of [['10', 10, 69.799], ['25', 10, 69.977], ['30', 10, 69.799], ['100', 6, 23.596], ['105', 6, 23.596]]) {
    const other = `FL-${node}`;
    nodes[other] = { type: 'free', pos: [...points[node]] };
    const data = segment(node, other, size, { type: 'FLANGE', pointFlange: kg, load: node === '105' ? hotBranch : header });
    segments.push(data);
    flangeProperties[data.id] = { G_mm: size === 10 ? 297 : 192.02, rating_psi: 4 / PSI_TO_MPA };
  }

  return buildCalc3DProject({
    nodes, segments, ...BEAM_ELEMENT_FEA_SETTINGS, includeSIF: true, verticalAxis: 'Y',
    loadCases: { ...DEFAULT_LOAD_CASES, install, operating, poisson, pressure: { value: 10, unit: 'barg', axialBasis: 'MEMBRANE_ONLY' } },
    params: { ...temperatureParams(install, operating), E_psi: referenceModulusMPa / PSI_TO_MPA, alpha_in_in_F: inletAlpha * 5 / 9, corrosionAllowance_in: 0 },
    flangeCheck: { ...DEFAULT_FLANGE_CHECK, perFlange: flangeProperties },
    equipmentConfig: { connections: [{ id: 'Pump suction', nodeId: '50', kind: 'pump',
      combinations: ['OPE', 'SUS'].map(id => ({ id, terms: [{ frameCase: id, factor: 1 }] })) }] },
  });
}
