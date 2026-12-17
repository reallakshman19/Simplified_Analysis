import { DEFAULT_FLANGE_CHECK } from '../model/flangeCheck.js';
import { DEFAULT_LOAD_CASES, temperatureParams } from '../model/loadCases.js';
import { BEAM_ELEMENT_FEA_SETTINGS } from '../model/solverWorkflow.js';
import { buildCalc3DProject } from '../project/calc3DProject.js';

const IN_MM = 25.4;
const PSI_MPA = 0.006894757293168;
const modulusMPa = 202300;
const od = 16 * IN_MM;
const wall = 9.53;

// The pipe, fluid and insulation data in Table S301.3.1 are common to Examples 1 and 2.
export function buildAppendixSProject(route, { operatingC, pressureMPa, expansionStrain, corrosionMm, hotAllowableMPa, source }) {
  const nodes = Object.fromEntries(route.map(([id, x, y, type]) => [id, {
    pos: [x, y, 0], type, ...(type === 'rest' ? { gap_mm: 0, frictionFactor: 0 } : {}),
  }]));
  const segments = route.slice(1).map(([endNode, x, y], index) => {
    const [startNode, startX, startY] = route[index];
    const length = Math.hypot(x - startX, y - startY);
    return {
      id: `${startNode}-${endNode}`, startNode, endNode, type: 'PIPE',
      length_mm: length, length_in: length / IN_MM, od_in: od / IN_MM, wt_in: wall / IN_MM,
      axis: x === startX ? 'Y' : 'X', material: 'A106-B',
      pipe: { nps: '16', dn_mm: 400, schedule: '30/STD', od_mm: od, wall_mm: wall, material: 'A106-B', materialDensity_kg_m3: 7833.4 },
      contents: { fluidDensity_kg_m3: 1000 },
      insulation: { thickness_mm: 127, density_kg_m3: 176 },
    };
  });
  const install = { value: -1, unit: 'C' }, operating = { value: operatingC, unit: 'C' };
  const temperatures = temperatureParams(install, operating);
  return buildCalc3DProject({
    nodes, segments, ...BEAM_ELEMENT_FEA_SETTINGS, verticalAxis: 'Y', includeSIF: true,
    flangeCheck: DEFAULT_FLANGE_CHECK,
    loadCases: { ...DEFAULT_LOAD_CASES, install, operating, pressure: { value: pressureMPa * 10, unit: 'barg' } },
    params: {
      ...temperatures, E_psi: modulusMPa / PSI_MPA, alpha_in_in_F: expansionStrain / temperatures.deltaT_F,
      corrosionAllowance_in: corrosionMm / IN_MM, Sh_psi: hotAllowableMPa / PSI_MPA,
      Sc_psi: 138 / PSI_MPA, f: 1,
    },
    codeBasis: { source: `ASME B31.3-2022, Appendix S, ${source}` },
  });
}
