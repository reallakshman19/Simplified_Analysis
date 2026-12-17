import { DEFAULT_FLANGE_CHECK } from '../model/flangeCheck.js';
import { DEFAULT_LOAD_CASES, temperatureParams } from '../model/loadCases.js';
import { BEAM_ELEMENT_FEA_SETTINGS } from '../model/solverWorkflow.js';
import { buildCalc3DProject } from '../project/calc3DProject.js';
import { buildCaesarTutorialAInput, TUTORIAL_A_DENSITIES, TUTORIAL_A_UNITS } from './caesarTutorialAInput.js';

const { IN, PSI } = TUTORIAL_A_UNITS;

export function buildCaesarTutorialAProject() {
  return buildCaesarTutorialProject(buildCaesarTutorialAInput(), 'A');
}

export function buildCaesarTutorialProject({ geometry, baseSettings }, tutorial) {
  const overrides = baseSettings.nodeOverrides;
  const reference = `tutorial-${tutorial.toLowerCase()}`;
  const nodes = Object.fromEntries(geometry.nodes.map(({ id, x, y, z }) => {
    const { movement, contact, springs, loads } = overrides[id] ?? {};
    const type = movement ? 'anchor' : contact ? 'rest' : springs ? 'spring' : 'free';
    return [id, { pos: [x, y, z], type,
      ...(id === '5' ? { supportTag: 'PUMP-5', benchmarkReference: `${reference}-pump` } : {}),
      ...(movement ? { imposedMovement_in: Object.fromEntries(Object.entries(movement).map(([axis, mm]) => [axis, mm / IN])) } : {}),
      ...(contact ? { gap_mm: contact.gapMm, frictionFactor: contact.frictionCoefficient } : {}),
      ...(movement && springs ? { anchorSpringRates: springs, supportTag: 'VESSEL-40' } : {}),
      ...(!movement && springs ? { supportTag: 'SH-28', springMount: 'hanger', benchmarkReference: `${reference}-hanger`,
        spring_N_per_mm: springs.y, spring_preload_N: loads.y } : {}),
    }];
  }));
  const segments = geometry.segments.map(({ id, startNodeId: startNode, endNodeId: endNode, type, meta }) => {
    const { pipe, arc, bendFactors, valveMassKg } = meta;
    const wallFactor = valveMassKg ? 10 : 1;
    const wall = pipe.wall_mm / wallFactor;
    const start = nodes[startNode].pos, end = nodes[endNode].pos;
    const length = arc ? Math.hypot(...start.map((value, axis) => value - arc.centerMm[axis])) * arc.sweepRad
      : Math.hypot(...start.map((value, axis) => value - end[axis]));
    const compType = valveMassKg ? 'VALVE' : type;
    return { id, startNode, endNode, type: compType, compType,
      length_mm: length, length_in: length / IN, od_in: pipe.od_mm / IN, wt_in: wall / IN,
      pipe: { od_mm: pipe.od_mm, wall_mm: wall, material: 'A53', materialDensity_kg_m3: TUTORIAL_A_DENSITIES.steel },
      contents: { fluidDensity_kg_m3: TUTORIAL_A_DENSITIES.fluid },
      insulation: { thickness_mm: 3 * IN, density_kg_m3: TUTORIAL_A_DENSITIES.insulation * (valveMassKg ? 1.75 : 1) },
      ...(arc ? { arc, bendFactors, component: { componentWeight_kg: 0 } } : {}),
      ...(valveMassKg ? { sectionWallFactor: wallFactor,
        component: { componentWeight_kg: valveMassKg, weightIncludesBody: true } } : {}),
    };
  });
  const install = { value: 70, unit: 'F' }, operating = { value: 600, unit: 'F' };
  const temperatures = temperatureParams(install, operating);
  return buildCalc3DProject({
    nodes, segments, ...BEAM_ELEMENT_FEA_SETTINGS, includeSIF: true, verticalAxis: 'Y', flangeCheck: DEFAULT_FLANGE_CHECK,
    loadCases: { ...DEFAULT_LOAD_CASES, install, operating, poisson: baseSettings.poisson,
      pressure: { value: baseSettings.pressure.internalMPa / PSI, unit: 'psig', axialBasis: baseSettings.pressure.axialBasis } },
    params: { ...temperatures, E_psi: baseSettings.modulusMPa / PSI,
      alpha_in_in_F: baseSettings.thermalStrain / temperatures.deltaT_F, corrosionAllowance_in: 0.0313,
      Sc_psi: 20000, Sh_psi: 17300, f: 1 },
    codeBasis: { source: `CAESAR II Applications Guide 15 Tutorial ${tutorial}, material inputs` },
    equipmentConfig: { connections: [{ id: 'Pump discharge', nodeId: '5', kind: 'pump',
      combinations: ['OPE', 'SUS'].map(id => ({ id, terms: [{ frameCase: id, factor: 1 }] })) }] },
  });
}
