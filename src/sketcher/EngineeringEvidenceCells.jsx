import React from 'react';
import {heldDofText} from './commands/nativeEngineeringEvidence.js';

const fmt=v=>v==null||v===''?'—':typeof v==='number'&&!Number.isFinite(v)?'Invalid':typeof v==='object'?JSON.stringify(v):String(v);
const sense=v=>v==null?'—':v?'One-way':'Two-way';
const cells=(cols,issueFields=[])=>cols.map(([label,v])=>{const field=({'OD mm':'od_mm','Nominal wall mm':'wall_mm','Material':'material'})[label],marked=field&&issueFields.includes(field);return <td key={label} className={'px-1 '+(marked?'bg-amber-900':'')} data-issue-highlight={marked?'true':undefined} data-evidence-field={label}>{v}</td>;});
const heads=labels=>labels.map(label=><th key={label} className="px-1">{label}</th>);
const SECTION=['From','To','DN mm','OD mm','Nominal wall mm','Schedule','Material','Rating','Source pipeline','Section basis / status','Source / catalogue ID','Material case evidence'];
const GROUP_SECTION=['DN mm','OD mm','Nominal wall mm','Schedule','Material'];
const WALL=['Source corrosion mm','Calc corrosion / mill / effective wall','Working component weight kg','Stored mass kg','Source recorded weight kg','Mass basis / custody','Fluid density kg/m³ / basis'];
const SUPPORT=['Working station / axis','Working explicit flags','Native preset + flags (not compiled)','Working gap mm / friction','Working spring rate N/mm / preload N','Source / authored law rows (read-only)'];
const REVIEW=['Source row / location','Declared law (read-only)','Raw unresolved fields','Decision / status'];
function SourceLaw({law}){
 return <span>{fmt(law.id)} #{law.index+1}: {fmt(law.kind)} / {fmt(law.frame)} / {fmt(law.direction)} / {sense(law.unilateral)} · gap {fmt(law.gap)} mm (declared) · raw stiffness {fmt(law.stiffness)} (unit not inferred) · μ {fmt(law.frictionCoefficient)} · spring {fmt(law.springRateNPerMm)} N/mm · preload {fmt(law.coldLoadN)} N{law.hostId&&<> · host {law.hostId}</>}</span>;
}
export function EngineeringEvidenceHeads({kind,sheet}){
 if(kind==='members'&&sheet==='sections')return heads(SECTION);
 if(kind==='members'&&sheet==='wall & mass')return heads(WALL);
 if(kind==='sections')return heads(GROUP_SECTION);
 if(kind==='supports')return heads(SUPPORT);
 if(kind==='support review')return heads(REVIEW);
 return null;
}
export function EngineeringEvidenceCells({kind,sheet,row:r,issueFields=[]}){
 if(kind==='sections')return cells(GROUP_SECTION.map((label,i)=>[label,fmt(r.section?.[i])]));
 if(kind==='members'&&sheet==='sections'){
  const s=r.engineering.section;
  return cells(SECTION.map((label,i)=>[label,[fmt(r.ports[0]),fmt(r.ports[1]),...r.section.map(fmt),fmt(s.rating),fmt(s.pipelineRef),fmt(s.basis)+' · '+s.status,fmt(s.sourceOwner)+' / '+fmt(s.catalogueId),s.materialCases?[fmt(s.materialCases.identity?.name),fmt(s.materialCases.temperatures)+' °C',fmt(s.materialCases.allowables)+' MPa',fmt(s.materialCases.declaredEdition),s.materialCases.status].join(' · '):'—'][i]]),issueFields);
 }
 if(kind==='members'&&sheet==='wall & mass'){
  const {wall:w,mass:m}=r.engineering;
  return cells(WALL.map((label,i)=>[label,[
   fmt(w.sourceCorrosion_mm)+' · '+fmt(w.sourceFormat)+' case '+fmt(w.sourceCase),
   [fmt(w.corrosion_mm),fmt(w.millTolerance_pct),fmt(w.effectiveWall_mm)].join(' / ')+' · '+w.basis,fmt(m.workingComponentWeight_kg),fmt(m.storedMass_kg),fmt(m.sourceRecordedWeight_kg),
   [fmt(m.bodyBasis),fmt(m.splitBasis),fmt(m.groupId),m.note].join(' · '),fmt(m.fluidDensity_kg_m3)+' · '+fmt(m.waterBasis),
  ][i]]));
 }
 if(kind==='supports'){
  const s=r.supportEngineering,flags=Object.entries(s.explicitDofs).map(([k,v])=>k+'='+String(v)).join(', ')||'—';
  return cells(SUPPORT.map((label,i)=>[label,[
   fmt(r.tag)+' · '+s.upAxis+' up · '+fmt(s.hostIds.join(', ')),flags,heldDofText(s.nativeDofs)+' · bilateral vertical '+fmt(s.bilateralVerticalAxis),
   fmt(s.gap_mm)+' / '+fmt(s.frictionFactor),fmt(s.springRate_N_per_mm)+' / '+fmt(s.preload_N),
   <div key={r.id} className="space-y-0.5">{s.sourceLaws.map((law,i)=><div key={i}><SourceLaw law={law}/></div>)}{s.authoredRows.map((law,i)=><div key={'a'+i}>{law.id}: {fmt(law.kind)} / {fmt(law.axis)} · +gap {fmt(law.positiveGap_mm)} mm · −gap {fmt(law.negativeGap_mm)} mm · μ {fmt(law.frictionCoefficient)} · spring {fmt(law.springRate_N_per_mm)} N/mm · preload {fmt(law.preload_N)} N · {fmt(law.reviewStatus)}</div>)}{s.unresolvedSource.map((v,i)=><div key={'u'+i}>Source {fmt(v.id)} · {fmt(v.kind)} / {fmt(v.sourceType)} · orientation {fmt(v.orientation)} · raw gap/stiffness/friction {fmt(v.gap)} / {fmt(v.stiffness)} / {fmt(v.friction)} · unreviewed</div>)}{!s.sourceLaws.length&&!s.authoredRows.length&&!s.unresolvedSource.length?'—':null}</div>,
  ][i]]));
 }
 if(kind==='support review'){
  const s=r.supportReviewEngineering;
  return cells(REVIEW.map((label,i)=>[label,[
   fmt(r.review.recordId)+' #'+(r.review.index+1)+' · '+fmt(s.location),
   s.sourceLaw?<SourceLaw law={s.sourceLaw}/>:'—',Object.keys(s.unresolvedFields).length?fmt(s.unresolvedFields):'—',
   s.stale?'STALE':fmt(s.decision??r.status),
  ][i]]));
 }
 return null;
}
