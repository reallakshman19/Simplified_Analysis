import { readIsoCatalogMeasure, isoCatalogComponentMass } from './isoCatalogDimensions.js';
import { extractSpecBindingFromRow } from './isoCatalogBinding.js';

export function isoElbowRowAngle(row) {
  const subtype=String(row?.subtype??row?.type??'').toUpperCase();
  return row && (readIsoCatalogMeasure(row,['angleDeg'])??Number(subtype.match(/(?:^|[\s_-])(45|90|180)(?:$|[\s_-])/)?.[1]));
}

export function isoElbowCatalogFit(row,angle,od,wall,pipeRows=[]) {
  const subtype=String(row?.subtype??row?.type??'').toUpperCase();
  if (!/^ELBOW/.test(subtype) || row.catalogIdentityConflict) return {error:'Choose a unique PipeSpec elbow.'};
  const turnDegrees=angle*180/Math.PI, turn=Number(turnDegrees.toFixed(3));
  const required=[45,90].find(degrees=>Math.abs(degrees-turnDegrees)<=.01);
  if (required===undefined || isoElbowRowAngle(row)!==required) {
    const advice=required===undefined ? 'The PipeSpec picker supports 45° and 90° elbows.' : `Choose a ${required}° elbow from PipeSpec.`;
    return {error:`This corner turns ${turn}°. ${advice}`};
  }
  const degrees=required;
  const end=String(row.endType??row.endConnection??'').toUpperCase();
  if (/THREAD|SOCKET/.test(end+' '+row.id) || row.dimensions?.socketDepthMm || row.dimensions?.threadLengthMm) {
    return {error:`The ${degrees}° angle matches. Threaded and socket-weld elbows need connection-specific takeout geometry. Choose a butt-weld row for this preview.`};
  }
  const section=extractSpecBindingFromRow(row,{pipeRows});
  if (!Number.isFinite(od) || !Number.isFinite(wall) || !section.ok || !['catalogue','matchedPipe'].includes(section.patch.sectionBasis) ||
      Math.abs(section.patch.odMm-od)>1 || Math.abs(section.patch.wallMm-wall)>.1) {
    return {error:'The PipeSpec elbow needs verified OD and wall matching both pipes.'};
  }
  const tangent=readIsoCatalogMeasure(row,['centerToEndMm','c2eMm','c2e_mm']);
  if (!tangent) return {error:'The selected PipeSpec elbow has no verified center-to-end dimension.'};
  const radius=angle===Math.PI/2 ? tangent : tangent/Math.tan(angle/2);
  const given=readIsoCatalogMeasure(row,['bendRadiusMm','radiusMm']);
  if (given && Math.abs(given-radius)>.5) return {error:'The catalogued bend radius and tangent takeout disagree.'};
  return {radius,tangent,catalogRowId:row.id,subtype,massKg:isoCatalogComponentMass(row)};
}
