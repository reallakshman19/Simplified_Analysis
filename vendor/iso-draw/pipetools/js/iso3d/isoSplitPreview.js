import { isoSplitClearanceMm, isoSplitStationError } from '../../../src/iso3d/isoGestureEdits.js';
import { isoStraightSpan } from '../../../src/iso3d/isoRouteEdits.js';
import { projectPointOntoSegment2d } from '../../../src/iso3d/isoCamera.js';
import { gestureDraftIsCurrent } from './isoCanvasGestureActions.js';

export const splitMm = distance => String(Number(distance.toFixed(3)));
const parse = text => /^\+?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(String(text).trim())
  ? Number(String(text).trim().replace(',','.')) : NaN;
const distanceFromEnd = (length,station,fromEnd) => fromEnd ? length-station : station;

export function isoSplitPreview(iso) {
  const draft=iso.gestureDraft;
  if (draft?.kind!=='split' || !gestureDraftIsCurrent(iso)) return null;
  const span=isoStraightSpan(iso.doc,draft.id);
  const station=parse(draft.station), length=span?.lengthMm ?? 0;
  const error=isoSplitStationError(span,station);
  const distance=distanceFromEnd(length,station,draft.splitFromEnd);
  return { draft,span,station,length,error,input:draft.splitText ?? (Number.isFinite(distance)?splitMm(distance):''),
    from:draft.splitFromEnd ? span?.b.id : span?.a.id };
}

export function readIsoSplitDistance(draft,length,text) {
  const station=distanceFromEnd(length,parse(text),draft.splitFromEnd);
  return { ...draft,station:String(station),splitText:text };
}

export function splitStationAtPoint(a,b,point,length,offset=0) {
  if (!a || !b || Math.hypot(b.x-a.x,b.y-a.y)<8) return null;
  const clearance=isoSplitClearanceMm(length);
  const first=(Math.floor(clearance*1000)+1)/1000;
  const last=(Math.ceil((length-clearance)*1000)-1)/1000;
  if (last<first) return null;
  const {t}=projectPointOntoSegment2d(point.x,point.y,a,b);
  return Math.min(last,Math.max(first,Number(splitMm(t*length+offset))));
}
