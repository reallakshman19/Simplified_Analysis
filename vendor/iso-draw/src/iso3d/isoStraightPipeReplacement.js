import { isoComponentSection, isoStraightSpan } from './isoRouteEdits.js';
import { isoPieceRating } from './isoDesignations.js';

const fittingKeys = [
  'arc','c2eMm','centerToEndMm','bendRadiusMm','bendAngleDeg','bendFactorMethod','bendPressureCorrection',
  'bendFlexibilityOption','bendRigidCorrection','bendFactors','bendingFlexibility','bendingStressFactor',
  'fittingProperties','fittingResolution','localPlaneNormal','bulkTopologyRatio','installedLengthSource',
  'componentStiffness','useCatalogSection','massSourceRow','massCenter','massCenterFraction',
  'massCenterOffsetMm','inertiaKgMm2','physicalLengthMm','nativeArc','sourceRigidReview','classRating',
];

export const canConvertIsoPieceToPipe = seg => ['RIGID','ELBOW'].includes(seg?.type);
export const replacementPipeAxisId = seg => seg.meta?.sourceSegmentId || seg.meta.sourceComponentId+':PIPE-AXIS';

export function replaceIsoPieceSection(seg, sourceBacked = false) {
  const pipe = isoComponentSection(seg,'PIPE');
  const rating=isoPieceRating(seg);
  for (const key of fittingKeys) delete pipe.meta[key];
  if (rating) pipe.meta.rating=rating;
  if (sourceBacked) {
    pipe.meta.sourcePipeReplacement = seg.type;
    pipe.meta.sourceSegmentId = replacementPipeAxisId(seg);
  }
  return pipe;
}

export function clearUnusedElbowPorts(nodes,segments,affectedNodes) {
  return nodes.map(node=>{
    if (!affectedNodes.has(node.id) || node.meta?.fittingKind!=='ELBOW_PORT' ||
      segments.some(seg=>seg.type==='ELBOW' && [seg.startNodeId,seg.endNodeId].includes(node.id))) return node;
    const meta={...node.meta};
    delete meta.fittingKind;
    return {...node,meta};
  });
}

export function isoPipeReplacementSpan(doc,id) {
  const span=isoStraightSpan(doc,id);
  if (!span || !Number.isFinite(span.lengthMm) || !canConvertIsoPieceToPipe(span.seg)) return null;
  const {arc,bendRadiusMm}=span.seg.meta ?? {};
  const arcLengthMm=arc && bendRadiusMm>0 ? bendRadiusMm*Math.abs(arc.sweepRad) : null;
  return {...span,arcLengthMm:Number.isFinite(arcLengthMm)&&arcLengthMm>0?arcLengthMm:null};
}
