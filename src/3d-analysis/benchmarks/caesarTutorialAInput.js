const IN = 25.4;
const PSI = 0.006894757293168361;
const LBF = 4.4482216152605;
const LB = 0.45359237;
const LB_IN3_TO_KG_M3 = LB / (IN / 1000) ** 3;
export const TUTORIAL_A_DENSITIES = { steel: 0.283 * LB_IN3_TO_KG_M3, fluid: 0.02889 * LB_IN3_TO_KG_M3,
  insulation: 0.00666 * LB_IN3_TO_KG_M3 };

export const TUTORIAL_A_UNITS = { IN, PSI, LBF };
export const MOUNT_RATE = 260 * LBF / IN;
export const MOUNT_PRELOAD = 1404 * LBF;

const geometryPoints = [
  ['5', 0, 0, 0], ['10', 0, 24, 0], ['15', 0, 31, 0],
  ['20', 0, 58.75, 0], ['25', 0, 65.75, 0],
  ['28', 0, 175.75, 0], ['30', -12, 187.75, 0],
  ['33', -132, 187.75, 0], ['35', -144, 187.75, 12],
  ['40', -144, 187.75, 216],
  ['603', -15, 24, 0], ['605', -24, 33, 0],
  // The short attachment at the first bypass bend preserves the fixed tee-to-tee rise.
  ['610', -24, 33.45, 0], ['615', -24, 51.2, 0],
  ['618', -24, 56.75, 0], ['620', -15, 65.75, 0],
];

const dimensionsIn = { 8: [8.625, 0.322], 6: [6.625, 0.280] };
const positions = Object.fromEntries(geometryPoints.map(([id, ...xyz]) => [id, xyz]));
const fixed = { x: true, y: true, z: true, rx: true, ry: true, rz: true };

export function tutorialMember(startNodeId, endNodeId, size, { valveLbf, bend, points = positions } = {}) {
  const id = startNodeId + '-' + endNodeId;
  const [od, wall] = dimensionsIn[size];
  const radius = 1.5 * size;
  const delta = points[startNodeId].map((value, axis) => points[endNodeId][axis] - value);
  const length = bend ? Math.PI * radius / 2 : Math.hypot(...delta);
  const bore = od - 2 * wall;
  const fluid = Math.PI / 4 * bore ** 2 * length * 0.02889;
  const insulation = Math.PI / 4 * ((od + 6) ** 2 - od ** 2) * length * 0.00666;
  const steel = Math.PI / 4 * (od ** 2 - bore ** 2) * length * 0.283;
  // CAESAR's rigid valve database uses finite stiffness equivalent to 10 nominal walls.
  const meta = {
    pipe: { od_mm: od * IN, wall_mm: wall * IN * (valveLbf ? 10 : 1) },
    massKg: LB * (fluid + (valveLbf ? valveLbf + 1.75 * insulation : steel + insulation)),
    fluidDensityKgM3: 0,
    insulationMm: 0,
  };
  if (valveLbf) meta.valveMassKg = valveLbf * LB;
  if (bend) {
    const [center, normal] = bend;
    const h = wall * radius / ((od - wall) / 2) ** 2;
    const flangeFactor = size === 6 ? h ** (1 / 6) : 1;
    const flexibility = 1.65 / h * flangeFactor;
    meta.arc = { centerMm: center.map(x => x * IN), normal, sweepRad: Math.PI / 2 };
    meta.bendFactors = {
      flexibilityInPlane: flexibility,
      flexibilityOutOfPlane: flexibility,
      sifInPlane: 0.9 / h ** (2 / 3) * flangeFactor,
      sifOutOfPlane: 0.75 / h ** (2 / 3) * flangeFactor,
      source: 'Tutorial A long-radius elbows with Appendix D factors',
    };
  }
  return { id, type: bend ? 'ELBOW' : 'PIPE', startNodeId, endNodeId, meta };
}

export function buildCaesarTutorialAInput() {
  const member = tutorialMember;
  const nodes = geometryPoints.map(([id, x, y, z]) => ({
    id, x: x * IN, y: y * IN, z: z * IN,
    meta: { sketcherSupport: { restraint: id === '5' || id === '40' ? fixed : {} } },
  }));
  const segments = [
    member('5', '10', 8), member('10', '15', 8),
    member('15', '20', 8, { valveLbf: 470 }), member('20', '25', 8),
    member('25', '28', 8), member('28', '30', 8, { bend: [[-12, 175.75, 0], [0, 0, 1]] }),
    member('30', '33', 8), member('33', '35', 8, { bend: [[-132, 187.75, 12], [0, 1, 0]] }),
    member('35', '40', 8), member('10', '603', 6),
    member('603', '605', 6, { bend: [[-15, 33, 0], [0, 0, -1]] }), member('605', '610', 6),
    member('610', '615', 6, { valveLbf: 225 }), member('615', '618', 6),
    member('618', '620', 6, { bend: [[-15, 56.75, 0], [0, 0, -1]] }), member('620', '25', 6),
  ];
  const baseSettings = {
    accelerationMmS2: [0, -9806.65, 0],
    modulusMPa: 29.5e6 * PSI,
    poisson: 0.292,
    thermalStrain: 0.003832,
    thermalEnabled: true,
    pressure: { internalMPa: 30 * PSI, axialBasis: 'MEMBRANE_ONLY' },
    nodeOverrides: {
      '5': { movement: { y: 0.077 * IN, z: 0.046 * IN } },
      '28': { springs: { y: MOUNT_RATE }, loads: { y: MOUNT_PRELOAD } },
      '35': { contact: { axis: 'y', sign: 1, gapMm: 0, frictionCoefficient: 0 } },
      '40': { movement: { y: 0.28 * IN, z: -0.1 * IN } },
    },
  };
  const cases = [{ id: 'SUS', kind: 'SUSTAINED' }, { id: 'OPE', kind: 'OPERATING' }];
  return { geometry: { unit: 'mm', nodes, segments }, baseSettings, cases };
}
