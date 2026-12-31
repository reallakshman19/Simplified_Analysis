/** Preserve external property spelling while applying qualified uniform parent edits. */
import {
  applyManualSourceSection, canReconcileManualSection, collectManualSection, materialChanged,
  withoutManualSection, withoutUserMaterial, writeUserMaterial,
} from './isoSourceSectionProperties.js';
import { isoMaterialIdentity } from './isoMaterialLibrary.js';
import { applySourceRigidEdit, collectSourceRigidEdit, withoutSourceRigidEdits } from './isoSourceRigid.js';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const temp=(x,u)=>String(u).toUpperCase().startsWith('C')?(x-32)*5/9:String(u).toUpperCase().startsWith('F')?x:NaN;
const pressure=(x,u)=>({kpa:1000,mpa:1,bar:10,psi:145.03773773,pa:1e6}[String(u).toLowerCase()]??NaN)*x;
const identity=x=>x;
const fields={
  rating:['RATING',null,identity],
  lineNo:['PIPETOOLS-LINE-NO',null,identity],
  service:['SERVICE',null,identity],
  axialBasis:['PRESSURE-AXIAL-BASIS',null,identity],
  tOperate:['TEMPERATURE-1','temperature1C',temp,'temperature'],
  tInstall:['INSTALLATION-TEMPERATURE','installationTemperatureC',temp,'temperature'],
  internalMPa:['PRESSURE-1','pressure1KPa',pressure,'pressure'],
  externalMPa:['EXTERNAL-PRESSURE',null,pressure,'pressure'],
  allowableMPa:['ALLOWABLE-STRESS',null,pressure,'pressure'],
  allowableBasis:['PIPETOOLS-ALLOWABLE-BASIS',null,identity],
  corrosionMm:['CORROSION-ALLOWANCE','corrosionAllowanceMm',identity],
  insulationMm:['INSULATION-THICKNESS','insulationThickness',identity],
  fluidDensityKgM3:['FLUID-DENSITY-KG-M3','fluidDensityKgM3',identity],
  millTolerance:['MILL-TOLERANCE',null,identity],
  qualityFactor:['QUALITY-FACTOR',null,identity],
  weldStrengthFactor:['WELD-STRENGTH-FACTOR',null,identity],
  coefficientY:['COEFFICIENT-Y',null,identity],
  densityKgM3:['MATERIAL-DENSITY-KG-M3','materialDensityKgM3',identity],
  source:['PRESSURE-DESIGN-SOURCE',null,identity],
  insulationDensityKgM3:['INSULATION-DENSITY-KG-M3','insulationDensityKgM3',identity],
};
function withoutProcess(s) {
  const meta={...s.meta};for(const k of Object.keys(fields)) delete meta[k];
  return {...s,meta};
}
export function collectSourcePropertyEdits(source, doc) {
  const current=new Map(doc.segments.map(s=>[s.id,s])), edits=new Map(), lossIds=[];
  const groups=new Map();
  for(const before of source.segments){
    const after=current.get(before.id), parent=before.meta?.sourceComponentId;
    const manual = canReconcileManualSection(before,after);
    const changed = materialChanged(before,after);
    const rigid = before.type==='RIGID' && after?.type==='RIGID';
    const compare = seg => {
      const props=manual ? withoutManualSection(seg) : seg;
      const material=changed ? withoutUserMaterial(props) : props;
      return withoutProcess(rigid ? withoutSourceRigidEdits(material) : material);
    };
    if(!after||!eq(compare(before),compare(after))) {lossIds.push(before.id);continue;}
    if(!parent) {if(!eq(before,after)) lossIds.push(before.id);continue;}
    const pairs=groups.get(parent)??[];pairs.push([before,after]);groups.set(parent,pairs);
  }
  for(const [parent,pairs] of groups){
    const section=collectManualSection(pairs);
    if (section?.invalid) { lossIds.push(parent); continue; }
    if (section) edits.set(parent,[{section}]);
    const rigid=collectSourceRigidEdit(pairs);
    if (rigid?.invalid) { lossIds.push(parent); continue; }
    if (rigid) edits.set(parent,[...(edits.get(parent)??[]),rigid]);
    if(pairs.some(([before,after])=>materialChanged(before,after))){
      const identity=isoMaterialIdentity(pairs[0][1]);
      if(!pairs.every(([,after])=>eq(isoMaterialIdentity(after),identity)&&after.meta?.materialBasis==='user')){
        lossIds.push(parent);
        continue;
      }
      edits.set(parent,[...(edits.get(parent)??[]),{kind:'material',identity}]);
    }
    for(const [key,[attr,alias,convert,unit]] of Object.entries(fields)){
      if(!pairs.some(([a,b])=>!eq(a.meta?.[key],b.meta?.[key]))) continue;
      const vals=pairs.map(([,b])=>b.meta?.[key]), value=vals[0];
      if(vals.every(v=>v==null)){const changes=edits.get(parent)??[];changes.push({attr,alias,key,clear:true});edits.set(parent,changes);continue;}
      const textField = ['source','allowableBasis','service','axialBasis','rating','lineNo'].includes(key);
      if(!(Number.isFinite(value)||(textField&&typeof value==='string'&&value.trim()))||!vals.every(v=>v===value)) {lossIds.push(parent);continue;}
      const raw=convert(value,source.graph.units?.[unit]);
      if(!(Number.isFinite(raw)||(textField&&typeof raw==='string'&&raw.trim()))) {lossIds.push(parent);continue;}
      const changes=edits.get(parent)??[];changes.push({attr,alias,raw,key,value});edits.set(parent,changes);
    }
  }
  return {edits,lossIds};
}
export function applySourcePropertyEdits(graph,edits) {
  for(const c of graph.components){
    for(const edit of edits.get(c.id)??[]){
      const {kind,identity,attr,alias,raw,key,value,clear,section}=edit;
      if (section) { applyManualSourceSection(c,section); continue; }
      if (kind==='material') { writeUserMaterial(c,...identity); continue; }
      if (kind==='rigid') { applySourceRigidEdit(c,edit); continue; }
      if (key==='rating' && c.normalized && typeof c.normalized==='object') c.normalized.classRating=clear?'':value;
      const teePorts=Object.values(c.derived?.pipeToolsTeePortProperties??{});
      if (key==='rating') for (const port of teePorts) if (port.normalized) port.normalized.classRating=clear?'':value;
      for(const target of [c.rawAttributes,c.derived?.engineeringAttributes,...teePorts.map(port=>port.rawAttributes)]){
        if(!target) continue;
        if(key==='rating') delete target.CLASS;
        if(clear){delete target[attr];delete target[key];if(alias)delete target[alias];continue;}
        target[attr]=raw;
        if(Object.hasOwn(target,key)) target[key]=value;
        if(alias&&Object.hasOwn(target,alias)) target[alias]=alias.endsWith('C')?(value-32)*5/9:alias.endsWith('KPa')?value*1000:value;
      }
    }
  }
}
