import { planIsoLength, planIsoRemoval, planIsoSplit } from '../../../src/iso3d/isoGestureEdits.js';
import { planIsoElbowRadius } from '../../../src/iso3d/isoElbowRadiusEdit.js';
import { planIsoBranchRotation } from '../../../src/iso3d/isoBranchRotationEdit.js';
import { isoStraightSpan } from '../../../src/iso3d/isoRouteEdits.js';
import { assignCatalogRowToSegment } from '../../../src/iso3d/isoCatalogBinding.js';
import { gestureDraftIsCurrent } from './isoCanvasGestureActions.js';

import { planIsoRouteCommand } from './isoRouteCommandHud.js';

const supportKinds = ['editSupport','addSupport','removeSupport'];
const cache = new WeakMap();

export function isoGestureGeometryPlan(iso) {
  if (!gestureDraftIsCurrent(iso)) return null;
  const d = iso.gestureDraft;
  if (supportKinds.includes(d.kind)) return null;
  if (cache.has(d)) return cache.get(d);
  const span = isoStraightSpan(iso.doc,d.id);
  let plan = planIsoRouteCommand(iso,d);
  if (d.kind === 'split') plan = planIsoSplit(iso.doc,d.id,d.station === '' ? NaN : Number(d.station));
  if (d.kind === 'elbow') plan = planIsoElbowRadius(iso.doc,d.id,Number(d.radius));
  if (d.kind === 'branch') plan = planIsoBranchRotation(iso.doc,d.id,Number(d.rotation));
  if (d.kind === 'remove') plan = planIsoRemoval(iso.doc,d.target,d.id,d.replace);
  if (d.kind === 'length' || d.kind === 'hardware' || d.kind === 'catalog') {
    const catalog = d.kind === 'catalog';
    plan = planIsoLength(iso.doc,d.id,d.length === '' ? NaN : Number(d.length),d.fixedEnd,d.kind!=='length',
      catalog ? undefined : d.mass === '' ? null : Number(d.mass),d.flatSide,{ relocateSupports:d.relocateSupports });
    if (catalog && plan.ok) {
      const base = plan.doc;
      const segments = base.segments.map(s=>{
        if (s.id!==d.id) return s;
        const meta = { ...s.meta };
        for (const key of ['faceToFaceMm','massKg','weightKg','massSource','massBasis','catalogFaceToFaceMm','catalogMassKg','installedLengthSource']) delete meta[key];
        if (d.row.subtype && !/ECCENTRIC/i.test(d.row.subtype)) delete meta.eccentricFlatSide;
        return { ...s,meta };
      });
      const rebound = assignCatalogRowToSegment({ ...base,segments },d.id,d.row,{ cascade:false,pipeRows:iso.catalog.pipeRows });
      plan = rebound.ok ? { ...plan, unchanged:false, doc:{ ...rebound.doc, history:base===iso.doc ? rebound.doc.history : base.history } } : rebound;
    }
  }
  if (plan) plan = { ...plan, span };
  cache.set(d,plan);
  return plan;
}
