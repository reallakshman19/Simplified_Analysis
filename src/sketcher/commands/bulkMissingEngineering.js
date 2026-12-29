// Fill only missing declared dimensions or missing authored spring inputs.
// Source/exchange ownership is out of scope; no guessed material/section,
// spring rate, preload, or solver authority. Existing explicit zero is not blank.
import {PIPE_CATALOG,PIPE_CATALOG_SOURCE} from '../../core/pcd/pipeCatalog.js';
import {numericNps} from '../masterDb/normalizedFlangeLookup.js';
import {normalizeSchedule} from '../../vendors/pts-iso3d/src/iso3d/solvers/engine/props/catalogBridge.js';
import {supportDraft,multiSupportLaw,previewAuthoredSupport,commitAuthoredSupport} from './authoredSupport.js';
import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
const blank=v=>v==null||v==='',finite=Number.isFinite,positive=v=>finite(v)&&v>0,near=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<=1e-6,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const vals=(...a)=>a.filter(v=>!blank(v));
const locked=(m,p)=>m.manualLock||p.manualLock||p.locked;
const sourceMember=m=>m.sourceComponentUid||m.properties?.sourceComponentUid||m.properties?.sourceBranchId||m.properties?.sourceRecordId||m.properties?.sourceProcess||m.properties?.ptsNativeMember;
const sourceNode=n=>n.sourceComponentUid||n.meta?.sourceSupportRecords?.length||n.meta?.sourceSupportEvidence?.length||n.meta?.uxmlSupportRecords?.length;
const refuse=reason=>({eligible:false,reason});
const num=v=>typeof v==='number'||typeof v==='string'&&v.trim()?Number(v):NaN;
const dimensions=(p,k)=>vals(p.pipe?.[k],p[k]);
const type=m=>String(m.properties?.type??m.type??'').toUpperCase();
export function missingSectionCandidate(s,m){
 const p=m.properties??{},od=dimensions(p,'od_mm'),wall=dimensions(p,'wall_mm');
 if(!['PIPE','TUBE'].includes(type(m))||od.length&&wall.length)return null;
 if(s.sourceModel||sourceMember(m))return refuse('Source-owned section: separate source review required.');
 if(locked(m,p)||p.rigid||p.editedElbowArc||p.sourceElbowArc||p.reviewedGc3dWall||p.componentMechanicsReview||p.componentWeight_kg!=null||p.component?.componentWeight_kg!=null||p.massKg!=null)return refuse('Locked, nonstraight or separately reviewed component.');
 if([...od,...wall].some(v=>!positive(v))||od.some(v=>!near(v,od[0]))||wall.some(v=>!near(v,wall[0])))return refuse('Conflicting or invalid declared dimension (zero is not blank).');
 const schedules=vals(p.pipe?.schedule,p.schedule).map(normalizeSchedule);
 if(!schedules.length||schedules.some(v=>!v||v!==schedules[0]))return refuse('Exact consistent declared schedule required.');
 const nps=vals(p.pipe?.nps,p.nps).map(numericNps),dn=vals(p.pipe?.dn_mm,p.dn_mm,p.bore);
 if(nps.some(v=>!positive(v)||v!==nps[0])||dn.some(v=>!positive(v)||v!==dn[0])||!nps.length&&!dn.length&&!od.length)return refuse('Exact declared NPS, DN or OD is required; size conflict is refused.');
 const hits=PIPE_CATALOG.filter(r=>normalizeSchedule(r.schedule)===schedules[0]&&(!nps.length||r.nps===nps[0])&&(!dn.length||r.dn===dn[0])&&(!od.length||near(r.od_mm,od[0]))&&(!wall.length||near(r.wall_mm,wall[0])));
 if(hits.length!==1)return refuse('No unique exact catalogue match for declared size, schedule and existing dimensions.');
 const r=hits[0],ca=vals(p.corrosion_mm,p.corrosionMm,p.pipe?.corrosion_mm),mill=vals(p.millTolerance_pct,p.millTolerance,p.pipe?.millTolerance_pct);
 if(ca.some(v=>!finite(v)||v<0||v!==ca[0])||mill.some(v=>!finite(v)||v<0||v>=100||v!==mill[0])||!(r.wall_mm*(1-(mill[0]??0)/100)-(ca[0]??0)>0))return refuse('Declared wall allowances conflict or consume the matched wall.');
 const changes=[],next={...p,pipe:{...p.pipe},sectionSource:PIPE_CATALOG_SOURCE,bulkSectionReview:{basis:'EXACT_PINNED_CATALOGUE_MISSING_DIMENSIONS',row:{...r},source:PIPE_CATALOG_SOURCE,priorSectionSource:p.sectionSource??null}};
 // Keep every existing explicit value; mirror only missing dimensions
 // into canonical structured/flat fields when necessary.
 for(const [k,prior] of [['od_mm',od],['wall_mm',wall]])if(!prior.length){next[k]=r[k];next.pipe[k]=r[k];changes.push({id:m.id,field:k,before:null,after:r[k]});}
 if(!changes.length)return null;
 return {eligible:true,detail:'NPS '+r.nps+' / DN '+r.dn+' / Sch '+r.schedule+' · '+r.od_mm+' × '+r.wall_mm+' mm · '+PIPE_CATALOG_SOURCE,changes,edit:{id:m.id,segments:[{...m,properties:next}]}};
}
export function missingSpringCandidate(s,id,n,config,up,incident,tagCounts){
 const review=n.meta?.authoredSupport,law=review?.law,draft=supportDraft(review);
 const rawSpring=(n.meta?.uxmlSupportRecords??[]).some(r=>r.rows?.some(row=>row.kind==='SPRING'))||(n.meta?.sourceSupportEvidence??[]).some(r=>r.kind==='SPRING');
 const isSpring=draft?.rows?.some(r=>r.kind==='SPRING')||rawSpring||n.type==='spring'||n.supportType==='spring';
 if(!isSpring)return null;
 if(s.sourceModel||sourceNode(n)||incident.some(sourceMember))return refuse('Source spring law requires exact separate source review; no inferred stiffness or preload.');
 if(!draft||tagCounts.get(String(draft.tag??'').trim().toUpperCase())!==1||draft.rows.length!==1||draft.rows[0].kind!=='SPRING'||n.manualLock||n.meta?.manualLock)return refuse('Only an independent existing reviewed authored spring is eligible.');
 const r=draft.rows[0];
 if(!blank(r.rate)&&!blank(r.preload))return null;
 const station=review.station;
 if(!station||station.nodeId!==id||!same(station.position,n.pos)||law.verticalAxis!==up||r.axis!==up||law.version===2&&!same(station.hostSegmentIds,incident.map(m=>m.id).sort()))return refuse('Authored spring station or vertical axis changed; review individually.');
 if([r.positiveGap,r.negativeGap,r.friction].some(v=>!blank(v)))return refuse('Mixed gap or friction law requires individual review.');
 const edits=[],next={...r};
 for(const [field,key] of [['rate','spring_N_per_mm'],['preload','spring_preload_N']]){
  if(!blank(r[field])){if(!positive(r[field]))return refuse('Existing nonpositive input is not blank; review individually.');continue;}
  const n=num(config[field]);if(!positive(n))return refuse('Enter explicit positive missing spring '+field+'; no default.');
  next[field]=n;edits.push({id,field:key,before:null,after:n});
 }
 const input={...draft,rows:[next]},projected=multiSupportLaw(input,up,incident,s.nodes);
 if(!projected||projected.status!=='NATIVE_MAPPING')return refuse('Exact native spring law not representable.');
 return {eligible:true,detail:law.tag+' · rate '+next.rate+' N/mm · preload '+next.preload+' N',changes:edits,input};
}
export function missingEngineeringCandidates(s,config,up){
 const result=new Map();
 if(new Set(s.segments.map(m=>m.id)).size!==s.segments.length)return result;
 if(config.kind==='missingSections'){for(const m of s.segments){const r=missingSectionCandidate(s,m);if(r)result.set(m.id,r);}}
 else if(config.kind==='springs'){const idx=connectionIndex(s.segments),tags=new Map();for(const n of Object.values(s.nodes)){const k=String(n.supportTag??'').trim().toUpperCase();tags.set(k,(tags.get(k)??0)+1);}for(const [id,n] of Object.entries(s.nodes)){const r=missingSpringCandidate(s,id,n,config,up,idx.byNode.get(id)??[],tags);if(r)result.set(id,r);}}
 return result;
}
export function prepareMissingEngineering(s,config,up,ids){
 const result=missingEngineeringCandidates(s,config,up),chosen=ids.map(id=>result.get(id));
 if(!ids.length||new Set(ids).size!==ids.length||chosen.some(r=>!r?.eligible))return null;
 const nodePatch={};if(config.kind==='springs')for(const [i,id] of ids.entries()){const p=previewAuthoredSupport(s,{nodeId:id,replaceReviewed:true},chosen[i].input,up);if(!p||p.review.status!=='NATIVE_MAPPING')return null;const tx=commitAuthoredSupport(s,p);if(!tx?.nodes[id])return null;nodePatch[id]=tx.nodes[id];}
 return {changes:chosen.flatMap(r=>r.changes),edits:chosen.flatMap(r=>r.edit?[r.edit]:[]),nodePatch};
}
export const commitMissingEngineering=(s,owner)=>multiSpanTransaction(s,owner.edits,owner.nodePatch);
