import { applyManualSectionToSegment } from './isoCatalogBinding.js';
import { applySegmentProcessProperties, PRESSURE_AXIAL_BASIS_OPTIONS } from './isoProcessAndSupportModel.js';
import { pushIsoHistory } from './isoRouteModel.js';
import { isoLineNo, isoNodeName, isoPieceRating, planIsoDesignations, planIsoNodeName } from './isoDesignations.js';
import { isoMaterialEdit, isoMaterialIdentity } from './isoMaterialLibrary.js';
import { isoMaterialName } from './isoOverlayCategories.js';
import { isoPieceGroup } from './isoPieceGroup.js';
import { planIsoRigidEdit } from './isoRigidEdit.js';
import { planIsoConvertToPipe } from './isoConvertToPipe.js';

export const ISO_TABLE_PROCESS_FIELDS = [
  ['tOperate','Operating temperature','°F'], ['tInstall','Installation temperature','°F'],
  ['internalMPa','Internal pressure','MPa'], ['externalMPa','External pressure','MPa'],
  ['fluidDensityKgM3','Fluid density','kg/m³'], ['service','Service'], ['axialBasis','Pressure axial basis'],
];
export const ISO_TABLE_WALL_FIELDS = [
  ['corrosionMm','Corrosion allowance','mm'], ['millTolerance','Mill tolerance','%'],
  ['coldAllowableMPa','Sc override','MPa'], ['hotAllowableMPa','Sh · OPE1','MPa'], ['hot2AllowableMPa','Sh · OPE2','MPa'],
  ['caseAllowableSource','Sc / Sh reference'], ['allowableMPa','Pressure design allowable','MPa'],
  ['qualityFactor','Joint quality factor'], ['weldStrengthFactor','Weld strength factor'],
  ['coefficientY','Coefficient Y'], ['insulationMm','Insulation thickness','mm'],
  ['insulationDensityKgM3','Insulation density','kg/m³'], ['densityKgM3','Material density','kg/m³'],
  ['source','Pressure basis / code edition'],
];
export const ISO_TABLE_SECTION_FIELDS = [
  ['odMm','Outside diameter','mm'], ['wallMm','Nominal wall','mm'], ['schedule','Schedule'], ['material','Material'],
];
export const ISO_TABLE_DESIGNATION_FIELDS = [['rating','Rating'],['lineNo','Line No']];
export const ISO_TABLE_NODE_FIELDS = [['nodeName','Node Name']];
export const ISO_TABLE_MATERIAL_FIELDS = [['material','Material']];
const processKeys = new Set([...ISO_TABLE_PROCESS_FIELDS,...ISO_TABLE_WALL_FIELDS].map(([key])=>key));
const sectionKeys = new Set(ISO_TABLE_SECTION_FIELDS.map(([key])=>key));
const textFields = new Set(['service','schedule','material','axialBasis','source','caseAllowableSource']);
const reject = error => ({ ok:false,error });
export const canEditIsoTableSection = seg => seg?.type==='PIPE' && !seg.meta?.rigid && !seg.meta?.arc;
export const isoTableLine = isoLineNo;

export function isoTableFillDraft(doc, orderedRows, sourceId, kind, field) {
  const allowed=kind==='section' ? sectionKeys : kind==='process' ? processKeys : kind==='material' ? materialKeys : null;
  if (!allowed?.has(field)) return null;
  const index=orderedRows.findIndex(row=>row.id===sourceId);
  const source=orderedRows[index]?.seg;
  if (!source || kind==='section' && !canEditIsoTableSection(source)) return null;
  const value=isoTableFieldValue(source,field);
  if (value==null || String(value).trim()==='') return null;
  const line=isoTableLine(source), parent=source.meta?.sourceComponentId;
  const group=kind==='material'?isoPieceGroup(source):null;
  if(kind==='material'&&!group)return null;
  const matches=seg=>group?isoPieceGroup(seg)?.key===group.key:isoTableLine(seg)===line;
  const ids=orderedRows.slice(index+1).map(row=>row.seg).filter(seg=>seg && matches(seg) &&
    (!parent || seg.meta?.sourceComponentId!==parent) && (kind!=='section' || canEditIsoTableSection(seg))).map(seg=>seg.id);
  if (!ids.length) return null;
  const targets=isoTableEditTargets(doc,ids).filter(seg=>kind==='material'
    ? !sameMaterial(seg,fillMaterial(seg,source))
    : (isoTableFieldValue(seg,field) ?? null)!==value);
  return { kind,field,ids,values:{[field]:value},targets,fill:{sourceId,line,value,...(group?{group}: {})} };
}

export function isoTableFieldValue(seg, key) {
  if (key === 'rating') return isoPieceRating(seg);
  if (key === 'lineNo') return isoLineNo(seg);
  if (key === 'nodeName') return isoNodeName(seg);
  if (key === 'odMm') return seg.diameter;
  if (key === 'wallMm') return seg.thickness;
  if (key === 'material') return isoMaterialName(seg) || null;
  return seg.meta?.[key];
}

export function isoTableEditTargets(doc, ids) {
  const selected = new Set(ids);
  const parents = new Set(doc.segments.filter(seg=>selected.has(seg.id)).map(seg=>seg.meta?.sourceComponentId).filter(Boolean));
  return doc.segments.filter(seg=>selected.has(seg.id) || parents.has(seg.meta?.sourceComponentId));
}

export function isoTableEffectiveWall(seg, values = {}) {
  const { corrosionMm, millTolerance } = { ...seg.meta,...values };
  const wall = Object.hasOwn(values,'wallMm') ? values.wallMm : seg.thickness;
  return Number.isFinite(wall) ? wall * (1 - (millTolerance ?? 0) / 100) - (corrosionMm ?? 0) : null;
}

const materialKeys=new Set(ISO_TABLE_MATERIAL_FIELDS.map(([key])=>key));

const sameMaterial=(a,b)=>isoMaterialIdentity(a).every((value,i)=>value===isoMaterialIdentity(b)[i]);
function fillMaterial(seg,source) {
  const next=isoMaterialEdit(seg,source.material);
  for (const key of ['materialNumber','materialCode']) {
    delete next.meta[key];
    if (source.meta?.[key]!=null) next.meta[key]=source.meta[key];
  }
  return next;
}

function planMaterialEdit(doc, targets, values, fill) {
  if (Object.keys(values).some(key=>!materialKeys.has(key))) return reject('Choose an editable material field.');
  if (fill?.group && targets.some(seg=>isoPieceGroup(seg)?.key!==fill.group.key)) {
    return reject('A shared source piece crosses this group. Edit its material directly.');
  }
  if (!Object.hasOwn(values,'material')) return {ok:true,unchanged:true,targets};
  const source=fill && doc.segments.find(seg=>seg.id===fill.sourceId);
  const changed=new Map();
  for (const seg of targets) {
    const next=source?fillMaterial(seg,source):isoMaterialEdit(seg,values.material);
    if (!sameMaterial(seg,next)) changed.set(seg.id,next);
  }
  if (!changed.size) return {ok:true,unchanged:true,targets};
  const segments=doc.segments.map(seg=>changed.get(seg.id)??seg);
  return {ok:true,targets,doc:{...pushIsoHistory(doc),segments}};
}

export function planIsoTableEdit(doc, { ids, kind, values, fill, fixedEnd }) {
  if (kind==='convertToPipe') return planIsoConvertToPipe(doc,ids);
  if (kind==='designation') return planIsoDesignations(doc,{ids,values});
  if (kind==='rigid') return planIsoRigidEdit(doc,{ids,values,fixedEnd});
  if (kind==='nodeName') return Object.hasOwn(values,'nodeName') ? planIsoNodeName(doc,ids[0],values.nodeName)
    : {ok:true,unchanged:true,targets:[]};
  const allowed = kind === 'section' ? sectionKeys : processKeys;
  if (!ids.length || ids.some(id=>!doc.segments.some(seg=>seg.id===id))) return reject('Select existing pieces.');
  const targets = isoTableEditTargets(doc, ids);
  if (kind==='material') return planMaterialEdit(doc,targets,values,fill);
  if (kind==='section' && targets.some(seg=>!canEditIsoTableSection(seg))) {
    return reject('Use fitting properties for catalogue components.');
  }
  const patch = {};
  for (const [key, raw] of Object.entries(values)) {
    if (!allowed.has(key)) return reject('Choose an editable field.');
    const text = String(raw ?? '').trim();
    const value = textFields.has(key) ? text || null : text === '' ? null : Number(text);
    if (typeof value === 'number' && !Number.isFinite(value)) return reject('Enter a finite numeric value.');
    if (key==='axialBasis' && value!==null && !PRESSURE_AXIAL_BASIS_OPTIONS.includes(value)) return reject('Choose a pressure axial basis.');
    patch[key] = value;
  }
  let current = doc;
  for (const seg of targets) {
    const touched = Object.fromEntries(Object.entries(patch).filter(([key,value])=>
      (isoTableFieldValue(seg,key) ?? null)!==value));
    if (!Object.keys(touched).length) continue;
    const wall = isoTableEffectiveWall(seg,touched);
    if (wall!==null && wall<=0) return reject(seg.id + ' would have no effective wall after corrosion and mill tolerance.');
    let result;
    if (kind==='section') {
      if (['odMm','wallMm','schedule','material'].some(key=>Object.hasOwn(touched,key) && touched[key]===null)) {
        return reject('The edited section field requires a value.');
      }
      result = applyManualSectionToSegment(current,seg.id,{
        odMm:touched.odMm ?? seg.diameter, wallMm:touched.wallMm ?? seg.thickness,
        schedule:touched.schedule ?? seg.meta?.schedule, material:touched.material,
      },{ cascade:false });
    } else {
      result = applySegmentProcessProperties(current,seg.id,touched,{ cascade:false });
    }
    if (!result.ok) return reject(seg.id + ' · ' + result.error);
    current = result.doc;
  }
  if (current===doc) return { ok:true, unchanged:true, targets };
  return { ok:true, targets, doc:{ ...current, activeDefaults:doc.activeDefaults, history:pushIsoHistory(doc).history } };
}
