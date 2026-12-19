/**
 * The app's one pipe-size table (S5b): PCD's pipes.json, 381 rows, NPS 1/4 to 48, 18 schedules.
 * It replaced four tables that disagreed: two of them gave NPS 10 Sch 80 the XS wall (12.70 mm,
 * not 15.09), and one held millimetres under an `od_in` key.
 *
 * PCD lists B36.10M's metric column, which is rounded (NPS 6 is 168.3 mm for 6.625 in, NPS 24 is
 * 610 mm for 24 in). PIPE_SECTIONS_IN gives the same rows in the exact inch sizes, and every
 * calculation uses those; od_mm and wall_mm here are the published metric sizes.
 */
import { PCD_PIPE_ROWS, PCD_PIPES_COMMIT } from './pcdPipeRows.js';

const INCH = 25.4;
export const PIPE_CATALOG_SOURCE = `PipeComponentData pipes.json @ ${PCD_PIPES_COMMIT.slice(0, 8)} (check against ASME B36.10M before final issue)`;

export const PIPE_CATALOG = Object.freeze(PCD_PIPE_ROWS.map(([nps, dn, schedule, od_mm, wall_mm, weight_kg_per_m]) => (
  Object.freeze({ nps, dn, schedule, od_mm, wall_mm, weight_kg_per_m })
)));

const scheduleText = (schedule) => String(schedule ?? '').trim().toUpperCase().replace(/^SCH(EDULE)?\.?\s*/u, '');
const key = (nps, schedule) => `${Number(nps)}|${scheduleText(schedule)}`;
const byKey = new Map(PIPE_CATALOG.map((row) => [key(row.nps, row.schedule), row]));
const dnByNps = new Map(PIPE_CATALOG.map((row) => [row.nps, row.dn]));
const npsByDn = new Map(PIPE_CATALOG.map((row) => [row.dn, row.nps]));
const odByDn = new Map(PIPE_CATALOG.map((row) => [row.dn, row.od_mm]));

export const findPipeRow = (nps, schedule) => byKey.get(key(nps, schedule)) ?? null;
export const catalogDn = (nps) => dnByNps.get(Number(nps)) ?? null;
export const catalogNps = (dn) => npsByDn.get(Number(dn)) ?? null;
// The rows list 40 and 80 first, so a lookup by OD and wall names those; menus read in the usual order.
const MENU_ORDER = ['5', '10', '20', '30', '40', '60', '80', '100', '120', '140', '160', 'STD', 'XS', 'XXS', '5S', '10S', '40S', '80S'];
export const schedulesForDn = (dn) => PIPE_CATALOG.filter((row) => row.dn === Number(dn)).map((row) => row.schedule)
  .sort((a, b) => MENU_ORDER.indexOf(a) - MENU_ORDER.indexOf(b));

/** The size whose outside diameter is nearest, within the tolerance. NPS 1/4 and up are at least 3 mm apart. */
export function dnFromOd(od_mm, tolerance_mm = 1.5) {
  let best = null;
  for (const [dn, od] of odByDn) {
    const off = Math.abs(od - od_mm);
    if (off <= tolerance_mm && (!best || off < best.off)) best = { dn, off };
  }
  return best?.dn ?? null;
}

// B36.10M outside diameters below NPS 14, in. From NPS 14 up the outside diameter is the nominal size.
const OD_IN = {
  0.125: 0.405, 0.25: 0.54, 0.375: 0.675, 0.5: 0.84, 0.75: 1.05, 1: 1.315, 1.25: 1.66, 1.5: 1.9, 2: 2.375, 2.5: 2.875,
  3: 3.5, 3.5: 4, 4: 4.5, 5: 5.563, 6: 6.625, 8: 8.625, 10: 10.75, 12: 12.75,
};

/** Catalog rows in inches: B36.10M outside diameter, wall to 0.001 in, area and inertia worked out from both. */
export const PIPE_SECTIONS_IN = Object.freeze(PIPE_CATALOG.map((row) => {
  const OD = OD_IN[row.nps] ?? row.nps, t = Math.round(row.wall_mm / INCH * 1000) / 1000, bore = OD - 2 * t;
  return Object.freeze({
    nominal_size: row.nps, schedule: row.schedule, OD, t,
    Am: Math.PI / 4 * (OD ** 2 - bore ** 2), I: Math.PI / 64 * (OD ** 4 - bore ** 4),
  });
}));
export const findPipeSectionIn = (nps, schedule) => PIPE_SECTIONS_IN.find((row) => row.nominal_size === Number(nps) && row.schedule === scheduleText(schedule)) ?? null;
