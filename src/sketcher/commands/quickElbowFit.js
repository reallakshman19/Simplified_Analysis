import { lookupNormalizedComponent } from '../masterDb/normalizedComponentLookup.js';
import { previewCatalogueElbow, commitCatalogueElbow } from './fitCatalogueElbow.js';
import { catalogNps } from '../../core/pcd/pipeCatalog.js';
import { resolveComponentDimensionFromPackage } from '../../core/component-data/pipeDataComponentDimensions.js';

function inferCornerSpec(state, nodeId) {
  const attached = state.segments.filter((s) => s.startNode === nodeId || s.endNode === nodeId);
  if (attached.length !== 2) return null;
  const center = state.nodes[nodeId]?.pos;
  if (!center) return null;

  const legDirs = attached.map((seg) => {
    const otherId = seg.startNode === nodeId ? seg.endNode : seg.startNode;
    const other = state.nodes[otherId]?.pos;
    if (!other) return null;
    const v = [other[0] - center[0], other[1] - center[1], other[2] - center[2]];
    const mag = Math.hypot(...v);
    return mag > 0 ? v.map((x) => x / mag) : null;
  });
  if (!legDirs[0] || !legDirs[1]) return null;

  const dot = legDirs[0][0] * legDirs[1][0] + legDirs[0][1] * legDirs[1][1] + legDirs[0][2] * legDirs[1][2];
  const bendAngleDeg = (Math.acos(Math.max(-1, Math.min(1, -dot))) * 180) / Math.PI;
  const preferredFamily = Math.abs(bendAngleDeg - 45) < Math.abs(bendAngleDeg - 90) ? 'ELBOW_45' : 'ELBOW_90';

  const firstPipe = attached[0]?.properties?.pipe ?? attached[0]?.properties ?? {};
  const secondPipe = attached[1]?.properties?.pipe ?? attached[1]?.properties ?? {};
  const npsRaw = firstPipe.nps ?? secondPipe.nps ?? catalogNps(attached[0]?.bore ?? attached[1]?.bore ?? state.routeBore);
  const nps = Number(npsRaw);
  // A catalogue elbow cannot invent a schedule for existing pipe legs.
  const firstSchedule=String(firstPipe.schedule??'').trim();
  const secondSchedule=String(secondPipe.schedule??'').trim();
  if(!firstSchedule||!secondSchedule||firstSchedule.toUpperCase()!==secondSchedule.toUpperCase())return null;
  const schedule=firstSchedule;
  if (!(nps > 0)) return null;
  return { nps, schedule, attached, preferredFamily, bendAngleDeg };
}

/**
 * Fits a dimensionally verified physical elbow at a 2-segment corner node without
 * mutating unconnected nodes or undersized tangent stubs.
 */
export async function fitPhysicalElbowAtNode(state, nodeId, { lookupElbow = lookupNormalizedComponent } = {}) {
  if (!state || state.interactionMode === 'view' || !nodeId || !state.nodes[nodeId]) {
    return { ok: false, message: 'Select a valid corner node in Edit mode.' };
  }
  const spec = inferCornerSpec(state, nodeId);
  if (!spec) {
    return { ok: false, message: 'Physical elbow requires a 2-pipe corner with known, matching pipe schedules and NPS/bore.' };
  }

  let record = null;
  const families = spec.preferredFamily === 'ELBOW_45'
    ? ['ELBOW_45', 'ELBOW_90']
    : ['ELBOW_90', 'ELBOW_45'];
  for (const componentType of families) {
    try {
      record = await lookupElbow({
        componentType,
        nps: spec.nps,
        schedule: spec.schedule,
      });
      if (record) break;
    } catch {
      record = null;
    }
  }

  if (!record) {
    try {
      const q = { componentType: spec.preferredFamily, nps: spec.nps, schedule: spec.schedule };
      const pkg = resolveComponentDimensionFromPackage(q);
      if (pkg?.isQualified) {
        record = { query: q, row: pkg.row ?? pkg.value, source: pkg.source };
      }
    } catch {
      record = null;
    }
  }

  if (!record) {
    return {
      ok: false,
      message: `No approved catalogue elbow record found for ${spec.preferredFamily} NPS ${spec.nps} Sch ${spec.schedule}. Open Catalogue panel for custom selection.`,
    };
  }

  const plan = previewCatalogueElbow(state, nodeId, record);
  if (!plan) {
    return {
      ok: false,
      message: `Legs at ${nodeId} must match elbow angle and exceed C2E (${record.row?.c2e_mm ?? 'N/A'} mm).`,
    };
  }

  const patch = commitCatalogueElbow(state, plan);
  if (!patch) {
    return { ok: false, message: 'Physical elbow commit rejected by topology or source custody rules.' };
  }

  return {
    ok: true,
    patch,
    plan,
    message: `Fitted physical ${spec.nps}" Sch ${spec.schedule} ${spec.preferredFamily} (R=${plan.radiusMm} mm, cutback=${plan.cutbackMm} mm) at ${nodeId}.`,
  };
}

/** Atomic approval of the exact corner after asynchronous catalogue lookup.
 * The preview is bound to original graph identity/revision/interaction epoch.
 * Never apply a precomputed patch to a newer editing session.
 */
export async function applyPhysicalElbowAtNode(store, nodeId, options = {}) {
  const start = store.getState();
  const result = await fitPhysicalElbowAtNode(start, nodeId, options);
  if (!result.ok) return result;
  const current = store.getState();
  const patch = commitCatalogueElbow(current, result.plan);
  if (!patch) return { ok: false, message: 'Model or edit mode changed during catalogue lookup. Review the corner again.' };
  // The guarded store setter is synchronous; honor a rejection rather than showing success.
  if (store.setState(patch) === false) return { ok: false, message: 'Elbow was not applied; edit mode or model changed.' };
  return { ...result, patch };
}
