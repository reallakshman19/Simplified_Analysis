import { catalogRowMatchesMember } from './componentMass.js';
import { resolveCatalogPipe } from './catalogBridge.js';
import { circularSection } from './sectionProps.js';

const value=x=>x&&typeof x==='object'&&'value' in x?x.value:x;
const present=x=>x!==null&&x!==undefined&&String(x).trim()!=='';
const sourceOf=r=>({id:r.id??r.sourceId??null,source:r.source??r.provenance?.source??null,sourceRow:r.sourceRow??r.sourceRowNumber??r.provenance?.sourceRow??null});
const section=(od,wall,source)=>circularSection({od,wall})?{od,wall,...source}:null;

// This resolves pipe-end sections, not external fitting/valve/flange body dimensions.
// Explicit selection leaves route endpoints and material identity untouched.
export function resolveMemberCatalogSection(member={},rows=[]){
 const id=member.meta?.catalogRowId,type=String(member.type??'').toUpperCase();
 const matches=rows.filter(r=>r.id===id),warnings=[];
 const unavailable=message=>({inlet:null,outlet:null,warnings:[message]});
 if(matches.length!==1)return unavailable('Exact section catalog row missing or ambiguous: '+String(id??''));
 const row=matches[0];
 if(!catalogRowMatchesMember(member,row))return unavailable('Selected row is incompatible with the member type.');
 const pipeRows=rows.filter(r=>String(r.componentType??r.componentFamily??String(r.id??'').split('|')[0]).toUpperCase()==='PIPE');
 const pipeSection=(nps,schedule,label)=>{
  if(!present(nps)||!present(schedule)){warnings.push(label+': exact NPS and schedule are required.');return null;}
  const p=resolveCatalogPipe(nps,schedule,{pipeRows});
  if(p.missing){warnings.push(label+': exact pipe section unavailable ('+p.dataSource+').');return null;}
  const sources=pipeRows.filter(r=>r.id===p.sourceId);
  if(sources.length===1&&sources[0].catalogIdentityConflict)warnings.push(label+': source fields conflict; documented catalog precedence retained.');
  return section(p.odMm,p.wallMm,sources.length===1?sourceOf(sources[0]):sourceOf(p));
 };
 let inlet=null,outlet=null;
 if(type==='PIPE'){
  inlet=section(value(row.odMm??row.dimensions?.odMm),value(row.wallMm??row.dimensions?.wallMm),sourceOf(row));
  if(!inlet)warnings.push('Selected PIPE row does not contain a valid nominal section.');
 }else if(['ELBOW','BEND'].includes(type)){
  inlet=pipeSection(row.nps,row.schedule,'Elbow adjoining pipe section');
 }else if(type==='REDUCER'){
  inlet=pipeSection(row.largeNps,row.largeSchedule,'Reducer large end');
  outlet=pipeSection(row.smallNps,row.smallSchedule,'Reducer small end');
  if(member.meta?.catalogSectionOrientation==='SMALL_TO_LARGE')[inlet,outlet]=[outlet,inlet];
 }else return unavailable('This component has no unambiguous pipe-end schedule in the selected row. Retain explicit section dimensions; body OD is not pipe OD.');
 if(row.catalogIdentityConflict)warnings.push('Selected catalog identity has conflicting source fields; documented precedence retained.');
 return {inlet,outlet,warnings};
}
export function applyMemberCatalogSection(member,rows){
 if(member.meta?.useCatalogSection!==true)return {member,warnings:[]};
 const {inlet,outlet,warnings}=resolveMemberCatalogSection(member,rows);
 const meta={...member.meta};let diameter=member.diameter,thickness=member.thickness;
 if(inlet){diameter=inlet.od;thickness=inlet.wall;meta.od_mm=inlet.od;meta.wall_mm=inlet.wall;if(meta.pipe)meta.pipe={...meta.pipe,od_mm:inlet.od,wall_mm:inlet.wall};}
 if(outlet){meta.outletOdMm=outlet.od;meta.outletWallMm=outlet.wall;}
 meta.sectionSource={inlet,outlet,basis:inlet&&(member.type!=='REDUCER'||outlet)?'CATALOG_PIPE_SECTION':inlet||outlet?'PARTIAL_CATALOG_SECTION':'EXPLICIT_SECTION_RETAINED'};
 return {member:{...member,diameter,thickness,meta},warnings:warnings.map(w=>member.id+': '+w)};
}
