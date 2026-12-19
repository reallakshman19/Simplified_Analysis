import { PIPE_CATALOG, PIPE_CATALOG_SOURCE, PIPE_SECTIONS_IN } from '../core/pcd/pipeCatalog.js';

const source = PIPE_CATALOG_SOURCE;
const sourceRevision = 'SCREENING-REV-002';

function makePipeRow({ nps, schedule, od_in, wall_in, weight_lb_ft = null, note = '' }) {
  const id_in = Number((od_in - 2 * wall_in).toFixed(12));
  const area_in2 = Math.PI / 4 * (od_in ** 2 - id_in ** 2);
  const I_in4 = Math.PI / 64 * (od_in ** 4 - id_in ** 4);
  const Z_in3 = I_in4 / (od_in / 2);
  return {
    nps,
    schedule,
    od_in,
    wall_in,
    id_in,
    area_in2,
    I_in4,
    Z_in3,
    weight_lb_ft,
    source,
    sourceRevision,
    dataStatus: 'VERIFIED_SCREENING',
    note
  };
}

// S5b: the rows come from PCD's pipe catalog (src/core/pcd/pipeCatalog.js). NPS 10 Sch 80 was 0.500 in
// here, which is the XS wall; Sch 80 is 15.09 mm (0.594 in).
const rows = PIPE_CATALOG.map((row, i) => makePipeRow({
  nps: row.nps, schedule: row.schedule, od_in: PIPE_SECTIONS_IN[i].OD, wall_in: PIPE_SECTIONS_IN[i].t,
  weight_lb_ft: row.weight_kg_per_m === null ? null : row.weight_kg_per_m * 0.67196898,
}));

export const pipePropertyRows = rows;

export const pipePropertyTable = Object.fromEntries(
  rows.map((row) => [`${Number(row.nps)}|${String(row.schedule).toUpperCase()}`, row])
);

export function pipePropertyKey(nps, schedule) {
  return `${Number(nps)}|${String(schedule || '').toUpperCase()}`;
}

export function resolvePipeProperty({ nps, schedule, pipeTable = pipePropertyTable } = {}) {
  const key = pipePropertyKey(nps, schedule);
  const row = pipeTable[key];
  if (!row) {
    return {
      moduleId: 'engineering-data',
      methodId: 'PIPE_DATA_LOOKUP',
      formulaIds: ['PIPE_SECTION_I_HOLLOW_CIRCLE', 'PIPE_SECTION_Z_I_OVER_C'],
      status: 'MISSING_DATA',
      isQualified: false,
      value: null,
      nps: Number(nps),
      schedule: String(schedule || '').toUpperCase(),
      diagnostics: [
        {
          code: 'PIPE_DATA_MISSING',
          severity: 'ERROR',
          message: `Pipe property missing for NPS ${nps}, Schedule ${schedule}. Calculation blocked.`
        }
      ]
    };
  }

  return {
    moduleId: 'engineering-data',
    methodId: 'PIPE_DATA_LOOKUP',
    formulaIds: ['PIPE_SECTION_I_HOLLOW_CIRCLE', 'PIPE_SECTION_Z_I_OVER_C'],
    status: 'PASSED',
    isQualified: true,
    ...row,
    value: row,
    diagnostics: []
  };
}
