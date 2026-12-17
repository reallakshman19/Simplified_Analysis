import { appendixProjectInput, requireBenchmark } from './appendixSFrame.js';
import { buildCaesarTutorialAProject } from './caesarTutorialAProject.js';
import { buildCaesarTutorialBProject } from './caesarTutorialBProject.js';
import { CAESAR_TUTORIAL_REFERENCES, pumpLoadsInReportUnits } from './caesarTutorialBReference.js';
import { TUTORIAL_A_UNITS } from './caesarTutorialAInput.js';
import { solvePcdLoadCases } from '../solvers/pcdLoadCases.js';
import { solvedSpringCase } from '../professional/springAid.js';

const { LBF, IN } = TUTORIAL_A_UNITS;
const cases = ['SUS', 'OPE'];
const layouts = [35, 33, 140];

function solveCanvas(project, id) {
  const { model, options } = appendixProjectInput(project, `Tutorial ${id}`);
  const run = solvePcdLoadCases(model, { ...options, equipment: project.equipmentConfig });
  requireBenchmark(run.cases.length === 2 && run.cases.every(c => c.contactConverged === true),
    `Tutorial ${id} cases did not converge. ${run.message ?? ''}`.trim());
  const records = run.equipmentLoads?.connections['Pump discharge']?.records;
  const hanger = solvedSpringCase({ loadCases: run }, '28', 'Y');
  requireBenchmark(hanger && cases.every(caseId => records?.[caseId]?.wrench), `Tutorial ${id} hanger or nozzle loads are unavailable.`);

  return {
    id,
    pump: Object.fromEntries(cases.map(caseId => [caseId, pumpLoadsInReportUnits(records[caseId].wrench)])),
    hanger: { SUS: hanger.cold_N / LBF, OPE: hanger.hot_N / LBF, travel: hanger.travel_mm / IN },
    contacts: Object.fromEntries(layouts.map(node => [node, Object.fromEntries(run.cases.map(c => {
      const row = c.rows.find(r => r.nodeId === String(node));
      return [c.id, { state: row?.state ?? 'no rest', forceLbf: row ? row.F_N.Y / LBF : null,
        clearanceIn: row?.clearance_mm == null ? null : row.clearance_mm / IN }];
    }))])),
  };
}

export function runCaesarTutorialBBenchmark() {
  const results = [
    solveCanvas(buildCaesarTutorialAProject(), 'A'),
    solveCanvas(buildCaesarTutorialBProject({ loop: false }), 'B2'),
    solveCanvas(buildCaesarTutorialBProject(), 'B3'),
  ];
  const compare = (expected, actual) => results.map(row => ({
    id: row.id, reference: expected(CAESAR_TUTORIAL_REFERENCES[row.id], row.id) ?? null, actual: actual(row),
  }));
  return {
    pump: cases.flatMap(caseId => ['FX', 'FY', 'FZ', 'MX', 'MY', 'MZ'].map((axis, i) => ({
      label: `${caseId} ${axis}`, units: i < 3 ? 'lbf' : 'ft·lbf',
      values: compare(r => r.pump[caseId]?.[i], r => r.pump[caseId][i]),
    }))),
    hanger: cases.map(caseId => ({
      label: `${caseId} load`, units: 'lbf', values: compare(r => r.hanger[caseId], r => r.hanger[caseId]),
    })),
    contacts: layouts.flatMap(node => cases.map(caseId => ({
      label: `${caseId} node ${node}`,
      values: compare((r, id) => r.contacts[node]?.[caseId] ?? (id !== 'B3' ? 'no rest' : null), r => r.contacts[node][caseId]),
    }))),
  };
}
