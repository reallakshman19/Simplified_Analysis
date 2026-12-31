import { pushIsoHistory } from './isoRouteModel.js';
import { validateEngineeringData } from './solvers/engine/props/engineeringData.js';

export const ISO_CASE_MODE = 'ISO_CASES';
export const ISO_OPERATING_INPUTS = [
  ['tOperate','Operating temperature (°F)'], ['tInstall','Installation temperature (°F)'],
  ['internalMPa','Internal pressure (MPa)',0], ['externalMPa','External pressure (MPa)',0],
  ['fluidDensityKgM3','Fluid density (kg/m³)',0], ['insulationMm','Insulation thickness (mm)',0],
  ['insulationDensityKgM3','Insulation density (kg/m³)',0],
];
const dofs = ['x','y','z','rx','ry','rz'];
const groups = {
  restraint:key=>dofs.includes(key), movement:key=>dofs.includes(key),
  springs:key=>dofs.includes(key), loads:key=>dofs.includes(key)||['mx','my','mz'].includes(key),
};
const record = value => value && typeof value==='object' && !Array.isArray(value);
const axialOptions = new Set(['MEMBRANE_ONLY','OPEN_END','CLOSED_END_EXTENSION','AXIAL_INCLUDED_IN_FRAME','UNSPECIFIED']);

function checkedNodeOverrides(raw,nodes) {
  if (raw==null || raw==='') return {};
  if (!record(raw)) throw Error('Enter a node ID → override object.');
  const entries=[];
  for (const [id,override] of Object.entries(raw)) {
    if (!nodes.some(node=>node.id===id) || !record(override)) throw Error(`Unknown or invalid case node ${id}.`);
    for (const [group,values] of Object.entries(override)) {
      if (!Object.hasOwn(groups,group) || !record(values)) throw Error(`Invalid ${group} override at ${id}.`);
      for (const [key,value] of Object.entries(values)) {
        const valid = group==='restraint' ? typeof value==='boolean'
          : Number.isFinite(value) && (group!=='springs' || value>=0);
        if (!groups[group](key) || !valid) throw Error(`Invalid ${group}.${key} at ${id}.`);
      }
    }
    entries.push([id,override]);
  }
  return Object.fromEntries(entries);
}

export function readIsoCaseProfile(raw,nodes,segments=[]) {
  const profile = {enabled:raw?.enabled===true};
  for (const [key,label,min] of ISO_OPERATING_INPUTS) {
    const entry=raw?.[key];
    if (entry==null || entry==='') continue;
    const value = typeof entry==='number' || typeof entry==='string' && entry.trim() ? Number(entry) : NaN;
    if (!Number.isFinite(value) || min!=null && value<min) {
      throw Error(`Enter a valid ${label.toLowerCase()}.`);
    }
    profile[key]=value;
  }
  profile.nodeOverrides=checkedNodeOverrides(raw?.nodeOverrides,nodes);
  if (raw?.axialBasis) {
    if (!axialOptions.has(raw.axialBasis)) throw Error('Choose a supported case pressure axial basis.');
    profile.axialBasis=raw.axialBasis;
  }
  if (raw?.memberOverrides!=null) {
    if (!record(raw.memberOverrides)) throw Error('Enter a piece ID → override object.');
    const allowed=new Set(ISO_OPERATING_INPUTS.map(([key])=>key).concat('axialBasis'));
    profile.memberOverrides=Object.fromEntries(Object.entries(raw.memberOverrides).map(([key,over])=>{
      if (!segments.some(seg=>seg.id===key)||!record(over)||Object.keys(over).some(field=>!allowed.has(field))) {
        throw Error(`Invalid OPE2 overrides for piece ${key}.`);
      }
      const values=readIsoCaseProfile(over,[]);
      const {enabled,nodeOverrides,...patch}=values;
      return [key,patch];
    }));
  }
  return profile;
}

export function editIsoCaseInputs(doc,id,input) {
  let value;
  try {
    if (id==='registry') {
      const issues=input==null?[]:validateEngineeringData(input);
      if (issues.length) throw Error(issues.join(' · '));
      value=input;
    } else if (id==='operatingRange') value=input===true;
    else if (id==='OPE2') value=readIsoCaseProfile(input,doc.nodes,doc.segments);
    else throw Error('Choose a supported case profile.');
  } catch (error) { return {ok:false,error:error.message}; }
  if (JSON.stringify(doc.caseInputs?.[id]??null)===JSON.stringify(value)) return {ok:true,doc};
  return {ok:true,doc:{...pushIsoHistory(doc),caseInputs:{...doc.caseInputs,[id]:value}}};
}
