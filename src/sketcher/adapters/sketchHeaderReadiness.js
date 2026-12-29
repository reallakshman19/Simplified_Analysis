import {sketchReadiness} from './sketchReadiness.js';

// Avoid a second full model compilation on every large-model edit. Report
// explicit live neutral-exchange and original CII14 review-only holds even
// above the assessment budget. Both already defer solving, regardless of size.
const HEADER_MAX_MEMBERS = 256;
const HEADER_MAX_SOURCE_RECORDS = 512;

export function sketchHeaderReadiness(input, up) {
  if (input.segments.some(s => s.properties?.neutralExchangeHold)) return 'HOLD';
  if (input.segments.length > HEADER_MAX_MEMBERS ||
      (input.sourceModel?.records?.length ?? 0) > HEADER_MAX_SOURCE_RECORDS ||
      Object.keys(input.nodes).length > 2 * HEADER_MAX_MEMBERS) {
    return input.sourceModel?.cii14GeometryReview?.analysisRelease === 'BLOCKED' ? 'HOLD' : null;
  }
  return sketchReadiness(input, 'FULL_MODEL', up).analysisStatus;
}
