/**
 * Pipe sizes by nominal bore (DN, mm) and schedule, from PCD's catalog (src/core/pcd/pipeCatalog.js).
 * All units are millimetres.
 */

import { resolvePipeSection, DATA_STATUS } from '../engineering-data/resolveEngineeringData.js';
import { catalogDn, catalogNps, schedulesForDn } from '../pcd/pipeCatalog.js';

/** Return the metric nominal size for an NPS value, or null when it is unmapped. */
export function npsToDn(nps) {
  return catalogDn(nps);
}

/**
 * Convert DN (metric bore) to NPS (inches).
 * Returns null if no mapping exists.
 */
function dnToNps(boreMm) {
  return catalogNps(Math.round(boreMm));
}

/**
 * Resolve pipe dimensions for a given bore (mm) and schedule.
 * Uses unified engineering-data resolver via resolvePipeSection.
 * Returns MISSING_DATA status if bore cannot be mapped to NPS.
 *
 * @param {number} boreMm - Nominal bore in millimeters
 * @param {string} schedule - Schedule code (default 'STD')
 * @returns {Object} { status, isQualified, od, wt, exact, nps, diagnostics, source, value }
 */
export function resolvePipeDimensions(boreMm, schedule = 'STD') {
  const nps = dnToNps(boreMm);
  if (!nps) {
    return {
      status: DATA_STATUS.MISSING_DATA,
      isQualified: false,
      od: null,
      wt: null,
      exact: false,
      diagnostics: [
        {
          code: 'DN_TO_NPS_MISSING',
          severity: 'error',
          message: `No DN to NPS mapping for DN ${boreMm}. Pipe dimensions not qualified.`,
          data: { boreMm, schedule },
        },
      ],
    };
  }

  const resolved = resolvePipeSection({ nps, schedule });
  return {
    status: resolved.status,
    isQualified: resolved.isQualified,
    od: resolved.value?.od_mm ?? null,
    wt: resolved.value?.wt_mm ?? null,
    exact: resolved.status === DATA_STATUS.PASSED || resolved.status === DATA_STATUS.USER_DEFINED,
    nps,
    diagnostics: resolved.diagnostics || [],
    source: resolved.source,
    value: resolved.value,
  };
}

/**
 * Given a nominal bore (mm), return pipe dimensions.
 * Calls resolvePipeDimensions for unified resolution.
 */
export function getPipeDimensions(boreMm, schedule = 'STD') {
  return resolvePipeDimensions(boreMm, schedule);
}

/**
 * Get list of available schedules for a bore.
 * Returns empty array for unmapped bore sizes (strict behavior).
 */
export function getAvailableSchedules(boreMm) {
  return schedulesForDn(boreMm);
}
