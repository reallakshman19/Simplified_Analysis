import { pushIsoHistory } from './isoRouteModel.js';
import { ISO_TABLE_PROCESS_FIELDS, ISO_TABLE_WALL_FIELDS } from './isoModelTableEdit.js';
import { applySegmentProcessProperties, tempToDegF } from './isoProcessAndSupportModel.js';
import { ISO_OPERATING_INPUTS, editIsoCaseInputs } from './isoCaseInputs.js';
import { resolveIsoSc } from './isoCaseAllowables.js';
import { ISO_PROCESS_DEFAULTS } from './isoProcessDefaults.js';
import { isoPieceGroup } from './isoPieceGroup.js';

const temperature = new Set(['tInstall','tOperate']);
const operating = new Set(ISO_OPERATING_INPUTS.map(([name])=>name));
const exposed = new Set(['tInstall','tOperate','internalMPa','externalMPa','fluidDensityKgM3',
  'coldAllowableMPa','hotAllowableMPa','hot2AllowableMPa','caseAllowableSource','allowableMPa','source',
  'qualityFactor','weldStrengthFactor','coefficientY','corrosionMm','millTolerance','insulationMm','insulationDensityKgM3']);
const text = new Set(['caseAllowableSource','source']);
const filled = value => value != null && String(value).trim() !== '';
const defaultInstallC = Number(((ISO_PROCESS_DEFAULTS.tInstall-32)*5/9).toFixed(3));

export const isoBulkProcessFields = [...ISO_TABLE_PROCESS_FIELDS,...ISO_TABLE_WALL_FIELDS]
  .filter(([name])=>exposed.has(name))
  .map(([name,label,unit])=>({name,label,unit:temperature.has(name)?'°C':unit,text:text.has(name)}));

export const isoBulkProcessDefaults = Object.freeze({
  tInstall:defaultInstallC,
  coldAllowableMPa:ISO_PROCESS_DEFAULTS.coldAllowableMPa,
  caseAllowableSource:ISO_PROCESS_DEFAULTS.caseAllowableSource,
});

export function isoBulkProcessGroups(doc) {
  const grouped = new Map(), ungrouped = [];
  for (const piece of doc.segments) {
    const group = isoPieceGroup(piece);
    if (!group) { ungrouped.push(piece.id); continue; }
    if (!grouped.has(group.key)) grouped.set(group.key,{...group,ids:[]});
    grouped.get(group.key).ids.push(piece.id);
  }
  return { groups:[...grouped.values()].sort((a,b)=>a.type===b.type
    ? a.label.localeCompare(b.label,undefined,{numeric:true})
    : a.type==='line'?-1:1), ungrouped };
}

function formPatch(values, caseId) {
  const input = {};
  for (const {name,label,text:isText} of isoBulkProcessFields) {
    if (!filled(values[name]) || name===(caseId==='OPE2'?'hotAllowableMPa':'hot2AllowableMPa')) continue;
    const value = isText ? String(values[name]).trim() : Number(values[name]);
    if (!isText && !Number.isFinite(value)) return { error:'Enter a finite value for '+label+'.' };
    input[name] = value;
  }
  // Only an explicit engineering reference is saved with a bulk edit.
  if (input.caseAllowableSource===isoBulkProcessDefaults.caseAllowableSource) delete input.caseAllowableSource;
  return {input};
}

export function planIsoBulkProcess(doc, { key, caseId='OPE1', values={} }) {
  const {groups,ungrouped}=isoBulkProcessGroups(doc);
  const group=groups.find(item=>item.key===key);
  const skipped=ungrouped.map(id=>({id,detail:'No Line No or complete OD / Schedule.'}));
  const rows=[];
  if (!group || !['OPE1','OPE2'].includes(caseId)) return {error:'Choose a Line No or an OD / Schedule group.',rows,skipped};
  const {input,error}=formPatch(values,caseId);
  if (error) return {error,rows,skipped};
  const profile=doc.caseInputs?.OPE2;
  const registry=doc.caseInputs?.registry;
  const op2=caseId==='OPE2';
  const owners=new Map();
  const responsive = new Set(group.ids);
  for (const piece of doc.segments) {
    const owner=piece.meta?.sourceComponentId ?? piece.id;
    if (!owners.has(owner)) owners.set(owner,[]);
    owners.get(owner).push(piece);
  }
  const updates=new Map(), overrides={...profile?.memberOverrides};
  for (const pieces of owners.values()) {
    if (!pieces.some(piece=>responsive.has(piece.id))) continue;
    const refuse = detail => skipped.push(...pieces.filter(piece=>responsive.has(piece.id)).map(({id})=>({id,detail})));
    if (pieces.some(piece=>!responsive.has(piece.id) || piece.meta?.manualLock)) {
      refuse('Shared source piece crosses the group boundary or is locked.');
      continue;
    }
    const checked=[], changes=[];
    for (const piece of pieces) {
      const patch={}, casePatch={};
      const savedCase=profile?.memberOverrides?.[piece.id];
      for (const [name,value] of Object.entries(input)) {
        if (name==='coldAllowableMPa') {
          const entered=Object.hasOwn(input,'tInstall')?tempToDegF(input.tInstall,'C'):undefined;
          const baseInstall=piece.meta?.tInstall??(op2?undefined:entered);
          const caseInstall=savedCase?.tInstall??profile?.tInstall??entered;
          if (resolveIsoSc(piece,registry,baseInstall).basis==='MAPPED' ||
              op2 && resolveIsoSc(piece,registry,caseInstall).basis==='MAPPED') continue;
        }
        if (op2 && operating.has(name)) {
          if (!filled(savedCase?.[name]) && !filled(profile?.[name])) {
            casePatch[name]=temperature.has(name)?tempToDegF(value,'C'):value;
          }
        } else if (!filled(piece.meta?.[name])) {
          patch[name]=value;
        }
      }
      const fields={...patch,...Object.fromEntries(Object.keys(casePatch).map(name=>[name,input[name]]))};
      if (!Object.keys(fields).length) { checked.push({piece,patch,casePatch,fields}); continue; }
      const result=applySegmentProcessProperties({segments:[piece],nodes:[],history:{past:[],future:[]}},piece.id,patch,
        {cascade:false,units:{temp:'C',pressure:'MPa'}});
      if (!result.ok) { refuse(result.error); break; }
      checked.push({piece:result.doc.segments[0],patch,casePatch,fields});
      changes.push(fields);
    }
    if (checked.length!==pieces.length) continue;
    const sharedKeys=new Set(checked.flatMap(item=>Object.keys(item.patch)));
    if ([...sharedKeys].some(name=>checked.some(item=>item.piece.meta?.[name]!==checked[0].piece.meta?.[name]))) {
      refuse('The fill would give parts of one source component conflicting properties.');
      continue;
    }
    if (!changes.length) { refuse('Existing or sourced values retained.'); continue; }
    for (const {piece,patch,casePatch,fields} of checked) {
      if (Object.keys(patch).length) updates.set(piece.id,piece);
      if (Object.keys(casePatch).length) overrides[piece.id]={...overrides[piece.id],...casePatch};
      if (Object.keys(fields).length) rows.push({id:piece.id,fields});
    }
  }
  if (!rows.length) return {error:'No eligible blank fields in this group.',rows,skipped};
  const base={...doc,segments:doc.segments.map(piece=>updates.get(piece.id)??piece)};
  const profileChanged=op2 && rows.some(row=>Object.keys(row.fields).some(key=>operating.has(key)));
  const result=profileChanged ? editIsoCaseInputs(base,'OPE2',{...profile,enabled:true,memberOverrides:overrides}) : {ok:true,doc:base};
  if (!result.ok) return {error:result.error,rows:[],skipped};
  return { doc:{...result.doc,history:pushIsoHistory(doc).history}, rows, skipped };
}
