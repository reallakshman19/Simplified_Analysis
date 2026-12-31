import { makePropertyFact, readPropertyPath, unwrapProperty } from './engineeringProperty.js';

export function valueFromPaths(row = {}, ...paths) {
  const match = firstPathValue(row, paths);
  return match ? match.value : null;
}

export function dimensionFacts(row = {}) {
  const specs = [
    ['F2F RF', 'faceToFaceRfMm', 'dimensions.faceToFaceRfMm'],
    ['F2F', 'faceToFaceMm', 'dimensions.faceToFaceMm'],
    ['F2F RTJ', 'faceToFaceRtjMm', 'dimensions.faceToFaceRtjMm'],
    ['BW length', 'buttWeldLengthMm', 'dimensions.buttWeldLengthMm'],
    ['Height', 'heightMm', 'dimensions.heightMm'],
    ['HW dia', 'handwheelDiaMm', 'dimensions.handwheelDiaMm'],
    ['RTJ add', 'rtjAddLengthMm', 'dimensions.rtjAddLengthMm'],
    ['Gap', 'gapMm', 'dimensions.gapMm'],
    ['OD', 'odMm', 'flangeOdMm', 'outerDiaMm', 'outerDiameterMm', 'flangeOuterDiameterMm', 'dimensions.odMm', 'dimensions.flangeOdMm', 'dimensions.outerDiaMm', 'dimensions.outerDiameterMm', 'dimensions.flangeOuterDiameterMm'],
    ['ID', 'idMm', 'innerDiaMm', 'innerDiameterMm', 'dimensions.idMm', 'dimensions.innerDiaMm', 'dimensions.innerDiameterMm'],
    ['Bore', 'boreMm', 'soBoreMm', 'dimensions.boreMm', 'dimensions.soBoreMm'],
    ['Wall / Thk', 'wallMm', 'wallThicknessMm', 'thicknessMm', 'thkMm', 'flangeThicknessMm', 'blindThicknessMm', 'lineBlankThicknessMm', 'dimensions.wallMm', 'dimensions.wallThicknessMm', 'dimensions.thicknessMm', 'dimensions.thkMm', 'dimensions.flangeThicknessMm', 'dimensions.blindThicknessMm', 'dimensions.lineBlankThicknessMm'],
    ['Pitch dia', 'pitchDiaMm', 'dimensions.pitchDiaMm'],
    ['Landing ID', 'landingIdMm', 'dimensions.landingIdMm'],
    ['Landing OD', 'landingOdMm', 'dimensions.landingOdMm'],
    ['Web width', 'webWidthMm', 'dimensions.webWidthMm'],
    ['Web thickness', 'webThicknessMm', 'dimensions.webThicknessMm'],
    ['Width', 'widthMm', 'dimensions.widthMm'],
    ['RF dia', 'rfDiaMm', 'raisedFaceDiaMm', 'raisedFaceDiameterMm', 'dimensions.rfDiaMm', 'dimensions.raisedFaceDiaMm', 'dimensions.raisedFaceDiameterMm'],
    ['RF height', 'rfHeightMm', 'dimensions.rfHeightMm'],
    ['Raised Face', 'raisedFaceMm', 'raisedFaceHeightMm', 'dimensions.raisedFaceMm', 'dimensions.raisedFaceHeightMm'],
    ['PCD', 'pcdMm', 'boltCircleMm', 'dimensions.pcdMm', 'dimensions.boltCircleMm'],
    ['Bolt count', 'boltCount', 'dimensions.boltCount', 'bolting.boltCount'],
    ['Bolt length', 'boltLengthMm', 'dimensions.boltLengthMm', 'bolting.boltLengthMm'],
    ['Bolt dia', 'boltDiaMm', 'dimensions.boltDiaMm', 'bolting.boltDiaMm'],
    ['Bolt dia UNC', 'boltDiaUnc', 'dimensions.boltDiaUnc', 'bolting.boltDiaUnc'],
    ['Bolt size', 'boltSizeMm', 'boltSize', 'isoBoltSizeMm', 'dimensions.boltSizeMm', 'dimensions.boltSize', 'bolting.boltSizeMm'],
    ['Paddle Length', 'paddleLengthMm', 'handleLengthMm', 'dimensions.paddleLengthMm', 'dimensions.handleLengthMm'],
    ['C-E', 'centerToEndMm', 'ctrToEndMm', 'dimensions.centerToEndMm'],
    ['Female C-E', 'dimensions.femaleCenterToEndMm'],
    ['Male C-E', 'dimensions.maleCenterToEndMm'],
    ['Dev. len', 'developedLengthMm', 'devLenMm', 'dimensions.developedLengthMm'],
    ['Over cap', 'overCapMm', 'overallCapMm', 'dimensions.overCapMm', 'dimensions.overallCapMm'],
    ['Over cap E1', 'overCapE1Mm', 'dimensions.overCapE1Mm'],
    ['Branch C to E', 'branchCenterToEndMm', 'dimensions.branchCenterToEndMm'],
    ['Angle', 'angleDeg', 'dimensions.angleDeg'],
    ['Radius', 'radiusMm', 'dimensions.radiusMm'],
    ['Large OD', 'largeEndOdMm', 'dimensions.largeEndOdMm'],
    ['Small OD', 'smallEndOdMm', 'dimensions.smallEndOdMm'],
    ['Flat to Back', 'dimensions.flatToBackMm'],
    ['Source Total', 'dimensions.sourceTotalMm'],
    ['Lap OD', 'dimensions.lapOdMm'],
    ['Lap Radius', 'dimensions.lapRadiusMm'],
    ['Overall length', 'overallLengthMm', 'dimensions.overallLengthMm'],
    ['Height A', 'heightAMm', 'dimensions.heightAMm'],
    ['Hole', 'holeMm', 'dimensions.holeMm'],
    ['Socket OD', 'socketOdMm', 'dimensions.socketOdMm'],
    ['Socket bore', 'socketBoreMm', 'dimensions.socketBoreMm'],
    ['Socket depth', 'socketDepthMm', 'dimensions.socketDepthMm'],
    ['Inner bore', 'innerBoreMm', 'dimensions.innerBoreMm'],
    ['Head width', 'dimensions.headWidthMm'],
    ['Head length', 'dimensions.headLengthMm'],
    ['Head depth', 'dimensions.headDepthMm'],
    ['Head diameter', 'dimensions.headDiaMm'],
    ['Across flats', 'dimensions.acrossFlatsMm'],
    ['Thread length', 'threadLengthMm', 'dimensions.threadLengthMm'],
    ['Thread pitch', 'threadPitchMm', 'dimensions.threadPitchMm'],
    ['Hub dia', 'hubXMm', 'dimensions.hubXMm'],
    ['Weld dia', 'weldDiaMm', 'dimensions.weldDiaMm'],
    ['WN length', 'wnLengthMm', 'dimensions.wnLengthMm'],
    ['RTJ RF dia', 'rtjRfDiaMm', 'dimensions.rtjRfDiaMm'],
    ['RTJ RF height', 'rtjRfHeightMm', 'dimensions.rtjRfHeightMm'],
    ['Diaphragm dia', 'diaphragmDiaMm', 'dimensions.diaphragmDiaMm'],
    ['Side HW standout', 'sideHandwheelStandoutMm', 'dimensions.sideHandwheelStandoutMm'],
    ['Side HW dia', 'sideHandwheelDiaMm', 'dimensions.sideHandwheelDiaMm'],
    ['BW short', 'buttWeldShortMm', 'dimensions.buttWeldShortMm'],
    ['Overall height', 'overallHeightMm', 'dimensions.overallHeightMm'],
    ['Bolt PCD', 'boltPcdMm', 'dimensions.boltPcdMm'],
    ['Mating bore', 'matingFlangeBoreMm', 'dimensions.matingFlangeBoreMm'],
    ['Center to Center', 'centerToCenterMm', 'dimensions.centerToCenterMm'],
  ];
  return specs.map(([label, ...paths]) => {
    const match = firstPathValue(row, paths);
    // Existing normalized socket-weld packs use odMm for the original SocketDia column.
    // Preserve the stored path for compatibility; never present a socket bore as body OD.
    const sourceColumn = match && readPath(row, match.path)?.sourceColumn;
    const display = label === 'OD' && row.endType === 'SOCKET_WELD' && sourceColumn === 'SocketDia' ? 'Socket dia' : label;
    return match ? makePropertyFact(row, match.path, { label: display }) : null;
  }).filter(Boolean);
}

export function weightFacts(row = {}) {
  const specs = [
    ['Weight', 'weightKg', 'kg', 'weights.weightKg', 'weights.kg'],
    ['RF/RTJ weight', 'rfRtjKg', 'weights.rfRtjKg'],
    ['BW weight', 'buttWeldKg', 'weights.buttWeldKg'],
    ['Wafer wt', 'waferKg', 'weights.waferKg'],
    ['Weight / m', 'weightKgPerM', 'weights.weightKgPerM', 'weights.kgPerM', 'weights.emptyPipeKgPerM', 'weights.pipeKgPerM'],
    ['Water-filled weight / m', 'weightWithWaterKgPerM', 'weights.weightWithWaterKgPerM'],
  ];
  return specs.map(([label, ...paths]) => { const match=firstPathValue(row,paths); return match ? makePropertyFact(row,match.path,{label,category:'weight',unit:label.includes('/ m')?'kg/m':'kg'}) : null; }).filter(Boolean);
}

export function firstDimensionText(row = {}) {
  const fact = primaryDimensionFact(row);
  return fact ? `${fact.label} ${formatFact(fact)}` : '—';
}

export function firstWeightText(row = {}) {
  const fact = primaryWeightFact(row);
  return fact ? formatFact(fact) : '—';
}

export function formatDimensionValue(value) {
  return formatValue(unwrap(value), 'mm');
}

export function formatWeightValue(value) {
  return formatValue(unwrap(value), 'kg');
}

export function formatFact(fact) {
  if (!fact || fact.value == null || fact.value === '') return '—';
  const val = fact.unit==='in' && typeof fact.value==='string' ? fact.value.replace(/^0\+/,'').replaceAll('+',' ') : cleanNumber(fact.value);
  return fact.unit ? `${val} ${fact.unit}` : String(val);
}

function firstPathValue(row, paths = []) {
  for (const path of paths) {
    const value = unwrap(readPath(row, path));
    if (value !== '' && value != null) return { value, path };
  }
  return null;
}

const readPath = readPropertyPath;

const unwrap = unwrapProperty;

function cleanNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round((value + Number.EPSILON * Math.sign(value)) * 1000) / 1000;
  }
  return value;
}

function formatValue(value, unit) {
  return value == null || value === '' ? '—' : `${cleanNumber(value)} ${unit}`;
}


// Path selection is deliberately explicit: an unavailable active construction
// must not borrow a dimension or mass from a different construction.
export function factFromPaths(row, paths, options = {}) {
  for (const path of paths) {
    const fact=makePropertyFact(row,path,options);
    if(fact?.available) return fact;
  }
  return null;
}
const pathsFor = (keys, container='dimensions') => keys.flatMap(k=>[k,container+'.'+k]);
export function activeFaceToFaceFact(row={}) {
  const end=String(row.endType??row.endConnection??'').toUpperCase().replace(/[\s_-]/g,'');
  const facing=String(row.facing??'').toUpperCase();
  const generic=pathsFor(['faceToFaceMm']);
  if(end==='FLANGED' && facing==='RF')return factFromPaths(row,pathsFor(['faceToFaceRfMm']),{label:'F2F RF'})??factFromPaths(row,generic,{label:'F2F'});
  if(end==='FLANGED' && facing==='RTJ')return factFromPaths(row,pathsFor(['faceToFaceRtjMm']),{label:'F2F RTJ'})??factFromPaths(row,generic,{label:'F2F'});
  if(['BW','BUTTWELD'].includes(end))return factFromPaths(row,pathsFor(['buttWeldLengthMm']),{label:'BW length'})??factFromPaths(row,generic,{label:'F2F'});
  return factFromPaths(row,generic,{label:'F2F'});
}
export function primaryDimensionFact(row={}) {
  if(String(row.componentType??row.component??'').toUpperCase()==='VALVE') return activeFaceToFaceFact(row);
  return dimensionFacts(row).find(f=>f.applicability!=='ALTERNATIVE')??null;
}
export function primaryWeightFact(row={}) {
  const family=String(row.componentType??row.component??'').toUpperCase();
  const facts=weightFacts(row);
  if(row.sourceSeries)return facts.find(f=>f.path==='weights.weightKg'&&f.available!==false&&f.value!=null)??null;
  if(family==='PIPE') return facts.find(f=>f.label==='Weight / m')??null;
  if(family==='VALVE') {
    const end=String(row.endType??row.endConnection??'').toUpperCase().replace(/[\s_-]/g,'');
    const label=end==='FLANGED'?'RF/RTJ weight':['BW','BUTTWELD'].includes(end)?'BW weight':['WAFER','LUG'].includes(end)?'Wafer wt':null;
    return facts.find(f=>f.label===label&&f.applicability!=='ALTERNATIVE')??facts.find(f=>f.label==='Weight')??null;
  }
  return facts.find(f=>f.label==='Weight')??facts.find(f=>f.applicability!=='ALTERNATIVE')??null;
}
